# FlowStory

AI-agent-first animated flow diagram framework. Define architecture flows in JSON — the engine handles canvas rendering, step-by-step animation, and interactive playback.

This fork hosts interactive architecture diagrams for AI Gateway and MaaS. Browse them on **[jaland.github.io/flowstory](https://jaland.github.io/flowstory/)**.

## Architecture Flows

Current diagram:

| Flow | Link |
|------|------|
| Praxis v3 Inference | [Open](https://jaland.github.io/flowstory/flows/praxis-v3/index.html) |

Older diagrams are archived in [Archived Flows](https://jaland.github.io/flowstory/flows/archive.html):

| Flow | Link |
|------|------|
| AI Inference Gateway | [Open](https://jaland.github.io/flowstory/flows/ai-gateway/index.html) |
| MaaS Inference | [Open](https://jaland.github.io/flowstory/flows/maas-inference.html) |
| MaaS Key Minting | [Open](https://jaland.github.io/flowstory/flows/maas-key-minting.html) |
| MaaS Multi-Tenancy | [Open](https://jaland.github.io/flowstory/flows/maas-multi-tenancy.html) |
| Multi-Cluster Minting & Inference | [Open](https://jaland.github.io/flowstory/flows/multicluster-minting-inference.html) |
| Multi-Tenancy Deployment | [Open](https://jaland.github.io/flowstory/flows/maas-multi-tenancy-deployment.html) |
| External Models through Praxis | [Open](https://jaland.github.io/flowstory/flows/external-model-praxis/index.html) |
| Tokenomics and Metering Service | [Open](https://jaland.github.io/flowstory/flows/metering-service/index.html) |

## Examples

- [Hello World](https://jaland.github.io/flowstory/examples/hello-world/index.html) — Minimal 3-node example
- [Hello World (source)](examples/hello-world/) — Local path

## Quick Start — Generate a Diagram

**No install needed.** Open Claude Code, paste one prompt, get an animated diagram.

**[Getting Started](docs/getting-started.md)** — authoring workflows, from prompt to polished diagram. The canonical schema is [docs/schema.md](docs/schema.md); start diagrams from [docs/intent.md](docs/intent.md).

## Viewing Diagrams Locally

HTML files use ES6 modules and require a local server (browsers block `file://` URLs):

```bash
npm run start   # kills any old server, then starts on port 9000

# Or manually
npm run dev

# Then open in browser
http://localhost:9000/
http://localhost:9000/flows/maas-inference.html
```

## Static Comparison Graphs

Render the document-style `views.compare` graphs as SVG or PNG:

```bash
flowstory build diagram.json --view compare --all-flows
flowstory export diagram.json --view compare --flow comparison -o comparison.png
```

Example output: `flows/external-model-praxis/diagram.compare.*.svg`.

**One-liner alternative** (no npm needed):

```bash
python3 -m http.server 9000
```

## For AI Agents

- [docs/schema.md](docs/schema.md) — canonical schema and authoring workflow
- [docs/intent.md](docs/intent.md) — intent spec template and working base schemas
- [CLAUDE.md](CLAUDE.md) — short entry point for coding agents
- [docs/adr/](docs/adr/) — architecture decisions
- `.claude/skills/adr-to-flowstory/` — ADR to diagram workflow skill

## Links

- **This repo**: [github.com/Jaland/flowstory](https://github.com/Jaland/flowstory)
- **Upstream framework**: [flowstory.dev](https://flowstory.dev) by Noy Tzikow · [noyitz/flowstory](https://github.com/noyitz/flowstory)

## License

Apache 2.0
