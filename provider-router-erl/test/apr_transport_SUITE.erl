%%% @doc common_test: the canonical router **dials**, and dialing changed nothing above it.
%%%
%%% Every other suite hands the ladder an injected transport, which is the right instrument
%%% for asking what the walk does with an answer and the wrong one for asking whether the
%%% shipped router can put bytes on a socket — injecting a transport is exactly what replaces
%%% the thing under test. So the cases here inject nothing. They configure a rung at
%%% {@link apr_vendor}, an OpenAI-wire server on loopback, and let
%%% `apr_router:default_transport/0' find it.
%%%
%%% Three claims, and the second and third are the ones that make the first safe:
%%%
%%% 1. **A paid rung completes end to end.** The request goes out as a POST to the modality's
%%%    OpenAI route carrying the key the configuration named, the vendor's own body comes back
%%%    to the caller, its `usage' settles the actual cost, and the attempt is recorded
%%%    `dialed => true, ok => true' — a DIAL, not the undialed attempt the inert default left.
%%%    Over `apr_router:complete/2' and, in {@link the_generation_route_dials_the_vendor/1},
%%%    over the router's own HTTP surface with nothing injected anywhere: the production boot
%%%    path, dialing.
%%%
%%% 2. **Always-completes survives a live transport.** Refused connections, a hostile URL, a
%%%    vendor that never answers, a 401, a body that is not JSON, a body that is JSON but not
%%%    an object — each is one more attempt, and the walk still terminates at the free
%%%    placeholder. The transport never raises and never wins an argument with the ladder.
%%%
%%% 3. **The ceiling still refuses BEFORE the dial.** A rung over budget is not contacted, and
%%%    now that is checkable at the socket rather than through a recording fake: the vendor
%%%    received nothing. That is the property the whole gateway question turned on
%%%    (`docs/explanation/canonical-router-transport-decision.md' §3) and it has to be re-proven
%%%    against a transport that can genuinely spend money.
%%%
%%% The vendor is on loopback because a gate may not depend on anybody's uptime or bill
%%% anybody's account. {@link a_real_vendor_answers_when_one_is_configured/1} is the opt-in
%%% other half: with `AGORA_LIVE_VENDOR_TEST=1' and a real key it dials the actual vendor, and
%%% skips loudly otherwise, so "it dials" is a claim a maintainer can execute rather than read.
-module(apr_transport_SUITE).

-include_lib("common_test/include/ct.hrl").

-export([all/0, init_per_suite/1, end_per_suite/1, init_per_testcase/2, end_per_testcase/2]).
-export([a_paid_rung_is_dialed_end_to_end/1,
         a_native_wire_rung_is_dialed_through_the_translator/1,
         the_vendors_usage_settles_the_actual_cost/1,
         the_generation_route_dials_the_vendor/1,
         only_a_post_dials_the_vendor/1,
         a_vendor_that_refuses_the_key_is_a_dialed_attempt/1,
         a_vendor_nobody_is_listening_at_falls_through/1,
         a_vendor_that_never_answers_falls_through/1,
         an_answer_that_is_not_json_falls_through/1,
         an_answer_that_is_not_an_object_falls_through/1,
         a_hostile_base_url_is_an_error_not_a_raise/1,
         a_ceiling_refuses_the_rung_before_the_socket/1,
         a_keyless_node_dials_nothing/1,
         a_local_rung_without_an_address_is_never_dialed/1,
         a_real_vendor_answers_when_one_is_configured/1]).

-define(KEY_VAR, "AGORA_PROVIDER_OPENAI_API_KEY").
-define(URL_VAR, "AGORA_PROVIDER_OPENAI_BASE_URL").
-define(NATIVE_KEY_VAR, "AGORA_PROVIDER_ANTHROPIC_API_KEY").
-define(NATIVE_URL_VAR, "AGORA_PROVIDER_ANTHROPIC_BASE_URL").
-define(KEY, "sk-vendor-should-never-leak").

%% Cleared before and after every case: a variable left set configures a rung nobody asked
%% for, and here that rung would be dialed.
-define(VARS, [?KEY_VAR, ?URL_VAR, ?NATIVE_KEY_VAR, ?NATIVE_URL_VAR,
               "OPENAI_API_KEY", "OPENAI_BASE_URL", "ANTHROPIC_API_KEY", "AGORA_TEXT_LADDER",
               "AGORA_PREFER_LOCAL", "AGORA_HTTP_TIMEOUT_MS", "AGORA_HTTP_CONNECT_TIMEOUT_MS",
               "MLX_SERVE_BASE_URL", "OLLAMA_BASE_URL", "OLLAMA_HOST"]).

all() ->
    [a_paid_rung_is_dialed_end_to_end,
     a_native_wire_rung_is_dialed_through_the_translator,
     the_vendors_usage_settles_the_actual_cost,
     the_generation_route_dials_the_vendor,
     only_a_post_dials_the_vendor,
     a_vendor_that_refuses_the_key_is_a_dialed_attempt,
     a_vendor_nobody_is_listening_at_falls_through,
     a_vendor_that_never_answers_falls_through,
     an_answer_that_is_not_json_falls_through,
     an_answer_that_is_not_an_object_falls_through,
     a_hostile_base_url_is_an_error_not_a_raise,
     a_ceiling_refuses_the_rung_before_the_socket,
     a_keyless_node_dials_nothing,
     a_local_rung_without_an_address_is_never_dialed,
     a_real_vendor_answers_when_one_is_configured].

init_per_suite(Config) ->
    clear(),
    ok = application:set_env(agora_provider_router, port, 0),
    {ok, _Started} = application:ensure_all_started(agora_provider_router),
    {ok, _Inets} = application:ensure_all_started(inets),
    {ok, _VendorPort} = apr_vendor:start(),
    [{port, ranch:get_port(agora_provider_router_listener)} | Config].

end_per_suite(_Config) ->
    ok = apr_vendor:stop(),
    ok = application:stop(agora_provider_router),
    clear(),
    ok.

%% The vendor forwards what it received to the case process, so each case watches for itself.
init_per_testcase(_Case, Config) ->
    clear(),
    apr_vendor:answers(fun(_Request) -> apr_vendor:completion() end),
    ok = apr_vendor:watch(self()),
    Config.

end_per_testcase(_Case, _Config) ->
    clear(),
    ok.

clear() -> lists:foreach(fun os:unsetenv/1, ?VARS).

%% --- it dials ---------------------------------------------------------------

a_paid_rung_is_dialed_end_to_end(_Config) ->
    keyed_at_the_vendor(),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),

    %% The rung SERVED the request — not "was recognised", not "was reported".
    paid = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    true = maps:get(dialed, Attempt),
    true = maps:get(ok, Attempt),
    <<"openai">> = maps:get(provider, Attempt),

    %% The vendor's own body is what the caller gets back, relayed verbatim.
    <<"chatcmpl-vendor">> = apr_json:get(<<"id">>, apr_router:response(Completion)),

    %% ...and it got there as an OpenAI-shaped POST with the configured credential on it.
    [Request] = apr_vendor:taken(),
    <<"POST">> = maps:get(method, Request),
    <<"/v1/chat/completions">> = maps:get(path, Request),
    <<"Bearer ", ?KEY>> = header(<<"authorization">>, Request),
    <<"application/json">> = header(<<"content-type">>, Request),
    {ok, Sent} = apr_json:decode(maps:get(body, Request)),
    <<"gpt-4o-mini">> = apr_json:get(<<"model">>, Sent),
    ok.

a_native_wire_rung_is_dialed_through_the_translator(_Config) ->
    %% The other half of "it dials": a vendor that does not speak OpenAI's wire. The renderer
    %% ({@link apr_translate}) was already there and was the reason "the router reaches seven
    %% vendors" read as dispatch — it converts, and until now nothing sent what it converted.
    %% Here the converted request goes out over the same socket as any other: to the
    %% vendor-relative path the translator named, in the vendor's own shape, coming back as the
    %% OpenAI envelope the caller was promised.
    %%
    %% Skips without the Rust binary, exactly as `apr_translate_SUITE' does — a host with no
    %% cargo has no translator, and that is a supported deployment rather than a failure.
    case apr_translate:enabled() of
        false ->
            {skip, "no translation port program built (agora:60 / cargo absent)"};
        true ->
            true = os:putenv(?NATIVE_KEY_VAR, ?KEY),
            true = os:putenv(?NATIVE_URL_VAR, apr_vendor:base_url("/v1")),
            apr_vendor:answers(fun(_Request) -> anthropic_answer() end),
            Completion = apr_router:complete(
                           text, {obj, [{<<"messages">>,
                                         [{obj, [{<<"role">>, <<"user">>},
                                                 {<<"content">>, <<"how tall is the sky">>}]}]}]}),

            paid = apr_router:completion_tier(Completion),
            <<"anthropic">> = maps:get(provider, maps:get(backend, Completion)),
            true = maps:get(dialed, attempt(paid, Completion)),

            %% Anthropic's own route, not the OpenAI one — the path is part of the wire format.
            [Request] = apr_vendor:taken(),
            <<"/v1/messages">> = maps:get(path, Request),
            {ok, Sent} = apr_json:decode(maps:get(body, Request)),
            [<<"model">>, <<"max_tokens">>, <<"messages">>] = apr_json:keys(Sent),

            %% ...and the caller cannot tell from the envelope which vendor answered.
            Response = apr_router:response(Completion),
            <<"chat.completion">> = apr_json:get(<<"object">>, Response),
            [Choice] = apr_json:get(<<"choices">>, Response),
            <<"the sky is very tall">> =
                apr_json:get(<<"content">>, apr_json:get(<<"message">>, Choice)),
            ok
    end.

the_vendors_usage_settles_the_actual_cost(_Config) ->
    %% The answer is not merely relayed, it is *read*: the vendor's `usage' block settles the
    %% actual cost, which a dial that only appeared to happen could not produce.
    keyed_at_the_vendor(),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),
    paid = apr_router:completion_tier(Completion),
    true = apr_cost:units(maps:get(actual, Completion)) > 0.0,
    ok.

the_generation_route_dials_the_vendor(Config) ->
    %% The production boot path: the application's own listener, its own handler, its own
    %% `default_transport/0'. Nothing is injected anywhere in this case, which is what makes
    %% it the assertion that the SHIPPED router dials rather than the tested one.
    keyed_at_the_vendor(),
    {200, Headers, Body} = post(?config(port, Config), "/v1/chat/completions"),
    <<"paid">> = header_value(<<"x-agora-tier">>, Headers),
    <<"openai">> = header_value(<<"x-agora-provider">>, Headers),
    {ok, Decoded} = apr_json:decode(Body),
    <<"chatcmpl-vendor">> = apr_json:get(<<"id">>, Decoded),
    [_Request] = apr_vendor:taken(),
    %% The key it dialed with is on no surface the caller can read.
    nomatch = binary:match(Body, list_to_binary(?KEY)),
    ok.

only_a_post_dials_the_vendor(Config) ->
    %% A browser sends each of these for any page that asks, with no way to tell whose.
    keyed_at_the_vendor(),
    Base = "http://127.0.0.1:" ++ integer_to_list(?config(port, Config)),
    lists:foreach(
      fun({Method, Path}) ->
              {ok, {{_, 405, _}, _, _}} = httpc:request(Method, {Base ++ Path, []}, [], [])
      end,
      [{Method, Path} || Method <- [get, head, options],
                         Path <- ["/v1/chat/completions", "/v1/images/generations",
                                  "/v1/audio/speech"]]),
    [] = apr_vendor:taken(),
    ok.

%% --- and none of the ways it can fail costs the request ---------------------

a_vendor_that_refuses_the_key_is_a_dialed_attempt(_Config) ->
    keyed_at_the_vendor(),
    apr_vendor:answers(fun(_Request) -> {401, #{}, <<"{\"error\":\"bad key\"}">>} end),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),

    placeholder = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    %% Contacted — so a budget audit must count it as possibly-billed — and refused.
    true = maps:get(dialed, Attempt),
    false = maps:get(ok, Attempt),
    Reason = maps:get(reason, Attempt),
    {_, _} = binary:match(Reason, <<"401">>),
    %% The reason names the status and the address; it carries neither the key nor the
    %% vendor's own error body back to the caller.
    nomatch = binary:match(Reason, list_to_binary(?KEY)),
    nomatch = binary:match(Reason, <<"bad key">>),
    [_Request] = apr_vendor:taken(),
    ok.

a_vendor_nobody_is_listening_at_falls_through(_Config) ->
    %% A refused connection on loopback: no DNS, no packet off the box, and no request.
    keyed_at(base_url(apr_vendor:closed_port())),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),
    placeholder = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    false = maps:get(ok, Attempt),
    true = is_binary(maps:get(reason, Attempt)),
    [] = apr_vendor:taken(),
    ok.

a_vendor_that_never_answers_falls_through(_Config) ->
    %% The deadline is the transport's own (`AGORA_HTTP_TIMEOUT_MS'), shortened so the case
    %% takes 300ms rather than 25s — which also asserts the knob is read.
    keyed_at_the_vendor(),
    true = os:putenv("AGORA_HTTP_TIMEOUT_MS", "300"),
    {300, _Connect} = apr_transport:timeouts(),
    apr_vendor:answers(fun(_Request) ->
                               timer:sleep(3000),
                               apr_vendor:completion()
                       end),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),
    placeholder = apr_router:completion_tier(Completion),
    false = maps:get(ok, attempt(paid, Completion)),
    ok.

an_answer_that_is_not_json_falls_through(_Config) ->
    keyed_at_the_vendor(),
    apr_vendor:answers(fun(_Request) ->
                               {200, #{<<"content-type">> => <<"text/html">>},
                                <<"<html>we are having a moment</html>">>}
                       end),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),
    placeholder = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    true = maps:get(dialed, Attempt),
    <<"the provider's answer was not JSON">> = maps:get(reason, Attempt),
    ok.

an_answer_that_is_not_an_object_falls_through(_Config) ->
    %% JSON, but not a completion. The transport hands the decoded term straight on, so the
    %% guard that names it is `apr_rung_worker:malformed/1' — the one that was already there.
    keyed_at_the_vendor(),
    apr_vendor:answers(fun(_Request) ->
                               {200, #{<<"content-type">> => <<"application/json">>},
                                <<"[1,2,3]">>}
                       end),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),
    placeholder = apr_router:completion_tier(Completion),
    <<"malformed response: expected a JSON object, got array">> =
        maps:get(reason, attempt(paid, Completion)),
    ok.

a_hostile_base_url_is_an_error_not_a_raise(_Config) ->
    %% The transport is called directly, because what is under test is that it answers rather
    %% than raises: a URL no client will parse is still just a rung that did not answer.
    keyed_at("not even a url"),
    Backend = apr_router:resolve(text, apr_config:from_env()),
    paid = maps:get(tier, Backend),
    {error, Reason} = apr_transport:dial(Backend, {obj, []}),
    true = is_binary(Reason),
    %% ...and the ladder agrees, from the top.
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []}]}),
    placeholder = apr_router:completion_tier(Completion),
    ok.

%% --- what stayed above the transport ----------------------------------------

a_ceiling_refuses_the_rung_before_the_socket(_Config) ->
    %% The pre-dial refusal, re-proven against a transport that could really spend: with a
    %% ceiling of 0 the keyed paid rung is refused `dialed => false' and the VENDOR RECEIVED
    %% NOTHING. Read at the socket, not off a recording fake — which is the only version of
    %% this assertion that a live transport cannot quietly invalidate.
    keyed_at_the_vendor(),
    Completion = apr_router:complete(text, {obj, [{<<"messages">>, []},
                                                  {<<"max_tokens">>, 1000},
                                                  {<<"budget_units">>, 0}]}),
    placeholder = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    false = maps:get(dialed, Attempt),
    [] = apr_vendor:taken(),

    %% The control: the same configuration without the ceiling does dial, so "nothing was
    %% received" is about the ceiling and not about the vendor being unreachable.
    Served = apr_router:complete(text, {obj, [{<<"messages">>, []}, {<<"max_tokens">>, 1000}]}),
    paid = apr_router:completion_tier(Served),
    [_Request] = apr_vendor:taken(),
    ok.

a_keyless_node_dials_nothing(_Config) ->
    %% ZERO-SPEND with the live transport shipped: an address is configured but no key, so no
    %% rung resolves and every modality completes at the placeholder having contacted nobody.
    true = os:putenv(?URL_VAR, apr_vendor:base_url("/v1")),
    lists:foreach(
      fun(Modality) ->
              Completion = apr_router:complete(Modality, {obj, [{<<"prompt">>, <<"hi">>}]}),
              placeholder = apr_router:completion_tier(Completion),
              true = apr_cost:units(maps:get(actual, Completion)) == 0.0
      end, apr_ladder:modalities()),
    [] = apr_vendor:taken(),
    ok.

a_local_rung_without_an_address_is_never_dialed(_Config) ->
    %% The local tiers' rule, held at the transport boundary — the one place a client could
    %% otherwise fill in a well-known default (`docs/reference/local-backend-posture.md').
    Backend = #{tier => local, provider => apr_backends:local_provider(), modality => text,
                model => <<"llama3.2">>, base_url => undefined, api_key => undefined,
                wire => openai, path => undefined},
    {error, Reason} = apr_transport:dial(Backend, {obj, []}),
    {_, _} = binary:match(Reason, <<"no configured base URL">>),
    [] = apr_vendor:taken(),
    ok.

%% --- the opt-in half: an actual vendor --------------------------------------

a_real_vendor_answers_when_one_is_configured(_Config) ->
    %% A gate may not bill anybody's account or depend on anybody's uptime, so this is the one
    %% case that is opt-in: `AGORA_LIVE_VENDOR_TEST=1' plus a real `OPENAI_API_KEY' dials
    %% api.openai.com for real. Skipping is the honest default, and it says so out loud rather
    %% than passing vacuously — "the canonical router dials a vendor" is then a claim anybody
    %% can execute instead of one they have to take on trust.
    case {os:getenv("AGORA_LIVE_VENDOR_TEST"), os:getenv("OPENAI_API_KEY")} of
        {"1", Key} when is_list(Key), Key =/= "" ->
            true = os:putenv(?KEY_VAR, Key),
            Completion = apr_router:complete(
                           text, {obj, [{<<"messages">>,
                                         [{obj, [{<<"role">>, <<"user">>},
                                                 {<<"content">>, <<"say ok">>}]}]},
                                        {<<"max_tokens">>, 1}]}),
            paid = apr_router:completion_tier(Completion),
            true = maps:get(dialed, attempt(paid, Completion)),
            true = apr_cost:units(maps:get(actual, Completion)) > 0.0,
            ok;
        _NotConfigured ->
            {skip, "set AGORA_LIVE_VENDOR_TEST=1 and OPENAI_API_KEY to dial a real vendor"}
    end.

%% --- helpers ----------------------------------------------------------------

keyed_at_the_vendor() -> keyed_at(apr_vendor:base_url("/v1")).

keyed_at(BaseUrl) ->
    true = os:putenv(?KEY_VAR, ?KEY),
    true = os:putenv(?URL_VAR, BaseUrl),
    ok.

base_url(Port) -> "http://127.0.0.1:" ++ integer_to_list(Port) ++ "/v1".

%% What Anthropic answers `/v1/messages' with, in Anthropic's own shape.
anthropic_answer() ->
    Body = apr_json:encode(
             {obj, [{<<"id">>, <<"msg_01ABC">>},
                    {<<"type">>, <<"message">>},
                    {<<"role">>, <<"assistant">>},
                    {<<"content">>, [{obj, [{<<"type">>, <<"text">>},
                                            {<<"text">>, <<"the sky is very tall">>}]}]},
                    {<<"stop_reason">>, <<"end_turn">>},
                    {<<"usage">>, {obj, [{<<"input_tokens">>, 1}, {<<"output_tokens">>, 2}]}}]}),
    {200, #{<<"content-type">> => <<"application/json">>}, Body}.

attempt(Tier, #{attempts := Attempts}) ->
    [Attempt] = [A || A <- Attempts, maps:get(tier, A) =:= Tier],
    Attempt.

header(Name, #{headers := Headers}) -> maps:get(Name, Headers, undefined).

header_value(Name, Headers) ->
    case lists:keyfind(Name, 1, Headers) of
        {_Name, Value} -> Value;
        false -> undefined
    end.

post(Port, Path) ->
    URL = "http://127.0.0.1:" ++ integer_to_list(Port) ++ Path,
    {ok, {{_Vsn, Status, _Reason}, Headers, Body}} =
        httpc:request(post, {URL, [], "application/json", <<"{\"messages\":[]}">>}, [],
                      [{body_format, binary}]),
    {Status, [{list_to_binary(N), list_to_binary(V)} || {N, V} <- Headers], Body}.
