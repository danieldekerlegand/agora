#!/usr/bin/env node
/**
 * The dead-code sweep — the SEARCH behind `docs/reference/dead-code-inventory.md`.
 *
 * A candidate list without its method is unreviewable, and a method that only ran once is a
 * claim nobody can re-check. So the searches live here, as one command, and the inventory
 * records what they printed at a named commit. Re-run it before deleting anything:
 *
 *   node scripts/dead-code-sweep.mjs            # the whole report
 *   node scripts/dead-code-sweep.mjs --json     # the same findings, machine-readable
 *   node scripts/dead-code-sweep.mjs --section D
 *
 * It REPORTS and always exits 0. It is not a gate: every section below has legitimate
 * inhabitants (OTP behaviour callbacks, a deliberately duplicated contract of record, an
 * export a consumer outside this repo calls), so a red build over any of them would be wrong.
 * What it does is make the list cheap enough to re-derive that nobody deletes on memory.
 *
 * SCOPE. Everything `git ls-files` reports, which is the whole tracked tree and nothing else —
 * no node_modules, no build output, no sibling repo. See the inventory's "Limits of the method"
 * for what that cannot see; the short version is that a consumer outside this tree is invisible
 * to every search here.
 *
 * SECTIONS
 *   A  modules no import graph reaches (TypeScript; entry points are roots)
 *   B  symbols declared once and referenced nowhere — the strongest signal
 *   C  exports used only inside their own file — narrowable, NOT deletable
 *   D  byte-identical implementations of one behaviour, after normalising whitespace
 *   E  scripts and data files no other tracked file names
 *   F  declared dependencies nothing imports
 *   U  what none of the above can decide — left in place, and why (agora:900 US-3)
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const only = (() => {
  const i = args.indexOf('--section');
  return i >= 0 ? (args[i + 1] ?? '').toUpperCase() : null;
})();

const root = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();

/**
 * THE SEARCHER AND ITS REPORT, excluded from the corpus — otherwise the sweep poisons the
 * search that produced it. The inventory names every candidate it lists, so once it is
 * committed the token index sees each name in a second file and section B empties out; section
 * A's root detection goes the same way, because a table naming an entry point by path makes it
 * a root. This file's own comments do it too: an example path written down to explain the
 * method is not a call site. A record of a search is not a consumer, and that is the difference.
 */
const SELF_REPORT = new Set([
  'docs/reference/dead-code-inventory.md',
  'docs/reference/dead-code-undecidable.md',
  'scripts/dead-code-sweep.mjs',
  // The running logs. Each iteration writes down what it found, candidate by candidate, so a
  // finding recorded here becomes "referenced" the moment it is reported — including under
  // section E, which asks whether any tracked file names a script and would otherwise read
  // "the sweep said this script is orphaned" as proof that it is not.
  'progress.txt',
  '.chief/state/progress.txt',
]);
const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter((f) => !SELF_REPORT.has(f));

/** Every tracked file's text, read once. Binary-ish reads fail and are simply skipped. */
const text = new Map();
for (const f of files) {
  try {
    text.set(f, fs.readFileSync(path.join(root, f), 'utf8'));
  } catch {
    /* unreadable (binary) — nothing here searches it */
  }
}

/**
 * token → per-file occurrence count. Every search below is "who else says this name", so it is
 * asked of an index built once rather than by re-scanning the tree per candidate.
 */
const index = new Map();
const IDENT = /[A-Za-z_$][A-Za-z0-9_$]*/g;
for (const [f, src] of text) {
  IDENT.lastIndex = 0;
  let m;
  while ((m = IDENT.exec(src))) {
    let per = index.get(m[0]);
    if (per === undefined) index.set(m[0], (per = new Map()));
    per.set(f, (per.get(f) ?? 0) + 1);
  }
}
/**
 * PROSE IS NOT USAGE. A `.md` or `.txt` that says a symbol's name is talking *about* it, not
 * calling it — and this repo's own records (`progress.txt`, a design note, this sweep's
 * inventory) name every candidate they discuss, so counting prose would empty section B out
 * one iteration after it was first written down. Prose mentions are therefore kept OUT of the
 * "who else says this name" answer and reported ALONGSIDE the candidate instead, because
 * "declared, no code calls it, and three documents describe it" is a finding a reviewer needs
 * to see rather than one either verdict should swallow.
 *
 * The rule is about SYMBOLS only. A prose file naming a *path* — a README command, a docs
 * citation — is real evidence that a file is reached, and sections A and E still read it.
 */
const PROSE = /\.(?:md|txt)$/;

/**
 * THE CHIEF RECORDS — the tasklists under `tasks/chief/` and the runtime state under `.chief/`
 * — are prose that happens to be JSON, and they are the SAME trap as the inventory: a story's
 * `notes` field records what the sweep found, candidate by candidate, so the moment US-3's
 * findings were written down section B fell from 12 to 9 and section E from 1 to 0. A record of
 * a search is not a consumer. They are therefore evidence of nothing — not a reference, not a
 * root, not a caller — while staying CANDIDATES themselves, because "no tracked file names this
 * tasklist" is a true finding about a directory nothing addresses by name.
 *
 * Scoped to the RECORDS themselves — the tasklist JSON and `.chief/state/`. `.chief/verify.sh`
 * stays in the corpus and stays evidence: it is the hook CI runs, and a script it invokes is
 * run by it, which is exactly what section E asks.
 */
const RECORD = /^tasks\/chief\/.*\.json$|^\.chief\/state\//;
/** Neither code nor a call site: prose about the tree, or the record of work done to it. */
const isTalk = (f) => PROSE.test(f) || RECORD.test(f);

/** The same corpus minus prose, for the searches that ask "does any CODE say this". */
const codeText = [...text].filter(([f]) => !isTalk(f)).map(([, src]) => src);

/** Files other than `self` that use `name`, and how often `self` uses it. */
function usage(name, self) {
  const per = index.get(name) ?? new Map();
  const others = [...per.keys()].filter((f) => f !== self);
  return {
    elsewhere: others.filter((f) => !isTalk(f)),
    prose: others.filter((f) => isTalk(f)),
    own: per.get(self) ?? 0,
  };
}

const TEST = /\.test\.tsx?$|(^|\/)tests?\//;
const isTs = (f) => /\.tsx?$/.test(f);
const findings = { A: [], B: [], C: [], D: [], E: [], F: [], U: [] };

// --- A: TypeScript modules no import graph reaches -----------------------------------------
// Resolves every relative specifier (the tree has no `export *` and no dynamic `import()`, so
// the graph is fully static — verified by `git grep -n 'export \*' -- '*.ts' '*.tsx'` and
// `git grep -n 'import(' -- '*.ts' '*.tsx'`, both empty). Roots are the test files plus any
// module a NON-TypeScript file names by path (package.json `exports`, index.html, a Makefile
// recipe, a README command) — which is how an entry point declares itself here.
const tsFiles = files.filter(isTs);
const tsSet = new Set(tsFiles);
const SPEC = /(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g;
function resolveSpec(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.normalize(path.join(path.dirname(from), spec));
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (tsSet.has(c)) return c;
  }
  return null;
}
const edges = new Map();
for (const f of tsFiles) {
  const out = [];
  SPEC.lastIndex = 0;
  let m;
  while ((m = SPEC.exec(text.get(f) ?? ''))) {
    const r = resolveSpec(f, m[1]);
    if (r !== null) out.push(r);
  }
  edges.set(f, out);
}
// A file declares an entry point by NAMING it somewhere executable — a package.json `exports`,
// an index.html, a Makefile recipe, a workflow step. Prose is excluded here for the same reason
// it is excluded from `usage`: a document that mentions `studio/src/main.tsx` is describing the
// entry point, not being the thing that loads it, and this sweep's own inventory mentions all
// four of them.
// A path in a manifest is written RELATIVE TO THE FILE THAT WRITES IT: `clients/sdk`'s exports
// entry says `./src/index.ts`, and `console/index.html` says `/src/main.tsx`. Both are resolved
// here against the naming file's own directory, because a rule that only stripped one leading
// segment saw the first of those as unrooted and the second not at all — and both were being
// held up instead by a chief tasklist that happened to quote the full path.
const nonTs = files.filter((f) => !isTs(f) && !isTalk(f));
function namesModule(namer, module) {
  const src = text.get(namer) ?? '';
  if (src.includes(module)) return true;
  const dir = path.dirname(namer);
  const rel = dir === '.' ? module : path.relative(dir, module);
  return !rel.startsWith('..') && (src.includes(`./${rel}`) || src.includes(`/${rel}`));
}
const roots = tsFiles.filter(
  (f) => /\.test\.tsx?$/.test(f) || nonTs.some((g) => namesModule(g, f)),
);
const reached = new Set();
for (const stack = [...roots]; stack.length; ) {
  const f = stack.pop();
  if (reached.has(f)) continue;
  reached.add(f);
  for (const d of edges.get(f) ?? []) if (!reached.has(d)) stack.push(d);
}
for (const f of tsFiles) if (!reached.has(f)) findings.A.push({ file: f, note: 'no root reaches it' });

// --- B/C: declared symbols nothing uses ----------------------------------------------------
// One pass per language over the DECLARATION sites, asking the token index who else says the
// name. B is "declared once, said nowhere else" — the strongest signal a search over one tree
// can give. C is "said only inside its own file", which narrows an export rather than deleting
// a behaviour, so it is reported separately and is never on its own grounds for removal.
const DECLS = [
  {
    lang: 'ts',
    match: (f) => isTs(f) && !/\.test\.tsx?$/.test(f),
    re: /^export\s+(?:declare\s+)?(?:async\s+)?(const|let|var|function|class|interface|type|enum|abstract class)\s+([A-Za-z0-9_$]+)/gm,
    name: (m) => m[2],
    kind: (m) => m[1],
  },
  {
    lang: 'py',
    // pytest collects by filename, so nothing under tests/ is a candidate at all.
    match: (f) => f.endsWith('.py') && !TEST.test(f),
    re: /^(?:class|def|async def)\s+([A-Za-z0-9_]+)|^([A-Z][A-Z0-9_]+)\s*(?::[^=\n]+)?=/gm,
    name: (m) => m[1] ?? m[2],
    kind: (m) => (m[2] !== undefined ? 'const' : 'def'),
  },
  {
    lang: 'rs',
    match: (f) => f.endsWith('.rs') && !/tests?\.rs$|\/tests\//.test(f),
    re: /^[ \t]*pub(?:\([^)]*\))?\s+(?:async\s+)?(fn|struct|enum|trait|const|static|type)\s+([A-Za-z0-9_]+)/gm,
    name: (m) => m[2],
    kind: (m) => m[1],
  },
];

/**
 * The line above a declaration, when it registers the declaration somewhere a name search
 * cannot follow: a FastAPI route, a napi/PyO3/wasm export, a pytest fixture. Such a symbol is
 * NOT unreferenced — it is referenced by a mechanism this method cannot see — so it is reported
 * with the mechanism named rather than silently dropped or silently listed as dead.
 */
function registeredBy(src, at) {
  const before = src.slice(0, at).trimEnd().split('\n');
  for (let i = before.length - 1; i >= 0; i--) {
    const line = before[i].trim();
    if (line.startsWith('@') || line.startsWith('#[')) return line;
    if (line === '' || line.startsWith('#') || line.startsWith('//')) continue;
    return null;
  }
  return null;
}
for (const spec of DECLS) {
  for (const f of files.filter(spec.match)) {
    const src = text.get(f) ?? '';
    spec.re.lastIndex = 0;
    let m;
    while ((m = spec.re.exec(src))) {
      const name = spec.name(m);
      if (name === undefined || name.startsWith('_')) continue;
      const { elsewhere, prose, own } = usage(name, f);
      if (elsewhere.length > 0) continue;
      const registration = registeredBy(src, m.index);
      const row = { file: f, lang: spec.lang, symbol: `${spec.kind(m)} ${name}`, ownUses: own };
      if (registration !== null) row.registeredBy = registration;
      if (prose.length > 0) row.namedInProse = prose;
      if (own <= 1) findings.B.push(row);
      else findings.C.push(row);
    }
  }
}
// Erlang has no module constants: a nullary exported accessor IS one, so `-export` is a poor
// proxy for public surface. Ask instead for a qualified caller (`mod:fun`) anywhere, and treat
// the OTP behaviour callbacks as reached — they are, by the behaviour, never by name.
const CALLBACKS = new Set([
  'init/1','init/2','start/2','stop/1','handle_call/3','handle_cast/2','handle_info/2',
  'terminate/2','terminate/3','code_change/3','info/3',
  'start_link/0','start_link/1','start_link/2','start_link/3','start_link/4',
]);
for (const f of files.filter((x) => x.endsWith('.erl') && !x.includes('/test/'))) {
  const src = text.get(f) ?? '';
  const mod = path.basename(f, '.erl');
  for (const block of src.matchAll(/-export\(\[(.*?)\]\)/gs)) {
    for (const item of block[1].split(',')) {
      const m = /'?([a-zA-Z_0-9]+)'?\/(\d+)/.exec(item.trim());
      if (m === null || CALLBACKS.has(`${m[1]}/${m[2]}`)) continue;
      const qualified = new RegExp(`\\b${mod}:${m[1]}\\b`);
      if (codeText.some((c) => qualified.test(c))) continue;
      const calls = (src.match(new RegExp(`\\b${m[1]}\\s*\\(`, 'g')) ?? []).length;
      const defs = (src.match(new RegExp(`^${m[1]}\\s*\\(`, 'gm')) ?? []).length;
      const row = { file: f, lang: 'erl', symbol: `${mod}:${m[1]}/${m[2]}`, ownUses: calls - defs };
      if (calls <= defs) findings.B.push(row);
      else findings.C.push(row);
    }
  }
}

// --- D: two implementations of one behaviour -----------------------------------------------
// Function bodies, normalised to one line of collapsed whitespace and grouped by that text. Two
// entries in a group are the same code twice however far apart they live; drift between them is
// then a question of when, not whether. Bodies under 3 lines are dropped as noise.
function bodies(f, src) {
  const out = [];
  if (isTs(f) || f.endsWith('.rs')) {
    const head = isTs(f)
      ? /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*[<(]/gm
      : /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)\s*[<(]/gm;
    let m;
    while ((m = head.exec(src))) {
      const open = src.indexOf('{', m.index);
      if (open < 0) continue;
      let depth = 0;
      let end = open;
      for (; end < src.length; end++) {
        if (src[end] === '{') depth++;
        else if (src[end] === '}' && --depth === 0) break;
      }
      out.push({ name: m[1], body: src.slice(open + 1, end) });
    }
  } else if (f.endsWith('.py')) {
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*)(?:async )?def ([A-Za-z0-9_]+)\s*\(/.exec(lines[i]);
      if (m === null) continue;
      const indent = m[1].length;
      let j = i + 1;
      for (; j < lines.length; j++) {
        const line = lines[j];
        if (line.trim() === '') continue;
        if (line.search(/\S/) <= indent) break;
      }
      out.push({ name: m[2], body: lines.slice(i + 1, j).join('\n') });
    }
  }
  return out;
}
const groups = new Map();
for (const [f, src] of text) {
  for (const { name, body } of bodies(f, src)) {
    // Two statements is the floor: a single-line helper duplicated is cheaper to repeat than to
    // share, and reporting every one of those would bury the groups that actually drift.
    if (body.split('\n').filter((l) => l.trim() !== '').length < 2) continue;
    const key = body.replace(/\s+/g, ' ').trim();
    if (key === '') continue;
    let g = groups.get(key);
    if (g === undefined) groups.set(key, (g = []));
    g.push(`${f}:${name}`);
  }
}
for (const [key, sites] of groups) {
  if (sites.length < 2) continue;
  findings.D.push({ copies: sites.length, sites, lines: key.length });
}
findings.D.sort((a, b) => b.copies - a.copies || b.lines - a.lines);

// --- E: files nothing else names -----------------------------------------------------------
// Runnable-but-unrun scripts are the target. A basename search is deliberately generous: a
// script invoked from a Makefile recipe, a README command or a CI step all name it as text,
// and only a file NOTHING names is reported. Data read by directory traversal is invisible to
// this search by construction — see the inventory's limits section.
const RUNNABLE = /\.(sh|mjs|js|bash)$/;
for (const f of files.filter((x) => RUNNABLE.test(x) && !x.includes('node_modules'))) {
  const base = path.basename(f);
  const namedBy = files.filter((g) => g !== f && !RECORD.test(g) && (text.get(g) ?? '').includes(base));
  if (namedBy.length === 0) findings.E.push({ file: f, note: 'no other tracked file names it' });
}

// --- F: declared dependencies nothing imports ----------------------------------------------
// Per manifest, over that package's own subtree: a dependency is the package's claim about what
// its own code needs. The ROOT package.json is the shared toolchain for every workspace, so its
// scope is the whole tree. `@types/*` are consumed by the typechecker and never by an import,
// so they are not candidates.
function unusedDeps(manifest, names) {
  const dir = path.dirname(manifest);
  const scope =
    dir === '.' ? files.filter((f) => f !== manifest) : files.filter((f) => f.startsWith(`${dir}/`));
  const corpus = scope.map((f) => text.get(f) ?? '').join('\n');
  return names.filter((n) => !corpus.includes(n) && !corpus.includes(n.replace(/-/g, '_')));
}
for (const f of files.filter((x) => x.endsWith('package.json') && !x.includes('node_modules'))) {
  let pkg;
  try {
    pkg = JSON.parse(text.get(f) ?? '{}');
  } catch {
    continue;
  }
  const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(
    (n) => !n.startsWith('@types/'),
  );
  for (const n of unusedDeps(f, names)) findings.F.push({ manifest: f, dep: n });
}
/** The named tables of a TOML manifest, so only DEPENDENCY tables are read as dependencies. */
function tomlTables(src) {
  const tables = new Map();
  let current = '';
  for (const line of src.split('\n')) {
    const header = /^\s*\[([^\]]+)\]/.exec(line);
    if (header !== null) {
      current = header[1];
      tables.set(current, []);
      continue;
    }
    tables.get(current)?.push(line);
  }
  return tables;
}
for (const f of files.filter((x) => /(^|\/)Cargo\.toml$/.test(x))) {
  const tables = tomlTables(text.get(f) ?? '');
  const names = [];
  for (const [name, lines] of tables) {
    if (!/(^|\.)(dependencies|dev-dependencies|build-dependencies)$/.test(name)) continue;
    for (const line of lines) {
      const m = /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line);
      if (m !== null) names.push(m[1]);
    }
  }
  for (const n of unusedDeps(f, [...new Set(names)])) findings.F.push({ manifest: f, dep: n });
}
for (const f of files.filter((x) => /(^|\/)pyproject\.toml$/.test(x))) {
  // Line-based, not one regex: an extra like `uvicorn[standard]` carries a `]` of its own, and a
  // regex that stopped at the first one would silently read half the dependency list. Both
  // `[project] dependencies` and every array under `[project.optional-dependencies]` count.
  const names = [];
  for (const [table, lines] of tomlTables(text.get(f) ?? '')) {
    const optional = table === 'project.optional-dependencies';
    let inList = false;
    for (const line of lines) {
      if (inList === false) {
        const opens = optional ? /=\s*\[/.test(line) : /dependencies\s*=\s*\[/.test(line);
        if (opens) inList = true;
        continue;
      }
      if (/^\s*\]/.test(line)) {
        inList = false;
        continue;
      }
      const m = /"([A-Za-z0-9_.-]+)/.exec(line);
      if (m !== null) names.push(m[1]);
    }
  }
  for (const n of unusedDeps(f, [...new Set(names)])) findings.F.push({ manifest: f, dep: n });
}

// --- U: what this method cannot decide -----------------------------------------------------
// Every section above answers one question — "does any tracked file say this name". U is the
// register of the places where that question is the WRONG one: where "nothing says it" is not
// evidence of death, because the caller is outside this tree, or the name it calls is emitted
// by a macro, or is assembled at runtime, or the file is reached by a directory listing that
// names nothing at all. NOTHING HERE IS A REMOVAL CANDIDATE — the honest verdict is
// UNDECIDABLE and the row stays. Written out, with what would decide each one, in
// docs/reference/dead-code-undecidable.md.
//
// Six bases. Two of them list CANDIDATES (a `?` marks the rows this tree cannot settle); four
// list the SITES where the method is blind, which is a register of the blindness rather than
// of anything suspected. A basis prints AT ZERO, because a search that found nothing is a
// finding — "this tree has no reflection" is why section B can be read as strongly as it is,
// and a basis that only appears when non-empty cannot be told from one nobody ran.

/**
 * The units that leave this tree: a `package.json` that is not `private`, and a `pyproject.toml`
 * that declares a build backend. Anything they publish is callable by code no search here can
 * reach. Rust is absent on purpose — every crate in this workspace carries `publish = false`,
 * so a crate leaves only through a wheel or an addon, which is what the pyproject rule and the
 * `#[napi]` / `#[pyfunction]` / `#[wasm_bindgen]` attributes below find.
 */
const distributable = [];
for (const f of files.filter((x) => x.endsWith('package.json') && !x.includes('node_modules'))) {
  let pkg;
  try {
    pkg = JSON.parse(text.get(f) ?? '{}');
  } catch {
    continue;
  }
  if (pkg.private === true) continue;
  distributable.push({ dir: path.dirname(f), how: `npm ${pkg.name ?? path.dirname(f)}` });
}
for (const f of files.filter((x) => /(^|\/)pyproject\.toml$/.test(x))) {
  const tables = tomlTables(text.get(f) ?? '');
  if (!tables.has('build-system')) continue;
  const named = /name\s*=\s*"([^"]+)"/.exec((tables.get('project') ?? []).join('\n'));
  distributable.push({ dir: path.dirname(f), how: `wheel ${named?.[1] ?? path.dirname(f)}` });
}
/** The innermost distributable unit containing `file`, or null. */
function unitOf(file) {
  const containing = distributable.filter((u) => u.dir === '.' || file.startsWith(`${u.dir}/`));
  containing.sort((a, b) => b.dir.length - a.dir.length);
  return containing[0] ?? null;
}
// A section-B row on a published surface is the core undecidable: declared, said nowhere in
// this tree, and reachable by a consumer this tree does not contain. Where the declaration
// also carries a registration line, that line decides it — a route is dialled by its decorator
// whoever imports the package — so the row is reported without a `?`.
for (const row of findings.B) {
  const unit = unitOf(row.file);
  if (unit === null) continue;
  const out = {
    basis: 'a consumer outside this tree',
    file: row.file,
    symbol: row.symbol,
    published: unit.how,
    undecided: row.registeredBy === undefined,
  };
  if (row.registeredBy !== undefined) out.note = `registered by ${row.registeredBy}`;
  findings.U.push(out);
}
// Section C is not a deletion list, but narrowing an export on a published surface is still a
// change to that surface, so the count belongs here rather than reading as free.
findings.U.push({
  basis: 'a consumer outside this tree',
  file: '(section C)',
  note: `${String(findings.C.filter((r) => unitOf(r.file) !== null).length)} of ${String(findings.C.length)} file-local exports sit on a distributable surface — narrowing one renames a published name`,
  undecided: false,
});

/**
 * Bindings a macro emits. `#[napi] fn search_path` is called from JavaScript as `searchPath`:
 * the name a caller writes is invented by the macro and appears nowhere in the Rust. The same
 * holds for PyO3 and wasm-bindgen, whose glue is generated at build time and is not tracked.
 * A row is decided when SOME tracked file says the name under one of its spellings — that is a
 * caller in this tree — and `?` when none does, which is the case a name search cannot close.
 */
const FFI = /#\[(napi|pyfunction|pymodule|wasm_bindgen)[\]( ]/;
const camel = (name) => name.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const fileSet = new Set(files);
/** The crate a Rust file belongs to — a caller inside it beats a homonym in a sibling facade. */
function crateOf(file) {
  let dir = path.dirname(file);
  while (dir !== '.' && dir !== '/' && !fileSet.has(`${dir}/Cargo.toml`)) dir = path.dirname(dir);
  return dir;
}
for (const f of files.filter((x) => x.endsWith('.rs'))) {
  const lines = (text.get(f) ?? '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = FFI.exec(lines[i]);
    if (m === null) continue;
    const decl = lines.slice(i + 1, i + 5).find((l) => /\b(fn|struct|impl)\s/.test(l));
    const name = /\b(?:fn|struct)\s+([A-Za-z0-9_]+)/.exec(decl ?? '')?.[1];
    // A file that DECLARES its own symbol of the same name is a homonym, not a caller: the
    // four facades over one translation core each spell `to_tsv`, and a token search cannot
    // tell those apart from a call. Declarations are therefore struck out of the evidence.
    const callers =
      name === undefined
        ? []
        : [name, camel(name)].flatMap((spelling) =>
            usage(spelling, f).elsewhere.filter(
              (g) =>
                !new RegExp(String.raw`\b(?:fn|def|function|const|let)\s+${spelling}\b`).test(
                  text.get(g) ?? '',
                ),
            ),
          );
    const crate = crateOf(f);
    callers.sort(
      (a, b) =>
        (b.startsWith(`${crate}/`) ? 1 : 0) - (a.startsWith(`${crate}/`) ? 1 : 0) ||
        a.length - b.length,
    );
    findings.U.push({
      basis: 'a name a macro emits',
      file: f,
      line: i + 1,
      symbol: (decl ?? lines[i]).trim().replace(/\s*\{.*$/, ''),
      note:
        callers.length === 0
          ? `#[${m[1]}] — no tracked file says the name`
          : `#[${m[1]}] — said in ${callers[0]}`,
      undecided: callers.length === 0,
    });
  }
}

/**
 * Reflection — a call whose target is assembled or looked up at runtime, so no name is written
 * down for the index to find. A REGISTER OF SITES, not of suspects: what it says is "these are
 * the places a symbol could be reached without being named", and its usefulness is mostly in
 * how short it is. Comment lines are skipped; a comment describing `require()` is not one.
 */
const REFLECTION = [
  { lang: 'py', files: /\.py$/, re: /\b(?:getattr|setattr|globals|locals|__import__|importlib|eval|exec)\s*[(.]/ },
  { lang: 'ts/js', files: /\.tsx?$|\.mjs$|\.js$/, re: /\b(?:eval|new Function|require|import)\s*\(/ },
  { lang: 'erl', files: /\.erl$/, re: /\b(?:apply|list_to_atom|binary_to_atom|list_to_existing_atom)\s*\(/ },
  { lang: 'rs', files: /\.rs$/, re: /\bmacro_rules!/ },
];
const COMMENT = /^\s*(?:\/\/|\/\*|\*|#|%)/;
for (const spec of REFLECTION) {
  for (const f of files.filter((x) => spec.files.test(x))) {
    (text.get(f) ?? '').split('\n').forEach((line, i) => {
      if (COMMENT.test(line) || !spec.re.test(line)) return;
      findings.U.push({
        basis: 'a name assembled at runtime',
        file: f,
        line: i + 1,
        symbol: line.trim().slice(0, 88),
        note: spec.lang,
        undecided: false,
      });
    });
  }
}

/**
 * Directory traversal reaches a file without naming it, so section E's "does any tracked file
 * name this" is blind to everything read that way. The sites are the register; the files that
 * fall through the gap are the next basis.
 */
const TRAVERSAL = /\b(?:readdirSync|readdir|readDir|read_dir|iterdir|listdir|globSync|glob|walkdir)\s*\(/;
for (const f of files.filter((x) => /\.(?:tsx?|mjs|js|py|erl|rs)$/.test(x))) {
  (text.get(f) ?? '').split('\n').forEach((line, i) => {
    if (COMMENT.test(line) || !TRAVERSAL.test(line)) return;
    findings.U.push({
      basis: 'reached by traversal, never by name',
      file: f,
      line: i + 1,
      symbol: line.trim().slice(0, 88),
      undecided: false,
    });
  });
}
/**
 * The files no tracked file names, by path or by stem. Every one is reached by a traversal
 * above or by a tool's own convention, and none of them can be decided by a search: the search
 * is looking for a reference that, by construction, does not exist. Files collected BY
 * CONVENTION — pytest modules, vitest `*.test.ts`, Common Test suites — are excluded, or the
 * list is 200 rows of test files and the handful that matter are buried.
 */
const BY_CONVENTION = /\.test\.tsx?$|(^|\/)tests?\/|_SUITE\.erl$|_tests\.erl$/;
for (const f of files) {
  if (BY_CONVENTION.test(f)) continue;
  const base = path.basename(f);
  const stem = base.replace(/\.[^.]+$/, '');
  let named = false;
  for (const [g, src] of text) {
    if (g === f || RECORD.test(g)) continue;
    if (src.includes(base) || src.includes(stem)) {
      named = true;
      break;
    }
  }
  if (!named)
    findings.U.push({
      basis: 'named by no tracked file, at all',
      file: f,
      note: 'nothing names it, or its stem',
      undecided: true,
    });
}

/**
 * Generated artifacts — a file that says in its first lines that a generator wrote it. Its
 * contents are decided by that generator: a symbol appearing only here is not evidence of use,
 * and a symbol the generator emits is not evidence of death in the template that emits it.
 */
const GENERATED = /\b(?:@generated|generated by)\b|do not edit/i;
for (const f of files) {
  const marker = (text.get(f) ?? '')
    .split('\n')
    .slice(0, 10)
    .find((l) => GENERATED.test(l));
  if (marker === undefined) continue;
  findings.U.push({
    basis: 'written by a generator',
    file: f,
    note: marker.trim().slice(0, 88),
    undecided: false,
  });
}

// --- report --------------------------------------------------------------------------------
const TITLES = {
  A: 'modules no import graph reaches',
  B: 'symbols declared once and referenced nowhere',
  C: 'exports used only inside their own file (narrowable, not deletable)',
  D: 'byte-identical implementations of one behaviour',
  E: 'scripts no other tracked file names',
  F: 'declared dependencies nothing imports',
  U: 'candidates this method cannot decide — LEFT IN PLACE',
};
/**
 * U's bases, printed in this order and printed AT ZERO. A search that found nothing is a
 * finding — "this tree has no reflection" is the reason section B can be read as strongly as
 * it is — and a basis that only appears when it is non-empty cannot be told apart from a
 * basis nobody searched.
 */
const U_BASES = [
  { name: 'a consumer outside this tree', of: 'candidates' },
  { name: 'a name a macro emits', of: 'candidates' },
  { name: 'a name assembled at runtime', of: 'sites' },
  { name: 'reached by traversal, never by name', of: 'sites' },
  { name: 'named by no tracked file, at all', of: 'candidates' },
  { name: 'written by a generator', of: 'sites' },
];
if (asJson) {
  console.log(JSON.stringify(findings, null, 2));
} else {
  for (const key of Object.keys(TITLES)) {
    if (only !== null && only !== key) continue;
    const rows = findings[key];
    console.log(`\n== ${key}. ${TITLES[key]} — ${rows.length}`);
    if (key === 'U') {
      for (const basis of U_BASES) {
        const group = rows.filter((row) => row.basis === basis.name);
        const open = group.filter((row) => row.undecided === true).length;
        console.log(
          `   -- ${basis.name} — ${group.length} ${basis.of}` +
            (basis.of === 'sites' ? '' : `, ${open} UNDECIDABLE`),
        );
        for (const row of group) {
          const where = row.file + (row.line === undefined ? '' : `:${String(row.line)}`);
          const what = [row.symbol, row.note, row.published].filter((x) => x !== undefined);
          console.log(`      ${row.undecided === true ? '?' : ' '} ${where}\t${what.join('  ')}`);
        }
      }
      continue;
    }
    for (const row of rows) {
      if (key === 'D') console.log(`   ${row.copies}×  ${row.sites.join('  ')}`);
      else if (key === 'F') console.log(`   ${row.manifest}: ${row.dep}`);
      else if (row.symbol !== undefined)
        console.log(
          `   ${row.file}\t${row.symbol}` +
            (row.registeredBy === undefined ? '' : `\t[registered by ${row.registeredBy}]`),
        );
      else console.log(`   ${row.file}\t${row.note}`);
    }
  }
  console.log('\ndead-code-sweep: a REPORT, not a gate — every section has legitimate inhabitants.');
}
