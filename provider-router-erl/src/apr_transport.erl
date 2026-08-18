%%% @doc The live transport — the HTTP dial at the bottom of every rung.
%%%
%%% Until this module the canonical router **rendered** requests and sent none:
%%% `apr_router:default_transport/0' answered `no live transport configured', so a configured
%%% rung fell through exactly as an unreachable one would. The rendering half was already
%%% built — {@link apr_translate} converts an OpenAI-shaped request into a native vendor's own
%%% wire — but wire *coverage* is not *dispatch*, and nothing sent the bytes. This is the
%%% sender.
%%%
%%% **One POST, and nothing else.** The transport answers exactly one question — *did the dial
%%% succeed, and what came back* — and every decision about **whether** to dial stays above it
%%% (`docs/explanation/canonical-router-transport-decision.md' §3). It reads no ladder, prices
%%% nothing, knows no ceiling, and learns a provider's name only as the map key that carries
%%% the address it was handed. That is what keeps the transport a one-module swap, and it is
%%% why the per-request ceiling can refuse a rung `dialed => false' with no cooperation from
%%% whatever ends up doing the dialing.
%%%
%%% **`httpc' (OTP's own), not `req_llm' and not `gun'** — the reasoning is recorded in
%%% `docs/explanation/canonical-router-transport-decision.md' §5, against the six questions
%%% `docs/explanation/prior-art.md' sets for a transport dependency. In one line: everything
%%% above this module already exists, so the only thing left to buy is a POST, and OTP ships
%%% one — a layer-zero dependency avoided is worth more here than connection reuse.
%%%
%%% **It never raises, and it never fails the request.** Every failure — no address, a refused
%%% connection, a TLS rejection, a non-2xx answer, a body that is not JSON, a dead profile
%%% manager — comes back as `{error, Binary}', which to {@link apr_rung_worker} is one more
%%% rung that did not answer. The walk continues to a cheaper and ultimately zero-cost rung, so
%%% **always-completes** is exactly as true with a live transport as it was with the inert one.
%%% The reason strings are deliberately thin: they name the status and the address, never the
%%% vendor's response body, because an attempt's `reason' is relayed to the caller.
%%%
%%% **What it will not do is invent an address.** The dial goes to
%%% {@link apr_backends:dispatch_url/1} and nowhere else, so the local tiers' rule — an
%%% unconfigured local backend is never dialed at a default address — is held here a second
%%% time, at the one boundary where a transport could otherwise fill the gap in
%%% (`docs/reference/local-backend-posture.md').
-module(apr_transport).

-export([live/0, dial/2, timeouts/0]).

%% The router's own httpc profile. Vendor traffic gets its own connection pool, cookie jar
%% and options rather than sharing the node-wide `default' profile with whatever else in the
%% release happens to make HTTP requests.
-define(PROFILE, apr_transport).
-define(PROFILE_KEY, {?MODULE, profile}).

%% How long a dial gets. Deliberately *inside* `apr_router''s 30s per-rung deadline (the
%% Python router's `DEFAULT_TIMEOUT = 30.0' has nothing wrapping it, so it can afford the
%% round number): whichever deadline fires first the request still completes, but the worker
%% winning the race is what makes the recorded attempt name the provider and its projected
%% cost instead of an anonymous `timeout'.
-define(DEFAULT_TIMEOUT_MS, 25000).
-define(DEFAULT_CONNECT_TIMEOUT_MS, 5000).

-type answer() :: {ok, term()} | {error, binary()}.
-type transport() :: fun((apr_backends:backend(), term()) -> answer()).

-export_type([answer/0, transport/0]).

%% @doc The shipped transport, as the injectable function {@link apr_router:complete/3} takes.
%% An external fun rather than a closure: it holds no configuration, so a running node picks
%% up a reloaded module and a test can compare it for identity.
-spec live() -> transport().
live() -> fun ?MODULE:dial/2.

%% @doc POST `Payload' to `Backend''s endpoint and hand back the decoded answer.
%%
%% The address is {@link apr_backends:dispatch_url/1}'s — for a translated rung that is the
%% vendor-relative `path' the translator named, for every other one the modality's OpenAI
%% route. The headers are {@link apr_backends:dispatch_headers/1}'s, which carry a credential
%% only where one was configured and fabricate none where it was not.
-spec dial(apr_backends:backend(), term()) -> answer().
dial(Backend, Payload) ->
    case apr_backends:dispatch_url(Backend) of
        {error, Reason} -> {error, Reason};
        {ok, Url} -> post(Url, apr_backends:dispatch_headers(Backend), Payload)
    end.

%% @doc The dial deadlines in milliseconds, `{Request, Connect}'.
%%
%% `AGORA_HTTP_TIMEOUT_MS' and `AGORA_HTTP_CONNECT_TIMEOUT_MS' override them, under the
%% `AGORA_*' namespace every other router knob lives in. An unreadable value falls back to the
%% default rather than raising: a typo in a timeout must not be the one configuration mistake
%% that stops the router completing.
-spec timeouts() -> {pos_integer(), pos_integer()}.
timeouts() ->
    {milliseconds("AGORA_HTTP_TIMEOUT_MS", ?DEFAULT_TIMEOUT_MS),
     milliseconds("AGORA_HTTP_CONNECT_TIMEOUT_MS", ?DEFAULT_CONNECT_TIMEOUT_MS)}.

%% --- the dial ---------------------------------------------------------------

post(Url, Headers, Payload) ->
    {ContentType, Rest} = content_type(Headers),
    Request = {binary_to_list(Url), [header(H) || H <- Rest],
               binary_to_list(ContentType), apr_json:encode(Payload)},
    {Timeout, Connect} = timeouts(),
    HttpOptions = [{timeout, Timeout}, {connect_timeout, Connect}, {ssl, tls_options()}],
    try httpc:request(post, Request, HttpOptions, [{body_format, binary}], profile()) of
        {ok, {{_Version, Status, Phrase}, _Headers, Body}} ->
            answered(Status, Phrase, Url, Body);
        {error, Reason} ->
            {error, unreachable(Reason)}
    catch
        %% An `exit' here is the profile manager being gone — it died, or inets was stopped
        %% under us. Forget the cached name so the NEXT dial starts a fresh one, or every rung
        %% from here on would keep calling the same dead process.
        exit:Reason ->
            _ = persistent_term:erase(?PROFILE_KEY),
            {error, raised(exit, Reason)};
        %% Anything else — a URL httpc will not parse, a body it will not accept — is this
        %% request's problem and nobody else's: one rung that did not answer.
        Class:Reason ->
            {error, raised(Class, Reason)}
    end.

%% 2xx is the whole of "it answered". Anything else is the vendor declining, and the decision
%% is the same either way — record the attempt, walk on.
answered(Status, _Phrase, _Url, Body) when Status >= 200, Status < 300 ->
    decode(Body);
answered(Status, Phrase, Url, _Body) ->
    {error, refused(Status, Phrase, Url)}.

%% The decoded term goes back whatever JSON type it turned out to be — an array or a string is
%% handed on so that {@link apr_rung_worker:malformed/1} can name it, which is the guard that
%% already exists for exactly this and the one the Python router states the same way. Only a
%% body that is not JSON at all stops here.
decode(Body) ->
    case apr_json:decode(Body) of
        {ok, Decoded} -> {ok, Decoded};
        {error, _Reason} -> {error, <<"the provider's answer was not JSON">>}
    end.

%% What a caller is told about a refusal: the status, the reason phrase and the address. Not
%% the vendor's response body — an attempt's `reason' is relayed to whoever made the request,
%% and a vendor's error body is the one place a credential of ours can come back to us.
refused(Status, Phrase, Url) ->
    unicode:characters_to_binary(
      io_lib:format("the provider answered ~b ~ts for ~ts", [Status, text(Phrase), Url])).

unreachable(Reason) ->
    unicode:characters_to_binary(io_lib:format("the dial failed: ~p", [Reason])).

raised(Class, Reason) ->
    unicode:characters_to_binary(io_lib:format("the dial raised ~p:~p", [Class, Reason])).

text(Phrase) when is_list(Phrase) -> unicode:characters_to_binary(Phrase);
text(Phrase) when is_binary(Phrase) -> Phrase;
text(Phrase) -> unicode:characters_to_binary(io_lib:format("~p", [Phrase])).

%% --- the client -------------------------------------------------------------

%% httpc takes the content type out of the header list and in its own field, so it is lifted
%% out here rather than duplicated — `dispatch_headers/1' stays the one place that says what a
%% rung is dialed with.
content_type(Headers) ->
    case lists:keytake(<<"content-type">>, 1, Headers) of
        {value, {_Name, Value}, Rest} -> {Value, Rest};
        false -> {<<"application/json">>, Headers}
    end.

header({Name, Value}) -> {binary_to_list(Name), binary_to_list(Value)}.

%% The router's own profile, started on first use so that a transport called from a bare eunit
%% process works the same as one called from the booted application (which starts `inets' and
%% `ssl' as dependencies).
%%
%% The name is then cached, because starting it is three calls into node-global processes
%% (`application_controller' twice, `inets_sup' once) and doing that per dial would put a
%% serialization point on the one path whose whole design is that rungs do not share one. The
%% cache is invalidated by the `exit' clause above, so a profile that dies is replaced on the
%% next dial rather than poisoning every subsequent one.
profile() ->
    case persistent_term:get(?PROFILE_KEY, undefined) of
        undefined -> started_profile();
        Profile -> Profile
    end.

%% A profile that cannot be started falls back to the node-wide one: worse isolation, still a
%% dial — this module never turns a client-side problem into a rung that could not be tried.
started_profile() ->
    _ = application:ensure_all_started(inets),
    _ = application:ensure_all_started(ssl),
    Profile = case inets:start(httpc, [{profile, ?PROFILE}]) of
                  {ok, _Pid} -> ?PROFILE;
                  {error, {already_started, _Pid}} -> ?PROFILE;
                  {error, _Reason} -> default
              end,
    persistent_term:put(?PROFILE_KEY, Profile),
    Profile.

%% A vendor's certificate is verified, hostname included. httpc's own default is not to
%% verify, and a router that skipped verification would be handing an API key to whoever
%% answered the connection. A node with no usable trust store therefore *fails* its paid rungs
%% rather than dialing them unverified — fail-closed on the credential, and the ladder still
%% completes at the free rung, which is the whole point of having one.
tls_options() ->
    try httpc:ssl_verify_host_options(true)
    catch _Class:_Reason -> [{verify, verify_peer}, {depth, 3}]
    end.

milliseconds(Name, Default) ->
    case os:getenv(Name) of
        false -> Default;
        Value -> parse_milliseconds(string:trim(Value), Default)
    end.

parse_milliseconds(Value, Default) ->
    case string:to_integer(Value) of
        {Parsed, ""} when Parsed > 0 -> Parsed;
        _Unreadable -> Default
    end.
