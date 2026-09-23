%%% @doc What this router says about the per-request tier set — which is that it has none
%%% (agora:87 US-2).
%%%
%%% The Python router lets a request declare `accept_tiers' — the tiers it will be served
%%% from, `local-only' among them — and refuses rather than answering from a tier outside the
%%% declared set (`ladder.py::parse_accept_tiers', `router.py::TierRefusal'). It declares that
%%% operand in two places: the capability manifest says the operand exists and how it is
%%% spelled, and `/doctor' says which of its tokens this host could honour.
%%%
%%% This build reads no such operand ({@link apr_routes:divergences/0}), so it declares the
%%% same two places — with the true answer rather than the mirrored one. The shape of
%%% {@link apr_streaming} exactly, and for the same reason: `manifest.py''s own rule is that
%%% nothing is advertised that is not served, and the field a caller reads to decide whether
%%% it may send restricted context is the last field in the tree to mirror optimistically. A
%%% `"supported": true' here would be this router telling a caller holding `local-only'
%%% material that a declaration will be honoured, and then honouring nothing.
%%%
%%% It is a *flat* report, identical for every modality and carrying no honourable-token list,
%%% because "which declarations can this host honour" has one answer where none can be. When
%%% the operand lands here this module grows the real answer — the tokens, the groups, and
%%% per modality the tiers that resolved — and the declaration closes.
-module(apr_accept_tiers).

-export([supported/0, reason/0, report/0, encoded/0]).

%% Why not, in the words a reader of the card or of `/doctor' needs. It says the second half
%% too — what happens to a request that declares one anyway — because "not supported" alone
%% leaves the reader to guess between "refused" and "ignored", and only one of those is safe
%% to guess wrong. `/utf8' is not decoration: an em dash in a plain binary literal is
%% truncated to one byte, and this string is published on two surfaces.
-define(REASON,
        <<"this build routes by the configured ladder only — a request that declares "
          "accept_tiers is served as if it had not, so do not send this router material "
          "that may not leave a host on the strength of a declaration; see "
          "apr_routes:divergences/0"/utf8>>).

%% @doc Whether this router honours a declared tier set. It does not.
-spec supported() -> boolean().
supported() -> false.

%% @doc Why not — published verbatim on both surfaces.
-spec reason() -> binary().
reason() -> ?REASON.

%% @doc The `accept_tiers' block, as it appears on the manifest body and on every `/doctor'
%% modality entry.
-spec report() -> apr_json:object().
report() ->
    {obj, [{<<"supported">>, supported()}, {<<"reason">>, reason()}]}.

%% @doc {@link report/0} as the bytes it is encoded to — what the divergence declaration
%% substitutes into the Python router's pinned body before the two are compared.
-spec encoded() -> binary().
encoded() -> apr_json:encode(report()).
