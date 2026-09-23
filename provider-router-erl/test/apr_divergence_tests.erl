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
-define(DOCTOR, <<"/doctor">>).
-define(STREAMING_KEY, <<"streaming">>).
-define(ACCEPT_KEY, <<"accept_tiers">>).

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

the_tier_set_divergence_is_still_declared_test() ->
    %% The two entries agora:87 US-2 wrote down — the card and `/doctor', both declaring that
    %% this build reads no `accept_tiers'. They go when the operand lands here, not before.
    Entries = [D || #{substitute := #{key := ?ACCEPT_KEY}} = D <- apr_routes:divergences()],
    ?assertEqual(2, length(Entries)),
    lists:foreach(
      fun(#{ends := Ends}) -> ?assertMatch({_, _}, binary:match(Ends, <<"agora:87">>)) end,
      [hd(Entries)]).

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

%% --- the declaration of the declaration --------------------------------------
%%
%% agora:86 US-3 put the stream on two surfaces a peer reads before dialing — the card and
%% `/doctor'. The corpus reaches both, so unlike the stream itself these *can* be pinned, and
%% the entries above carry a `substitute' saying which member diverges and what this router
%% answers there. These tests hold that half: the declared bytes are the bytes, and the
%% rewriting itself does what the replay trusts it to do.

both_declaration_surfaces_are_declared_test() ->
    %% Two operands this build does not read (SSE, `accept_tiers'), each declared on both
    %% surfaces a peer reads before dialing — so four entries over two paths.
    Declared = [Path || #{path := Path, substitute := _} <- apr_routes:divergences()],
    ?assertEqual(lists:sort([apr_manifest:manifest_path(), apr_manifest:manifest_path(),
                             ?DOCTOR, ?DOCTOR]),
                 lists:sort(Declared)).

every_substituted_member_is_declared_for_both_surfaces_test() ->
    %% A member declared on the card and not on `/doctor' would leave the other body
    %% mirroring an optimistic Python value with nothing saying so.
    ?assertEqual([?STREAMING_KEY, ?ACCEPT_KEY], substituted_keys(apr_manifest:manifest_path())),
    ?assertEqual([?STREAMING_KEY, ?ACCEPT_KEY], substituted_keys(?DOCTOR)).

the_declared_bytes_are_the_bytes_the_card_serves_test() ->
    %% A declaration quoting bytes nobody emits would rewrite the Python body into an answer
    %% this router never gives, and the replay would then be green for the wrong reason.
    Card = apr_json:encode(apr_manifest:agent_card(apr_config:from_env())),
    lists:foreach(fun(#{value := Value}) -> ?assertMatch({_, _}, binary:match(Card, Value)) end,
                  apr_routes:substitutions(apr_manifest:manifest_path())).

the_declared_bytes_are_the_bytes_doctor_serves_test() ->
    Doctor = apr_json:encode(apr_router:doctor(apr_config:from_env())),
    lists:foreach(fun(#{value := Value}) -> ?assertMatch({_, _}, binary:match(Doctor, Value)) end,
                  apr_routes:substitutions(?DOCTOR)).

only_generate_text_carries_the_declaration_test() ->
    %% `manifest.py' declares it on the one capability that serves it; a mirror that spread it
    %% over all five would differ from the Python card in shape, which no substitution covers.
    Capabilities = apr_json:get(<<"capabilities">>, apr_manifest:body(apr_config:from_env())),
    WithBlock = [apr_json:get(<<"name">>, C) || C <- Capabilities,
                                               apr_json:get(<<"streaming">>, C) =/= undefined],
    ?assertEqual([<<"generate.text">>], WithBlock).

the_card_does_not_claim_the_a2a_streaming_capability_test() ->
    %% A2A's own `capabilities.streaming' means `message/stream', which this router refuses —
    %% the same restraint `manifest.py' keeps, and the reason the KCB block is the right home.
    Capabilities = apr_json:get(<<"capabilities">>,
                                apr_manifest:agent_card(apr_config:from_env())),
    ?assertEqual(undefined, apr_json:get(<<"streaming">>, Capabilities)).

%% --- the tier-set declaration -----------------------------------------------

the_tier_set_is_declared_not_supported_test() ->
    %% The value itself: a mirrored `true' here would tell a caller holding local-only
    %% material that a declaration will be honoured, and this build honours none.
    ?assertEqual(false, apr_accept_tiers:supported()),
    ?assertEqual(false, apr_json:get(<<"supported">>, apr_accept_tiers:report())).

the_reason_says_what_happens_to_a_request_that_declares_one_test() ->
    %% "Not supported" alone leaves a reader to guess between refused and ignored, and only
    %% one of those is safe to guess wrong. This build ignores it, and says so.
    Reason = apr_accept_tiers:reason(),
    ?assertMatch({_, _}, binary:match(Reason, <<"served as if it had not">>)),
    ?assertMatch({_, _}, binary:match(Reason, <<"apr_routes:divergences/0">>)).

the_tier_set_is_declared_once_at_body_level_test() ->
    %% `manifest.py' declares this operand on the body, not per capability — every
    %% capability honours it there. A mirror that spread it over all five would differ from
    %% the Python card in shape, which no substitution covers.
    Body = apr_manifest:body(apr_config:from_env()),
    ?assertEqual(apr_accept_tiers:report(), apr_json:get(?ACCEPT_KEY, Body)),
    lists:foreach(
      fun(C) -> ?assertEqual(undefined, apr_json:get(?ACCEPT_KEY, C)) end,
      apr_json:get(<<"capabilities">>, Body)).

every_modality_carries_the_tier_set_declaration_test() ->
    %% `/doctor' answers it per modality in the Python router because the ladder is per
    %% modality; the shape is mirrored even though this build's answer is one answer.
    Modalities = apr_json:get(<<"modalities">>, apr_router:doctor(apr_config:from_env())),
    lists:foreach(
      fun(Modality) ->
              Entry = apr_json:get(atom_to_binary(Modality, utf8), Modalities),
              ?assertEqual(apr_accept_tiers:report(), apr_json:get(?ACCEPT_KEY, Entry))
      end,
      apr_ladder:modalities()).

the_operand_is_not_taken_off_the_body_test() ->
    %% The behaviour half of the declaration, where it is observable without a ladder. Every
    %% agora extension this build reads is split off the payload before dispatch — the
    %% ceiling, the budget id, the stream flag. `accept_tiers' is not, because nothing here
    %% reads it, so it rides on as an ordinary member: "served as if it had not". When the
    %% operand lands, this test inverts and the declarations go.
    Body = {obj, [{<<"model">>, <<"m">>}, {?ACCEPT_KEY, <<"local-only">>}]},
    ?assertEqual({Body, undefined}, apr_cost:take_ceiling(Body)),
    ?assertEqual({Body, undefined}, apr_budget:take_budget_id(Body)),
    ?assertEqual({Body, false}, apr_router:take_stream(Body)).

%% --- the rewriting ----------------------------------------------------------

substitution_rewrites_every_occurrence_test() ->
    %% `/doctor' carries the member once per modality, so a rewriter that stopped at the first
    %% would leave four Python answers in a body compared byte for byte.
    Body = <<"{\"a\":{\"streaming\":{\"supported\":true}},"
             "\"b\":{\"streaming\":{\"supported\":true,\"tiers\":{\"paid\":\"native\"}}}}">>,
    {Rewritten, Count} = apr_routes:substitute(?DOCTOR, Body),
    ?assertEqual(2, Count),
    Value = substitution_for(?DOCTOR, ?STREAMING_KEY),
    ?assertEqual(<<"{\"a\":{\"streaming\":", Value/binary, "},",
                   "\"b\":{\"streaming\":", Value/binary, "}}">>, Rewritten).

substitution_is_not_fooled_by_a_brace_inside_a_string_test() ->
    %% The declared value itself names a function, and a reason phrase is free text — a
    %% scanner that counted braces without tracking quotes would cut the body mid-object.
    Body = <<"{\"streaming\":{\"reason\":\"a } and a \\\" quote\"},\"after\":1}">>,
    {Rewritten, 1} = apr_routes:substitute(?DOCTOR, Body),
    ?assertMatch({_, _}, binary:match(Rewritten, <<",\"after\":1}">>)).

a_path_with_no_declaration_is_returned_untouched_test() ->
    ?assertEqual([], apr_routes:substitutions(<<"/health">>)),
    ?assertEqual({<<"{\"streaming\":1}">>, 0},
                 apr_routes:substitute(<<"/health">>, <<"{\"streaming\":1}">>)).

%% --- helpers ----------------------------------------------------------------

%% The members declared for `Path', in declaration order.
substituted_keys(Path) -> [Key || #{key := Key} <- apr_routes:substitutions(Path)].

%% The bytes declared for one member of one path.
substitution_for(Path, Key) ->
    [Value] = [V || #{key := K, value := V} <- apr_routes:substitutions(Path), K =:= Key],
    Value.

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
