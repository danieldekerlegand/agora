%%% @doc eunit: can this router dial, and is that the same question as what it can render?
%%%
%%% agora:73's defect was not a bug in a line of code — it was two true sentences that describe
%%% different things. "The canonical router reaches all seven native-wire vendors" was true of
%%% wire *coverage* and false of *dispatch*: the codec rendered eight `{vendor, modality}' pairs
%%% and nothing sent the bytes, because `apr_router:default_transport/0' answered
%%% `no live transport configured'. The ladder degraded honestly — `pending-adapter', an undialed
%%% attempt, the free placeholder — and that honest degrade was read as evidence dispatch worked.
%%%
%%% So this file exists to make "can it dial" answerable from the suite instead of by reading
%%% source. {@link apr_router:dispatch_state/0} reports the two separately; these cases pin both
%%% numbers, pin that they move independently, and pin what the report would have said before
%%% the transport landed.
-module(apr_dispatch_state_tests).

-include_lib("eunit/include/eunit.hrl").

%% The pre-agora:73 default, quoted verbatim from `apr_router' as it stood at 60faa0d.
inert_transport() ->
    fun(_Backend, _Payload) -> {error, <<"no live transport configured">>} end.

%% --- dispatch: does anything send? -------------------------------------------

the_shipped_router_can_dial_test() ->
    %% The one assertion the defect would have failed. `sender' names the module that owns the
    %% dial, so a regression to an inline stub is a diff in this line rather than a discovery.
    #{sender := Sender, can_dial := CanDial} = apr_router:dispatch_state(),
    ?assertEqual({apr_transport, dial, 2}, Sender),
    ?assert(CanDial).

the_shipped_sender_is_the_live_transport_test() ->
    %% ...and it is the *same* function `apr_transport' publishes, not a lookalike: an external
    %% fun compares equal, which is half of why `apr_transport:live/0' is one.
    ?assertEqual({apr_transport, dial, 2},
                 maps:get(sender, apr_router:dispatch_state(apr_transport:live()))).

an_inline_stub_reports_inert_test() ->
    %% What the report said between agora:60 and agora:73 — and would say again. An anonymous
    %% fun cannot name a module, so it cannot claim one.
    State = apr_router:dispatch_state(inert_transport()),
    ?assertEqual(inert, maps:get(sender, State)),
    ?assertNot(maps:get(can_dial, State)).

%% --- coverage: what can be rendered? -----------------------------------------

wire_coverage_is_sixteen_pairs_across_the_seven_native_vendors_test() ->
    %% Still seven vendors, and that is still not the number that matters — `replicate' is
    %% five of these rows on its own, because a vendor is not a unit of coverage and counting
    %% vendors is how "8 pairs" became "all seven vendors, dialed". agora:52 widened the codec
    %% from 8 pairs to 16 and this ladder with it, so every pair the codec renders is one a
    %% request can actually be routed to.
    Coverage = apr_backends:native_wire_coverage(),
    ?assertEqual([{<<"anthropic">>, text},
                  {<<"elevenlabs">>, speech},
                  {<<"gemini">>, image},
                  {<<"gemini">>, text},
                  {<<"luma">>, image},
                  {<<"luma">>, video},
                  {<<"minimax">>, music},
                  {<<"minimax">>, speech},
                  {<<"minimax">>, video},
                  {<<"replicate">>, image},
                  {<<"replicate">>, music},
                  {<<"replicate">>, speech},
                  {<<"replicate">>, text},
                  {<<"replicate">>, video},
                  {<<"runway">>, image},
                  {<<"runway">>, video}],
                 Coverage),
    ?assertEqual(16, length(Coverage)),
    ?assertEqual(apr_backends:native_providers(),
                 lists:usort([Vendor || {Vendor, _Modality} <- Coverage])).

coverage_is_derived_from_the_ladder_not_restated_test() ->
    %% Every pair is one the ladder would actually route to a native vendor for that modality,
    %% so widening `paid_providers/1' moves the number and nothing has to remember to.
    lists:foreach(
      fun({Vendor, Modality}) ->
              ?assert(lists:member(Vendor, apr_backends:paid_providers(Modality))),
              ?assertEqual(native, maps:get(wire, maps:get(Vendor, apr_backends:paid_vendors())))
      end, apr_backends:native_wire_coverage()).

%% --- the two are not the same question ---------------------------------------

coverage_does_not_move_when_dispatch_does_test() ->
    %% The point of reporting them separately: the inert transport and the live one render
    %% exactly the same sixteen pairs. Coverage is a property of the codec; dispatch is not.
    Live = apr_router:dispatch_state(apr_transport:live()),
    Inert = apr_router:dispatch_state(inert_transport()),
    ?assertEqual(maps:get(renders, Live), maps:get(renders, Inert)),
    ?assertEqual(16, length(maps:get(renders, Live))),
    ?assertNotEqual(maps:get(can_dial, Live), maps:get(can_dial, Inert)).

a_translator_absent_node_still_reports_its_coverage_test() ->
    %% A third question again, and the one `pending-adapter' answers. With the translator
    %% switched off every native rung is `pending-adapter' — but the pairs the codec covers are
    %% unchanged, and the router can still dial the OpenAI-wire vendors. "Not dialed" is a
    %% report, not a capability.
    Saved = os:getenv("AGORA_TRANSLATOR"),
    try
        true = os:putenv("AGORA_TRANSLATOR", "off"),
        Off = apr_router:dispatch_state(),
        ?assertEqual(absent, maps:get(translator, Off)),
        ?assertEqual(16, length(maps:get(renders, Off))),
        ?assert(maps:get(can_dial, Off))
    after
        case Saved of
            false -> os:unsetenv("AGORA_TRANSLATOR");
            Value -> os:putenv("AGORA_TRANSLATOR", Value)
        end
    end.
