%%% @doc common_test: the spend ledger — one ceiling, enforced across calls and providers.
%%%
%%% {@link apr_budget_SUITE} holds the per-request gate: a ceiling forces the ladder down on
%%% *this* request. This is the other half, ported from `tests/test_ledger.py': the same
%%% ceiling declared against a `budget_id' bounds the running total, so the third call cannot
%%% spend what the first two already did.
%%%
%%% The load-bearing assertion is the same one next door and for the same reason: what the
%%% recording transport was handed. "No further paid call is made" means NOT CONTACTED, not
%%% "did not win" — spend happens at the connection.
-module(apr_ledger_SUITE).

-include_lib("common_test/include/ct.hrl").

-export([all/0, init_per_suite/1, end_per_suite/1, init_per_testcase/2, end_per_testcase/2]).
-export([a_caller_driven_past_its_ceiling_makes_no_further_paid_call/1,
         the_same_ceiling_without_an_id_never_runs_out/1,
         spend_on_one_provider_bounds_a_call_to_another/1,
         a_second_budget_is_a_second_ceiling/1,
         a_ceiling_cannot_be_widened_by_declaring_a_bigger_one/1,
         the_report_names_what_was_spent_and_what_completed/1,
         the_refusal_names_the_budget_rather_than_a_bare_zero/1,
         a_request_with_no_budget_id_reports_no_budget_block/1,
         the_tightest_declared_ceiling_binds/1,
         an_untracked_budget_may_not_spend/1,
         a_dialed_rung_that_did_not_answer_is_charged_but_not_counted/1,
         the_header_carries_the_budget_and_the_ceiling_accumulates/1,
         an_unreadable_budget_id_is_refused_rather_than_ignored/1,
         the_card_declares_that_this_router_accumulates/1]).

-define(OPENAI_KEY_VAR, "AGORA_PROVIDER_OPENAI_API_KEY").
-define(OPENAI_URL_VAR, "AGORA_PROVIDER_OPENAI_BASE_URL").
-define(GROQ_KEY_VAR, "AGORA_PROVIDER_GROQ_API_KEY").
-define(GROQ_PRICE_VAR, "AGORA_PRICE_TEXT_GROQ").

%% A thousand tokens of text, dear enough on the paid tier for a ceiling to bite.
-define(PROMPT, {obj, [{<<"messages">>, []}, {<<"max_tokens">>, 1000}]}).
-define(IMAGE, {obj, [{<<"prompt">>, <<"a commons">>}, {<<"n">>, 1}]}).

all() ->
    [a_caller_driven_past_its_ceiling_makes_no_further_paid_call,
     the_same_ceiling_without_an_id_never_runs_out,
     spend_on_one_provider_bounds_a_call_to_another,
     a_second_budget_is_a_second_ceiling,
     a_ceiling_cannot_be_widened_by_declaring_a_bigger_one,
     the_report_names_what_was_spent_and_what_completed,
     the_refusal_names_the_budget_rather_than_a_bare_zero,
     a_request_with_no_budget_id_reports_no_budget_block,
     the_tightest_declared_ceiling_binds,
     an_untracked_budget_may_not_spend,
     a_dialed_rung_that_did_not_answer_is_charged_but_not_counted,
     the_header_carries_the_budget_and_the_ceiling_accumulates,
     an_unreadable_budget_id_is_refused_rather_than_ignored,
     the_card_declares_that_this_router_accumulates].

init_per_suite(Config) ->
    lists:foreach(fun os:unsetenv/1,
                  ["OPENAI_API_KEY", "OPENAI_BASE_URL", "AGORA_TEXT_LADDER",
                   "AGORA_PREFER_LOCAL", "AGORA_PUBLIC_BASE_URL"]),
    ok = application:set_env(agora_provider_router, port, 0),
    {ok, _Started} = application:ensure_all_started(agora_provider_router),
    {ok, _Inets} = application:ensure_all_started(inets),
    [{port, ranch:get_port(agora_provider_router_listener)},
     {vendor_url, unreachable_vendor()} | Config].

end_per_suite(_Config) ->
    ok = application:stop(agora_provider_router),
    ok.

%% Two keyed paid vendors, groq priced well under openai so a budget can be walked across
%% both: under a ceiling the cheaper of two usable vendors is preferred (KCB §3), and image
%% has no groq, so it lands on openai. The address is a loopback port nothing is listening at,
%% for the HTTP cases that take the shipped live transport.
init_per_testcase(_Case, Config) ->
    true = os:putenv(?OPENAI_KEY_VAR, "sk-test"),
    true = os:putenv(?OPENAI_URL_VAR, ?config(vendor_url, Config)),
    true = os:putenv(?GROQ_KEY_VAR, "gk-test"),
    true = os:putenv(?GROQ_PRICE_VAR, "0.0001"),
    ok = apr_budget:reset(),
    Config.

end_per_testcase(_Case, _Config) ->
    lists:foreach(fun os:unsetenv/1,
                  [?OPENAI_KEY_VAR, ?OPENAI_URL_VAR, ?GROQ_KEY_VAR, ?GROQ_PRICE_VAR]),
    ok = apr_budget:reset(),
    ok.

unreachable_vendor() ->
    {ok, Socket} = gen_tcp:listen(0, [{ip, {127, 0, 0, 1}}]),
    {ok, Port} = inet:port(Socket),
    ok = gen_tcp:close(Socket),
    "http://127.0.0.1:" ++ integer_to_list(Port) ++ "/v1".

%% --- the ceiling across calls -----------------------------------------------

a_caller_driven_past_its_ceiling_makes_no_further_paid_call(_Config) ->
    Ceiling = text_units() * 2.5,
    {Completions, Dialed} = dispatches(5, text, ?PROMPT, <<"run-1">>, Ceiling),
    %% The third dispatch does not reach a paid vendor at all.
    [<<"groq">>, <<"groq">>] = [maps:get(provider, B) || B <- Dialed],
    [paid, paid, placeholder, placeholder, placeholder] =
        [apr_router:completion_tier(C) || C <- Completions],
    ok.

the_same_ceiling_without_an_id_never_runs_out(_Config) ->
    %% The counterfactual: drop the id and the ceiling is granted afresh every call.
    Ceiling = text_units() * 2.5,
    Payload = apr_json:put(<<"budget_units">>, Ceiling, ?PROMPT),
    {_Completions, Dialed} = repeat(5, fun() -> complete_recording(text, Payload, #{}) end),
    [<<"groq">>, <<"groq">>, <<"groq">>, <<"groq">>, <<"groq">>] =
        [maps:get(provider, B) || B <- Dialed],
    ok.

spend_on_one_provider_bounds_a_call_to_another(_Config) ->
    %% "Across providers" is the point: the router is the only thing that sees both.
    Ceiling = text_units() + image_units() * 1.5,
    {Text, TextDialed} = dispatch(text, ?PROMPT, <<"run-1">>, Ceiling),
    {FirstImage, FirstDialed} = dispatch(image, ?IMAGE, <<"run-1">>, Ceiling),
    {SecondImage, SecondDialed} = dispatch(image, ?IMAGE, <<"run-1">>, Ceiling),
    paid = apr_router:completion_tier(Text),
    paid = apr_router:completion_tier(FirstImage),
    [<<"groq">>] = [maps:get(provider, B) || B <- TextDialed],
    [<<"openai">>] = [maps:get(provider, B) || B <- FirstDialed],
    %% The text call is why: without it the second image would still have fitted.
    placeholder = apr_router:completion_tier(SecondImage),
    [] = SecondDialed,
    #{spent := Spent} = maps:get(budget, SecondImage),
    true = close_to(Spent, text_units() + image_units()),
    ok.

a_second_budget_is_a_second_ceiling(_Config) ->
    Ceiling = text_units() * 1.5,
    {_First, _} = dispatch(text, ?PROMPT, <<"run-a">>, Ceiling),
    {_Second, _} = dispatch(text, ?PROMPT, <<"run-a">>, Ceiling),
    {Fresh, Dialed} = dispatch(text, ?PROMPT, <<"run-b">>, Ceiling),
    paid = apr_router:completion_tier(Fresh),
    [<<"groq">>] = [maps:get(provider, B) || B <- Dialed],
    ok.

a_ceiling_cannot_be_widened_by_declaring_a_bigger_one(_Config) ->
    %% KFT §7's rule: an already-declared ceiling is not raised by the next request.
    {_First, _} = dispatch(text, ?PROMPT, <<"run-1">>, text_units() * 1.5),
    {Widened, Dialed} = dispatch(text, ?PROMPT, <<"run-1">>, text_units() * 100),
    placeholder = apr_router:completion_tier(Widened),
    [] = Dialed,
    ok.

%% --- exhaustion is an outcome -----------------------------------------------

the_report_names_what_was_spent_and_what_completed(_Config) ->
    Ceiling = text_units(),
    {_First, _} = dispatch(text, ?PROMPT, <<"run-1">>, Ceiling),
    {Spent, _} = dispatch(text, ?PROMPT, <<"run-1">>, Ceiling),
    %% It COMPLETED — on the free tier — rather than failing.
    placeholder = apr_router:completion_tier(Spent),
    Report = apr_json:get(<<"budget">>, apr_router:routing(Spent)),
    <<"exhausted">> = apr_json:get(<<"outcome">>, Report),
    true = apr_json:get(<<"exhausted">>, Report),
    <<"run-1">> = apr_json:get(<<"budget_id">>, Report),
    2 = apr_json:get(<<"completed">>, Report),
    true = close_to(apr_json:get(<<"spent_units">>, Report), Ceiling),
    true = close_to(apr_json:get(<<"remaining_units">>, Report), 0.0),
    %% cuneiform/361's fifth criterion: the figure is IN the sentence.
    Message = apr_json:get(<<"message">>, Report),
    Spelled = list_to_binary(apr_cost:fmt_g(Ceiling)),
    {_, _} = binary:match(Message, Spelled),
    {_, _} = binary:match(Message, <<"2 completed dispatches">>),
    ok.

the_refusal_names_the_budget_rather_than_a_bare_zero(_Config) ->
    {_First, _} = dispatch(text, ?PROMPT, <<"run-1">>, text_units()),
    {Exhausted, _} = dispatch(text, ?PROMPT, <<"run-1">>, text_units()),
    [Refused] = [A || A <- maps:get(attempts, Exhausted),
                      maps:get(dialed, A) =:= false, maps:is_key(projected, A)],
    Reason = maps:get(reason, Refused),
    {_, _} = binary:match(Reason, <<"budget 'run-1'">>),
    {_, _} = binary:match(Reason, <<"remaining">>),
    ok.

a_request_with_no_budget_id_reports_no_budget_block(_Config) ->
    %% The unbudgeted surface is exactly what it was before the ledger existed.
    {Completion, _} = complete_recording(text, ?PROMPT, #{}),
    false = maps:is_key(budget, Completion),
    false = apr_json:is_key(<<"budget">>, apr_router:routing(Completion)),
    ok.

%% --- the ledger itself ------------------------------------------------------

the_tightest_declared_ceiling_binds(_Config) ->
    100.0 = apr_budget:declare(<<"b">>, 100.0),
    100.0 = apr_budget:declare(<<"b">>, 500.0),
    10.0 = apr_budget:declare(<<"b">>, 10.0),
    %% A reservation is visible to a concurrent dispatch — the window it closes is
    %% read-spend, dial, write-spend.
    8.0 = apr_budget:reserve(<<"b">>, 8.0),
    true = close_to(apr_budget:remaining(<<"b">>), 2.0),
    ok = apr_budget:release(<<"b">>, 8.0),
    true = close_to(apr_budget:remaining(<<"b">>), 10.0),
    %% Settling replaces the reservation with the actual cost and counts the dispatch.
    ok = apr_budget:settle(<<"b">>, apr_budget:reserve(<<"b">>, 8.0), 4.0),
    #{spent := 4.0, completed := 1, exhausted := false} = apr_budget:outcome(<<"b">>),
    %% Forgetting starts it over.
    ok = apr_budget:forget(<<"b">>),
    #{untracked := true} = apr_budget:outcome(<<"b">>),
    ok.

an_untracked_budget_may_not_spend(_Config) ->
    %% Fail-closed at capacity — asserted through the one budget the ledger cannot keep.
    Outcome = apr_budget:outcome(<<"never-declared">>),
    #{untracked := true, exhausted := true, remaining := +0.0} = Outcome,
    +0.0 = apr_budget:remaining(<<"never-declared">>),
    false = apr_budget:tracked(<<"never-declared">>),
    {_, _} = binary:match(apr_budget:message(Outcome), <<"not tracked">>),
    ok.

a_dialed_rung_that_did_not_answer_is_charged_but_not_counted(_Config) ->
    %% It was contacted, so it may well have billed — and it did not complete.
    100.0 = apr_budget:declare(<<"b">>, 100.0),
    ok = apr_budget:charge(<<"b">>, apr_budget:reserve(<<"b">>, 30.0), 30.0),
    #{spent := 30.0, completed := 0} = apr_budget:outcome(<<"b">>),
    ok.

%% --- the HTTP surface -------------------------------------------------------

the_header_carries_the_budget_and_the_ceiling_accumulates(Config) ->
    %% Over HTTP the shipped transport is a real dial and the vendor's address refuses the
    %% connection — so each paid rung is CONTACTED and charged its projection, which is the
    %% fail-safe rule ("it may well have billed") accumulating across calls.
    %%
    %% Only openai is keyed here, and only openai has an address pointed at the dead loopback
    %% port: the second vendor's default base URL is a real one, and a suite that dialed it
    %% would be neither reproducible nor free.
    os:unsetenv(?GROQ_KEY_VAR),
    %% Room for exactly two paid dials, so the first is within and the second spends the
    %% budget to the unit.
    Ceiling = openai_text_units() * 2,
    Headers = [{"X-Agora-Budget-Id", "run-http"},
               {"X-Agora-Budget-Units", apr_cost:fmt_g(Ceiling)}],
    First = budget_block(post(Config, "/v1/chat/completions", body(?PROMPT), Headers)),
    <<"run-http">> = apr_json:get(<<"budget_id">>, First),
    <<"within">> = apr_json:get(<<"outcome">>, First),
    Second = budget_block(post(Config, "/v1/chat/completions", body(?PROMPT), Headers)),
    <<"exhausted">> = apr_json:get(<<"outcome">>, Second),
    %% ...and the exhausted dispatch is a 200 carrying an answer, never an error.
    {200, Body} = post(Config, "/v1/chat/completions", body(?PROMPT), Headers),
    {ok, Decoded} = apr_json:decode(Body),
    true = apr_json:is_key(<<"id">>, Decoded),
    false = apr_json:is_key(<<"error">>, Decoded),
    ok.

an_unreadable_budget_id_is_refused_rather_than_ignored(Config) ->
    %% Ignoring it would silently start a fresh ceiling on a typo.
    {422, _} = post(Config, "/v1/chat/completions", <<"{\"messages\":[],\"budget_id\":17}">>, []),
    {422, _} = post(Config, "/v1/chat/completions", <<"{\"messages\":[]}">>,
                    [{"X-Agora-Budget-Id", lists:duplicate(129, $x)}]),
    ok.

the_card_declares_that_this_router_accumulates(Config) ->
    {200, Body} = get(Config, binary_to_list(apr_manifest:manifest_path())),
    {ok, Card} = apr_json:decode(Body),
    [Extension] = apr_json:get(<<"extensions">>, apr_json:get(<<"capabilities">>, Card)),
    Manifest = apr_json:get(<<"params">>, Extension),
    Declared = apr_json:get(<<"budget_units">>, apr_json:get(<<"auth">>, Manifest)),
    true = apr_json:get(<<"accumulates">>, Declared),
    <<"X-Agora-Budget-Id">> = apr_json:get(<<"id_header">>, Declared),
    <<"budget_id">> = apr_json:get(<<"id_request_key">>, Declared),
    ok.

%% --- helpers ----------------------------------------------------------------

text_units() ->
    apr_cost:units(apr_cost:project(text, <<"groq">>, ?PROMPT, ladder_env())).

openai_text_units() ->
    apr_cost:units(apr_cost:project(text, <<"openai">>, ?PROMPT, ladder_env())).

image_units() ->
    apr_cost:units(apr_cost:project(image, <<"openai">>, ?IMAGE, ladder_env())).

ladder_env() -> apr_config:ladder_env(apr_config:from_env()).

%% One dispatch under `BudgetId', with the ceiling and the id in the body.
dispatch(Modality, Payload0, BudgetId, Ceiling) ->
    Payload = apr_json:put(<<"budget_units">>, Ceiling,
                           apr_json:put(<<"budget_id">>, BudgetId, Payload0)),
    complete_recording(Modality, Payload, #{}).

dispatches(Count, Modality, Payload, BudgetId, Ceiling) ->
    repeat(Count, fun() -> dispatch(Modality, Payload, BudgetId, Ceiling) end).

repeat(Count, Fun) ->
    lists:foldl(
      fun(_N, {Completions, Dialed}) ->
              {Completion, Calls} = Fun(),
              {Completions ++ [Completion], Dialed ++ Calls}
      end,
      {[], []}, lists:seq(1, Count)).

complete_recording(Modality, Payload, Options) ->
    Self = self(),
    Transport = fun(Backend, _Dialed) ->
                        Self ! {dialed, Backend},
                        {ok, {obj, [{<<"id">>, <<"upstream">>}]}}
                end,
    Completion = apr_router:complete(Modality, Payload, Options#{transport => Transport}),
    {Completion, drain([])}.

drain(Acc) ->
    receive
        {dialed, Backend} -> drain([Backend | Acc])
    after 50 ->
        lists:reverse(Acc)
    end.

%% Budget units are floats through several roundings; compare the way a report reads.
close_to(A, B) -> abs(A - B) < 0.000001.

body(Payload) -> apr_json:encode(Payload).

budget_block({200, Body}) ->
    {ok, Decoded} = apr_json:decode(Body),
    apr_json:get(<<"budget">>, apr_json:get(<<"agora">>, Decoded)).

get(Config, Path) ->
    request({url(Config, Path), []}, get).

post(Config, Path, Body, Headers) ->
    request({url(Config, Path), Headers, "application/json", Body}, post).

request(Request, Method) ->
    {ok, {{_Version, Status, _Reason}, _Headers, Body}} =
        httpc:request(Method, Request, [], [{body_format, binary}]),
    {Status, Body}.

url(Config, Path) ->
    "http://127.0.0.1:" ++ integer_to_list(?config(port, Config)) ++ Path.
