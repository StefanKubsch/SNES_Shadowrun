# Generators and generated artifacts

How the generators that turn the ROM into `analysis/` reports and `assets/` content
depend on each other, how the release check orders them and how a fresh checkout
rebuilds them. The cycle cleanup of 2026-10-31 that made this possible (single writer
per artifact, ROM-only source contracts instead of reports reading each other) is in
the Git history of this file.

## Dependency inventory

```sh
node tools/generator-dependencies.mjs
node tools/generator-dependencies.mjs --json .cache/generator-dependencies.json
```

[generator-dependencies.mjs](../tools/generator-dependencies.mjs) maps the reads and
writes recorded by the release check (`.cache/release/generators/`) to producers and
consumers, with the same command selection as the release check (render and VM
analysis, extraction and probe commands). The first command prints a summary; the
second writes the full graph, cycle members, shared tool modules and producer gaps to
an ignored cache file. Commands without records stay visible as missing observations.
Recorded outputs are observations, not a complete ownership map: a generator that
writes only changed bytes records no output and is declared instead.

## Order of the release generators

[order-generators.mjs](../tools/order-generators.mjs) orders the release generators
in `package.json` so that every producer runs before its consumers: a stable
topological sort over the observed edges plus the declared outputs, where among ready
generators the earlier position wins. Other npm scripts keep their positions.
`node tools/order-generators.mjs` reports the result, `--write` applies it.
[order-generators.test.mjs](../tools/order-generators.test.mjs) covers stability,
cycle and duplicate rejection and declared outputs. The release cache keys do not
include the order.

## Rebuild and versioning

`npm run rebuild:artifacts` ([rebuild-artifacts.mjs](../tools/rebuild-artifacts.mjs))
recreates every generated file under `analysis/` and `assets/` from the ROM by running
the release generators in `package.json` order. Since 2026-12-16 `analysis/` holds only
the ROM map `vm-rom-map.json` and the three retained inputs of
[GENERATOR-INPUT-SOURCES.json](GENERATOR-INPUT-SOURCES.json); `npm run analyze` and
`npm run decode:scripts` are lookup tools outside the release check that write ROM
listings there on demand.
`--clean` deletes the generated files first; it never deletes the retained inputs
(the Mesen-dependent coverage and read records, `rom-palettes.json`) or hand-made
versioned files such as `vm-text-edits.json` and the tribute recordings. A rebuild in
a scratch clone reproduced every file byte for byte (about 800 commands, 200 seconds).

- `analysis/` reports are not versioned (user decision 2026-10-31); `.gitignore`
  excludes them except the retained inputs. Run `npm run rebuild:artifacts` in a fresh
  checkout before tests or a release check.
- `assets/` stays versioned (confirmed by the user on 2026-12-16), because the game
  loads it directly and a fresh checkout stays playable without a rebuild.

[rebuild-artifacts.test.mjs](../tools/rebuild-artifacts.test.mjs) checks the command
sequence, the retained list against the input catalogue and the ignore rules.
