---
name: flowstory-from-intent
description: Rebuild or update a FlowStory diagram.json and diagram.layout.json from an existing INTENT.md. Use when the user asks to build, rebuild, regenerate, or refresh a specific flow from its intent spec, or when a flow directory has an INTENT.md that the diagram has drifted from.
---

# FlowStory from Intent

Read a flow's `INTENT.md`, turn it into `diagram.json`, compute geometry with Dagre, and verify the result. The intent is the source of truth; the diagram is a projection of it.

## When to use

- `flows/<name>/INTENT.md` exists and `diagram.json` is missing, stale, or hand-positioned.
- The user says "rebuild `<flow>` from its intent", "generate the graph for `<intent>`", or "refresh the diagram".
- An INTENT.md was edited and the diagram must follow.

Do not use this skill to invent a new architecture. If there is no intent, write one first (`adr-to-flowstory` or `docs/intent.md`).

## Inputs

- Target flow directory, for example `flows/praxis-v3/`.
- `docs/schema.md` — normative field semantics. Read it before writing JSON.
- The flow's `INTENT.md` — groups, nodes, node metadata, edges, assumptions.
- Base intents referenced under `## Extends`, read before the child.
- Sibling flows in `flows/` — color and layout conventions.

## Workflow

### 1. Read the intent completely

Extract, in order:

1. Groups table: id, label, parent. Nesting lives here.
2. Nodes table: id, label, group, purpose, right-side note.
3. Node metadata table: `Deployed By` plus details and links. This becomes `tooltips`.
4. Edges: numbered steps per flow.
5. Assumptions and open questions.

Cross-check the tables against each other. A node or edge used in metadata or edges but missing from the Nodes table is an intent gap. Fix the intent in the same change and say so in the report.

### 2. Snapshot before writing

If the flow directory already has artifacts, copy them to `history/<flow>/<YYYY-MM-DD_HHMMSS>/` first:

```
diagram.json diagram.layout.json index.html INTENT.md
```

`history/` is at the repository root and is git ignored. Never overwrite a published flow without a snapshot.

### 3. Write `diagram.json` from the tables

- `meta.title` from the intent title.
- `layout: { "engine": "dagre", "direction": "TB", "margin": 110 }` for top-down filter chains and request paths. Use `LR` when the intent describes a left-to-right pipeline. `margin` keeps the top node clear of the page title overlay.
- Groups become nodes with `type: "container"` (inner region) or `"boundary"` (outermost). Children set `"group": "<parent id>"`. Groups are not listed as members.
- Every non-group row in the Nodes table becomes one node. Do not drop a node because no current flow uses it; mark it in the intent instead.
- Use `size: [w, h]` on wide filter rows so labels do not wrap badly. Leave other nodes at type defaults.
- `tooltips` come from the Node metadata table. `Deployed By` is the first detail row. Links point at source or public docs. Do not invent an owner; use `TBD`, `Platform`, or `External`.
- `legend` uses the color conventions in `docs/schema.md`.
- No `x`, `y`, `w`, `h`, `at`, `pin`, or `waypoints`. Geometry is compiled.

### 4. Make every sequential hop an arrow

Dagre only lays out nodes that appear as `from`/`to` in `arrow` steps. `lightup` steps carry no edge and therefore do not influence rank or order.

- If the intent says filters run in order, write one `arrow` step per hop: `lsn -> model-to-header -> ppe -> guardrails -> ...`.
- Put the filter's behavior in the arrow `text`; do not add a separate `lightup` for the same node.
- Use `lightup` only for a state change on a node that is already in the chain, such as a rejection badge.
- Side calls (`ppe -> maas`, `meter-pre -> meter`) are arrows in both directions. The return arrow carries the result and its color.
- Number steps sequentially per flow in `num`.

### 5. Write flows from the Edges section

- One flow per scenario the intent names, in the same order.
- Request path `#58a6ff`, response path `#3fb950`, auth and metering `#f0883e`, errors `#f85149`.
- Add `glow` on the container the flow enters first (`reqF`, `respF`).
- Set `flowOrder` and `defaultFlow`.

### 6. Build, validate, verify

```bash
node bin/cli.js build flows/<name>/diagram.json -o flows/<name>/diagram.layout.json
npm run validate -- flows/<name>/diagram.layout.json
npm test
```

Then preview and screenshot:

```bash
npm run start
```

Open `http://localhost:9000/flows/<name>/index.html`. Screenshot with Playwright using the system browser:

```js
import { chromium } from '@playwright/test';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 1600, height: 1100 } });
await p.goto('http://localhost:9000/flows/<name>/index.html');
await p.waitForFunction(() => document.querySelectorAll('canvas').length > 0);
await p.waitForTimeout(1200);
await p.screenshot({ path: '/tmp/<name>.png' });
await b.close();
```

Run the script from the repository root so `@playwright/test` resolves; delete it afterwards.

Check the screenshot for:

- the top node not hidden under the page title (`layout.margin`)
- groups wrapping their members, no member outside its container
- filters ordered top to bottom or left to right as the intent says
- an unused node that should be in a flow, or a flow that skips a stated hop
- labels that wrap into unreadable boxes

Fix topology first, then gaps. Use `at`/`pin` only when the user asks for a manual override.

### 7. Report

Return:

- paths to `INTENT.md`, `diagram.json`, `diagram.layout.json`
- flow names, in order
- intent gaps you fixed
- assumptions and open questions carried from the intent
- build warnings, test result, and screenshot path

If the diagram and intent disagree after the build, the intent wins; change the diagram, not the intent, unless the intent is factually stale. Record that decision in the report.

## Quality bar

- Every node, group, and edge traces to the intent or a stated assumption.
- No coordinates in the source JSON.
- Sequential hops are arrows, so Dagre orders them.
- Tooltips exist for every significant node and name the deployment owner.
- A rebuild from the same intent produces the same graph.
