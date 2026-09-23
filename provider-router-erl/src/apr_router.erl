%%% @doc The router: walk the ladder, dispatch to the first rung that answers, always
%%% complete. The Erlang mirror of `router.py', re-expressed over the supervision tree.
%%%
%%% **Resolution** ({@link resolutions/2}, {@link candidates/2}, {@link doctor/1}) is a pure
%%% question of configuration — computed directly from {@link apr_backends}, dialing nothing,
%%% exactly as `router.py' computes its resolutions before it dispatches.
%%%
%%% **Dispatch** ({@link complete/2}) is a walk *across the rung workers*: for each tier in
%%% ladder order (placeholder last) it issues a monitored `gen_server:call' to that modality's
%%% worker. A rung that is unconfigured, over budget, times out, crashes or errors is recorded
%%% as an attempt and the walk moves to the next child; the placeholder worker is terminal,
%%% offline and free, so the walk always terminates in a response. A worker crash surfaces as
%%% a caught exit here — never as a failed request.
%%%
%%% **The budget** (KCB §5). A request may carry a `budget_units' ceiling, in the body or —
%%% for a stock OpenAI client that cannot add body keys — the `X-Agora-Budget-Units' header,
%%% the body winning. The ladder order is a *preference* and the ceiling is a *constraint*:
%%% each rung is priced before it is dialed and one projected over budget is refused without
%%% being contacted, so the first surviving rung is the best one the caller can afford. A
%%% ceiling of `0' therefore cannot spend at all. The only error {@link complete/3} raises is
%%% for a malformed *request* (an unknown modality, an unreadable ceiling) — a caller bug
%%% rather than a state to fall down from.
%%%
%%% **The budget across calls.** That bounds one request. A request that also carries a
%%% `budget_id' has its ceiling enforced against the running total of every dispatch sharing
%%% that id, whichever provider served them ({@link apr_budget}) — KCB §5's "a
%%% cross-participant chain … cannot exceed the caller's authorized spend", which no single
%%% consumer can do for itself. Rungs are then priced against what is *left*; once nothing is
%%% left the paid rungs are refused undialed and the walk completes on the free tier.
%%% Exhaustion is REPORTED, never raised: the routing report grows a `budget' block naming
%%% what was spent and how many dispatches completed under it.
-module(apr_router).

-export([resolutions/2, resolve/2, candidates/2, doctor/0, doctor/1,
         dispatch_state/0, dispatch_state/1,
         complete/2, complete/3, completion_tier/1, routing/1, response/1,
         take_stream/1]).

-type modality() :: atom().
-type completion() :: #{modality := modality(), backend := apr_backends:backend(),
                       response := term(), attempts := [map()],
                       projected := apr_cost:cost(), actual := apr_cost:cost(),
                       budget_units := float() | undefined,
                       budget => apr_budget:outcome(),
                       stream_requested => boolean()}.

-type dispatch_state() :: #{sender := {module(), atom(), arity()} | inert,
                           can_dial := boolean(),
                           renders := [{binary(), modality()}],
                           translator := enabled | absent}.

-export_type([completion/0, dispatch_state/0]).

%% A rung gets this long to answer before it counts as unavailable; overridable per request
%% (`call_timeout' in the options) so a test can force a timeout without a real slow backend.
-define(DEFAULT_CALL_TIMEOUT, 30000).

%% OpenAI's own spelling of the streaming opt-in — the key {@link take_stream/1} takes off the
%% body. Deliberately the same literal `streaming.py::STREAM_KEY' names.
-define(STREAM_KEY, <<"stream">>).

%% @doc Every configured rung for `Modality' in order, plus any ladder-config error.
%% The placeholder is appended unconditionally, so the list is never empty and ends `ready'.
-spec resolutions(modality(), apr_config:config()) ->
          {[apr_backends:resolution()], binary() | undefined}.
resolutions(Modality, Config) ->
    {Tiers, Error} = apr_ladder:safe_resolve(Modality, apr_config:ladder_env(Config)),
    Resolved = [apr_backends:resolve_tier(Tier, Modality, Config) || Tier <- Tiers],
    Placeholder = #{tier => placeholder, status => ready,
                    backend => apr_backends:placeholder_backend(Modality), reason => undefined},
    {Resolved ++ [Placeholder], Error}.

%% @doc The ready backends for `Modality', in ladder order, placeholder last.
-spec candidates(modality(), apr_config:config()) -> [apr_backends:backend()].
candidates(Modality, Config) ->
    {Resolutions, _Error} = resolutions(Modality, Config),
    [maps:get(backend, R) || R <- Resolutions, maps:get(backend, R) =/= undefined].

%% @doc The backend `Modality' would dial first. Never fails: worst case, placeholder.
-spec resolve(modality(), apr_config:config()) -> apr_backends:backend().
resolve(Modality, Config) ->
    hd(candidates(Modality, Config)).

%% @doc The `/doctor' body for the live environment.
-spec doctor() -> apr_json:object().
doctor() -> doctor(apr_config:from_env()).

%% @doc The resolved ladder per modality, plus how it was configured. Dials nothing.
-spec doctor(apr_config:config()) -> apr_json:object().
doctor(Config) ->
    {obj, [{<<"identity">>, apr:identity()},
           {<<"version">>, apr:version()},
           {<<"modalities">>,
            {obj, [modality_doctor(Modality, Config) || Modality <- apr_ladder:modalities()]}},
           {<<"ladders">>, apr_ladder:resolve_all(apr_config:ladder_env(Config))},
           {<<"config">>, apr_config:describe(Config)}]}.

modality_doctor(Modality, Config) ->
    {Resolutions, Error} = resolutions(Modality, Config),
    Ladder = [atom_to_binary(maps:get(tier, R), utf8) || R <- Resolutions],
    Tiers = [apr_backends:resolution_describe(R) || R <- Resolutions],
    ResolvesTo = apr_backends:backend_describe(resolve(Modality, Config)),
    %% The host-specific half of the manifest's declaration. `router.py' answers it per ready
    %% tier; this router answers it once, the same way for every modality, because it serves
    %% no SSE at all ({@link apr_streaming}).
    %% …and the other host-specific half. `router.py' answers it from the tiers that
    %% resolved — which declarations this deployment could honour; this router answers it
    %% once, the same way for every modality, because it honours none ({@link
    %% apr_accept_tiers}).
    Base = [{<<"ladder">>, Ladder}, {<<"tiers">>, Tiers}, {<<"resolves_to">>, ResolvesTo},
            {<<"streaming">>, apr_streaming:report()},
            {<<"accept_tiers">>, apr_accept_tiers:report()}],
    Entry = case Error of
                undefined -> Base;
                _ -> Base ++ [{<<"error">>, Error}]
            end,
    {atom_to_binary(Modality, utf8), {obj, Entry}}.

%% @doc What this router can do with a request — *reported*, so "can it dial" is answerable
%% from the suite rather than by reading source. Dials nothing.
%%
%% **Wire coverage and dispatch capability are different questions, and conflating them is what
%% let agora:73's defect sit unnoticed for two tasklists.** `renders' is the set of
%% `{Vendor, Modality}' pairs that can be put into a vendor's own wire format
%% ({@link apr_backends:native_wire_coverage/0}); `sender' is whether anything *sends* what was
%% rendered. Between agora:60 and agora:73 `renders' was 8 and `sender' was `inert' — every
%% native rung resolved, rendered and fell through to the free placeholder. Both numbers were
%% true at once, which is why one of them was quoted as if it answered the other.
%%
%% `translator' is a third, narrower question again: `absent' only costs the *native* pairs,
%% since an OpenAI-wire vendor needs no conversion. A `pending-adapter' rung and an undialed
%% attempt are this router reporting honestly that it did not dial — never evidence that it
%% could have.
-spec dispatch_state() -> dispatch_state().
dispatch_state() -> dispatch_state(default_transport()).

%% @doc {@link dispatch_state/0} for a specific transport, so a test can ask what the report
%% would say of one this module does not ship.
%%
%% `sender' is `{Module, Function, Arity}' for a **named** function and `inert' for anything
%% anonymous. That is not a technicality: {@link apr_transport:live/0} is deliberately an
%% external fun rather than a closure — it holds no configuration, so a running node picks up a
%% reloaded module and a caller can compare it for identity — while the pre-agora:73 default was
%% an anonymous `fun(_Backend, _Payload) -> {error, <<"no live transport configured">>} end'
%% written inline here. A shipped transport that cannot name itself is the shape the defect had.
-spec dispatch_state(apr_transport:transport()) -> dispatch_state().
dispatch_state(Transport) ->
    Sender = sender(Transport),
    #{sender => Sender,
      can_dial => Sender =/= inert,
      renders => apr_backends:native_wire_coverage(),
      translator => case apr_translate:enabled() of true -> enabled; false -> absent end}.

sender(Transport) ->
    case erlang:fun_info(Transport, type) of
        {type, external} ->
            {module, Module} = erlang:fun_info(Transport, module),
            {name, Name} = erlang:fun_info(Transport, name),
            {arity, Arity} = erlang:fun_info(Transport, arity),
            {Module, Name, Arity};
        _ ->
            inert
    end.

%% @doc `completion.tier' — the tier that ultimately served the request.
-spec completion_tier(completion()) -> atom().
completion_tier(#{backend := Backend}) -> maps:get(tier, Backend).

%% @doc The upstream response body, as it will be relayed to the caller.
-spec response(completion()) -> term().
response(#{response := Response}) -> Response.

%% @doc Dispatch `Payload' down `Modality''s ladder. Always completes.
-spec complete(modality(), term()) -> completion().
complete(Modality, Payload) -> complete(Modality, Payload, #{}).

%% @doc As {@link complete/2}, with options: `transport' (injected dialer), `budget_units'
%% (the header-borne spend ceiling, which the body's key overrides) and `call_timeout' (the
%% per-rung deadline).
-spec complete(modality(), term(), map()) -> completion().
complete(Modality, Payload0, Options) ->
    case lists:member(Modality, apr_ladder:modalities()) of
        false -> throw({unknown_modality, Modality});
        true -> ok
    end,
    Config = apr_config:from_env(),
    Env = apr_config:ladder_env(Config),
    %% Split the ceiling off the body BEFORE anything reads the payload: it is an agora
    %% extension an upstream provider would reject, and the placeholder's digest must be
    %% taken over the request as forwarded, not as received.
    {Payload1, BodyCeiling} = apr_cost:take_ceiling(Payload0),
    {Payload2, BodyBudgetId} = apr_budget:take_budget_id(Payload1),
    %% And the streaming opt-in, for the reason {@link apr_routes:divergences/0} declares:
    %% this router answers whole bodies, so forwarding a `"stream": true' it cannot honour
    %% would fetch an SSE body the ladder reads as no answer at all and fall through to the
    %% floor — a silent downshift. Stripped, the rung answers the request it can answer, and
    %% the report says the opt-in went unserved.
    {Payload, Streamed} = take_stream(Payload2),
    Declared = case BodyCeiling of
                   undefined -> maps:get(budget_units, Options, undefined);
                   _ -> BodyCeiling
               end,
    BudgetId = case BodyBudgetId of
                   undefined -> maps:get(budget_id, Options, undefined);
                   _ -> BodyBudgetId
               end,
    %% With a budget id the tightest ceiling ever declared for it binds, and what is left of
    %% it after the budget's own history is what this dispatch may spend. Without one, nothing
    %% is remembered and the request's own ceiling is the whole constraint — which is every
    %% request that predates the ledger, so their bytes are untouched.
    Ceiling = case BudgetId of
                  undefined -> Declared;
                  _ ->
                      _Bound = apr_budget:declare(BudgetId, Declared),
                      apr_budget:remaining(BudgetId)
              end,
    {Tiers, _Error} = apr_ladder:safe_resolve(Modality, Env),
    Context = #{ceiling => Ceiling, budget_id => BudgetId,
                transport => maps:get(transport, Options, default_transport()),
                timeout => maps:get(call_timeout, Options, ?DEFAULT_CALL_TIMEOUT)},
    Walked = walk(Modality, Tiers ++ [placeholder], Payload, Context, []),
    Completion = settled(Walked, Payload, Declared, BudgetId, Env),
    case Streamed of
        false -> Completion;
        true -> Completion#{stream_requested => true}
    end.

%% @doc Split the streaming opt-in off the request body, OpenAI's `"stream"' key.
%%
%% Only a literal `true' opts in, which is exactly `streaming.py::wants_stream': `false' is a
%% key a stock OpenAI client sets explicitly and an upstream understands, so it stays on the
%% body and is relayed as it always was — and the placeholder's digest, taken over the request
%% as forwarded, is unmoved for every request that did not ask for a stream.
-spec take_stream(term()) -> {term(), boolean()}.
take_stream(Payload) ->
    case apr_json:get(?STREAM_KEY, Payload) of
        true -> {apr_json:remove(?STREAM_KEY, Payload), true};
        _Other -> {Payload, false}
    end.

%% Price what was actually served: projected (what the winning rung was expected to cost) and
%% actual (what the response says it did). Both are pure functions of the winning provider, so
%% they are computed here rather than threaded back out of the worker.
%%
%% `Declared' is the ceiling THIS request stated, which is what the `cost' block has always
%% reported; when a budget was named, what the ledger now binds and what is left of it ride in
%% the `budget' block instead.
settled(#{modality := Modality, backend := Backend, response := Response} = Walked,
        Payload, Declared, BudgetId, Env) ->
    Provider = maps:get(provider, Backend),
    Actual = apr_cost:settle(Modality, Provider, Payload, Response, Env),
    Settled = Walked#{projected => apr_cost:project(Modality, Provider, Payload, Env),
                      actual => Actual,
                      budget_units => Declared},
    case BudgetId of
        undefined ->
            Settled;
        _ ->
            Reserved = reserved_of(maps:get(attempts, Walked, [])),
            ok = apr_budget:settle(BudgetId, Reserved, apr_cost:units(Actual)),
            Settled#{budget => apr_budget:outcome(BudgetId)}
    end.

%% What the winning rung held against the budget while it dialed — recorded on its own attempt
%% by the worker that held it, since the router never sees the projection until now.
reserved_of([]) -> 0.0;
reserved_of(Attempts) -> maps:get(reserved, lists:last(Attempts), 0.0).

walk(Modality, [Tier | Rest], Payload, Context, Attempts) ->
    case dispatch(Modality, Tier, Payload, Context) of
        {ok, Response, Backend, Attempt} ->
            #{modality => Modality, backend => Backend, response => Response,
              attempts => lists:reverse([Attempt | Attempts])};
        {_Skipped, Attempt} ->
            walk(Modality, Rest, Payload, Context, [Attempt | Attempts])
    end;
walk(_Modality, [], _Payload, _Context, _Attempts) ->
    %% Unreachable: the ladder always ends with the ready placeholder worker.
    error(placeholder_tier_missing).

dispatch(Modality, Tier, Payload, Context) ->
    #{transport := Transport, timeout := Timeout} = Context,
    Budget = maps:with([ceiling, budget_id], Context),
    Worker = worker_name(Modality, Tier),
    try
        gen_server:call(Worker, {serve, Payload, Budget, Transport}, Timeout)
    catch
        exit:{timeout, _} ->
            {failed, crash_attempt(Tier, <<"timeout">>)};
        exit:Reason ->
            {failed, crash_attempt(Tier, reason_binary(Reason))}
    end.

worker_name(Modality, placeholder) -> apr_placeholder_worker:name(Modality);
worker_name(Modality, Tier) -> apr_rung_worker:name(Modality, Tier).

crash_attempt(Tier, Reason) ->
    #{tier => Tier, provider => <<"-">>, ok => false, dialed => true, reason => Reason}.

reason_binary(Reason) ->
    unicode:characters_to_binary(io_lib:format("~p", [Reason])).

%% --- the routing report -----------------------------------------------------

%% @doc The out-of-band routing report attached to every response — the body's `agora' key,
%% byte-compatible with `router.py::Completion.routing'.
-spec routing(completion()) -> apr_json:object().
routing(#{modality := Modality, backend := Backend, attempts := Attempts} = Completion) ->
    Base = [{<<"modality">>, atom_to_binary(Modality, utf8)},
            {<<"tier">>, atom_to_binary(maps:get(tier, Backend), utf8)},
            {<<"provider">>, maps:get(provider, Backend)},
            {<<"model">>, maps:get(model, Backend)},
            {<<"attempts">>, [attempt_describe(A) || A <- Attempts]},
            {<<"cost">>, cost_report(Completion)}],
    Budgeted = case maps:get(budget, Completion, undefined) of
                   undefined -> Base;
                   Outcome -> Base ++ [{<<"budget">>, apr_budget:describe(Outcome)}]
               end,
    case maps:get(stream_requested, Completion, false) of
        false -> {obj, Budgeted};
        true -> {obj, Budgeted ++ [{<<"stream">>, unserved_stream()}]}
    end.

%% The report a request that asked for SSE gets from this router: it asked, and it did not get
%% one. Said rather than dropped — `apr_routes:divergences/0' declares the gap, and a caller
%% holding a whole body it did not ask for should be able to read why from the answer itself
%% rather than from a changelog. The Python router's own `stream' block
%% (`streaming.py::StreamOutcome') carries `requested', `mode' and `chunks'; this is that shape
%% with the only mode this router has.
unserved_stream() ->
    {obj, [{<<"requested">>, true},
           {<<"mode">>, <<"unsupported">>},
           {<<"chunks">>, 0},
           {<<"reason">>, <<"this router answers whole bodies; see "
                            "apr_routes:divergences/0">>}]}.

%% Projected vs actual spend, in KCB budget units (KCB §3: surface it to the caller).
cost_report(#{projected := Projected, actual := Actual, budget_units := Ceiling}) ->
    {obj, [{<<"currency">>, <<"budget_units">>},
           {<<"budget_units">>, nn(Ceiling)},
           {<<"projected_units">>, apr_cost:units(Projected)},
           {<<"actual_units">>, apr_cost:units(Actual)},
           {<<"projected">>, apr_cost:describe(Projected)},
           {<<"actual">>, apr_cost:describe(Actual)}]}.

%% `dialed' separates the two ways a rung can fail: it was contacted and did not answer, or it
%% was refused on price and never contacted at all. A budget audit needs to tell those apart —
%% only the first could have spent anything (`router.py::Attempt.describe').
attempt_describe(Attempt) ->
    Base = [{<<"tier">>, atom_to_binary(maps:get(tier, Attempt), utf8)},
            {<<"provider">>, maps:get(provider, Attempt)},
            {<<"ok">>, maps:get(ok, Attempt)},
            {<<"dialed">>, maps:get(dialed, Attempt)}],
    WithReason = case maps:get(reason, Attempt, undefined) of
                     undefined -> Base;
                     <<>> -> Base;
                     Reason -> Base ++ [{<<"reason">>, Reason}]
                 end,
    case maps:get(projected, Attempt, undefined) of
        undefined -> {obj, WithReason};
        Projected -> {obj, WithReason ++ [{<<"projected">>, apr_cost:describe(Projected)}]}
    end.

nn(undefined) -> null;
nn(Value) -> Value.

%% The shipped default is the live dial ({@link apr_transport}) — one POST at the address
%% {@link apr_backends:dispatch_url/1} names, and nothing else. It was inert until agora:73
%% US-1, which is what made a configured rung fall through exactly as an unreachable one did.
%%
%% Nothing above this line changed when it went live, and that is the design rather than a
%% coincidence: the transport answers only *did the dial succeed*, so the ladder order, the
%% pre-dial ceiling and the terminal placeholder are as true of a real vendor as they were of
%% the refusal. A transport that cannot reach anybody returns `{error, _}' rather than
%% raising, so the walk records the attempt and moves on. Tests inject their own to stand in
%% for a vendor.
default_transport() -> apr_transport:live().
