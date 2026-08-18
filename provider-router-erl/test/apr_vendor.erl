%%% @doc A vendor, for the tests: an OpenAI-wire HTTP server on loopback that a rung can
%%% actually be dialed at.
%%%
%%% Every other suite stands a vendor in with an *injected* transport, which is the right
%%% instrument for asking what the ladder does with an answer. It cannot ask the question
%%% {@link apr_transport} exists to answer — whether the shipped default puts bytes on a
%%% socket — because injecting a transport is precisely what replaces the shipped one. So this
%%% is a real server, reached over a real TCP connection, at an address the router resolves
%%% from `AGORA_PROVIDER_OPENAI_BASE_URL' like any other.
%%%
%%% It is deliberately dumb: {@link answers/1} sets what the next request gets (a fun, so a
%%% case can answer differently per request), and every request it receives is forwarded to
%%% the watching process so a case can assert on the bytes the router sent — the method, the
%%% path, the `authorization' header it built out of the configured key, and the payload with
%%% the resolved model in it.
-module(apr_vendor).
-behaviour(cowboy_handler).

-export([start/0, stop/0, base_url/1, port/0, closed_port/0,
         answers/1, completion/0, watch/1, taken/0]).
-export([init/2]).

-define(LISTENER, apr_vendor_listener).
-define(ANSWER, {?MODULE, answer}).
-define(WATCHER, {?MODULE, watcher}).

-type request() :: #{method := binary(), path := binary(), headers := map(), body := binary()}.
-type answer() :: {non_neg_integer(), map(), iodata()}.

-export_type([request/0, answer/0]).

%% @doc Start the vendor on an OS-assigned port. Idempotent within a suite.
-spec start() -> {ok, inet:port_number()}.
start() ->
    Dispatch = cowboy_router:compile([{'_', [{'_', ?MODULE, []}]}]),
    {ok, _Pid} = cowboy:start_clear(?LISTENER, [{port, 0}], #{env => #{dispatch => Dispatch}}),
    persistent_term:put(?ANSWER, fun(_Request) -> completion() end),
    {ok, port()}.

-spec stop() -> ok.
stop() ->
    _ = persistent_term:erase(?ANSWER),
    _ = persistent_term:erase(?WATCHER),
    cowboy:stop_listener(?LISTENER).

-spec port() -> inet:port_number().
port() -> ranch:get_port(?LISTENER).

%% @doc The vendor's OpenAI base URL, `Suffix' being the vendor-relative prefix ("/v1").
-spec base_url(string()) -> string().
base_url(Suffix) -> "http://127.0.0.1:" ++ integer_to_list(port()) ++ Suffix.

%% @doc An address on loopback that nothing is listening at — a refused connection, with no
%% DNS lookup and no packet leaving the box.
-spec closed_port() -> inet:port_number().
closed_port() ->
    {ok, Socket} = gen_tcp:listen(0, [{ip, {127, 0, 0, 1}}]),
    {ok, Port} = inet:port(Socket),
    ok = gen_tcp:close(Socket),
    Port.

%% @doc Answer every subsequent request with `Fun(Request)'.
-spec answers(fun((request()) -> answer())) -> ok.
answers(Fun) -> persistent_term:put(?ANSWER, Fun).

%% @doc The stock OpenAI chat completion this vendor answers with unless told otherwise.
%% Carries a `usage' block, so a case can check the response settled the *actual* cost.
-spec completion() -> answer().
completion() ->
    Body = apr_json:encode(
             {obj, [{<<"id">>, <<"chatcmpl-vendor">>},
                    {<<"object">>, <<"chat.completion">>},
                    {<<"model">>, <<"gpt-4o-mini">>},
                    {<<"choices">>,
                     [{obj, [{<<"index">>, 0},
                             {<<"message">>, {obj, [{<<"role">>, <<"assistant">>},
                                                    {<<"content">>, <<"hello from the wire">>}]}},
                             {<<"finish_reason">>, <<"stop">>}]}]},
                    {<<"usage">>, {obj, [{<<"prompt_tokens">>, 11},
                                         {<<"completion_tokens">>, 7},
                                         {<<"total_tokens">>, 18}]}}]}),
    {200, #{<<"content-type">> => <<"application/json">>}, Body}.

%% @doc Send every request this vendor receives to `Pid', as `{vendor_request, Request}'.
-spec watch(pid()) -> ok.
watch(Pid) -> persistent_term:put(?WATCHER, Pid).

%% @doc Every request the vendor has received since the last drain, in arrival order.
%% Called by the watching process itself, so an empty list is the assertion "nothing dialed".
-spec taken() -> [request()].
taken() -> taken([]).

taken(Acc) ->
    receive
        {vendor_request, Request} -> taken([Request | Acc])
    after 50 ->
        lists:reverse(Acc)
    end.

%% --- the server -------------------------------------------------------------

-spec init(cowboy_req:req(), State) -> {ok, cowboy_req:req(), State}.
init(Req0, State) ->
    {Body, Req1} = read_body(Req0, <<>>),
    Request = #{method => cowboy_req:method(Req1), path => cowboy_req:path(Req1),
                headers => cowboy_req:headers(Req1), body => Body},
    notify(Request),
    {Status, Headers, Answer} = (persistent_term:get(?ANSWER))(Request),
    {ok, cowboy_req:reply(Status, Headers, Answer, Req1), State}.

read_body(Req0, Acc) ->
    case cowboy_req:read_body(Req0) of
        {ok, Chunk, Req} -> {<<Acc/binary, Chunk/binary>>, Req};
        {more, Chunk, Req} -> read_body(Req, <<Acc/binary, Chunk/binary>>)
    end.

notify(Request) ->
    case persistent_term:get(?WATCHER, undefined) of
        undefined -> ok;
        Pid -> Pid ! {vendor_request, Request}, ok
    end.
