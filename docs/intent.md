# FlowStory Intent Spec

An intent spec is the cheap, reviewable description written before any diagram JSON. It exists so topology can be corrected before geometry is invented.

Use it when converting an ADR, design doc, RFC, or whiteboard note into a FlowStory diagram.

## Template

```markdown
# Intent: <title>

Source: <link, commit, section>

## Extends
<!-- Optional. Reference a reusable intent and/or diagram. -->
- intent: <relative path to another INTENT.md>
- diagram: <relative path to a diagram.json>

## Question the diagram answers
One sentence.

## Actors
- End users, operators, external systems.

## Groups
| Group id | Label | Parent | Purpose |
|---|---|---|---|
| <id> | <label> | <parent id or -> | <what it contains and why> |

## Nodes
| id | Label | Group | Purpose | Right-side note |
|---|---|---|---|---|
| <id> | <label> | <group id or -> | <what it does> | <owner/state> |

## Node metadata
| id | Deployed By | Details | Links |
|---|---|---|---|
| <id> | <controller/operator/platform> | <key: value; key: value> | [Code](url), [Docs](url) |

## Edges
1. `from` -> `to`: <what happens>
2. ...

## Assumptions and open questions
- **Assumption:** <default chosen so work can continue>
- **Open:** <question for a human>
```

## Node metadata example

`Details` is a semicolon-separated list of `Key: Value` pairs. `Deployed By` is pulled out as its own column because it is the most common question.

```markdown
## Node metadata
| id | Deployed By | Details | Links |
|---|---|---|---|
| `meter` | `ai-gateway-operator` | Stores: usage_events; API: quota check + usage ingestion; Port: 8080 | [Metering ADR](https://github.com/opendatahub-io/architecture-decision-records/pull/187) |
| `ppe` | Praxis deployment | In: client API key; Calls: MaaS API; On failure: 401 | [MaaS](https://github.com/opendatahub-io/models-as-a-service) |
| `vllm` | Platform | Serving runtime: vLLM; Dialect: Anthropic /v1/messages | [vLLM](https://github.com/vllm-project/vllm) |
```

This becomes tooltip content in `diagram.json`:

```json
"tooltips": {
  "meter": {
    "title": "Metering Service",
    "description": "Answers quota checks and ingests usage events.",
    "details": [
      ["Deployed By", "ai-gateway-operator"],
      ["Stores", "usage_events"],
      ["API", "quota check + usage ingestion"],
      ["Port", "8080"]
    ],
    "links": [
      ["Metering ADR", "https://github.com/opendatahub-io/architecture-decision-records/pull/187"]
    ]
  }
}
```

Clicking the node opens the card. Each `Details` pair is a row. Each `Links` entry is a button.

## Rules

- Groups are regions, not objects. Give each one an id, label, and optional parent. Nesting lives in the Groups table.
- Nodes are the individual objects a viewer sees. Each node's `Group` cell references a group id, or `—` for top-level.
- Do not list a group in the Nodes table. A group becomes a `container` or `boundary` node only when generating `diagram.json`.
- Use one group per plane, boundary, or ownership domain.
- Keep edge labels in the active voice: "ExtProc reads the model name".
- Use node ids in kebab-case. Ids are permanent; labels are cheap to change.
- Mark removed or at-risk components explicitly in the right-side note, for example "removed under Praxis".
- Give every significant node a metadata row: `Deployed By`, useful details, and source/doc links. These become clickable tooltips.
- Do not invent a deployment owner. Use `Platform`, `External`, or `TBD` and record it as open.
- Record assumptions. Do not silently invent ownership, ordering, or components.
- Stop and ask when the source is ambiguous about scope, granularity, ordering, ownership, or whether to show before/after.

## Converting to JSON

```json
{
  "meta": { "title": "<title>" },
  "layout": { "engine": "dagre", "direction": "LR" },
  "nodes": {
    "client": { "label": "Client", "type": "icon" },
    "gateway": { "label": "Gateway", "type": "container", "color": "#d2a8ff" },
    "extproc": { "label": "ext_proc", "group": "gateway" },
    "provider": { "label": "Provider", "color": "#8b949e" }
  },
  "flows": {
    "main": {
      "label": "Request",
      "steps": [
        { "text": "Client calls the Gateway", "mode": "arrow", "from": "client", "to": "extproc", "color": "#58a6ff", "num": 1, "glow": "gateway" },
        { "text": "Gateway calls the Provider", "mode": "arrow", "from": "extproc", "to": "provider", "color": "#58a6ff", "num": 2 }
      ]
    }
  }
}
```

Then:

```bash
node bin/cli.js validate examples/intent/request-response.json
node bin/cli.js build examples/intent/request-response.json -o /tmp/example.layout.json
```

The source keeps no coordinates. `flowstory build` computes them.

## Working base schemas

| Example | Shows |
|---|---|
| [examples/intent/request-response.json](../examples/intent/request-response.json) | Nested groups, request and response flows, glow, legend |
| [examples/intent/nested-cluster.json](../examples/intent/nested-cluster.json) | OpenShift boundary, namespaces, external provider, multiple groups |
| [flows/praxis-v3/diagram.json](../flows/praxis-v3/diagram.json) | Reusable base: Praxis v3 request and response filter chain, BBR, PPE, MaaS API |
| [examples/intent/praxis-error-flow.json](../examples/intent/praxis-error-flow.json) | `extends` the Praxis base and adds an auth-failure flow without restating nodes |
| [flows/external-model-praxis/diagram.json](../flows/external-model-praxis/diagram.json) | Real ADR converted end to end: today vs proposed, control plane, tooltips |

Build any of them with `flowstory build` to get a working first draft.

## Reusing a base intent

An intent can reference another intent and the diagram built from it. This is the main editing path: keep shared architecture in the base intent, and let child intents contain only deltas.

```markdown
## Extends

- intent: ../../flows/praxis-v3/INTENT.md
- diagram: ../../flows/praxis-v3/diagram.json
```

Rules:

- Read every referenced intent before writing the child. The parent is canonical for inherited nodes, groups, and edges.
- Do not repeat inherited content. Describe only what changes.
- If a child changes an inherited node, list only that node's changed fields under a `## Overrides` section.
- The `diagram` reference maps to `extends` in `diagram.json`.
- If both references exist, they must describe the same base. The intent is canonical for prose; the diagram is canonical for ids and geometry.
- Child diagrams keep inherited node ids unchanged.

Concrete child example: [examples/intent/praxis-error-flow.INTENT.md](../examples/intent/praxis-error-flow.INTENT.md).

## Reusing a base diagram

Use `extends` when several flows share the same nodes, groups, and geometry:

```json
{
  "extends": "../../flows/praxis-v3/diagram.json",
  "meta": { "title": "Praxis v3 — My Scenario" },
  "defaultFlow": "my-scenario",
  "flows": {
    "my-scenario": { "label": "My scenario", "steps": [] }
  }
}
```

The child inherits nodes, tooltips, legend, canvas, and layout. Objects merge by key; arrays and scalars replace. Keep base node ids stable. See `docs/schema.md#extends`.

## Human-in-the-loop questions

Ask before generating when any of these is unclear:

1. **Scope:** one architecture, before/after comparison, or migration sequence?
2. **Granularity:** show controllers and CRs, or only the request path?
3. **Ownership:** which component writes each object? The source often leaves this open.
4. **Ordering:** is the numbered sequence mandatory, or just one example?
5. **Removed or future parts:** show them, mark them, or omit them?
6. **Audience:** engineering review, executive summary, or onboarding?

Do not ask about details the source already answers. Put unresolved items in the intent spec's "Open" list and proceed with a stated assumption.

## Skill

`.claude/skills/adr-to-flowstory/` automates this workflow: read the source, write the intent, ask only blocking questions, generate JSON, build, and report the result.
