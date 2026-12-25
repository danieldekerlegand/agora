%%% @doc The OTP application callback: boot the embedded cowboy listener, then the
%%% supervision tree. The listener answers the full `app.py` route set (US-1); the
%%% supervision tree grows into the sacred ladder in US-2.
-module(agora_provider_router_app).
-behaviour(application).

-export([start/2, stop/1]).

%% The cowboy listener's ref — the ct suite reads its assigned port via `ranch:get_port/1`.
-define(LISTENER, agora_provider_router_listener).

-spec start(application:start_type(), term()) -> {ok, pid()} | {error, term()}.
start(_StartType, _StartArgs) ->
    Dispatch = apr_routes:dispatch(),
    {ok, _} = cowboy:start_clear(
                ?LISTENER,
                [{port, apr:port()}],
                #{env => #{dispatch => Dispatch},
                  %% HTTP/2 would hold 8 MB of a stream for a slow client, and deliver it after
                  %% the grant had ended. apr_grant_stream waits for this to clear instead. The
                  %% limit for the whole connection is out of reach, since clearing that one would
                  %% let through streams that still have something waiting.
                  max_stream_buffer_size => 1,
                  max_connection_buffer_size => 1 bsl 60,
                  %% A subscriber only listens, so what is sent to it has to count as use.
                  reset_idle_timeout_on_send => true,
                  stream_handlers => [apr_grant_stream, cowboy_stream_h],
                  middlewares => [apr_cors, cowboy_router, cowboy_handler]}),
    agora_provider_router_sup:start_link().

-spec stop(term()) -> ok.
stop(_State) ->
    _ = cowboy:stop_listener(?LISTENER),
    ok.
