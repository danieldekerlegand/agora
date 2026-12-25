%%% @doc cowboy handler for the five generation POSTs — the Erlang mirror of `app.py::_generate'.
%%%
%%% One response shape for every modality: the upstream body verbatim with one addition, an
%%% `agora' key (mirrored into `X-Agora-*' headers) carrying the resolved tier, provider,
%%% model, the rungs that were tried, and the projected and actual cost. An OpenAI client
%%% ignores the extra key; the conformance console reads it to show which tier served a
%%% request and what it cost, without having to trust a header surviving CORS.
%%%
%%% A request's budget id (`budget_id' or `X-Agora-Budget-Id') travels the two ways the
%%% ceiling does and names the running total the ceiling bounds, so one declared ceiling holds
%%% across calls and across providers rather than being granted afresh every request
%%% ({@link apr_budget}).
%%%
%%% A request's spend ceiling (KCB §5) rides in the body as `budget_units' or in the
%%% `X-Agora-Budget-Units' header — the header exists because a stock OpenAI SDK will not let
%%% a caller add an unknown body key. The body wins when both are present.
%%%
%%% A malformed body or an unreadable ceiling is a **422**, not a silently-unbudgeted request:
%%% the whole point of the ceiling is that a caller who states one is not billed as if they
%%% had not. Every other failure is a ladder concern and cannot reach here — the walk always
%%% completes.
%%%
%%% Anything but a POST is a 405 before the body is read. A browser sends a GET or an OPTIONS for
%%% any page that asks, and {@link apr_cors} lets those through because no read spends.
-module(apr_generate_handler).
-behaviour(cowboy_handler).

-export([init/2]).

-spec init(cowboy_req:req(), State) -> {ok, cowboy_req:req(), State} when State :: map().
init(Req, State) ->
    Replied = case cowboy_req:method(Req) of
                  <<"POST">> -> posted(maps:get(modality, State), Req);
                  _ -> not_allowed(Req)
              end,
    {ok, Replied, State}.

posted(Modality, Req0) ->
    {Body, Req} = read_body(Req0, <<>>),
    case decode_request(Body, Req) of
        {ok, Payload, Options} -> generate(Modality, Payload, Options, Req);
        {error, Message} -> unprocessable(Message, Req)
    end.

generate(Modality, Payload, Options, Req) ->
    try apr_router:complete(Modality, Payload, Options) of
        Completion ->
            Replied = ok_response(Completion, Req),
            %% ...and only then tell the bus (KCB §4). After the reply, so a subscriber can
            %% never be on the caller's critical path, and guarded inside `announce', so it
            %% can never turn a served request into a failed one.
            ok = apr_events:announce(Modality, Payload, Completion),
            Replied
    catch
        %% The body's ceiling and budget id are parsed inside the walk (both are stripped
        %% from the payload there), so an unreadable one surfaces here rather than at decode
        %% time. Either is a 422 — the whole point of stating one is that a caller who did is
        %% not billed as if they had not.
        throw:{ceiling_error, Message} -> unprocessable(Message, Req);
        throw:{budget_id_error, Message} -> unprocessable(Message, Req)
    end.

ok_response(Completion, Req) ->
    %% The upstream body verbatim, plus one key — `put/3' keeps the relayed order and, like
    %% Python's `{**response, "agora": ...}', replaces rather than duplicates an `agora' key
    %% a provider improbably sent us.
    Response = apr_router:response(Completion),
    Body = apr_json:encode(apr_json:put(<<"agora">>, apr_router:routing(Completion), Response)),
    #{backend := Backend, actual := Actual} = Completion,
    Headers =
        #{<<"content-type">> => <<"application/json">>,
          <<"x-agora-tier">> => atom_to_binary(maps:get(tier, Backend), utf8),
          <<"x-agora-provider">> => maps:get(provider, Backend),
          <<"x-agora-model">> => maps:get(model, Backend),
          <<"x-agora-cost-units">> =>
              list_to_binary(apr_cost:fmt_g(apr_cost:units(Actual)))},
    cowboy_req:reply(200, Headers, Body, Req).

unprocessable(Message, Req) ->
    detail(422, #{}, Message, Req).

not_allowed(Req) ->
    detail(405, #{<<"allow">> => <<"POST">>}, <<"Method Not Allowed">>, Req).

detail(Status, Headers, Message, Req) ->
    cowboy_req:reply(Status, Headers#{<<"content-type">> => <<"application/json">>},
                     apr_json:encode({obj, [{<<"detail">>, Message}]}), Req).

%% The body must be a JSON object (`app.py' types the payload as one), and the header ceiling
%% is parsed here so junk in it is refused with the same 422 as junk in the body.
decode_request(Body, Req) ->
    case apr_json:decode(empty_as_object(Body)) of
        {ok, {obj, _} = Payload} ->
            case header_budget(Req) of
                {ok, Budget} -> {ok, Payload, Budget};
                {error, Message} -> {error, Message}
            end;
        {ok, _NotAnObject} ->
            {error, <<"request body must be a JSON object">>};
        {error, _Reason} ->
            {error, <<"request body must be valid JSON">>}
    end.

empty_as_object(<<>>) -> <<"{}">>;
empty_as_object(Body) -> Body.

%% The header ceiling and the header budget id, parsed here so junk in either is refused with
%% the same 422 as junk in the body ({@link apr_budget}).
header_budget(Req) ->
    try {ok, apr_budget:options(header_value(apr_cost:budget_header(), Req,
                                             fun apr_cost:parse_ceiling/1),
                                header_value(apr_budget:budget_id_header(), Req,
                                             fun apr_budget:parse_budget_id/1))}
    catch
        throw:{ceiling_error, Message} -> {error, Message};
        throw:{budget_id_error, Message} -> {error, Message}
    end.

header_value(Header, Req, Parse) ->
    case cowboy_req:header(string:lowercase(Header), Req, undefined) of
        undefined -> undefined;
        Raw -> Parse(Raw)
    end.

read_body(Req0, Acc) ->
    case cowboy_req:read_body(Req0) of
        {ok, Data, Req} -> {<<Acc/binary, Data/binary>>, Req};
        {more, Data, Req} -> read_body(Req, <<Acc/binary, Data/binary>>)
    end.
