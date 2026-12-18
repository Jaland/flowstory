# ADR 0001: Separate the semantic diagram model from layout, and make authoring intent-first

- **Status:** Accepted
- **Date:** 2026-12-13
- **Accepted:** 2026-12-13
- **Deciders:** James Land
- **Scope:** diagram schema, CLI, agent documentation, repository layout

## Context

FlowStory is positioned as an AI-agent-first diagram framework, but the current repository makes the agent do the most expensive and least reliable part of the work first: inventing pixel geometry.

Current facts measured from the repository:

| Surface | Size | Problem |
|---|---|---|
| `CLAUDE.md` | 13.3 KB | Loaded into every agent session; duplicates `docs/agent-prompt.md` |
| `docs/agent-prompt.md` | 6.0 KB | Second copy of the schema, already drifting from the code |
| `docs/one-prompt.md`, `docs/quick-start-prompt.md`, `docs/quick-start-prompt.html` | 10 KB | More copies of the same guidance |
| `flows/*.json` and `flows/ai-gateway/diagram.json` | 14–52 KB each | Every node stores hand-written `x`, `y`, `w`, `h` |
| `flows/*.html` | 4–21 KB each | Six near-identical viewer wrappers |
| `dist/flowstory.min.js` | 46 KB | Generated bundle committed to git |

The failure mode is predictable. An agent asked for a new diagram must produce topology *and* coordinates in the same pass. Topology mistakes are cheap to fix; coordinate mistakes are not. The screenshot loop becomes a long sequence of pixel nudges, and each iteration re-sends large JSON files.

The documentation duplication has the same cost from the other direction: the same instructions are copied into four files, so every schema change has to be made four times and agent context pays for whichever copy is loaded.

## Decision

Adopt a compile pipeline with three separate concerns: **semantics**, **layout**, and **rendering**.

```
diagram.json  ->  loader/validator  ->  layout compiler  ->  diagram.layout.json  ->  renderer(s)
 (intent)          (canonical model)     (geometry)           (resolved model)
```

### 1. Geometry becomes optional in the source diagram

A source diagram declares groups, nodes, and ordered steps. It may omit positions and sizes. Manual geometry remains supported as an override, but it is no longer required for a valid first draft.

Proposed additions, additive and backward compatible:

```json
{
  "layout": {
    "engine": "dagre",
    "direction": "LR",
    "nodeGap": 60,
    "rankGap": 120
  },
  "nodes": {
    "gateway": {
      "label": "Gateway",
      "group": "cluster",
      "pin": false,
      "at": [320, 80],
      "size": [780, 58]
    }
  }
}
```

- `layout` is optional and applies diagram-wide; groups may override `direction`.
- `group` associates a node with a container or boundary so the compiler can lay out nested clusters.
- `at` and `size` are optional overrides. When present they win over computed geometry.
- `pin: true` means "never move this node"; it is the escape hatch for hand-tuned diagrams.

### 2. Add a Node-side layout compiler

Add `flowstory build`, which:

1. Loads and validates the diagram.
2. Fills defaults and expands flow shorthand (see below).
3. Computes missing geometry with a deterministic layered layout engine.
4. Writes `diagram.layout.json` next to the source, or to stdout with `--stdout`.
5. Fails on unresolvable constraints (for example, a pinned node that overlaps another node) unless `--force` is passed.

Use `@dagrejs/dagre` first because it supports compound graphs (containers and boundaries) and is small enough to live in `devDependencies`. Keep ELK as the documented fallback if Dagre cannot express a required layout. The layout engine runs in Node only, not in the browser bundle.

The browser bundle keeps consuming a fully resolved model, so the animation runtime does not change in this ADR.

### 3. Collapse the documentation to one canonical schema

- `docs/schema.md` becomes the single normative reference.
- `CLAUDE.md` becomes a short entry point (target: under 50 lines) that says what the project is, where the schema lives, which commands exist, and how to author a diagram.
- `flowstory prompt` prints the canonical schema and the authoring workflow instead of reading a second prose copy.
- Delete `docs/agent-prompt.md`, `docs/one-prompt.md`, `docs/quick-start-prompt.md`, and `docs/quick-start-prompt.html` after their unique content is merged into `docs/schema.md` and `docs/getting-started.md`.
- Add a test that the prompt command output mentions every required schema key, so the docs cannot silently drift.

### 4. Replace per-flow HTML wrappers with one viewer and a registry

- Add `flows/index.json` as the single registry of flow id, title, JSON path, and optional default view.
- Replace the six `flows/*.html` copies with one `viewer.html` that reads `?flow=<id>`.
- `flowstory new <name>` scaffolds the JSON and registry entry.
- The browser viewer fetches `diagram.layout.json` if it exists, otherwise builds it in memory on load for development.

### 5. Stop committing generated artifacts

- Remove `dist/` from git; build it in the Pages workflow.
- Add `dist/`, `diagram.layout.json` for published flows if desired, and `image.png` scratch files to `.gitignore` only after their replacements are decided.

### 6. Authoring workflow: structure first, geometry last

The documented default for a new diagram becomes:

1. Write a short intent spec: actors, groups, nodes with one-line purpose, ordered edges with labels.
2. Convert that spec to compact FlowStory JSON with no coordinates.
3. Run `flowstory build` to get the first draft.
4. Screenshot the result. Fix topology and group order first.
5. Add `at`/`size`/`pin` overrides only where the layout is semantically wrong, not to reproduce a specific picture.

A sketch or Mermaid diagram may be used as an *input note*, never as the artifact that is transcribed. Mermaid is a good connectivity check; it cannot express tile annotations, group header tabs, edge labels, or comparison columns. A hand-drawn sketch is justified only when the spatial relationship itself is the message.

## Consequences

### Positive

- A first draft requires topology only. Layout mistakes become one-line override fixes instead of full-file rewrites.
- Agent output for a new diagram drops to roughly structure + labels. A 15-node diagram should fit in well under 250 lines of JSON.
- One schema and one prompt reduce both maintenance cost and per-session context.
- One viewer and one registry remove six copies of the same 80-line wrapper.
- The layout step is deterministic and testable, which makes screenshot iteration converge faster.
- The browser runtime gains no new production dependency.

### Negative

- The layout compiler is a new component to own, test, and debug.
- Auto-layout will not reproduce every hand-tuned diagram. Pinned overrides are required, and some existing flows may keep all their explicit geometry.
- The repository is a fork. The documentation cleanup and CLI additions increase divergence from upstream. Keep changes additive where practical and record the fork policy in the ADR index.
- Generated `diagram.layout.json` adds a build artifact to the authoring loop. Keep it out of git for source diagrams and regenerate on demand.

### Neutral

- The animation renderer and its state machine are unchanged in this ADR. Rendering changes are covered by ADR 0002.

## Migration plan

1. **Baseline:** add a JSON validation test for all existing flows and record current file and token sizes.
2. **Docs:** write `docs/schema.md`, shrink `CLAUDE.md`, make `flowstory prompt` read the canonical schema, delete duplicate prompt docs.
3. **Wrappers:** add `flows/index.json` and `viewer.html`, migrate links, delete per-flow HTML.
4. **Compiler:** implement `flowstory build` with Dagre, geometry optional, and pinned overrides. Pilot on `multicluster-minting-inference.json` because it has nested boundaries and multiple flows.
5. **Shorthand:** add optional flow shorthand and defaults once the compiler is stable.
6. **Migration:** convert remaining flows incrementally. Keep `layout: { "engine": "manual" }` as the escape hatch for flows that stay hand-positioned.
7. **Cleanup:** untrack `dist/`, remove dead examples under `examples/test/`, and update README links.

## Acceptance metrics

- `CLAUDE.md` fits in one screen and is under 1.5k tokens.
- Exactly one normative schema document exists.
- A new 15-node, 8-step diagram can be authored without writing `x` or `y`.
- All existing flows still validate and render after migration.
- No duplicated viewer wrappers remain.
- `dist/` is not tracked.
- `npm test` includes schema validation for every registered flow.

## Alternatives considered

**Mermaid-first authoring.** Cheap to write and diff, but it discards the information FlowStory exists to show: group styling, tile descriptions, right-aligned ownership notes, edge routing around containers, and comparison columns. Mermaid is retained only as an optional connectivity check.

**Image-first authoring.** A sketch is a good way to communicate spatial intent, but turning pixels into `x`/`y` is exactly the error-prone step this ADR removes. Use a sketch as a note when geometry is the message, not as the source of truth.

**Keep hand-authored geometry and only shrink documentation.** This reduces context cost but leaves the dominant failure mode untouched. The first draft would still require coordinates.

**Full browser-side auto-layout.** Rejected for now: it grows the runtime bundle, makes rendering less deterministic across environments, and duplicates work the CLI can do once per build.

## Open questions

- Dagre versus ELK for compound graphs: validate with the multi-cluster pilot before committing.
- If upstream FlowStory adopts a layout model, do we rebase or maintain a fork-only compiler?
- Should `diagram.layout.json` be committed for published GitHub Pages flows to keep Pages builds dependency-free, or generated in CI?
- How much of the existing hand-tuned geometry should be preserved versus re-laid-out for consistency?
