%%% @doc Which origins `AGORA_ALLOWED_ORIGINS' lists. What a listed page is answered is pinned to
%%% the Python router's bytes by the corpus's `browser' environment (`apr_conformance_SUITE').
-module(apr_cors_tests).

-include_lib("eunit/include/eunit.hrl").

nothing_is_listed_by_default_test() ->
    ?assertEqual([], apr_cors:allowed_origins(#{})),
    ?assertEqual([], apr_cors:allowed_origins(#{"AGORA_ALLOWED_ORIGINS" => " , "})).

the_list_is_split_and_trimmed_test() ->
    ?assertEqual([<<"http://localhost:5173">>, <<"https://a.example">>],
                 apr_cors:allowed_origins(
                   #{"AGORA_ALLOWED_ORIGINS" => " http://localhost:5173/ ,, https://a.example"})).

%% `*' is an entry like any other, and no page's origin is spelled that way.
there_is_no_wildcard_test() ->
    ?assertEqual([<<"*">>], apr_cors:allowed_origins(#{"AGORA_ALLOWED_ORIGINS" => "*"})).
