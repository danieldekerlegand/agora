%%% @doc eunit: the declared divergences are true of this router, and stay declared.
%%%
%%% `apr_conformance_SUITE' pins the mirrored surface byte for byte, which is the right gate
%%% for every answer both routers produce. It is no gate at all for an answer only one of them
%%% produces: the Python router streams `/v1/chat/completions' (agora:86), this one does not,
%%% and a corpus cannot pin bytes nobody emits. Silence there would be precisely the failure
%%% the pinning exists to prevent — the same path, two behaviours, nothing saying so.
%%%
%%% So the gap is declared in {@link apr_routes:divergences/0} and checked here, both halves:
%%% the declaration names a path this router actually serves, and the behaviour it describes is
%%% the behaviour the code has. Deleting the entry while the difference stands fails the first
%%% test; changing the behaviour without rewriting the entry fails the rest.
-module(apr_divergence_tests).
-include_lib("eunit/include/eunit.hrl").

-define(STREAM, <<"/v1/chat/completions">>).

%% --- the declaration --------------------------------------------------------

every_declared_divergence_names_a_contract_path_test() ->
    Contract = apr_routes:contract_paths(),
    lists:foreach(
      fun(#{path := Path}) -> ?assert(lists:member(Path, Contract)) end,
      apr_routes:divergences()).

every_declared_divergence_says_what_ends_it_test() ->
    %% A gap with no stated close is a gap nobody is accountable for. Same rule as a held
    %% koine pin: the entry carries what it is waiting on.
    lists:foreach(
      fun(#{trigger := Trigger, python := Python, erlang := Erlang, ends := Ends}) ->
              lists:foreach(fun(Text) -> ?assert(byte_size(Text) > 0) end,
                            [Trigger, Python, Erlang, Ends])
      end,
      apr_routes:divergences()).

the_streaming_divergence_is_still_declared_test() ->
    %% The one entry agora:86 US-2 wrote down. It goes when SSE lands here, not before — and
    %% this assertion is what stops it being deleted instead of closed.
    [Entry] = [D || #{path := Path} = D <- apr_routes:divergences(), Path =:= ?STREAM],
    ?assertEqual(<<"a request body carrying \"stream\": true">>, maps:get(trigger, Entry)).

%% --- the behaviour it declares ----------------------------------------------

the_stream_opt_in_is_taken_off_the_body_test() ->
    %% Stripped rather than forwarded: an upstream honouring it would answer SSE, which the
    %% ladder reads as no answer, and the request would land on the placeholder with nothing
    %% in the report to say why.
    Body = {obj, [{<<"model">>, <<"m">>}, {<<"stream">>, true}]},
    ?assertEqual({{obj, [{<<"model">>, <<"m">>}]}, true}, apr_router:take_stream(Body)).

only_the_literal_true_opts_in_test() ->
    %% `streaming.py::wants_stream' is literal-true only, and this must be too: `"stream":
    %% false' is a key a stock OpenAI client sets and an upstream understands, so it stays on
    %% the body — which is also what keeps the placeholder's digest where it was for every
    %% request that never asked for a stream.
    lists:foreach(
      fun(Value) ->
              Body = {obj, [{<<"stream">>, Value}]},
              ?assertEqual({Body, false}, apr_router:take_stream(Body))
      end,
      [false, null, <<"true">>, 1]),
    Plain = {obj, [{<<"model">>, <<"m">>}]},
    ?assertEqual({Plain, false}, apr_router:take_stream(Plain)).

the_report_says_the_opt_in_went_unserved_test() ->
    %% The divergence is visible in the answer itself, not only in this module: a caller who
    %% asked for a stream and is holding a whole body can read why off the routing report.
    Completion = completion(#{stream_requested => true}),
    Stream = apr_json:get(<<"stream">>, apr_router:routing(Completion)),
    ?assertEqual(true, apr_json:get(<<"requested">>, Stream)),
    ?assertEqual(<<"unsupported">>, apr_json:get(<<"mode">>, Stream)),
    ?assertEqual(0, apr_json:get(<<"chunks">>, Stream)),
    ?assertMatch({_, _}, binary:match(apr_json:get(<<"reason">>, Stream), <<"divergences">>)).

a_request_that_did_not_ask_for_a_stream_has_no_stream_block_test() ->
    %% Which is every request the corpus replays, so the pinned bytes are untouched.
    ?assertEqual(undefined,
                 apr_json:get(<<"stream">>, apr_router:routing(completion(#{})))).

%% --- helpers ----------------------------------------------------------------

%% A completion shaped as the walk leaves one, with no ladder and no network involved: the
%% routing report is a pure function of it.
completion(Extra) ->
    Backend = #{tier => placeholder, provider => <<"agora-placeholder">>, modality => text,
                model => <<"placeholder-text">>, base_url => undefined, api_key => undefined,
                wire => openai, path => undefined},
    Zero = apr_cost:project(text, <<"agora-placeholder">>, {obj, []}, #{}),
    maps:merge(#{modality => text, backend => Backend, response => {obj, []}, attempts => [],
                 projected => Zero, actual => Zero, budget_units => undefined},
               Extra).
