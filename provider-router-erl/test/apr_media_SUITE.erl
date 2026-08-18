%%% @doc common_test: the **image** and **speech** modalities dial, at both of each one's
%%% vendors.
%%%
%%% {@link apr_transport_SUITE} proves the shipped transport puts bytes on a socket, and it
%%% proves it over `text'. That is the modality with the most vendors and the least at stake:
%%% a consumer replacing a working image ladder with this router (agora:73 US-3) is not
%%% helped by knowing that chat completions dial. Image and speech differ from text in every
%%% way a dial can differ — a different route ({@link apr_backends:endpoints/1}), a different
%%% billable unit and a different settling rule ({@link apr_cost:unit_of/1}: images and
%%% characters, counted off `data' rather than off `usage'), a media envelope rather than a
%%% chat one, and a *native*-wire vendor as the second rung of each ladder rather than the
%%% second and third of four.
%%%
%%% So each modality is dialed twice: once at its OpenAI-wire vendor and once, through the
%%% translator, at its native one — the four `(vendor, modality)' pairs
%%% `docs/reference/live-modalities.md' calls live.
%%%
%%% Nothing is injected. As in {@link apr_transport_SUITE} the rungs are configured at
%%% {@link apr_vendor} on loopback and `apr_router:default_transport/0' finds it, because
%%% injecting a transport is exactly what replaces the thing under test. And as there, the
%%% claims that make the dial safe are re-proven per modality rather than assumed from text:
%%% an image rung over its ceiling is refused with the vendor's socket untouched, and a vendor
%%% that fails still lands the request on the free placeholder.
-module(apr_media_SUITE).

-include_lib("common_test/include/ct.hrl").

-export([all/0, init_per_suite/1, end_per_suite/1, init_per_testcase/2, end_per_testcase/2]).
-export([an_image_rung_is_dialed_end_to_end/1,
         the_images_returned_settle_the_actual_cost/1,
         a_native_image_vendor_is_dialed_through_the_translator/1,
         a_speech_rung_is_dialed_end_to_end/1,
         a_native_speech_vendor_is_dialed_through_the_translator/1,
         the_image_route_dials_the_vendor/1,
         the_speech_route_dials_the_vendor/1,
         an_image_ceiling_refuses_the_rung_before_the_socket/1,
         an_image_vendor_that_fails_still_completes/1,
         a_speech_vendor_that_fails_still_completes/1]).

-define(KEY, "sk-vendor-should-never-leak").

%% The four vendors these two ladders name, in `AGORA_PROVIDER_<NAME>_<FIELD>' spelling.
-define(OPENAI_KEY, "AGORA_PROVIDER_OPENAI_API_KEY").
-define(OPENAI_URL, "AGORA_PROVIDER_OPENAI_BASE_URL").
-define(REPLICATE_KEY, "AGORA_PROVIDER_REPLICATE_API_KEY").
-define(REPLICATE_URL, "AGORA_PROVIDER_REPLICATE_BASE_URL").
-define(ELEVENLABS_KEY, "AGORA_PROVIDER_ELEVENLABS_API_KEY").
-define(ELEVENLABS_URL, "AGORA_PROVIDER_ELEVENLABS_BASE_URL").

%% Cleared before and after every case: with a live transport shipped, a variable left set is
%% not a stray rung, it is a rung that gets dialed.
-define(VARS, [?OPENAI_KEY, ?OPENAI_URL, ?REPLICATE_KEY, ?REPLICATE_URL,
               ?ELEVENLABS_KEY, ?ELEVENLABS_URL,
               "OPENAI_API_KEY", "OPENAI_BASE_URL", "REPLICATE_API_KEY",
               "ELEVENLABS_API_KEY", "AGORA_PREFER_LOCAL", "AGORA_HTTP_TIMEOUT_MS",
               "MLX_SERVE_BASE_URL", "OLLAMA_BASE_URL", "OLLAMA_HOST"]).

all() ->
    [an_image_rung_is_dialed_end_to_end,
     the_images_returned_settle_the_actual_cost,
     a_native_image_vendor_is_dialed_through_the_translator,
     a_speech_rung_is_dialed_end_to_end,
     a_native_speech_vendor_is_dialed_through_the_translator,
     the_image_route_dials_the_vendor,
     the_speech_route_dials_the_vendor,
     an_image_ceiling_refuses_the_rung_before_the_socket,
     an_image_vendor_that_fails_still_completes,
     a_speech_vendor_that_fails_still_completes].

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

init_per_testcase(_Case, Config) ->
    clear(),
    ok = apr_vendor:watch(self()),
    Config.

end_per_testcase(_Case, _Config) ->
    clear(),
    ok.

clear() -> lists:foreach(fun os:unsetenv/1, ?VARS).

%% --- image ------------------------------------------------------------------

an_image_rung_is_dialed_end_to_end(_Config) ->
    %% `paid_providers(image)' is `[openai, replicate]', so a keyed OpenAI is the first rung.
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> images(1) end),
    Completion = apr_router:complete(image, {obj, [{<<"prompt">>, <<"a heron">>}]}),

    paid = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    true = maps:get(dialed, Attempt),
    true = maps:get(ok, Attempt),
    <<"openai">> = maps:get(provider, Attempt),

    %% Image's own route, not text's — the modality is in the address.
    [Request] = apr_vendor:taken(),
    <<"POST">> = maps:get(method, Request),
    <<"/v1/images/generations">> = maps:get(path, Request),
    <<"Bearer ", ?KEY>> = header(<<"authorization">>, Request),
    {ok, Sent} = apr_json:decode(maps:get(body, Request)),
    <<"gpt-image-1">> = apr_json:get(<<"model">>, Sent),
    <<"a heron">> = apr_json:get(<<"prompt">>, Sent),

    %% ...and the vendor's artifact comes back to the caller.
    Response = apr_router:response(Completion),
    [Artifact] = apr_json:get(<<"data">>, Response),
    <<"https://vendor.example/heron-0.png">> = apr_json:get(<<"url">>, Artifact),
    ok.

the_images_returned_settle_the_actual_cost(_Config) ->
    %% Image bills per image, off `data', where text bills per token off `usage' — so this is
    %% a different settling rule and not the same assertion in another modality. Asking for
    %% three and being sent two settles at TWO: the vendor's answer is the billable fact.
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> images(2) end),
    Completion = apr_router:complete(image, {obj, [{<<"prompt">>, <<"a heron">>},
                                                   {<<"n">>, 3}]}),
    paid = apr_router:completion_tier(Completion),
    Actual = maps:get(actual, Completion),
    2.0 = maps:get(quantity, Actual),
    <<"image">> = maps:get(unit, Actual),
    false = maps:get(estimate, Actual),
    true = apr_cost:units(Actual) > 0.0,
    %% The projection was for three; the settlement is the smaller, measured number.
    3.0 = maps:get(quantity, maps:get(projected, attempt(paid, Completion))),
    ok.

a_native_image_vendor_is_dialed_through_the_translator(_Config) ->
    %% The second image rung. Replicate does not speak OpenAI's wire, so this is the pair the
    %% ladder could only ever *render* until there was a transport: converted out, POSTed to
    %% the model-addressed path the translator named, converted back into the media envelope.
    case apr_translate:enabled() of
        false ->
            {skip, "no translation port program built (agora:60 / cargo absent)"};
        true ->
            keyed(?REPLICATE_KEY, ?REPLICATE_URL),
            apr_vendor:answers(fun(_Request) -> replicate_answer() end),
            Completion = apr_router:complete(image, {obj, [{<<"prompt">>, <<"a heron">>}]}),

            paid = apr_router:completion_tier(Completion),
            <<"replicate">> = maps:get(provider, maps:get(backend, Completion)),
            true = maps:get(dialed, attempt(paid, Completion)),

            %% Replicate addresses the model in the path and nests the prompt under `input'.
            [Request] = apr_vendor:taken(),
            <<"/v1/models/black-forest-labs/flux-schnell/predictions">> =
                maps:get(path, Request),
            {ok, Sent} = apr_json:decode(maps:get(body, Request)),
            <<"a heron">> = apr_json:get(<<"prompt">>, apr_json:get(<<"input">>, Sent)),

            %% ...and the caller cannot tell from the envelope which vendor answered.
            Response = apr_router:response(Completion),
            <<"image.generation">> = apr_json:get(<<"object">>, Response),
            [Artifact] = apr_json:get(<<"data">>, Response),
            <<"https://replicate.delivery/heron.png">> = apr_json:get(<<"url">>, Artifact),
            <<"image/png">> = apr_json:get(<<"media_type">>, Artifact),
            ok
    end.

%% --- speech -----------------------------------------------------------------

a_speech_rung_is_dialed_end_to_end(_Config) ->
    %% `paid_providers(speech)' is `[elevenlabs, openai]' and ElevenLabs is native, so with
    %% only OpenAI keyed the ladder walks past an unconfigured first rung to a dialable one.
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> speech() end),
    Completion = apr_router:complete(speech, {obj, [{<<"input">>, <<"say something">>}]}),

    paid = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    true = maps:get(dialed, Attempt),
    true = maps:get(ok, Attempt),
    <<"openai">> = maps:get(provider, Attempt),

    [Request] = apr_vendor:taken(),
    <<"/v1/audio/speech">> = maps:get(path, Request),
    {ok, Sent} = apr_json:decode(maps:get(body, Request)),
    <<"gpt-4o-mini-tts">> = apr_json:get(<<"model">>, Sent),
    <<"say something">> = apr_json:get(<<"input">>, Sent),

    %% Speech bills per character of what was asked for — there is no `data' count to read
    %% back, so the settlement is the measured request and says so (`estimate => true').
    Actual = maps:get(actual, Completion),
    <<"character">> = maps:get(unit, Actual),
    13.0 = maps:get(quantity, Actual),
    true = maps:get(estimate, Actual),
    ok.

a_native_speech_vendor_is_dialed_through_the_translator(_Config) ->
    %% Speech's first rung, and the fourth live pair: ElevenLabs routes by *voice in the path*
    %% and answers with base64 audio rather than a URL, both of which are conversions that
    %% only matter once something dials.
    case apr_translate:enabled() of
        false ->
            {skip, "no translation port program built (agora:60 / cargo absent)"};
        true ->
            keyed(?ELEVENLABS_KEY, ?ELEVENLABS_URL),
            apr_vendor:answers(fun(_Request) -> elevenlabs_answer() end),
            Completion = apr_router:complete(
                           speech, {obj, [{<<"input">>, <<"say something">>}]}),

            paid = apr_router:completion_tier(Completion),
            <<"elevenlabs">> = maps:get(provider, maps:get(backend, Completion)),
            true = maps:get(dialed, attempt(paid, Completion)),

            [Request] = apr_vendor:taken(),
            <<"/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM/with-timestamps">> =
                maps:get(path, Request),
            {ok, Sent} = apr_json:decode(maps:get(body, Request)),
            <<"say something">> = apr_json:get(<<"text">>, Sent),
            <<"eleven_multilingual_v2">> = apr_json:get(<<"model_id">>, Sent),

            Response = apr_router:response(Completion),
            <<"speech.generation">> = apr_json:get(<<"object">>, Response),
            [Artifact] = apr_json:get(<<"data">>, Response),
            <<"YXVkaW8=">> = apr_json:get(<<"b64_json">>, Artifact),
            <<"audio/mpeg">> = apr_json:get(<<"media_type">>, Artifact),
            ok
    end.

%% --- over the router's own HTTP surface -------------------------------------

the_image_route_dials_the_vendor(Config) ->
    %% The production boot path for the modality formant's consolidation targets: the
    %% application's own listener and handler, nothing injected anywhere.
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> images(1) end),
    {200, Headers, Body} = post(?config(port, Config), "/v1/images/generations",
                                <<"{\"prompt\":\"a heron\"}">>),
    <<"paid">> = header_value(<<"x-agora-tier">>, Headers),
    <<"openai">> = header_value(<<"x-agora-provider">>, Headers),
    <<"gpt-image-1">> = header_value(<<"x-agora-model">>, Headers),
    {ok, Decoded} = apr_json:decode(Body),
    [_Artifact] = apr_json:get(<<"data">>, Decoded),
    [_Request] = apr_vendor:taken(),
    nomatch = binary:match(Body, list_to_binary(?KEY)),
    ok.

the_speech_route_dials_the_vendor(Config) ->
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> speech() end),
    {200, Headers, Body} = post(?config(port, Config), "/v1/audio/speech",
                                <<"{\"input\":\"say something\"}">>),
    <<"paid">> = header_value(<<"x-agora-tier">>, Headers),
    <<"openai">> = header_value(<<"x-agora-provider">>, Headers),
    {ok, Decoded} = apr_json:decode(Body),
    <<"speech.generation">> = apr_json:get(<<"object">>, Decoded),
    [_Request] = apr_vendor:taken(),
    nomatch = binary:match(Body, list_to_binary(?KEY)),
    ok.

%% --- and what stays true per modality ---------------------------------------

an_image_ceiling_refuses_the_rung_before_the_socket(_Config) ->
    %% An image is the most expensive unit on the table (8000 units against text's 0.06), so
    %% this is the rung a ceiling is most likely to stop — and the assertion is read at the
    %% socket: the vendor received NOTHING.
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> images(1) end),
    Completion = apr_router:complete(image, {obj, [{<<"prompt">>, <<"a heron">>},
                                                   {<<"budget_units">>, 10}]}),
    placeholder = apr_router:completion_tier(Completion),
    false = maps:get(dialed, attempt(paid, Completion)),
    [] = apr_vendor:taken(),

    %% The control: the same configuration without a ceiling does dial, so "nothing was
    %% received" is about the ceiling and not about the vendor being unreachable.
    Served = apr_router:complete(image, {obj, [{<<"prompt">>, <<"a heron">>}]}),
    paid = apr_router:completion_tier(Served),
    [_Request] = apr_vendor:taken(),
    ok.

an_image_vendor_that_fails_still_completes(_Config) ->
    %% Always-completes, per modality: a consumer replacing a working image ladder needs the
    %% degrade to be the placeholder image rather than an error, exactly as for text.
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> {503, #{}, <<"{\"error\":\"capacity\"}">>} end),
    Completion = apr_router:complete(image, {obj, [{<<"prompt">>, <<"a heron">>}]}),
    placeholder = apr_router:completion_tier(Completion),
    Attempt = attempt(paid, Completion),
    true = maps:get(dialed, Attempt),
    false = maps:get(ok, Attempt),
    {_, _} = binary:match(maps:get(reason, Attempt), <<"503">>),
    Response = apr_router:response(Completion),
    <<"image.generation">> = apr_json:get(<<"object">>, Response),
    [_Artifact] = apr_json:get(<<"data">>, Response),
    true = apr_cost:units(maps:get(actual, Completion)) == 0.0,
    ok.

a_speech_vendor_that_fails_still_completes(_Config) ->
    keyed(?OPENAI_KEY, ?OPENAI_URL),
    apr_vendor:answers(fun(_Request) -> {500, #{}, <<"{\"error\":\"boom\"}">>} end),
    Completion = apr_router:complete(speech, {obj, [{<<"input">>, <<"say something">>}]}),
    placeholder = apr_router:completion_tier(Completion),
    false = maps:get(ok, attempt(paid, Completion)),
    <<"speech.generation">> = apr_json:get(<<"object">>, apr_router:response(Completion)),
    true = apr_cost:units(maps:get(actual, Completion)) == 0.0,
    ok.

%% --- helpers ----------------------------------------------------------------

keyed(KeyVar, UrlVar) ->
    true = os:putenv(KeyVar, ?KEY),
    true = os:putenv(UrlVar, apr_vendor:base_url("/v1")),
    ok.

%% What an OpenAI-wire image vendor answers with: `Count' artifacts under `data', which is
%% what the image modality settles its cost off.
images(Count) ->
    Data = [{obj, [{<<"url">>, url(N)}, {<<"media_type">>, <<"image/png">>}]}
            || N <- lists:seq(0, Count - 1)],
    Body = apr_json:encode({obj, [{<<"id">>, <<"img-vendor">>},
                                  {<<"object">>, <<"image.generation">>},
                                  {<<"model">>, <<"gpt-image-1">>},
                                  {<<"data">>, Data}]}),
    {200, #{<<"content-type">> => <<"application/json">>}, Body}.

url(N) ->
    <<"https://vendor.example/heron-", (integer_to_binary(N))/binary, ".png">>.

speech() ->
    Body = apr_json:encode({obj, [{<<"id">>, <<"speech-vendor">>},
                                  {<<"object">>, <<"speech.generation">>},
                                  {<<"model">>, <<"gpt-4o-mini-tts">>},
                                  {<<"data">>, [{obj, [{<<"b64_json">>, <<"YXVkaW8=">>},
                                                       {<<"media_type">>,
                                                        <<"audio/mpeg">>}]}]}]}),
    {200, #{<<"content-type">> => <<"application/json">>}, Body}.

%% Replicate's own shape: the artifacts are bare URLs under `output'.
replicate_answer() ->
    Body = apr_json:encode({obj, [{<<"id">>, <<"pred_01">>},
                                  {<<"status">>, <<"succeeded">>},
                                  {<<"output">>,
                                   [<<"https://replicate.delivery/heron.png">>]}]}),
    {200, #{<<"content-type">> => <<"application/json">>}, Body}.

%% ElevenLabs' own shape: base64 audio, with the alignment block a caller never sees.
elevenlabs_answer() ->
    Body = apr_json:encode({obj, [{<<"request_id">>, <<"req_01">>},
                                  {<<"audio_base64">>, <<"YXVkaW8=">>}]}),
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

post(Port, Path, Body) ->
    URL = "http://127.0.0.1:" ++ integer_to_list(Port) ++ Path,
    {ok, {{_Vsn, Status, _Reason}, Headers, Answer}} =
        httpc:request(post, {URL, [], "application/json", Body}, [],
                      [{body_format, binary}]),
    {Status, [{list_to_binary(N), list_to_binary(V)} || {N, V} <- Headers], Answer}.
