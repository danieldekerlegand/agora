%%% @doc Letting a page on another origin read this router's answers, when the operator lists it —
%%% the Erlang mirror of `cors.py', run as cowboy middleware ahead of the routes.
%%%
%%% A browser keeps a page from reading another origin's answers unless the server agrees. By
%%% default this router agrees to nothing. `AGORA_ALLOWED_ORIGINS' lists the origins that may,
%%% comma-separated and exact, with no wildcard. A listed page can do whatever any other caller
%%% can, spending included.
%%%
%%% This is not a guard on the router's keys. A page that is not listed still cannot read an
%%% answer, but a browser will send some requests without asking first, and the router serves them.
%%%
%%% The setting comes from the process environment and not the env file, so no request reads a file
%%% for it.
-module(apr_cors).
-behaviour(cowboy_middleware).

-export([execute/2, allowed_origins/1]).

-spec execute(cowboy_req:req(), cowboy_middleware:env()) ->
          {ok, cowboy_req:req(), cowboy_middleware:env()} | {stop, cowboy_req:req()}.
execute(Req, Env) ->
    case allowed_origins(os:getenv("AGORA_ALLOWED_ORIGINS", "")) of
        [] ->
            {ok, Req, Env};
        Origins ->
            %% Even a refusal varies, so a cache never gives a listed page one that lacks permission.
            Varied = cowboy_req:set_resp_header(<<"vary">>, <<"Origin">>, Req),
            Origin = cowboy_req:header(<<"origin">>, Req),
            case lists:member(Origin, Origins) of
                false -> {ok, Varied, Env};
                true -> granted(cowboy_req:set_resp_headers(grant(Origin), Varied), Env)
            end
    end.

%% @doc The listed origins. A trailing slash is dropped, since no browser sends one.
-spec allowed_origins(string()) -> [binary()].
allowed_origins(Listed) ->
    [unicode:characters_to_binary(Item)
     || Raw <- string:split(Listed, ",", all),
        Item <- [string:trim(string:trim(Raw), trailing, "/")], Item =/= ""].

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
    case cowboy_req:header(<<"access-control-request-headers">>, Req, <<>>) of
        <<>> -> Allowed;
        Headers -> Allowed#{<<"access-control-allow-headers">> => Headers}
    end.

%% The second one covers the `X-Agora-*' headers.
grant(Origin) ->
    #{<<"access-control-allow-origin">> => Origin,
      <<"access-control-expose-headers">> => <<"*">>}.
