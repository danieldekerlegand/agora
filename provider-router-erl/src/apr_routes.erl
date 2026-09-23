%%% @doc The HTTP route table — the Erlang mirror of the Python app's surface (`app.py').
%%%
%%% One authored list of `{Path, Handler, Opts}' is the single source of truth: {@link
%%% paths/0} projects the path set that the route-table test pins, and {@link dispatch/0}
%%% compiles the cowboy dispatch from the same list, so the two can never drift.
%%%
%%% The set is `app.py''s: six reads (`/health', `/doctor', `/v1/models', `/v1/providers', the
%%% AgentCard at `manifest.py::MANIFEST_PATH' and the permanent redirect at its pre-0.3.0
%%% `LEGACY_MANIFEST_PATH'), the two KCB §4 `invoke' transports ({@link apr_mcp}, {@link
%%% apr_a2a}) and the five generation POSTs, one per modality.
%%%
%%% The two manifest paths are the reconciliation US-1 deferred: it registered the legacy
%%% `/.well-known/kcb-manifest.json' as *the* manifest route, but `app.py' serves the card at
%%% `/.well-known/agent-card.json' and 308s the legacy path onto it (capability-bus.md §6
%%% folds the standalone document onto the AgentCard). Matching `app.py' exactly is what the
%%% byte-for-byte conformance of US-6 needs, and it is what a 0.2.0 crawler expects to find.
%%%
%%% Every route is now a real handler: `/v1/models' and `/v1/providers', the last two stubs,
%%% landed with the conformance suite (US-6) that pins their bodies against the Python
%%% router's, and the stub handler went with them.
%%%
%%% A route can also carry a **declared divergence** ({@link divergences/0}) — behaviour on a
%%% mirrored path that this router knowingly does not match. A path set is not the whole
%%% contract: `/v1/chat/completions' is one address that answers two ways in `app.py' now, and
%%% a mirror that matched the address while silently doing the other thing is exactly the
%%% failure the byte-pinning exists to prevent. Since the corpus cannot pin an answer this
%%% router does not produce, the gap is written down instead, and the route test holds the
%%% declaration to the behaviour.
%%%
%%% Routes carry a **kind**. `contract' routes are the ones mirrored from `app.py' — that set
%%% is the external contract and is pinned, byte-for-byte, by the route test and by US-6's
%%% conformance fixture. `bus' routes are KCB verbs the spec defines for every provider
%%% (`subscribe' and `fetch', capability-bus.md §4) which the Python router never surfaced;
%%% they are additions beside the contract, never edits to it, so adding one can never move a
%%% byte on a path a caller already depends on.
-module(apr_routes).

-export([paths/0, contract_paths/0, bus_paths/0, dispatch/0, handlers/0,
         divergences/0, substitutions/1, substitute/2]).

%% A declared difference on a mirrored path. `substitute' is present only where the corpus
%% *can* reach the difference: it names the JSON member whose value this router knowingly
%% answers differently, and the bytes it answers with, so the replay can rewrite that member
%% in the pinned Python body and go on comparing every other byte exactly.
-type divergence() :: #{path := binary(), trigger := binary(), python := binary(),
                        erlang := binary(), ends := binary(),
                        substitute => substitution()}.
-type substitution() :: #{key := binary(), value := binary()}.
-export_type([divergence/0, substitution/0]).

%% @doc The `{Path, Handler, Opts, Kind}' route list, `app.py' declaration order first.
-spec handlers() -> [{binary(), module(), map(), contract | bus}].
handlers() ->
    [{<<"/health">>,                       apr_health_handler,   #{}, contract},
     {<<"/doctor">>,                       apr_doctor_handler,   #{}, contract},
     {<<"/v1/models">>,                    apr_models_handler,    #{}, contract},
     {<<"/v1/providers">>,                 apr_providers_handler, #{}, contract},
     {apr_manifest:manifest_path(),        apr_manifest_handler, #{}, contract},
     {apr_manifest:legacy_manifest_path(), apr_redirect_handler,
      #{status => 308, location => apr_manifest:manifest_path()}, contract},
     %% KCB §4 `invoke', on the two transports the manifest advertises. Both are `contract':
     %% the Python router serves them too, so their bytes are pinned by the corpus.
     {apr_mcp:path(),                      apr_jsonrpc_handler, #{surface => apr_mcp}, contract},
     {apr_a2a:path(),                      apr_jsonrpc_handler, #{surface => apr_a2a}, contract},
     {<<"/v1/chat/completions">>,          apr_generate_handler, #{modality => text}, contract},
     {<<"/v1/images/generations">>,        apr_generate_handler, #{modality => image}, contract},
     {<<"/v1/audio/speech">>,              apr_generate_handler, #{modality => speech}, contract},
     {<<"/v1/audio/music-generations">>,   apr_generate_handler, #{modality => music}, contract},
     {<<"/v1/video/generations">>,         apr_generate_handler, #{modality => video}, contract},
     %% KCB §4 verbs — the subscribe stream and the CAS fetch behind its dangling references.
     {<<"/v1/subscribe">>,                 apr_subscribe_handler, #{}, bus},
     {<<"/v1/assets/:id">>,                apr_fetch_handler,     #{}, bus}].

%% @doc Where the mirrored contract knowingly differs from `app.py' — declared, not discovered.
%%
%% The rule is the one `schemas/src/versions.ts' states for a held koine pin: a gap that cannot
%% honestly be closed yet is written down, in a form something checks, rather than left for a
%% caller to find. Each entry names the path, what triggers the difference, what the Python
%% router does, what this one does instead, and what ends it. `apr_divergence_tests' asserts
%% the behaviour half of every entry, so a declaration cannot rot into a description of code
%% that changed underneath it, and deleting an entry while the difference stands fails the
%% test that pins the count.
-spec divergences() -> [divergence()].
divergences() ->
    [#{path => <<"/v1/chat/completions">>,
       trigger => <<"a request body carrying \"stream\": true">>,
       python =>
           <<"answers text/event-stream: OpenAI chat.completion.chunk events, a named stop "
             "event where a ceiling is crossed mid-stream, the routing report on a trailing "
             "choice-less chunk, then data: [DONE] (agora_provider_router/streaming.py, "
             "docs/reference/router-streaming.md)">>,
       erlang =>
           <<"takes the opt-in off the body (apr_router:take_stream/1) and answers the whole "
             "JSON body this route has always answered, reporting the ask as "
             "agora.stream.mode = unsupported. Forwarding the flag instead would fetch an "
             "SSE body the ladder cannot read and downshift to the placeholder without "
             "saying so, which is the failure this entry exists to prevent.">>,
       ends =>
           <<"agora:86 US-2 declared it. It closes when SSE lands here — or, if the Python "
             "router ever withdraws the surface, when this entry and that one go together. "
             "Until then the corpus cannot pin the streamed answer: there is none to pin.">>},
     %% The two surfaces that *declare* the one above (agora:86 US-3). Unlike the stream
     %% itself these are bytes both routers emit on every request, so the corpus reaches
     %% them — and a mirror that copied the Python declaration would be advertising SSE this
     %% build does not serve, on the exact field a peer reads to decide whether to ask for it.
     %% So the value diverges, the shape does not, and `substitute' is how the replay knows.
     #{path => apr_manifest:manifest_path(),
       trigger => <<"every fetch of the AgentCard — the declaration is unconditional">>,
       python =>
           <<"declares streaming on the generate.text capability: supported, the request key, "
             "the media type, the chunk envelope, the terminator and where the routing report "
             "rides (manifest.py, streaming.py::declaration)">>,
       erlang =>
           <<"declares the same member on the same one capability with this build's answer: "
             "not supported, and why (apr_streaming). Copying the Python value would break "
             "manifest.py's own rule that no surface is advertised that is not served.">>,
       ends => <<"the same close as the entry above: when SSE lands here, both values agree "
                 "and both entries go.">>,
       substitute => #{key => <<"streaming">>, value => apr_streaming:encoded()}},
     #{path => <<"/doctor">>,
       trigger => <<"every poll — the report is unconditional">>,
       python =>
           <<"reports, per modality, whether streaming is supported and — for text — how each "
             "ready tier would produce it: native, fallback or synthetic "
             "(router.py::doctor, streaming.py::availability)">>,
       erlang =>
           <<"reports the same member on every modality entry with this build's answer: not "
             "supported, and why (apr_streaming). A per-tier map here would be a lie about "
             "rungs none of which would stream.">>,
       ends => <<"the same close as the entries above: when SSE lands here this router "
                 "answers per tier too, and the substitution is deleted with them.">>,
       substitute => #{key => <<"streaming">>, value => apr_streaming:encoded()}},
     %% The per-request tier set (agora:87). A second operand this build does not read, and
     %% the same two declaring surfaces — with one difference from the streaming pair that is
     %% worth stating: a caller who believes a mirrored `"supported": true' here sends
     %% material it holds under a not-this-host rule, so of every field in this tree it is the
     %% last to mirror optimistically. `apr_accept_tiers' carries the words.
     #{path => apr_manifest:manifest_path(),
       trigger => <<"every fetch of the AgentCard — the declaration is unconditional">>,
       python =>
           <<"declares the accept_tiers operand at body level: supported, the request key, "
             "the header, every tier token, the group aliases, and that a declaration this "
             "host cannot serve is refused rather than downgraded (manifest.py, "
             "ladder.py::accept_declaration)">>,
       erlang =>
           <<"declares the same member in the same place with this build's answer: not "
             "supported, and what happens to a request that declares one anyway "
             "(apr_accept_tiers). Copying the Python value would tell a caller holding "
             "local-only material that a declaration will be honoured here, and honour "
             "nothing.">>,
       ends => <<"agora:87 US-2 declared it. It closes when the operand lands here — the "
                 "parser, the ladder filter and the refusal — at which point both values "
                 "agree and this entry and the /doctor one below go together.">>,
       substitute => #{key => <<"accept_tiers">>, value => apr_accept_tiers:encoded()}},
     #{path => <<"/doctor">>,
       trigger => <<"every poll — the report is unconditional">>,
       python =>
           <<"reports, per modality, which tier tokens this host can honour and which are "
             "unconfigured, whether each group alias is honourable, and the caveat where a "
             "local rung is bound off-box (router.py::doctor, ladder.py::honoured_tiers)">>,
       erlang =>
           <<"reports the same member on every modality entry with this build's answer: not "
             "supported, and why (apr_accept_tiers). An honourable-token list here would be "
             "a lie about declarations none of which are read.">>,
       ends => <<"the same close as the entry above: when the operand lands here this router "
                 "answers from the tiers that resolved, and the substitution is deleted with "
                 "it.">>,
       substitute => #{key => <<"accept_tiers">>, value => apr_accept_tiers:encoded()}}].

%% @doc The substitutions declared for `Path' — empty for a path that matches byte for byte.
-spec substitutions(binary()) -> [substitution()].
substitutions(Path) ->
    [Substitution || #{path := P, substitute := Substitution} <- divergences(), P =:= Path].

%% @doc Rewrite every declared member of `Body', returning the new bytes and how many were
%% replaced.
%%
%% `Body' is the *Python* router's pinned answer; what comes back is that answer with the
%% knowingly-different members carrying this router's bytes, so a caller can compare the rest
%% exactly. The count is the other half of the check: a declaration whose member no longer
%% appears has rotted into a description of a body nobody emits, and a caller that gets zero
%% back must fail rather than quietly compare an unrewritten body.
-spec substitute(binary(), binary()) -> {binary(), non_neg_integer()}.
substitute(Path, Body) ->
    lists:foldl(fun(#{key := Key, value := Value}, {Acc, Count}) ->
                        replace_member(Key, Value, Acc, Count)
                end, {Body, 0}, substitutions(Path)).

%% Replace the object value of every `"Key":' member. Textual rather than decode-and-re-encode
%% on purpose: the thing being protected here is the byte comparison, and a body that made a
%% round trip through a decoder would be testing the decoder.
replace_member(Key, Value, Body, Count) ->
    Needle = <<"\"", Key/binary, "\":">>,
    case binary:match(Body, Needle) of
        nomatch ->
            {Body, Count};
        {Start, Len} ->
            Head = binary:part(Body, 0, Start),
            Rest = binary:part(Body, Start + Len, byte_size(Body) - Start - Len),
            {_Replaced, Tail} = split_object(Rest),
            {NewTail, NewCount} = replace_member(Key, Value, Tail, Count + 1),
            {<<Head/binary, Needle/binary, Value/binary, NewTail/binary>>, NewCount}
    end.

%% Split a binary that starts with a JSON object into {TheObject, WhatFollows}. Braces inside
%% strings and escaped quotes are respected — a scanner that counted braces alone would cut a
%% body in the wrong place the first time a reason phrase contained one.
split_object(Bin) -> scan(Bin, 0, 0, false, false).

scan(Bin, Offset, Depth, InString, Escaped) ->
    {NewDepth, NewInString, NewEscaped} =
        step(binary:at(Bin, Offset), Depth, InString, Escaped),
    case NewDepth =:= 0 andalso Depth =/= 0 of
        true ->
            {binary:part(Bin, 0, Offset + 1),
             binary:part(Bin, Offset + 1, byte_size(Bin) - Offset - 1)};
        false ->
            scan(Bin, Offset + 1, NewDepth, NewInString, NewEscaped)
    end.

step($\\, Depth, true, false) -> {Depth, true, true};
step(_Char, Depth, true, true) -> {Depth, true, false};
step($", Depth, true, false) -> {Depth, false, false};
step(_Char, Depth, true, false) -> {Depth, true, false};
step($", Depth, false, _Escaped) -> {Depth, true, false};
step(${, Depth, false, _Escaped) -> {Depth + 1, false, false};
step($}, Depth, false, _Escaped) -> {Depth - 1, false, false};
step(_Char, Depth, false, _Escaped) -> {Depth, false, false}.

%% @doc Every registered path.
-spec paths() -> [binary()].
paths() ->
    [Path || {Path, _Handler, _Opts, _Kind} <- handlers()].

%% @doc The paths mirrored from `app.py' — the set the route test pins.
-spec contract_paths() -> [binary()].
contract_paths() ->
    [Path || {Path, _Handler, _Opts, contract} <- handlers()].

%% @doc The KCB bus paths this router adds beside the mirrored contract.
-spec bus_paths() -> [binary()].
bus_paths() ->
    [Path || {Path, _Handler, _Opts, bus} <- handlers()].

%% @doc Compile the cowboy dispatch table from {@link handlers/0}.
-spec dispatch() -> cowboy_router:dispatch_rules().
dispatch() ->
    Routes = [{binary_to_list(Path), Handler, Opts}
              || {Path, Handler, Opts, _Kind} <- handlers()],
    cowboy_router:compile([{'_', Routes}]).
