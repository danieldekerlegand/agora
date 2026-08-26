%%% @doc A per-rung worker process: one `gen_server' per (modality, tier) pair for the
%%% dialable tiers (paid, mlx, local).
%%%
%%% This is where `router.py::Router.complete''s per-rung logic lives, one process at a time:
%%% on a `{serve, ...}' call the worker resolves its own tier against the live configuration,
%%% **prices it before dialing** ({@link apr_cost}), and either serves it or reports why it
%%% cannot — as an `Attempt' the router records before walking to the next child.
%%%
%%% The budget gate is the reason the projection happens *here* rather than in the router: the
%%% ceiling is a constraint on the rung this worker owns, and a rung projected over budget is
%%% refused WITHOUT the transport ever being invoked, so the walk falls through to a cheaper —
%%% ultimately zero-cost — rung having spent nothing. `dialed => false' on the attempt is what
%%% a budget audit reads to tell "refused on price" from "contacted and did not answer".
%%%
%%% A rung whose vendor does not speak OpenAI's wire format is dialed through the Rust
%%% translator ({@link apr_translate}) — converted out, dispatched, converted back — so a
%%% caller cannot tell from the envelope which vendor answered. The translator is treated as
%%% one more thing that can be missing: an absent, crashed or refusing translator makes that
%%% rung an attempt, not a failed request.
%%%
%%% The worker does NOT catch a transport that raises: a crashing rung takes down only this
%%% process, its supervisor restarts it, and {@link apr_router} — which called it with a
%%% monitored `gen_server:call' — records the crash as a failed attempt and walks on. That is
%%% the always-completes invariant expressed as a supervision tree: an unconfigured, over
%%% budget, timing out, crashing or erroring rung is just the next child, never a failed
%%% request. So is one that answers with something the ladder cannot read: a reply that is not
%%% a JSON object is not an answer ({@link malformed/1}).
-module(apr_rung_worker).
-behaviour(gen_server).

-export([start_link/2, name/2]).
-export([init/1, handle_call/3, handle_cast/2]).

-type modality() :: atom().
-type tier() :: paid | mlx | local.

%% @doc The registered name for a rung worker — a bounded set (5 modalities x 3 tiers).
-spec name(modality(), tier()) -> atom().
name(Modality, Tier) ->
    list_to_atom("apr_rung$" ++ atom_to_list(Modality) ++ "$" ++ atom_to_list(Tier)).

-spec start_link(modality(), tier()) -> {ok, pid()} | {error, term()}.
start_link(Modality, Tier) ->
    gen_server:start_link({local, name(Modality, Tier)}, ?MODULE, {Modality, Tier}, []).

-spec init({modality(), tier()}) -> {ok, map()}.
init({Modality, Tier}) ->
    {ok, #{modality => Modality, tier => Tier}}.

handle_call({serve, Payload, Budget, Transport}, _From, State) ->
    #{modality := Modality, tier := Tier} = State,
    Config = apr_config:from_env(),
    Env = apr_config:ladder_env(Config),
    Ceiling = maps:get(ceiling, Budget, undefined),
    Resolution = apr_backends:resolve_tier(Tier, Modality, Config,
                                           rank(Ceiling, Modality, Payload, Env)),
    {reply, serve(Resolution, Tier, Modality, Payload, Budget, Transport, Env), State}.

handle_cast(_Message, State) ->
    {noreply, State}.

%% Where the ladder expresses no preference — two usable paid vendors — the cheaper is chosen
%% (KCB §3). Only under a ceiling: without one the ladder's declared order is the whole story.
rank(undefined, _Modality, _Payload, _Env) ->
    undefined;
rank(_Ceiling, Modality, Payload, Env) ->
    fun(Backend) ->
            apr_cost:units(apr_cost:project(Modality, maps:get(provider, Backend), Payload, Env))
    end.

%% A ready rung is priced, then dialed if it fits; the transport says whether it answered. A
%% rung that is unconfigured or pending-adapter has no backend, so it is skipped undialed.
serve(#{status := ready, backend := Backend}, Tier, Modality, Payload, Budget, Transport, Env) ->
    Provider = maps:get(provider, Backend),
    Ceiling = maps:get(ceiling, Budget, undefined),
    BudgetId = maps:get(budget_id, Budget, undefined),
    Projected = apr_cost:project(Modality, Provider, Payload, Env),
    case apr_cost:within(Projected, Ceiling) of
        false ->
            {skip, #{tier => Tier, provider => Provider, ok => false, dialed => false,
                     reason => apr_cost:refusal(Projected, Ceiling, Modality, Provider, BudgetId),
                     projected => Projected}};
        true ->
            budgeted_dial(Backend, Tier, Provider, Payload, Projected, Transport, BudgetId)
    end;
serve(#{status := Status, reason := Reason}, Tier, _Modality, _Payload, _Budget, _Transport,
      _Env) ->
    {skip, #{tier => Tier, provider => <<"-">>, ok => false, dialed => false,
             reason => skip_reason(Reason, Status)}}.

%% A declared budget is held at the projection for the duration of the dial, so a second
%% dispatch under the same budget reads a remaining figure that already accounts for this
%% outstanding call ({@link apr_budget:reserve/2}). What becomes of the hold depends on how
%% far the rung got: a rung that was never contacted RELEASES it, a rung that was contacted
%% and did not answer is CHARGED it — it may well have billed, which is the whole reason
%% `dialed' is on the attempt — and a rung that answered carries the held figure out on its
%% attempt for {@link apr_router} to settle against the actual cost.
budgeted_dial(Backend, Tier, Provider, Payload, Projected, Transport, undefined) ->
    dial(Backend, Tier, Provider, Payload, Projected, Transport);
budgeted_dial(Backend, Tier, Provider, Payload, Projected, Transport, BudgetId) ->
    Held = apr_budget:reserve(BudgetId, apr_cost:units(Projected)),
    case dial(Backend, Tier, Provider, Payload, Projected, Transport) of
        {ok, Response, DialedBackend, Attempt} ->
            {ok, Response, DialedBackend, Attempt#{reserved => Held}};
        {Outcome, #{dialed := true} = Attempt} ->
            ok = apr_budget:charge(BudgetId, Held, apr_cost:units(Projected)),
            {Outcome, Attempt};
        {Outcome, Attempt} ->
            ok = apr_budget:release(BudgetId, Held),
            {Outcome, Attempt}
    end.

%% A native-wire vendor is dialed *through the translator* ({@link apr_translate}): out to its
%% own request shape, back into the OpenAI envelope, so the caller's contract — the relayed
%% body and the `agora' routing report over it — is the same whichever vendor answered.
%%
%% The translator is one more thing that can be missing, and it is treated like every other
%% one. A conversion that cannot be made out is an attempt with `dialed => false': nothing was
%% contacted, so nothing could have been spent, and the walk continues to a cheaper rung. A
%% response that cannot be converted back IS a dial — the vendor answered and may well have
%% billed — so it is recorded as one. Either way the request completes.
dial(#{wire := native} = Backend, Tier, Provider, Payload, Projected, Transport) ->
    Modality = maps:get(modality, Backend),
    Model = maps:get(model, Backend),
    case apr_translate:to_native(Provider, Modality, Model, dial_payload(Backend, Payload)) of
        {error, Reason} ->
            {failed, #{tier => Tier, provider => Provider, ok => false, dialed => false,
                       reason => translator_reason(Reason, Backend), projected => Projected}};
        {ok, Path, Native} ->
            translated(Backend#{path := Path}, Tier, Provider, Modality, Model, Native,
                       Projected, Transport)
    end;
%% An OpenAI-wire rung is dialed at the address {@link apr_backends:dispatch_url/1} names, and
%% only there. For the keyless local tiers that address is the operator's or it does not exist:
%% no default is inherited from anywhere, so a local rung that reached here without one is an
%% attempt with `dialed => false' rather than a dial at whatever is listening on the box
%% (`router.py::http_transport'). Unreachable through resolution, which never yields such a
%% rung — it is the same rule held a second time, where a transport could otherwise fill the
%% gap in.
dial(Backend, Tier, Provider, Payload, Projected, Transport) ->
    case apr_backends:dispatch_url(Backend) of
        {error, Reason} ->
            {failed, #{tier => Tier, provider => Provider, ok => false, dialed => false,
                       reason => Reason, projected => Projected}};
        {ok, _Url} ->
            answered(Transport(Backend, dial_payload(Backend, Payload)), Backend, Tier, Provider,
                     Projected)
    end.

translated(Backend, Tier, Provider, Modality, Model, Native, Projected, Transport) ->
    case answered(Transport(Backend, Native), Backend, Tier, Provider, Projected) of
        {ok, Response, _Backend, Attempt} ->
            case apr_translate:from_native(Provider, Modality, Model, Response) of
                {ok, Translated} ->
                    {ok, Translated, Backend, Attempt};
                {error, Reason} ->
                    {failed, #{tier => Tier, provider => Provider, ok => false, dialed => true,
                               reason => translator_reason(Reason, Backend),
                               projected => Projected}}
            end;
        Failed ->
            Failed
    end.

answered({ok, Response}, Backend, Tier, Provider, Projected) ->
    case malformed(Response) of
        undefined ->
            {ok, Response, Backend,
             #{tier => Tier, provider => Provider, ok => true, dialed => true,
               projected => Projected}};
        Reason ->
            {failed, #{tier => Tier, provider => Provider, ok => false, dialed => true,
                       reason => Reason, projected => Projected}}
    end;
answered({error, Reason}, Backend, Tier, Provider, Projected) ->
    {failed, #{tier => Tier, provider => Provider, ok => false, dialed => true,
               reason => redact(to_binary(Reason), Backend), projected => Projected}}.

%% A rung that replies with something other than a JSON OBJECT did not answer. Every
%% modality's response is read out of an object — `usage' for what a text call billed, `data'
%% for the artifacts an image or music call returned — so a bare array, string or number would
%% be settled, relayed and reported as though it were a completion. A local backend is the
%% likeliest source (a proxy's error page, a half-implemented `/v1' shim in front of a model
%% server), which is exactly the tier whose address the operator rather than a vendor is
%% responsible for. Recorded with `dialed => true': it was contacted, so it may well have
%% billed (`router.py::_malformed', whose wording this shares).
-spec malformed(term()) -> binary() | undefined.
malformed({obj, KVs}) when is_list(KVs) -> undefined;
malformed(Map) when is_map(Map) -> undefined;
malformed(Value) ->
    <<"malformed response: expected a JSON object, got ", (json_type(Value))/binary>>.

%% The JSON name for what a rung sent back, so both routers can say the same thing.
-spec json_type(term()) -> binary().
json_type(null) -> <<"null">>;
json_type(true) -> <<"boolean">>;
json_type(false) -> <<"boolean">>;
json_type(Value) when is_number(Value) -> <<"number">>;
json_type(Value) when is_binary(Value) -> <<"string">>;
json_type(Value) when is_list(Value) -> <<"array">>;
json_type(_Value) -> <<"a non-JSON value">>.

translator_reason(Reason, Backend) ->
    redact(<<"translator: ", (to_binary(Reason))/binary>>, Backend).

dial_payload(Backend, Payload) ->
    apr_json:put_front(<<"model">>, maps:get(model, Backend), Payload).

skip_reason(undefined, Status) -> atom_to_binary(Status, utf8);
skip_reason(Reason, _Status) -> Reason.

%% A transport error's message can quote the URL it was dialing, and a base URL can carry an
%% embedded credential — so the backend's own key is redacted before the string reaches a log
%% line or a response body (`router.py::_reason').
redact(Reason, #{api_key := Key}) when is_binary(Key), byte_size(Key) > 0 ->
    binary:replace(Reason, Key, <<"***">>, [global]);
redact(Reason, _Backend) ->
    Reason.

to_binary(Bin) when is_binary(Bin) -> Bin;
to_binary(Term) -> unicode:characters_to_binary(io_lib:format("~p", [Term])).
