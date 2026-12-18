---
name: adr-to-flowstory
description: Convert an ADR, RFC, or design document into a FlowStory intent spec and diagram.json, then build the first draft. Use when the user asks to turn architecture prose into an animated flow diagram, or asks for a diagram from an ADR.
---

# ADR to FlowStory

Turn architecture prose into two artifacts:

1. `INTENT.md` — reviewable text intent. Topology only.
2. `diagram.json` — compact FlowStory JSON with `layout.engine: "dagre"` and no coordinates.

Then run `flowstory build` and report the result.

## Inputs

- The ADR or design document text. Read the whole thing, including goals, non-goals, migration, ownership, and open questions.
- Any linked images only as supporting evidence. Do not copy a picture; extract its components and arrows.
- Existing diagrams in the repository for style and color conventions. Read `docs/schema.md` and `docs/intent.md` first.

## Workflow

### 1. Extract

Check the intent or source for an `## Extends` section first. Read every referenced intent and diagram before extracting anything else. The parent is canonical for inherited nodes, groups, and edges.

Write down, from the source only:

- the question the diagram answers
- actors outside the system
- groups or planes (tenant, cluster, control plane, ingress)
- nodes that a viewer must see
- ordered steps for each flow
- ownership notes ("who writes it") and state notes ("removed", "proposed", "open")
- contradictions and gaps

For a child intent, record only deltas: new flows, new nodes, and `## Overrides` for inherited nodes. Do not restate inherited content.

Do not invent components, ordering, or ownership. If the source does not say who writes an object, mark it open.

### 2. Ask only blocking questions

Use the host's question tool when the answer changes the diagram's structure. Ask at most three questions, and only about:

- scope: single architecture vs before/after vs migration sequence
- granularity: request path only vs controllers and CRs included
- what to do with a component the source says is removed, blocked, or proposed

If the source is clear, do not ask. Record a stated assumption in `INTENT.md` instead.

### 3. Write `INTENT.md`

Use the template in `docs/intent.md`. Suggested location:

```
flows/<slug>/INTENT.md
```

Include a "Question the diagram answers" section, tables for groups and nodes, numbered edges per flow, and an "Assumptions and open questions" section.

If the child references a parent, add:

```markdown
## Extends

- intent: <relative path>
- diagram: <relative path>
```

Do not copy inherited nodes, groups, or edges into the child. Add only new sections, new flows, and `## Overrides` for changed fields.

### 4. Write `diagram.json`

Rules:

- If the intent has an `## Extends` diagram reference, start `diagram.json` with `"extends": "<that path>"` and list only local flows or overrides.
- Otherwise, set `layout: { "engine": "dagre", "direction": "LR" }` for left-to-right request paths. Use `TB` for a vertical stack.
- Every visual component is a node. Containers and boundaries use `group` on their members.
- One flow per scenario: `today`, `proposed`, `migration`, `control-plane`, or the names the source uses.
- Arrow steps: `text`, `mode: "arrow"`, `from`, `to`, `color`, `num`.
- Lightup steps only when the source describes a state change without travel.
- Use `glow` on the container when a flow enters it.
- Put ownership and state in node `note`, even though the animated renderer ignores it today. The comparison view will use it.
- Add tooltips for every significant node. Include a `Deployed By` detail row plus ports, config, or behavior, and links to source or public docs. These are what make the diagram useful as documentation.
- Use the color conventions in `docs/schema.md`.

Do not write `x`, `y`, `w`, or `h`. Use `at` or `pin` only when the user asks for a manual override.

### 4a. Snapshot before replacing an existing flow

If `flows/<slug>/` already has artifacts, copy them to `history/<slug>/<YYYY-MM-DD_HHMMSS>/` before writing anything. Copy `diagram.json`, `diagram.layout.json`, `index.html`, and `INTENT.md` when present. `history/` is at the repository root and is git ignored. Never overwrite a published flow without a snapshot.

### 5. Build and check

```bash
node bin/cli.js validate flows/<slug>/diagram.json
node bin/cli.js build flows/<slug>/diagram.json -o flows/<slug>/diagram.layout.json
```

If the build reports warnings, fix topology or group membership. Do not paper over missing nodes with coordinates.

### 6. Report

Return:

- path to `INTENT.md`
- path to `diagram.json`
- path to `diagram.layout.json`
- flow names
- assumptions and open questions
- any layout warnings

Then offer the screenshot iteration loop: open `flows/<slug>/index.html` through `npm run start`, screenshot, and fix topology or group order before adding overrides.

## Quality bar

- Every node and edge traces to the source or to a stated assumption.
- No coordinate appears in the source JSON.
- Groups contain the nodes the source says they contain.
- Removed components are either absent or explicitly marked.
- The control plane is included only if ownership or writers are part of the decision.
- Two people reading `INTENT.md` would draw roughly the same graph.

## References

- `docs/schema.md` — schema and field semantics
- `docs/intent.md` — intent template, intent and diagram reuse, and working base schemas
- `examples/intent/request-response.json` — nested groups and two flows
- `examples/intent/nested-cluster.json` — OpenShift boundary and external provider
- `flows/praxis-v3/diagram.json` — reusable Praxis v3 base flow
- `examples/intent/praxis-error-flow.json` — child diagram that extends the Praxis base
- `flows/external-model-praxis/` — complete ADR conversion example
