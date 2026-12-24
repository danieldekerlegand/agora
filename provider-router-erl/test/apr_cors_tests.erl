%%% @doc Which origins `AGORA_ALLOWED_ORIGINS' lists. What a page is answered is pinned to the
%%% Python router's bytes by the corpus's `browser' environment (`apr_conformance_SUITE').
-module(apr_cors_tests).

-include_lib("eunit/include/eunit.hrl").

an_empty_list_lists_nothing_test() ->
    ?assertEqual([], apr_cors:allowed_origins("")),
    ?assertEqual([], apr_cors:allowed_origins(" , ")).

the_list_is_split_and_trimmed_test() ->
    ?assertEqual([<<"http://localhost:5173">>, <<"https://a.example">>],
                 apr_cors:allowed_origins(" http://localhost:5173/ ,, https://a.example")).
