%%% @doc The spend ledger: one declared ceiling, enforced across providers and across calls.
%%% The Erlang mirror of `budget.py', re-expressed as a supervised process.
%%%
%%% {@link apr_cost} prices *one* request and refuses *one* rung that would exceed a ceiling.
%%% That bounds a call; it does not bound a caller. Ten dispatches each declaring the same
%%% 1000-unit ceiling spend ten thousand units, because nothing remembers the previous nine.
%%% KCB §5 means the other thing — a grant's `budget_units' bounds "a cross-participant chain
%%% (knowledge producer -> media producer -> paid model)" — and `koine/specs/conformance-scenario.md'
%%% says so outright: `cost_within_ceiling' is "a KCB property accumulated across a chain of
%%% invocations". This module is that accumulation.
%%%
%%% The router is the only component that sees every paid call *across providers*, so it is
%%% the only place the sum can be taken. A consumer that meters itself meters one leg.
%%%
%%% The operand
%%% -----------
%%% A ceiling accumulates against a **budget id** the caller declares beside it, the same ways
%%% `budget_units' travels: the `budget_id' request key, the `X-Agora-Budget-Id' header, an
%%% MCP tool argument, an A2A message-metadata entry. A dispatch that declares no id is bounded
%%% exactly as it was before this module existed — per request, nothing remembered — so the
%%% unbudgeted surface, which is the whole conformance corpus, is byte-identical.
%%%
%%% **This operand is an agora extension.** KCB §5 gives the ceiling a scope (the grant) but no
%%% way to *name* that scope on an `invoke'. See `docs/reference/uncontracted-surfaces.md' §1.4.
%%%
%%% Exhaustion is an outcome, not an error
%%% --------------------------------------
%%% Reaching the ceiling is a thing that happened, not a thing that failed. A dispatch under an
%%% exhausted budget still completes: the paid rungs are refused undialed, the walk falls
%%% through to the free tier, the answer is a `200', and the routing report carries a `budget'
%%% block naming the numbers. `budget exhausted' sends an operator nowhere.
%%%
%%% `exhausted' is the LEDGER's fact — nothing is left — and not "this dispatch was
%%% downgraded". A budget with 3 units left and a 100-unit rung in front of it reports `within'
%%% while landing on the free tier; what says so is the refused attempt, which names the budget
%%% and what remained of it. The two are deliberately different questions: the first is whether
%%% a consumer should stop asking, the second is what happened to one call.
%%%
%%% The three fail-safe rules
%%% -------------------------
%%% * **A ceiling cannot be widened by re-declaring it.** The tightest ceiling ever declared
%%%   for an id binds. KFT §7 states it for a grant — "a provider cannot widen an
%%%   already-issued ceiling" — and a caller that could raise its own by sending a bigger
%%%   number next time has a suggestion, not a ceiling.
%%% * **Spend is reserved before it is dialed**, so two concurrent dispatches under one budget
%%%   do not both read the figure that was true before either started.
%%% * **A budget the ledger cannot track is a budget it cannot enforce.** The table is bounded;
%%%   a new id arriving at a full one gets a *zero* ceiling rather than an untracked one. That
%%%   is fail-closed and it is free — the walk still completes on the zero-cost tier — which is
%%%   what makes filling the table useless as an attack.
%%%
%%% Every mutation runs in this one process. The table is small, the operations are arithmetic,
%%% and serialising them is what makes reserve-then-settle atomic without a lock.
-module(apr_budget).
-behaviour(gen_server).

-export([start_link/0, budget_id_key/0, budget_id_header/0, max_tracked/0, max_id_length/0,
         take_budget_id/1, parse_budget_id/1, options/2,
         declare/2, tracked/1, remaining/1, reserve/2, release/2, charge/3, settle/3,
         outcome/1, forget/1, reset/0, message/1, describe/1]).
-export([init/1, handle_call/3, handle_cast/2]).

-type budget_id() :: binary().
-type ceiling() :: float() | undefined.
-type outcome() :: #{budget_id := budget_id(), ceiling := ceiling(), spent := float(),
                     remaining := float() | undefined, completed := non_neg_integer(),
                     exhausted := boolean(), untracked := boolean()}.

-export_type([budget_id/0, outcome/0]).

%% The request-body key and header naming the ledger a dispatch spends against.
-define(BUDGET_ID_KEY, <<"budget_id">>).
-define(BUDGET_ID_HEADER, <<"X-Agora-Budget-Id">>).

%% Longest id admitted, and how many distinct budgets one node tracks. Both bound what the
%% wire can make this process store: unbounded storage from the wire is not storage.
-define(MAX_ID_LENGTH, 128).
-define(MAX_TRACKED, 4096).

-spec budget_id_key() -> binary().
budget_id_key() -> ?BUDGET_ID_KEY.

-spec budget_id_header() -> binary().
budget_id_header() -> ?BUDGET_ID_HEADER.

-spec max_tracked() -> pos_integer().
max_tracked() -> ?MAX_TRACKED.

-spec max_id_length() -> pos_integer().
max_id_length() -> ?MAX_ID_LENGTH.

-spec start_link() -> {ok, pid()} | {error, term()}.
start_link() ->
    gen_server:start_link({local, ?MODULE}, ?MODULE, [], []).

-spec init([]) -> {ok, map()}.
init([]) ->
    {ok, #{}}.

%% --- the wire operand -------------------------------------------------------

%% @doc Split `budget_id' off the request body.
%%
%% Returns a copy WITHOUT the key, for the reason {@link apr_cost:take_ceiling/1} does: an
%% agora extension must never be forwarded to an upstream provider that would reject it.
%% Throws `{budget_id_error, Message}' on an unreadable value.
-spec take_budget_id(term()) -> {term(), budget_id() | undefined}.
take_budget_id(Payload) ->
    case apr_json:is_key(?BUDGET_ID_KEY, Payload) of
        false -> {Payload, undefined};
        true -> {apr_json:remove(?BUDGET_ID_KEY, Payload),
                 parse_budget_id(apr_json:get(?BUDGET_ID_KEY, Payload))}
    end.

%% @doc A budget id from a request value. `undefined'/`null'/blank pass through; junk throws.
%%
%% Refusing junk rather than ignoring it is {@link apr_cost:parse_ceiling/1}'s rule: a caller
%% that meant to accumulate against a budget and mistyped the field must not be billed as
%% though it had asked for a fresh ceiling.
-spec parse_budget_id(term()) -> budget_id() | undefined.
parse_budget_id(undefined) -> undefined;
parse_budget_id(null) -> undefined;
parse_budget_id(Raw) when is_binary(Raw) ->
    Trimmed = string:trim(Raw),
    case byte_size(Trimmed) of
        0 -> undefined;
        Size when Size > ?MAX_ID_LENGTH -> throw({budget_id_error, length_message(Size)});
        _ -> Trimmed
    end;
parse_budget_id(Raw) -> throw({budget_id_error, id_message(Raw)}).

id_message(Raw) ->
    unicode:characters_to_binary(
      [?BUDGET_ID_KEY, <<" must be a string naming a budget, got ">>, apr_json:python_repr(Raw)]).

length_message(Size) ->
    unicode:characters_to_binary(
      [?BUDGET_ID_KEY, <<" must be at most ">>, integer_to_list(?MAX_ID_LENGTH),
       <<" characters, got ">>, integer_to_list(Size)]).

%% @doc The two operands as {@link apr_router:complete/3} options, with the undeclared halves
%% left out — so a transport that carried neither passes `#{}' and the walk is byte-identical
%% to one that never heard of a budget.
-spec options(float() | undefined, budget_id() | undefined) -> map().
options(Ceiling, BudgetId) ->
    Ceilings = case Ceiling of undefined -> #{}; _ -> #{budget_units => Ceiling} end,
    case BudgetId of
        undefined -> Ceilings;
        _ -> Ceilings#{budget_id => BudgetId}
    end.

%% --- the ledger -------------------------------------------------------------

%% @doc Record `Ceiling' against `BudgetId' and return the one that now binds — the tightest
%% ever declared. An id that cannot be admitted to a full ledger binds at zero: it is not
%% tracked, so it may not spend.
-spec declare(budget_id(), ceiling()) -> ceiling().
declare(BudgetId, Ceiling) -> gen_server:call(?MODULE, {declare, BudgetId, Ceiling}).

%% @doc Whether the ledger has room for — and is keeping — this budget.
-spec tracked(budget_id()) -> boolean().
tracked(BudgetId) -> gen_server:call(?MODULE, {tracked, BudgetId}).

%% @doc What is left of the binding ceiling, after spend and outstanding reservations.
%% `undefined' when no ceiling was ever declared: an id alone is a label, not a constraint.
-spec remaining(budget_id()) -> float() | undefined.
remaining(BudgetId) -> gen_server:call(?MODULE, {remaining, BudgetId}).

%% @doc Hold `Units' against the budget for the duration of a dial; returns what was held.
%% This is what makes the ceiling hold under concurrency — a second dispatch reads a
%% remaining figure that already accounts for the first one's outstanding call.
-spec reserve(budget_id(), float()) -> float().
reserve(BudgetId, Units) -> gen_server:call(?MODULE, {reserve, BudgetId, Units}).

%% @doc Give back a reservation whose dial never happened.
-spec release(budget_id(), float()) -> ok.
release(BudgetId, Reserved) -> gen_server:call(?MODULE, {release, BudgetId, Reserved}).

%% @doc Replace a reservation with what the call cost, WITHOUT counting a completion — the
%% rung that was dialed and did not answer. It was contacted, so it may well have billed (the
%% reasoning `dialed' exists for), and a spend the router cannot rule out is charged rather
%% than forgiven, at the projection, which is the only figure there is when nothing came back.
-spec charge(budget_id(), float(), float()) -> ok.
charge(BudgetId, Reserved, Actual) ->
    gen_server:call(?MODULE, {charge, BudgetId, Reserved, Actual}).

%% @doc Replace a reservation with what the call actually cost, and count the dispatch.
-spec settle(budget_id(), float(), float()) -> ok.
settle(BudgetId, Reserved, Actual) ->
    gen_server:call(?MODULE, {settle, BudgetId, Reserved, Actual}).

%% @doc The budget as it stands — what it has spent, and what it has completed.
-spec outcome(budget_id()) -> outcome().
outcome(BudgetId) -> gen_server:call(?MODULE, {outcome, BudgetId}).

%% @doc Drop one budget's running total. For a caller that is done, and for tests.
-spec forget(budget_id()) -> ok.
forget(BudgetId) -> gen_server:call(?MODULE, {forget, BudgetId}).

%% @doc Drop every running total. Test-facing: a suite must not inherit another's spend.
-spec reset() -> ok.
reset() -> gen_server:call(?MODULE, reset).

handle_call({declare, BudgetId, Ceiling}, _From, Entries) ->
    case maps:get(BudgetId, Entries, undefined) of
        undefined when map_size(Entries) >= ?MAX_TRACKED ->
            {reply, 0.0, Entries};
        undefined ->
            Entry = tighten(new_entry(), Ceiling),
            {reply, maps:get(ceiling, Entry), Entries#{BudgetId => Entry}};
        Entry ->
            Tightened = tighten(Entry, Ceiling),
            {reply, maps:get(ceiling, Tightened), Entries#{BudgetId => Tightened}}
    end;
handle_call({tracked, BudgetId}, _From, Entries) ->
    {reply, maps:is_key(BudgetId, Entries), Entries};
handle_call({remaining, BudgetId}, _From, Entries) ->
    {reply, remaining_of(maps:get(BudgetId, Entries, undefined)), Entries};
handle_call({reserve, BudgetId, Units}, _From, Entries) ->
    Held = held(Units),
    case maps:get(BudgetId, Entries, undefined) of
        undefined -> {reply, Held, Entries};
        #{reserved := Reserved} = Entry ->
            {reply, Held, Entries#{BudgetId => Entry#{reserved := Reserved + Held}}}
    end;
handle_call({release, BudgetId, Reserved}, _From, Entries) ->
    {reply, ok, unreserve(BudgetId, Reserved, Entries)};
handle_call({charge, BudgetId, Reserved, Actual}, _From, Entries) ->
    {reply, ok, spend(BudgetId, Reserved, Actual, Entries)};
handle_call({settle, BudgetId, Reserved, Actual}, _From, Entries0) ->
    Entries = spend(BudgetId, Reserved, Actual, Entries0),
    case maps:get(BudgetId, Entries, undefined) of
        undefined -> {reply, ok, Entries};
        #{completed := Completed} = Entry ->
            {reply, ok, Entries#{BudgetId => Entry#{completed := Completed + 1}}}
    end;
handle_call({outcome, BudgetId}, _From, Entries) ->
    {reply, outcome_of(BudgetId, maps:get(BudgetId, Entries, undefined)), Entries};
handle_call({forget, BudgetId}, _From, Entries) ->
    {reply, ok, maps:remove(BudgetId, Entries)};
handle_call(reset, _From, _Entries) ->
    {reply, ok, #{}}.

handle_cast(_Message, State) ->
    {noreply, State}.

new_entry() -> #{ceiling => undefined, spent => 0.0, reserved => 0.0, completed => 0}.

tighten(Entry, undefined) -> Entry;
tighten(#{ceiling := undefined} = Entry, Ceiling) -> Entry#{ceiling := Ceiling};
tighten(#{ceiling := Current} = Entry, Ceiling) -> Entry#{ceiling := min(Current, Ceiling)}.

%% A budget the ledger is not keeping has nothing left, which is the fail-closed half of the
%% capacity rule: `undefined' here would read as "no ceiling" and authorise the paid rung.
remaining_of(undefined) -> 0.0;
remaining_of(#{ceiling := undefined}) -> undefined;
remaining_of(#{ceiling := Ceiling, spent := Spent, reserved := Reserved}) ->
    max(Ceiling - Spent - Reserved, 0.0).

held(Units) when is_float(Units), Units > 0.0 -> Units;
held(Units) when is_integer(Units), Units > 0 -> float(Units);
held(_Units) -> 0.0.

unreserve(BudgetId, Reserved, Entries) ->
    case maps:get(BudgetId, Entries, undefined) of
        undefined -> Entries;
        #{reserved := Held} = Entry ->
            Entries#{BudgetId => Entry#{reserved := max(Held - Reserved, 0.0)}}
    end.

spend(BudgetId, Reserved, Actual, Entries0) ->
    Entries = unreserve(BudgetId, Reserved, Entries0),
    case maps:get(BudgetId, Entries, undefined) of
        undefined -> Entries;
        #{spent := Spent} = Entry when is_number(Actual), Actual > 0 ->
            Entries#{BudgetId => Entry#{spent := round6(Spent + Actual)}};
        _Entry -> Entries
    end.

round6(Value) -> round(Value * 1000000) / 1000000.

outcome_of(BudgetId, undefined) ->
    #{budget_id => BudgetId, ceiling => 0.0, spent => 0.0, remaining => 0.0,
      completed => 0, exhausted => true, untracked => true};
outcome_of(BudgetId, #{ceiling := Ceiling, spent := Spent, completed := Completed}) ->
    #{budget_id => BudgetId, ceiling => Ceiling, spent => Spent,
      remaining => left(Ceiling, Spent), completed => Completed,
      exhausted => Ceiling =/= undefined andalso Spent >= Ceiling,
      untracked => false}.

left(undefined, _Spent) -> undefined;
left(Ceiling, Spent) -> max(Ceiling - Spent, 0.0).

%% --- the report -------------------------------------------------------------

%% @doc The outcome in one sentence, with the numbers in it (`budget.py::BudgetOutcome.message').
%%
%% cuneiform/361's fifth criterion one layer down: a halt message that does not name the figure
%% it halted at tells an operator that something happened, not what.
-spec message(outcome()) -> binary().
message(#{budget_id := BudgetId, untracked := true}) ->
    unicode:characters_to_binary(
      ["budget ", apr_json:python_repr(BudgetId), " is not tracked: this router already tracks ",
       integer_to_list(?MAX_TRACKED), " budgets, so no paid rung may be dialed under it"]);
message(#{budget_id := BudgetId, ceiling := undefined} = Outcome) ->
    unicode:characters_to_binary(
      ["budget ", apr_json:python_repr(BudgetId), ": ", spent_phrase(Outcome),
       ", no ceiling declared"]);
message(#{budget_id := BudgetId, exhausted := true} = Outcome) ->
    #{ceiling := Ceiling, spent := Spent, completed := Completed} = Outcome,
    unicode:characters_to_binary(
      ["budget ", apr_json:python_repr(BudgetId), " exhausted: ", apr_cost:fmt_g(Spent), " of ",
       apr_cost:fmt_g(Ceiling), " budget units spent over ", integer_to_list(Completed),
       " completed dispatches ", [16#2014], " no further paid rung will be dialed under it"]);
message(#{budget_id := BudgetId} = Outcome) ->
    #{ceiling := Ceiling, spent := Spent, completed := Completed, remaining := Remaining} = Outcome,
    unicode:characters_to_binary(
      ["budget ", apr_json:python_repr(BudgetId), ": ", apr_cost:fmt_g(Spent), " of ",
       apr_cost:fmt_g(Ceiling), " budget units spent over ", integer_to_list(Completed),
       " completed dispatches, ", apr_cost:fmt_g(nn_float(Remaining)), " remaining"]).

spent_phrase(#{spent := Spent, completed := Completed}) ->
    [apr_cost:fmt_g(Spent), " budget units spent over ", integer_to_list(Completed),
     " completed dispatches"].

nn_float(undefined) -> 0.0;
nn_float(Value) -> Value.

%% @doc The reportable view — the `budget' block of the routing report, in `budget.py' key order.
-spec describe(outcome()) -> apr_json:object().
describe(Outcome) ->
    #{budget_id := BudgetId, ceiling := Ceiling, spent := Spent, remaining := Remaining,
      completed := Completed, exhausted := Exhausted, untracked := Untracked} = Outcome,
    {obj, [{<<"budget_id">>, BudgetId},
           {<<"outcome">>, case Exhausted of true -> <<"exhausted">>; false -> <<"within">> end},
           {<<"budget_units">>, nn(Ceiling)},
           {<<"spent_units">>, Spent},
           {<<"remaining_units">>, nn(Remaining)},
           {<<"completed">>, Completed},
           {<<"exhausted">>, Exhausted},
           {<<"untracked">>, Untracked},
           {<<"message">>, message(Outcome)}]}.

nn(undefined) -> null;
nn(Value) -> Value.
