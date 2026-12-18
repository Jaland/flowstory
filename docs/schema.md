# FlowStory Diagram Schema

Normative reference for `diagram.json`. Printed by `flowstory prompt`. Validator: `src/schema/validator.js`. Renderer: `src/core/renderer.js`. Fields marked **(planned)** are specified in ADR 0001/0002 and not yet accepted by the validator.

## Top level

| Key | Required | Type | Notes |
|---|---|---|---|
| `meta` | yes | object | `title` required; `author`, `branding` optional |
| `canvas` | no | object | `width` 1250, `height` 1050 |
| `layout` | no | object | `engine`: `dagre` or `manual`; `direction`, gaps |
| `nodes` | yes | object | Keyed by node id |
| `tooltips` | no | object | Keyed by node id |
| `flows` | yes | object | Keyed by flow id |
| `inspector` | no | object | Request/response panel |
| `legend` | no | array | `{ label, color }` |
| `flowOrder` | no | string[] | Dropdown and loop order |
| `defaultFlow` | no | string | Flow selected on load |
| `theme` | no | `"dark"` / `"light"` | Initial theme |
| `views` | no | object | Static comparison views; see `views.compare` |
| `render` | no | object | Renderer options, e.g. `{ "sublabelInline": true }` |
| `extends` | no | string / string[] | Parent diagram path(s); merged before validation |

`meta`: `title` string, `author` string, `branding: { logo, title }`.

## `extends`

Reuse a base diagram without restating its nodes, tooltips, legend, or geometry.

```json
{
  "extends": "../../flows/praxis-v3/diagram.json",
  "meta": { "title": "Praxis v3 — Auth Failure" },
  "defaultFlow": "auth-failure",
  "flows": {
    "auth-failure": { "label": "Auth failure", "steps": [] }
  }
}
```

Rules:

- Paths resolve relative to the child diagram. Browser loads use `fetch`; the Node loader resolves from the filesystem.
- Parents merge left to right, then the child overrides them.
- Objects (`nodes`, `tooltips`, `flows`, `meta`, `layout`, `canvas`) merge by key.
- Arrays (`steps`, `legend`, `flowOrder`) and scalars replace the parent value.
- A child can add a flow, override one node label, or change `defaultFlow` without touching the base.
- Base node ids are the contract. Keep them stable.

Working example: [examples/intent/praxis-error-flow.json](../examples/intent/praxis-error-flow.json) extends [flows/praxis-v3/diagram.json](../flows/praxis-v3/diagram.json).

## `render`

Optional renderer options.

| Field | Type | Default | Notes |
|---|---|---|---|
| `sublabelInline` | boolean | false | Draw label and sublabel on one line when they fit |

## `views.compare`

Static, document-style comparison graph rendered as SVG. Node content comes from `nodes`; `views.compare` only adds grouping, column assignment, notes, and annotations.

```json
"views": {
  "compare": {
    "flows": {
      "today": {
        "columns": [
          {
            "heading": "TODAY: ENVOY CONNECTS TO THE PROVIDER",
            "tone": "neutral",
            "items": [
              { "node": "client" },
              { "group": "today-gw" }
            ],
            "groups": [
              {
                "id": "today-gw",
                "label": "Gateway (Envoy, Istio)",
                "tone": "neutral",
                "nodes": ["extproc-before", "kuadrant", "httproute"]
              }
            ]
          }
        ],
        "calls": [
          { "from": "client", "to": "extproc-before", "style": "request", "label": "request" }
        ],
        "legend": [
          { "style": "critical-outline", "label": "connects to the provider" },
          { "style": "request", "label": "request" },
          { "style": "moves", "label": "where that moves" }
        ],
        "footnote": "label on the right of a tile: who writes it, or its state"
      }
    }
  }
}
```

`views.compare` can be a single view with `columns`, or a `flows` map. One output graph is produced per flow in `flows`.

| Field | Type | Notes |
|---|---|---|
| `flows` | object | Map of flow id to a compare view |
| `columns` | array | Column headings, tones, groups, loose tiles, ordered items |
| `columns[].items` | array | Ordered `{ "node": id }` / `{ "group": id }` regions |
| `columns[].groups` | array | Group regions: `{ id, label, tone, nodes }` |
| `columns[].loose` | string[] | Ungrouped tile ids when `items` is absent |
| `calls` | array | `{ from, to, style, label }`; `style`: `request`, `response`, `moves` |
| `legend` | array | `{ style, label }`; styles: `critical-outline`, `request`, `moves`, `group` |
| `footnote` | string | Legend footnote |

Node fields used by the comparison view: `label`, `sublabel`, `note`, `icon`, `tone`, `tag`.

```bash
flowstory build diagram.json --view compare -o compare.svg
flowstory build diagram.json --view compare --all-flows
flowstory export diagram.json --view compare -o compare.png
```

## `layout`

Compute geometry from topology. Group membership comes from node `group`; nested groups are supported. Nodes with no `group` keep existing geometry for containment inference.

```json
"layout": {
  "engine": "dagre",
  "direction": "LR",
  "nodeGap": 60,
  "rankGap": 120,
  "groupPadding": 24,
  "boundaryPadding": 36,
  "labelSpace": 24
}
```

| Field | Default | Notes |
|---|---|---|
| `engine` | `dagre` | `dagre` computes; `manual` requires explicit geometry |
| `direction` | `LR` | `LR`, `RL`, `TB`, `BT` |
| `nodeGap` | 60 | Gap between peers |
| `rankGap` | 120 | Gap between ranks |
| `nodeWidth` / `nodeHeight` | type default | Override node size when `size` is absent |
| `groupPadding` | 24 | Padding inside containers |
| `boundaryPadding` | 36 | Padding inside boundaries |
| `labelSpace` | 24 | Extra top space for group labels |
| `margin` | 40 | Canvas margin around the computed graph. Raise it when a top node would sit under the page title |

`at` and `pin` are applied after layout. An edge to a group attaches to the group's first leaf member. Containers and boundaries with no members are treated as leaf nodes.

## `nodes`

Object keyed by id. Ids are referenced by flows, tooltips, and views.

| Field | Type | Default | Notes |
|---|---|---|---|
| `x`, `y` | number | required* | *Required unless `layout.engine` is `dagre` |
| `w`, `h` | number | required* | *Required unless `layout.engine` is `dagre`; computed if omitted |
| `label` | string | required | May be omitted on `boundary` |
| `type` | string | `"box"` | `box`, `icon`, `database`, `plugin`, `container`, `boundary` |
| `sublabel` | string | — | Second line |
| `color` | hex | `#58a6ff` | Border and accent |
| `fontSize` | number | 16 | Label size |
| `soon` | boolean | false | `COMING SOON` badge |
| `labelAlign` | `left`/`right` | `right` | Boundary/container label |
| `labelColor` | hex | — | Boundary/container label color |
| `group` | string | — | Parent container/boundary id |
| `at` | `[x, y]` | — | Position override after layout |
| `size` | `[w, h]` | — | Size override for layout |
| `pin` | boolean | false | Keep existing `x`/`y` |
| `note` | string | — | Right-side owner/state note for compare view |
| `icon` | string | — | Compare-view icon token (`hexagon`, `cube`, `shield`, `route`, `sliders`, `person`, `database`, `cloud`, `gear`) |
| `tone` | string | `neutral` | `neutral`/`proposed`/`critical`/`muted` |
| `tag` | string | — | Compare-view badge |

Types: `box` solid rounded rect; `icon` person plus label; `database` cylinder; `plugin` dashed box; `container` dashed group with glow; `boundary` outermost dashed border.

**Container `sections`** — `{ label, y, h|height, color, x?, w?, labelX?, labelY? }`. Omit `x`/`w` to fill the container width.

**Boundary `subBoundaries`** — `{ x, y, w, h, color }`.

**Stack decoration** — `stackCount` number, `stackOffset: { dx, dy }` (default `{ dx: -8, dy: -5 }`).

**Legacy no-op:** `inner` and `bgColor` are not read. Do not use.

## `tooltips`

Keyed by node id. `title` required; optional `description`, `details` (`[key, value][]` or object), `links` (`[text, url][]`), `logo`.

Use tooltips for ownership and source links. Conventions:

| Detail key | Meaning |
|---|---|
| `Deployed By` | Controller, operator, or platform that creates the object |
| `Runs In` | Pod, cluster, or namespace |
| `Config` | ConfigMap, CR, or file that drives it |
| `Ports` | Listener or service ports |
| `On Failure` | Status code or behavior |

```json
"meter": {
  "title": "Metering Service",
  "description": "Answers quota checks and ingests usage events.",
  "details": [
    ["Deployed By", "ai-gateway-operator"],
    ["Stores", "usage_events"],
    ["API", "quota check + usage ingestion"]
  ],
  "links": [
    ["Metering ADR", "https://github.com/opendatahub-io/architecture-decision-records/pull/187"]
  ]
}
```

Keep links pointing at source repositories or public docs. Do not invent a deployment owner; use `Platform`, `External`, or `TBD` and record it as an open question in the intent.

## `flows`

Object keyed by flow id: `{ label: string, steps: array }`.

| Field | Type | Default | Notes |
|---|---|---|---|
| `label` | string | required | Selector label |
| `steps` | array | required | Arrow and lightup steps |
| `hidden` | boolean | false | Keep the flow in the diagram for `extends` children but omit it from the selector and the loop order |

A hidden flow is still validated and can be inherited by a child diagram. Use it for an inheritance-only base flow. `defaultFlow` must name a visible flow; if it does not, the first visible flow is selected.

### Arrow step

| Field | Required | Notes |
|---|---|---|
| `text` | yes | Step description |
| `mode` | yes | `"arrow"` |
| `from`, `to` | yes | Node ids |
| `color` | yes | Arrow color |
| `num` | yes | Midpoint badge |
| `glow` | no | Container or boundary id to glow |
| `fromRight`/`fromLeft`/`fromTop`/`fromBottom` | no | Source edge |
| `toRight`/`toLeft`/`toTop`/`toBottom` | no | Target edge |
| `fromXOff`, `toXOff`, `yOff` | no | Edge offsets |
| `waypoints` | no | `{ x, y }[]` intermediate points |

Alternative edge object, normalized by the loader:

```json
"edge": { "fromSide": "right", "toSide": "left", "fromXOffset": 10,
          "toXOffset": -5, "yOffset": 8, "waypoints": [] }
```

Sides: `left`, `right`, `top`, `bottom`. Without a side the engine picks the nearest intersection.

### Lightup step

`text` (yes), `mode: "lightup"` (yes), `target` node id (yes), `badge` number/string (yes), `errColor` (no).

### Accepted aliases

Loader repairs: flow `title` -> `label`; arrow `label`/`badge` -> `num`; lightup `label` -> `badge`; canvas `w`/`h` -> `width`/`height`; `mode` inferred from `from`/`to` or `target`; inspector `text` -> `value`. Prefer canonical names.

## `inspector`

```json
{
  "initialState": {
    "phase": "request",
    "headers": [{ "value": "GET /v1/models", "style": "keep", "id": "h-path" }],
    "body": [{ "value": "\"model\": \"gpt-4o\"", "style": "keep", "id": "b-model" }],
    "cycleState": []
  },
  "mutations": {
    "flow-id": [{
      "step": 3, "label": "Auth added", "phase": "response",
      "actions": [
        { "id": "h-path", "style": "highlight" },
        { "action": "add", "target": "headers", "value": "x-api-key: sk-...", "id": "h-key" },
        { "action": "remove", "id": "h-old" }
      ],
      "replaceHeaders": [], "replaceBody": [], "clearCycleState": false
    }]
  }
}
```

Styles: `keep`, `highlight`, `add`, `del`, `err`. Actions: style change `{ id, style }`; add `{ action: "add", target, value, id, style? }`; remove `{ action: "remove", id }`; `replaceHeaders`; `replaceBody`; `clearCycleState`; `setCycleState` (with `cycleState`).

## Color conventions

Blue `#58a6ff` request/default; green `#3fb950` response; orange `#f0883e` auth/boundary; red `#f85149` error/critical; purple `#d2a8ff` plugin groups; gray `#8b949e` infrastructure; light blue `#79c0ff` supplementary.

## Minimal diagram

```json
{
  "meta": { "title": "Hello World" },
  "canvas": { "width": 800, "height": 400 },
  "nodes": {
    "client": { "x": 50,  "y": 150, "w": 100, "h": 50, "label": "Client", "type": "icon" },
    "server": { "x": 300, "y": 140, "w": 200, "h": 70, "label": "API Server" },
    "db":     { "x": 650, "y": 150, "w": 120, "h": 50, "label": "Database", "type": "database", "color": "#3fb950" }
  },
  "flows": {
    "main": {
      "label": "Request Flow",
      "steps": [
        { "text": "Client sends request", "mode": "arrow", "from": "client", "to": "server", "color": "#58a6ff", "num": 1 },
        { "text": "Server queries database", "mode": "arrow", "from": "server", "to": "db", "color": "#58a6ff", "num": 2 },
        { "text": "Database responds", "mode": "arrow", "from": "db", "to": "server", "color": "#3fb950", "num": 3 },
        { "text": "Server responds", "mode": "arrow", "from": "server", "to": "client", "color": "#3fb950", "num": 4 }
      ]
    }
  },
  "legend": [{ "label": "Request", "color": "#58a6ff" }, { "label": "Response", "color": "#3fb950" }]
}
```

## Authoring workflow

Intent first, geometry last.

0. Snapshot first when the flow already exists: copy `diagram.json`, `diagram.layout.json`, `index.html`, and `INTENT.md` to `history/<flow>/<YYYY-MM-DD_HHMMSS>/`. `history/` is at the repository root and is git ignored, so an earlier graph can be restored if the new one is worse.
1. Write an intent spec: actors, groups, nodes with one-line purpose, ordered edges with labels.
2. Write JSON from that spec. Do not invent coordinates unless the layout is known.
3. Run `flowstory build diagram.json` to compute geometry, or add `x`/`y`/`w`/`h` for the manual path.
4. Preview with `npm run start`, then `http://localhost:9000/flows/<name>.html`.
5. Screenshot. Fix topology, group order, and annotations first. Add `at`/`pin` overrides only where layout is semantically wrong.

Comparison views are defined in ADR 0002. They reference the same nodes and optionally the same flows; do not duplicate labels or descriptions.

Build and validate:

```bash
node bin/cli.js build path/to/diagram.json -o path/to/diagram.layout.json
npm run validate -- path/to/diagram.layout.json
```
