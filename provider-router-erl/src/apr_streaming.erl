%%% @doc What this router says about streaming — which is that it does not (agora:86 US-3).
%%%
%%% The Python router serves SSE on `/v1/chat/completions' and declares it in two places: the
%%% capability manifest says the capability may stream, and `/doctor' says, per ready tier,
%%% how a stream down that rung would be produced. This router serves no SSE
%%% ({@link apr_routes:divergences/0}), so it declares the same two places — with the true
%%% answer rather than the mirrored one.
%%%
%%% **This is the one place the mirrored surface answers differently on purpose.** Everywhere
%%% else `apr_conformance_SUITE' pins these two bodies to the Python router's bytes, and a
%%% mirror that copied a `"supported": true' here would be doing exactly what the pinning
%%% exists to prevent: advertising, on the field a peer reads to decide whether to ask, a
%%% surface this build does not serve. `manifest.py''s own rule — "no endpoint is advertised
%%% that is not served" — is what makes the divergence mandatory rather than optional. The
%%% conformance corpus reaches these bytes, so the difference is declared in
%%% {@link apr_routes:divergences/0} as a substitution the replay applies, and
%%% `apr_divergence_tests' holds the declared bytes to the ones this module produces.
%%%
%%% It is a *flat* report, identical for every modality and carrying no per-tier map, because
%%% a rung-by-rung answer to "how would this one stream" is a lie in a router where none of
%%% them would. When SSE lands here this module grows the real answer and the declaration
%%% closes; until then it says one thing, and that thing is true.
-module(apr_streaming).

-export([supported/0, reason/0, report/0, encoded/0]).

%% Why not, in the words a reader of `/doctor' needs: not "unconfigured", not "off" — this
%% build has no SSE surface at all, and the declaration says where to read about it.
%% `/utf8' is not decoration: an em dash in a plain binary literal is truncated to one byte,
%% and this string is published on two surfaces and quoted in a declaration.
-define(REASON,
        <<"this build answers whole bodies only — see apr_routes:divergences/0"/utf8>>).

%% @doc Whether this router serves SSE. It does not.
-spec supported() -> boolean().
supported() -> false.

%% @doc Why not — published verbatim on both surfaces.
-spec reason() -> binary().
reason() -> ?REASON.

%% @doc The streaming block, as it appears on a manifest capability and on every `/doctor'
%% modality entry.
-spec report() -> apr_json:object().
report() ->
    {obj, [{<<"supported">>, supported()}, {<<"reason">>, reason()}]}.

%% @doc {@link report/0} as the bytes it is encoded to — what the divergence declaration
%% substitutes into the Python router's pinned body before the two are compared.
-spec encoded() -> binary().
encoded() -> apr_json:encode(report()).
