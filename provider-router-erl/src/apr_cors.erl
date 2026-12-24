%%% @doc Letting a page on another origin call this router, when the operator lists that origin —
%%% the Erlang mirror of `cors.py', run as cowboy middleware ahead of the routes.
%%%
%%% A browser keeps a page from reading another origin's answers unless the server agrees. This
%%% router agrees to nothing by default: it may hold vendor keys, and a page that can reach it
%%% can spend them. `AGORA_ALLOWED_ORIGINS' lists the origins to trust, comma-separated and
%%% exact. There is no wildcard. With it unset, every answer is what it was before this module
%%% existed.
-module(apr_cors).
-behaviour(cowboy_middleware).

-export([execute/2, allowed_origins/1]).

-define(ALLOWED_ORIGINS_ENV, "AGORA_ALLOWED_ORIGINS").

-spec execute(cowboy_req:req(), cowboy_middleware:env()) ->
          {ok, cowboy_req:req(), cowboy_middleware:env()} | {stop, cowboy_req:req()}.
execute(Req, Env) ->
    case cowboy_req:header(<<"origin">>, Req) of
        undefined ->
            {ok, Req, Env};
        Origin ->
            case lists:member(Origin, allowed_origins(apr_config:ladder_env(apr_config:from_env()))) of
                false -> {ok, Req, Env};
                true -> granted(cowboy_req:set_resp_headers(grant(Origin), Req), Env)
            end
    end.

%% @doc The origins the environment lists. A trailing slash is dropped, since no browser sends one.
-spec allowed_origins(#{string() => string()}) -> [binary()].
allowed_origins(Env) ->
    Listed = string:split(maps:get(?ALLOWED_ORIGINS_ENV, Env, ""), ",", all),
    [unicode:characters_to_binary(Item)
     || Raw <- Listed, Item <- [string:trim(string:trim(Raw), trailing, "/")], Item =/= ""].

granted(Req, Env) ->
    Asked = cowboy_req:header(<<"access-control-request-method">>, Req),
    case {cowboy_req:method(Req), Asked} of
        {<<"OPTIONS">>, Method} when Method =/= undefined ->
            {stop, cowboy_req:reply(204, preflight(Req), Req)};
        _ ->
            {ok, Req, Env}
    end.

preflight(Req) ->
    Allowed = #{<<"access-control-allow-methods">> => <<"GET, POST">>},
    case cowboy_req:header(<<"access-control-request-headers">>, Req) of
        undefined -> Allowed;
        Headers -> Allowed#{<<"access-control-allow-headers">> => Headers}
    end.

%% The headers that let `Origin' read an answer, the `X-Agora-*' ones included.
grant(Origin) ->
    #{<<"access-control-allow-origin">> => Origin,
      <<"access-control-expose-headers">> => <<"*">>,
      <<"vary">> => <<"Origin">>}.
