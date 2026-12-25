%%% @doc The last check on a grant: made by the process that writes to the socket, as it is about
%%% to write.
%%%
%%% A client may read as slowly as it likes, so an event can wait a long time between being sent
%%% by its handler and being written. Checked any earlier, a grant could end in between and the
%%% event would still go out. So the handler hands over the event with its grant ({@link send/3}),
%%% and this stream handler, which runs in the connection's own process, writes it or drops it.
%%%
%%% Over HTTP/2 cowboy also buffers what the client's window has no room for yet. While it holds
%%% anything, the next event is kept here, and is checked once the buffer is empty.
%%%
%%% It also writes the comment that keeps a quiet stream open ({@link keep_open/1}), but adds none to
%%% a buffer that the client is not emptying.
%%%
%%% What had begun to be written when the grant ended is finished: a stream cannot take half an
%%% event back. Two cases are not covered. Over HTTP/2, an event given to cowboy while its buffer is
%%% empty but the client's window has no room is kept there whole, and goes out when the window
%%% opens: at most one for each stream. And a client that asks for a second stream while the first is
%%% still open on the same HTTP/1.1 connection gets the second only when the first closes, however
%%% late that is, because cowboy keeps its answer back out of reach of this module.
-module(apr_grant_stream).
-behaviour(cowboy_stream).

-export([send/3, keep_open/1]).
-export([init/3, data/4, info/3, terminate/3, early_error/5]).

%% `held' is the event waiting for the buffer to empty.
-record(state, {next, full = false :: boolean(), held = none :: none | tuple()}).

%% Write an event, unless its grant has ended by then. Returns once it is written or dropped.
-spec send(iodata(), apr_grant:grant(), cowboy_req:req()) -> ok.
send(Frame, Grant, #{pid := Connection} = Req) ->
    ok = cowboy_req:cast({granted, self(), Grant, Frame}, Req),
    receive {data_ack, Connection} -> ok end.

%% Write a comment, which clients ignore, so that a stream with nothing to say is not taken for a
%% dead one. Over HTTP/2 a client that has stopped reading is sent these too, until its window is
%% full: only then can it be told from one that listens, and its connection left to time out.
-spec keep_open(cowboy_req:req()) -> ok.
keep_open(Req) ->
    cowboy_req:cast(keep_open, Req).

init(StreamID, Req, Opts) ->
    {Commands, Next} = cowboy_stream:init(StreamID, Req, Opts),
    {Commands, #state{next = Next}}.

data(StreamID, IsFin, Data, #state{next = Next0} = State) ->
    {Commands, Next} = cowboy_stream:data(StreamID, IsFin, Data, Next0),
    {Commands, State#state{next = Next}}.

info(_StreamID, {granted, _From, _Grant, _Frame} = Event, #state{full = true} = State) ->
    {[], State#state{held = Event}};
info(StreamID, {granted, From, Grant, Frame}, State) ->
    case apr_grant:remaining(Grant) of
        0 ->
            From ! {data_ack, self()},
            {[], State};
        _Left ->
            pass(StreamID, {data, From, nofin, Frame}, State)
    end;
info(_StreamID, keep_open, #state{full = true} = State) ->
    {[], State};
info(StreamID, keep_open, State) ->
    pass(StreamID, {data, nofin, <<":\n\n">>}, State);
info(StreamID, {alarm, stream_buffer_full, on} = Alarm, State) ->
    pass(StreamID, Alarm, State#state{full = true});
info(StreamID, {alarm, stream_buffer_full, off} = Alarm, #state{held = Held} = State0) ->
    {Commands, State} = pass(StreamID, Alarm, State0#state{full = false, held = none}),
    case Held of
        none ->
            {Commands, State};
        _Event ->
            {More, Last} = info(StreamID, Held, State),
            {Commands ++ More, Last}
    end;
info(StreamID, Info, State) ->
    pass(StreamID, Info, State).

pass(StreamID, Info, #state{next = Next0} = State) ->
    {Commands, Next} = cowboy_stream:info(StreamID, Info, Next0),
    {Commands, State#state{next = Next}}.

terminate(StreamID, Reason, #state{next = Next}) ->
    cowboy_stream:terminate(StreamID, Reason, Next).

early_error(StreamID, Reason, PartialReq, Resp, Opts) ->
    cowboy_stream:early_error(StreamID, Reason, PartialReq, Resp, Opts).
