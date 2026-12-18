# CLAUDE.md

## What this is

FlowStory is an AI-agent-first framework for animated, step-by-step architecture diagrams defined in JSON. This repository is a fork that hosts AI Gateway and MaaS diagrams on GitHub Pages.

## Canonical references

- **[docs/schema.md](docs/schema.md)** — the single normative schema reference. Read this before editing or generating a diagram. Do not restate the schema in this file.
- [docs/adr/](docs/adr/) — accepted and proposed architecture decisions.
- [docs/getting-started.md](docs/getting-started.md) — authoring workflows.
- [README.md](README.md) — flow index and links.

If behavior and `docs/schema.md` disagree, the code wins. Fix `docs/schema.md` in the same change.

## Commands

```bash
npm run start                  # stop old server, serve on port 9000
npm run dev                    # serve on port 9000
npm run validate -- <file>     # validate a diagram
node bin/cli.js build <file>   # compute geometry with Dagre
npm run build                  # bundle src/ to dist/flowstory.min.js
npm test                       # node unit tests
npm run test:e2e               # Playwright tests
flowstory prompt               # print docs/schema.md
```

## Authoring rules

1. Start from an intent spec: actors, groups, nodes with one-line purpose, ordered edges.
2. Prefer topology over coordinates. Set `layout.engine: "dagre"` and omit geometry; run `flowstory build`. Use `at`/`pin` only for deliberate overrides.
3. Iterate with screenshots. Fix topology, group order, and missing annotations before nudging pixels.
4. Use the canonical field names in `docs/schema.md`. Loader aliases exist for repair, not as an authoring style.
5. Do not use legacy no-op fields `inner` or `bgColor`.
6. Snapshot before regenerating. Before an AI pass replaces existing artifacts in a flow directory, copy the current `diagram.json`, `diagram.layout.json`, `index.html`, and `INTENT.md` to `history/<flow>/<YYYY-MM-DD_HHMMSS>/`. `history/` is git ignored. Keep snapshots retrievable so an earlier graph can be restored if the new one is worse.

## Architecture invariants

- `src/schema/validator.js` defines what is valid.
- `src/schema/loader.js` applies defaults, repairs aliases, normalizes `edge` objects, and merges `extends` in the browser. `src/schema/file-loader.js` does the same from the filesystem for the CLI.
- `src/core/renderer.js` defines the visual meaning of each node type.
- `src/index.js` maps schema flow steps to the engine's internal `f`/`t`/`c` names. Keep that mapping in one place.
- A schema change requires matching updates in the validator, loader, renderer if visual, `docs/schema.md`, and tests.

## Layout

```
src/core/      canvas engine, renderer, edges, dots, theme
src/schema/    validator and loader
src/ui/        playback, inspector, overlay, steps panel, snapshots
flows/         published diagrams (JSON + wrappers)
docs/          schema, getting started, ADRs
examples/      minimal examples
bin/cli.js     validate, prompt, dev commands
```

## Repository hygiene

- `dist/flowstory.min.js` is generated. Do not hand-edit it.
- Add a new published flow to `flows/` and the README table.
- Keep generated scratch files out of git.
- `history/` holds snapshots of replaced diagrams. It is git ignored; never commit it. Delete old snapshots only when the user asks.
