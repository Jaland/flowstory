# ADR 0002: Add a static comparison view as a second renderer

- **Status:** Accepted
- **Date:** 2026-12-13
- **Accepted:** 2026-12-18
- **Deciders:** James Land
- **Depends on:** ADR 0001 (semantic model and build pipeline)
- **Scope:** schema, renderer, CLI export

## Context

The animated canvas renderer answers "what happens, in what order". The reference image (`image.png`) answers a different question: "how does the current architecture compare with the proposed one, and which parts move?" That output has properties the canvas renderer does not support:

- Two or more columns with their own headings and tone (neutral versus proposed).
- Groups with header tabs that overlap the group border.
- Tiles with an icon, a bold title, a right-aligned ownership or state note, and a description separated by a divider.
- Per-tile state such as "connects to the provider" (red outline) or "proposed".
- Annotations between columns, such as a dashed red arrow labeled "moves".
- A legend that explains visual encodings rather than only flow colors.
- Static, selectable, printable output that can be pasted into a document or exported as PNG.

Forcing this through the canvas renderer would require implementing text layout, accessibility, and print behavior again in Canvas 2D. The comparison view is a document, not an animation.

## Decision

Add a second, static renderer driven by an optional `views.compare` block in the same diagram file. Reuse the semantic node model; do not reuse the layout compiler for tile placement.

### 1. Schema

```json
{
  "nodes": {
    "tenant-gateway": {
      "label": "Tenant Gateway",
      "sublabel": "one route to the proxy of the tenant",
      "note": "forwards only",
      "icon": "hexagon",
      "tone": "neutral"
    },
    "upstream-cluster": {
      "label": "Upstream cluster, one per provider",
      "sublabel": "host, TLS, SNI and CA of the provider",
      "note": "writer is open",
      "icon": "cube",
      "tone": "critical"
    }
  },
  "views": {
    "compare": {
      "title": "Provider connectivity: today versus Praxis",
      "columns": [
        {
          "id": "today",
          "heading": "TODAY: Envoy connects to the provider",
          "tone": "neutral",
          "groups": [
            {
              "id": "gateway",
              "label": "Gateway (Envoy, Istio)",
              "tone": "neutral",
              "nodes": ["ext-proc-before", "kuadrant", "ext-proc-after", "httproute", "service-entry"]
            }
          ],
          "loose": ["client"]
        },
        {
          "id": "praxis",
          "heading": "WITH PRAXIS (DRAFT): the proxy connects to the provider",
          "tone": "proposed",
          "groups": [
            {
              "id": "praxis-proxy",
              "label": "Praxis proxy, one per tenant",
              "tone": "proposed",
              "nodes": ["policy-slot", "intelligent-route", "credential-inject", "upstream-cluster"]
            }
          ],
          "loose": ["client", "tenant-gateway", "provider-praxis"]
        }
      ],
      "calls": [
        { "from": "client", "to": "tenant-gateway", "style": "request" },
        { "from": "tenant-gateway", "to": "praxis-proxy", "style": "request" },
        { "from": "service-entry", "to": "upstream-cluster", "style": "moves", "label": "moves" }
      ],
      "legend": [
        { "style": "critical-outline", "label": "connects to the provider" },
        { "style": "request", "label": "request" },
        { "style": "moves", "label": "where that moves" },
        { "style": "group", "label": "one proxy and the layers inside it" }
      ],
      "footnote": "label on the right of a tile: who writes it, or its state"
    }
  }
}
```

Field rules:

- Node additions are optional and used by both renderers where meaningful: `note`, `icon`, `tone`, `tag`.
- `note` renders right-aligned in the tile header. `sublabel` renders as the description line.
- `tone` maps to a small design token set (`neutral`, `proposed`, `critical`, `muted`), not arbitrary colors. This prevents every diagram from inventing its own palette.
- `columns` control top-to-bottom reading order. `groups` are rendered as bordered containers with an overlapping header tab. `loose` nodes render directly in the column.
- `calls` render as arrows between tiles or groups. `style` selects the line treatment; `moves` is the dashed cross-column annotation.
- `legend` entries reference the same style tokens used by tiles and calls, so the legend cannot drift from the drawing.

### 2. Renderer

Implement `src/render/compare.js` as an SVG renderer, not Canvas:

- Emit one standalone `<svg>` document with a `<g data-column="...">` per column.
- Groups are `<rect>` plus a header tab `<path>` and `<text>`.
- Tiles are `<rect>`, `<text>`/`<tspan>` for title, note, and description, plus an inline icon `<path>`.
- Calls are `<path>` with markers, optional label pill (`<rect>` + `<text>`).
- Text wrapping is computed by the renderer using a small measurement helper, and baked into `<tspan>` lines.
- Theme tokens are SVG `class` attributes backed by an inline `<style>` block.

This is the primary output. An optional HTML wrapper may embed the SVG for the viewer, but the SVG must stand alone. This keeps text selectable, printable, and directly usable in documents. PNG export rasterizes the SVG.

### 3. CLI and export

- `flowstory build diagram.json --view compare -o compare.svg` produces a standalone SVG file.
- `flowstory export diagram.json --view compare -o compare.png` rasterizes the SVG through the existing Playwright dev dependency at a fixed viewport and device scale.
- A diagram may contain both `flows` and `views.compare`. The viewer shows tabs: one for animated flows, one for each static view.

### 4. Relationship to the animated renderer

The comparison view is a **sister view**, not a second diagram. It must stay close enough to the animated flow that one edit changes both, without copying content.

Rules:

- Node labels, sublabels, notes, icons, tones, and tooltips live once in `nodes`.
- A column may reference a flow by id. When it does, the renderer derives tile order from that flow's first appearance and derives calls from its arrow steps. Explicit `groups`, `loose`, and `calls` override the derived version.
- Comparison-specific data is limited to what the animation cannot express: column headings, assignment of nodes to columns, grouping, right-side ownership notes, "critical" state, cross-column annotations, and legend text.
- Do not auto-derive a comparison with no flow reference. If no flow is referenced, the view is explicitly editorial and the JSON must list every tile. Validation warns about nodes present in `nodes` but unused by the compare view, and errors on unknown node ids.
- The renderer reads the same validated node map the animated renderer receives. It never fetches a second file.

## Consequences

### Positive

- Produces the document-style output the reference image needs without compromising the animation renderer.
- SVG is selectable, accessible, print-friendly, and editable in vector tools.
- SVG and PNG can both be generated from one source, which fits the "diagram plus write-up" workflow.
- Shared node fields keep labels and descriptions from diverging between the animated and static views.
- Style tokens keep diagrams visually consistent.

### Negative

- A second renderer is a second thing to maintain and test.
- Text wrapping in raw SVG requires a measurement helper; CSS cannot reflow `<tspan>` automatically.
- The compare view is not a general graph layout. It is a structured document layout. Diagrams that are primarily topology still belong in the animated view.
- PNG export adds Playwright to the authoring path. It is already a dev dependency, but it is heavy in CI.

### Neutral

- The comparison view does not use the Dagre layout compiler. Column and group order are explicit in the JSON.

## Migration plan

1. Add the optional node fields and `views.compare` validation.
2. Implement the SVG renderer and open it on a hand-written fixture that reproduces `image.png`.
3. Add flow-derived defaults for columns, then explicit overrides.
4. Add the viewer tab and `--view compare`.
5. Add PNG rasterization through Playwright.
6. Move the reference image into `docs/assets/` or delete it once the fixture exists.

## Acceptance criteria

- The fixture reproduces the structure of `image.png`: two titled columns, group header tabs, eight-plus tiles with right-aligned notes, one red "critical" tile, one dashed "moves" annotation, and a legend.
- Every label in the rendered output comes from JSON; no content is hard-coded in the renderer.
- The same diagram file still renders an animated flow without changes.
- Editing a node label or note changes both the animated and comparison views with no second edit.
- A column that references a flow derives tile order and calls without listing them again.
- Light and dark themes both pass a visual check.
- `flowstory export --view compare --format png` produces a stable image at a fixed viewport.

## Alternatives considered

**Extend the Canvas renderer.** Rejected: text wrapping, right-aligned metadata rows, dividers, accessibility, and print are all easier in SVG, and the static view has no animation requirements.

**Generate the comparison with Mermaid.** Rejected: Mermaid cannot express rich tiles, group header tabs, per-tile notes, or editorial cross-column annotations.

**Write a one-off page for this diagram.** Rejected because the user needs a repeatable secondary output, not a single artifact. A one-off would not share content with the animated diagram and would drift immediately.

**Use a general diagramming tool such as Excalidraw or Figma.** Rejected for the JSON-first workflow: the output would not be generated from the same source of truth or validated by the CLI.

## Open questions

- Should `views.compare` live in the same file as `flows` or in a sibling `compare.json`? Same file is simpler for content sync; separate files are easier to edit independently.
- Which icon set is acceptable for a dependency-free build? Inline SVG sprites are the default proposal.
- Does PNG export need to run in CI for every push, or only on demand?
