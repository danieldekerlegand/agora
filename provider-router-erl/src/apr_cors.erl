%%% @doc Which web pages may use this router: none, until the operator lists an origin — the Erlang
%%% mirror of `cors.py', run as cowboy middleware ahead of the routes.
%%%
%%% A browser runs whatever page its user opens, and lets that page send a request to any address
%%% the browser can reach, this router included. The browser hides the answer but not the request,
%%% so without a check any page could spend the router's keys. Every request a page makes that is
%%% more than a read carries an `Origin' header, so one from an unlisted origin is refused here,
%%% before it reaches a route. A caller that is not a page sends no `Origin' and is not affected.
%%%
%%% `AGORA_ALLOWED_ORIGINS' lists the origins to serve, comma-separated and exact, with no
%%% wildcard. A listed page can do whatever any other caller can, spending included, and may read
%%% the answers.
%%%
%%% The setting comes from the process environment and not the env file, so no request reads a file
%%% for it.
-module(apr_cors).
-behaviour(cowboy_middleware).

-export([execute/2, allowed_origins/1]).

-spec execute(cowboy_req:req(), cowboy_middleware:env()) ->
          {ok, cowboy_req:req(), cowboy_middleware:env()} | {stop, cowboy_req:req()}.
execute(Req0, Env) ->
    Origins = allowed_origins(os:getenv("AGORA_ALLOWED_ORIGINS", "")),
    %% Even a refusal varies, so a cache never gives a listed page one that lacks permission.
    Req = case Origins of
              [] -> Req0;
              _ -> cowboy_req:set_resp_header(<<"vary">>, <<"Origin">>, Req0)
          end,
    Origin = cowboy_req:header(<<"origin">>, Req),
    case lists:member(Origin, Origins) of
        true -> granted(cowboy_req:set_resp_headers(grant(Origin), Req), Env);
        false when Origin =:= undefined -> {ok, Req, Env};
        false -> unlisted(cowboy_req:method(Req), Req, Env)
    end.

%% An unlisted page may still send a read. None of these spends, and the answer is unreadable.
unlisted(Method, Req, Env)
  when Method =:= <<"GET">>; Method =:= <<"HEAD">>; Method =:= <<"OPTIONS">> ->
    {ok, Req, Env};
unlisted(_Method, Req, _Env) ->
    Refusal = <<"this router does not serve pages from this origin; "
                "list it in AGORA_ALLOWED_ORIGINS">>,
    {stop, cowboy_req:reply(403, #{<<"content-type">> => <<"application/json">>},
                            apr_json:encode({obj, [{<<"detail">>, Refusal}]}), Req)}.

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
