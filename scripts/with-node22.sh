#!/usr/bin/env sh
# scripts/with-node22.sh — run a command on a Node 22+ interpreter, locating one when the
# ambient node is older. Usage: scripts/with-node22.sh node path/to/gate.ts [args...]
#
# WHY THIS EXISTS. Several gates run `node <file>.ts` and lean on type stripping, which is a
# Node 22 feature (package.json declares "engines": { "node": ">=22" }; CI pins 22). On an
# older node the first such target dies:
#
#   TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".ts" for …/koine-pin-drift.ts
#   make: *** [check-koine-pins] Error 1
#
# — a toolchain absence wearing a source error's clothes. Nothing in it names the Node version,
# so it reads as a broken gate on a green tree, and it has been read that way often enough to
# burn whole merge verdicts. This turns that into one of two honest outcomes: a located Node 22,
# announced, or a message that names the actual requirement.
#
# It LOCATES, it does not ACTIVATE — the PATH edit lives and dies with this process, exactly
# like check-router-erl's `mise where erlang` lookup (CLAUDE.md, "Quality gates"). No other
# shell is affected and no tool-manager config is touched.
set -eu

NEED=22

node_major() {
	v="$("$1" -v 2>/dev/null)" || return 1
	case "$v" in v[0-9]*) ;; *) return 1 ;; esac
	echo "${v#v}" | cut -d . -f 1
}

[ "$#" -gt 0 ] || { echo "with-node22.sh: needs a command to run" >&2; exit 2; }

ambient="none"
if command -v node >/dev/null 2>&1; then
	ambient="$(node -v 2>/dev/null || echo unknown)"
	if [ "$(node_major node 2>/dev/null || echo 0)" -ge "$NEED" ]; then
		exec "$@"
	fi
fi

# Candidate bin dirs, newest first. Homebrew's versioned kegs are unlinked by design; mise's
# installs are only on PATH when activated; nvm's are only on PATH inside a sourced shell.
candidates="/opt/homebrew/opt/node@24/bin /opt/homebrew/opt/node@22/bin
/usr/local/opt/node@24/bin /usr/local/opt/node@22/bin"

mise=""
if command -v mise >/dev/null 2>&1; then
	mise="mise"
elif [ -x "$HOME/.local/bin/mise" ]; then
	mise="$HOME/.local/bin/mise"
fi
if [ -n "$mise" ]; then
	for spec in node@24 node@22; do
		dir="$($mise where "$spec" 2>/dev/null || true)"
		[ -n "$dir" ] && candidates="$candidates
$dir/bin"
	done
fi
for dir in "$HOME"/.nvm/versions/node/v2[2-9]*; do
	[ -d "$dir/bin" ] && candidates="$candidates
$dir/bin"
done

for bin in $candidates; do
	if [ -x "$bin/node" ] && [ "$(node_major "$bin/node" 2>/dev/null || echo 0)" -ge "$NEED" ]; then
		echo "note: ambient node is $ambient — using the un-activated $("$bin/node" -v) at $bin (see CLAUDE.md)" >&2
		PATH="$bin:$PATH"
		export PATH
		exec "$@"
	fi
done

cat >&2 <<EOF
this gate runs \`$*\` and needs Node $NEED or newer — type stripping (\`node <file>.ts\`) is a
Node $NEED feature. The node on PATH is $ambient, and no newer one was found under Homebrew,
mise or nvm. This is a TOOLCHAIN ABSENCE, not a failure of the code under test.

Put a newer Node on PATH for the command, e.g.:
  export PATH="/opt/homebrew/opt/node@22/bin:\$PATH"
  mise exec node@22 -- make check

See CLAUDE.md → "Quality gates".
EOF
exit 1
