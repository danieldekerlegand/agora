%%% @doc Capability grants — `koine/specs/capability-bus.md' §5.
%%%
%%% "Invocation requires a capability token naming the granted verb + scope —
%%% `invoke:compose', `subscribe:world/consensus-reality', `fetch:asset'. Grants are
%%% per-capability, per-world, and carry a spend ceiling (`budget_units')."
%%%
%%% This module fixes only the *shape* the spec fixes: parsing a grant, deciding whether it
%%% covers a (verb, scope) pair, and reading its ceiling. Issuance, rotation and identity
%%% providers live in the hosting org's infra (§5) — the router is a relying party, never an
%%% issuer, so it accepts a presented grant at face value and enforces what the grant says.
%%%
%%% Two deliberate choices:
%%%
%%% * **A missing grant is a refusal, not an unbounded permission.** `subscribe' with no grant
%%%   is `403', exactly as an unparseable `budget_units' ceiling is a `422' rather than "no
%%%   ceiling" ({@link apr_cost:parse_ceiling/1}). Both are the same rule: an authorization
%%%   input the caller failed to state can never widen what the caller may do.
%%% * **The ceiling is parsed by {@link apr_cost:parse_ceiling/1}**, so a grant's spend limit
%%%   and a request's spend limit are the same scalar, read the same way, clamped the same way.
%%%   A cross-project chain (§5) is only bounded if the two agree on what a unit is.
%%%
%%% A grant may state its own end, `expires_at' (§5, GOV-1), and is refused from that instant by
%%% this router's clock. One that states no end has none here: the router does not supply one.
-module(apr_grant).

-export([parse/1, permits/3, required_scope/1, verb/1, scope/1, ceiling/1, token/1,
         remaining/1]).

%% §5 fixes the form of `expires_at' as KGP §3.2's: UTC, `Z', milliseconds, and a year of four
%% digits or, past 9999, a sign and six. The signed years before 0 are not read: no grant has one.
-define(INSTANT, "^([0-9]{4}|[+][0-9]{6})-([0-9]{2})-([0-9]{2})"
                 "T([0-9]{2}):([0-9]{2}):([0-9]{2})[.]([0-9]{3})Z$").
-define(EPOCH_SECONDS, 62167219200).

-type grant() :: #{verb := binary(), scope := binary(), budget_units := float() | undefined,
                   %% When it ends, in ms since the epoch.
                   ends_at := integer() | undefined}.

-export_type([grant/0]).

%% The verbs of §4. `discover' and `describe' are unauthenticated reads and never appear in a
%% grant the router checks, but they parse so an over-broad token is rejected as "not covering
%% this scope" rather than as a syntax error the caller cannot act on.
-define(VERBS, [<<"subscribe">>, <<"fetch">>, <<"invoke">>, <<"discover">>, <<"describe">>]).

%% @doc Parse a presented grant: a token binary (`<<"subscribe:world/x">>') or an object
%% carrying `scope' (optionally split into `verb' + `scope') and an optional `budget_units' and
%% `expires_at'. The object may also come as JSON text, which is how a header carries one.
%%
%% The error carries the HTTP status the surface should answer with: a grant that is absent,
%% ended or too narrow is `403' (the caller is not authorized), a grant that is malformed is `422' (the
%% caller sent something unreadable).
-spec parse(term()) -> {ok, grant()} | {error, 403 | 422, binary()}.
parse(undefined) -> {error, 403, missing_message()};
parse(null) -> {error, 403, missing_message()};
parse(<<>>) -> {error, 403, missing_message()};
parse(<<"{", _/binary>> = Json) ->
    case apr_json:decode(Json) of
        {ok, Object} -> parse(Object);
        {error, _Reason} -> {error, 422, <<"a grant object must be valid JSON">>}
    end;
parse(Token) when is_binary(Token) ->
    from_token(Token, undefined, undefined);
parse(Object) when is_map(Object); is_tuple(Object) ->
    case grant_token(Object) of
        undefined ->
            {error, 422, <<"a grant must carry a \"scope\" like \"subscribe:world/<world>\"">>};
        Token ->
            try apr_cost:parse_ceiling(apr_json:get(<<"budget_units">>, Object)) of
                Ceiling -> until(apr_json:get(<<"expires_at">>, Object), Token, Ceiling)
            catch
                throw:{ceiling_error, Message} -> {error, 422, Message}
            end
    end;
parse(_Other) ->
    {error, 422, <<"a grant must be a capability token or an object">>}.

%% `{"scope": "subscribe:world/x"}' and `{"verb": "subscribe", "scope": "world/x"}' are the
%% same grant spelled two ways — the bus accepts both so a caller need not know which half of
%% the token the router splits on.
grant_token(Object) ->
    case apr_json:get(<<"scope">>, Object) of
        Scope when is_binary(Scope), Scope =/= <<>> ->
            case apr_json:get(<<"verb">>, Object) of
                Verb when is_binary(Verb), Verb =/= <<>> -> <<Verb/binary, ":", Scope/binary>>;
                _ -> Scope
            end;
        _ -> undefined
    end.

until(undefined, Token, Ceiling) ->
    from_token(Token, Ceiling, undefined);
until(ExpiresAt, Token, Ceiling) ->
    case instant(ExpiresAt) of
        undefined ->
            {error, 422, <<"a grant's \"expires_at\" is a UTC instant like "
                           "\"2026-07-17T12:00:00.000Z\"">>};
        EndsAt ->
            case EndsAt =< erlang:system_time(millisecond) of
                true -> {error, 403, <<"the grant ended at ", ExpiresAt/binary>>};
                false -> from_token(Token, Ceiling, EndsAt)
            end
    end.

%% Milliseconds since the epoch, or `undefined' for anything not in the fixed form.
instant(Text) when is_binary(Text) ->
    case re:run(Text, ?INSTANT, [dollar_endonly, {capture, all_but_first, binary}]) of
        {match, Parts} ->
            [Year, Month, Day, Hour, Minute, Second, Ms] = [binary_to_integer(P) || P <- Parts],
            Signed = binary:first(Text) =:= $+,
            case calendar:valid_date(Year, Month, Day) andalso Hour < 24 andalso Minute < 60
                 andalso Second < 60 andalso Signed =:= (Year > 9999) of
                true ->
                    Seconds = calendar:datetime_to_gregorian_seconds(
                                {{Year, Month, Day}, {Hour, Minute, Second}}),
                    (Seconds - ?EPOCH_SECONDS) * 1000 + Ms;
                false -> undefined
            end;
        nomatch -> undefined
    end;
instant(_Other) -> undefined.

from_token(Token, Ceiling, EndsAt) ->
    case binary:split(Token, <<":">>) of
        [Verb, Scope] when Scope =/= <<>> ->
            case lists:member(Verb, ?VERBS) of
                true -> {ok, #{verb => Verb, scope => Scope, budget_units => Ceiling,
                               ends_at => EndsAt}};
                false -> {error, 422, <<"unknown grant verb \"", Verb/binary, "\"">>}
            end;
        _ ->
            {error, 422, <<"a grant token is \"<verb>:<scope>\", not \"", Token/binary, "\"">>}
    end.

missing_message() ->
    <<"a capability grant is required (capability-bus.md §5)"/utf8>>.

%% @doc Whether `Grant' covers `Verb' on `Scope'.
%%
%% A granted scope of `*' covers everything and one ending `/*' covers its subtree — the same
%% `world_pattern' spelling the manifest publishes for a world-agnostic producer (delta J), so
%% "subscribe to every world" is expressible without enumerating worlds.
-spec permits(grant(), binary(), binary()) -> boolean().
permits(#{verb := Granted, scope := Scope}, Verb, Wanted) ->
    Granted =:= Verb andalso scope_matches(Scope, Wanted).

scope_matches(<<"*">>, _Wanted) -> true;
scope_matches(Scope, Wanted) ->
    Size = byte_size(Scope),
    case Size >= 2 andalso binary:part(Scope, Size - 2, 2) =:= <<"/*">> of
        true ->
            Prefix = binary:part(Scope, 0, Size - 1),
            binary:longest_common_prefix([Prefix, Wanted]) =:= byte_size(Prefix);
        false ->
            Scope =:= Wanted
    end.

%% @doc The scope a subscription to `Topic' needs granting for: a world topic keeps its
%% `world/<world>' spelling (§5's own example), a capability topic reduces to the capability
%% name (`subscribe:generate.image'), matching how `invoke' grants are spelled in the manifest.
-spec required_scope(binary()) -> binary().
required_scope(<<"world/", _Rest/binary>> = Topic) -> Topic;
required_scope(<<"capability/", Name/binary>>) -> Name;
required_scope(Topic) -> Topic.

-spec verb(grant()) -> binary().
verb(#{verb := Verb}) -> Verb.

-spec scope(grant()) -> binary().
scope(#{scope := Scope}) -> Scope.

%% @doc The grant's spend ceiling in budget units, or `undefined' for an unbounded grant.
-spec ceiling(grant()) -> float() | undefined.
ceiling(#{budget_units := Ceiling}) -> Ceiling.

%% @doc How many milliseconds the grant has left, `0' once it has ended, or `infinity' for one
%% that states no end.
-spec remaining(grant()) -> non_neg_integer() | infinity.
remaining(#{ends_at := undefined}) -> infinity;
remaining(#{ends_at := EndsAt}) -> max(0, EndsAt - erlang:system_time(millisecond)).

%% @doc The grant back in its token spelling — what a log line or a refusal quotes.
-spec token(grant()) -> binary().
token(#{verb := Verb, scope := Scope}) -> <<Verb/binary, ":", Scope/binary>>.
