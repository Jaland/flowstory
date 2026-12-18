# Intent: RHAO AI Gateway -3.7

Source: platform design discussion plus the reference visualizer at https://redhat-et.github.io/ai-gateway-docs/praxis-flow.html. This is the text-intent input for `diagram.json`; it is the reusable base for future Praxis v3 flows.

## Question the diagram answers

How does an inference request move through the Praxis v3 deployment: which filter decides routing, where auth runs, how the MaaS API is consulted, and which filters run on the request and response paths?

## Reference shape

The baseline follows the reference Praxis visualizer:

- Client -> Platform Ingress.
- Platform Ingress -> Request Filters container.
- Filters run top to bottom in the container and light up in order.
- Auth calls the MaaS API.
- Provider or self-hosted backend.
- Response Filters container.
- Failure flows stop the chain with 401.

Local differences from the reference:

- Auth filter is **Praxis Policy Engine (PPE)**.
- Routing filter is **Model to Header Plugin** (`body.model` -> `X-Gateway-Model-Name` by default; header name is configurable).
- Credential filter is **API Key Injection**, which is part of **PPE**, not a standalone stage.
- Request and response include **guardrails** and **api-translation**.

## Actors

- Client or agent, sending an inference request.
- Model provider, outside the proxy (OpenAI, Anthropic, or a cluster model backend).

## Layout

- Layout engine: `manual`. Coordinates live in `diagram.json`. Full rebuilds author fresh coordinates from this section; do not patch individual nodes in place.
- `render.sublabelInline` is off. Label and short description render on separate lines with compact spacing.
- Client on the left, outside the cluster.
- Platform Ingress sits inside the cluster on its left edge; it replaces the Praxis Listener, so there is no separate listener node. Make it larger than the default box (about 200x90) and keep a clear horizontal gap of at least 30px between its right edge and the Praxis Proxy container. It must not overlap or touch the Praxis Proxy dashed border.
- OCP Cluster boundary in the center, orange `#f0883e`. Its top edge clears the page title overlay with a visible margin; the boundary must never sit under the title.
- Praxis Proxy inside the cluster, centered.
- Request filters stacked vertically inside Request Filters, in execution order.
- Response filters stacked vertically inside Response Filters.
- External Models boundary on the right, containing Anthropic and OpenAI.
- Inference Pool (`infPool`) at the bottom of the cluster, sized to its contents. It contains one P/D pipeline: Sidecar, Decode Pod A, NIXL, Prefill Pod B. One self-hosted flow exercises prefill and decode together; no separate prefill-only or decode-only flows.
- llm-d Scheduler / EPP (`llm-scheduler`) sits between the Praxis Proxy boundary and the Inference Pool, and forwards to the selected pods.
- API Key Injection belongs to PPE. Render that ownership in the label and tooltip. It must not read as a peer filter with its own lifecycle.

### Spacing constraints

These are fixed requirements for every rebuild. The first three were defects in the previous manual layout.

1. **Cluster clears the page title.** The OCP Cluster boundary top sits at least 50px below the top of the canvas or page title line. No part of the title overlaps the boundary or its label.
2. **No blank band at the top of Praxis Proxy.** The first filter sits one label row below the Praxis container top edge. Empty vertical space between the container label and the first filter must not exceed one node gap (about 28px).
3. **Inference Pool hugs its contents.** The pool is sized to the P/D row plus padding. No empty band below Sidecar, Decode Pod A, NIXL, and Prefill Pod B.
4. **llm-d Scheduler / EPP clears the Praxis Proxy boundary.** The scheduler group sits fully below the `praxis` boundary with a visible gap of at least 20px, and above `infPool` with a similar gap. It must not touch or overlap either dashed border.
5. The Praxis container bottom hugs the Response Filters group with one group padding (about 24px). No trailing empty band.
6. **Platform Ingress never overlaps Praxis.** The ingress box is wider and sits further left than the minimum, with at least a 30px gap to the Praxis Proxy border. Its label must stay fully readable.
7. Space everything out a little more than the minimum: use ~50px between filter rows, ~40px between major regions (praxis, scheduler, pool), and ~28px group padding. Prefer readability over density, but do not reintroduce large empty bands.
8. No external metering in this baseline.
9. Glow the OCP Cluster boundary orange (`#f0883e`) while a request is inside the cluster, using the step `glow` field on the first hop into the cluster. The renderer supports boundary glow. Keep the container glow on `reqF` / `respF` as the primary cue.

## Arrow rules

- Filters do not get arrows between them. Use lightup steps in execution order.
- Arrows are only for: client -> ingress, ingress -> first filter, external service calls (`ppe` <-> `maas-api`), provider hop, scheduler hop, model server hop, and response return.
- Keep an external service on the same side as its caller. MaaS API stays right of Praxis.
- Use explicit edge sides (`fromRight`, `toLeft`, `fromBottom`, `toTop`) and `waypoints`.
- Do not let two arrows share the same path. Offset parallel pairs with `yOff`, or give the request and response directions distinct waypoint lanes.
- External provider traffic is orthogonal and uses two dedicated vertical lanes in the gap between the OCP Cluster boundary and the External Models boundary. Request: `lb` right edge -> horizontal -> request lane -> horizontal into the provider left edge. Response: provider left edge -> response lane -> horizontal into `token-count` right edge. Request and response lanes must not overlap, and neither may cross the MaaS API node.
- Route the response return around the outside of the main column. The response arrow from `guardrails-resp` must terminate on the **bottom edge** of Platform Ingress (`toBottom`), not its left or right side.
- If an arrow would cross a node or another arrow, change placement instead of adding more waypoints.
- Keep the client left, the cluster center, and external providers right.

## Groups

The Groups table defines every region, its id, and its parent. Nesting lives here. The Nodes table below lists only non-group objects and assigns each one to a group.

| Group id | Label | Parent | Purpose |
|---|---|---|---|
| `cluster` | OCP Cluster | — | Cluster containing all of the in-cluster objects |
| `praxis` | Praxis Proxy | `cluster` | The Rust-based Praxis proxy that processes the request chain |
| `reqF` | Request filters | `praxis` | Filters that run before hitting the inference endpoint |
| `respF` | Response filters | `praxis` | Filters that run on the provider response |
| `external-models` | External Models | — | Models living in external systems, including other OCP clusters |
| `llm-scheduler` | llm-d Scheduler / EPP | `cluster` | The Endpoint Picker Proxy (EPP), deployed per InferencePool as an Envoy ext_proc filter (envoy.filters.http.ext_proc). MaaS removes Istio's InferencePool filter and re-inserts it before the router (3.6-dev) so it runs after payload processing with RHCL wasm. |
| `infPool` | Inference Pool | `cluster` | Central resource that bridges the gap between the Gateway, the Endpoint Picker (EPP), and the collection of model server instances |

## Nodes

| id | Label | Group | Purpose | Right-side note |
|---|---|---|---|---|
| `user` | Client / Agent | — | Sends the request | - |
| `ingress` | Platform Ingress | `cluster` | Ingress into the cluster | Gateway API, Route, or LoadBalancer Service; replaces the Praxis listener |
| `model-to-header` | Model to Header Plugin | `reqF` | `body.model` → `X-Gateway-Model-Name` (default, configurable) | pre-filter; buffers body and promotes model header |
| `ppe` | Praxis Policy Engine (PPE) | `reqF` | Authenticates the caller and enforces policy | auth / policy |
| `model-selection` | model_selection | `reqF` | Selects the serving model from the controller-rendered candidate set | routing |
| `llmisvc-model-provider-resolver` | llmisvc_model_provider_resolver | `reqF` | Resolves the selected model to its provider and rewrites the model header | routing |
| `provider-route` | provider_route | `reqF` | Finalizes the upstream cluster choice | routing; standalone mode selects in-process |
| `translation` | api-translation | `reqF` | Dialect adapter; runs only after provider_route when client and backend dialects differ | request / response |
| `guardrails` | Gaurdrails | `reqF` | Safety check on the request | payload filter |
| `apikey` | API Key Injection | `reqF` | Part of PPE; client key → provider key | member of PPE; payload filter |
| `lb` | headers + load_balancer | `reqF` | Host, SNI, TLS connection pool | payload filter |
| `token-count` | token_count | `respF` | Parses usage, including streaming | response filter |
| `guardrails-resp` | guardrails | `respF` | Safety check on the response | response filter |
| `maas-api` | MaaS API | `cluster` | Mint/Validate Key | MaaS API server managing API keys, subscriptions, and model listings. Authorino calls TWO cached HTTP callbacks during auth: key validation and subscription selection. The gateway AuthPolicy is a single gateway-level policy (maas-gateway-auth) since 3.5. |
| `sidecar` | Sidecar | `infPool` | Coordinates the P/D transaction and the KV transfer | transaction coordinator |
| `decode` | vLLM | `infPool` | Decode Pod A: generates output tokens from KV cache | decode; pulls KV via NIXL |
| `nixl` | NIXL | `infPool` | KV cache transfer between prefill and decode pods | KVXfer |
| `prefill` | vLLM | `infPool` | Prefill Pod B: processes the prompt and builds the KV cache | prefill; emits KVXfer metadata |
| `sched` | Endpoint Picker | `llm-scheduler` | Selects Prefill + Decode pods for the InferencePool | EPP |
| `anthropic` | Anthropic | `external-models` | External provider | claude-* |
| `openai` | OpenAI | `external-models` | External provider | gpt-* |

Stable ids are the contract for diagrams that `extends` this base. In `diagram.json`, each group becomes a node with `type: "container"` or `"boundary"`, and each child references its parent with `"group": "<parent id>"`. So `reqF` and `respF` reference `praxis`; `praxis` references `cluster`.

## Node metadata

This table becomes `tooltips` in `diagram.json`. `Deployed By` is the first detail row; add ownership, ports, config, and behavior there. Links point at source or public docs.

| id | Deployed By | Details | Links |
|---|---|---|---|
| `praxis` | `ai-gateway-controller` | Runs In: OCP Cluster; Config: Proxy (AGC) + Policy (maas-controller) | [Praxis](https://github.com/praxis-proxy/praxis), [Pingora](https://github.com/cloudflare/pingora) |
| `model-to-header` | `ai-gateway-controller` | Part of: Praxis deployment; In: body.model; Out: X-Gateway-Model-Name header (default, configurable) | [Praxis](https://github.com/praxis-proxy/ai) |
| `ppe` | `ai-gateway-controller` | Part of: Praxis deployment; Calls: MaaS API; On failure: 401 | [Praxis Policy Engine](https://github.com/praxis-proxy/policy) |
| `model-selection` | `ai-gateway-controller` | Part of: Praxis deployment; Input: model header; Selects: serving model from candidates | [Praxis AI](https://github.com/praxis-proxy/ai/tree/main/filters/src/inference) |
| `llmisvc-model-provider-resolver` | `ai-gateway-controller` | Part of: Praxis deployment; Resolves: model → provider; Rewrites: model header | [Praxis AI](https://github.com/praxis-proxy/ai/tree/main/filters/src/inference) |
| `provider-route` | `ai-gateway-controller` | Part of: Praxis deployment; Selects: upstream cluster in-process; Forwards: Praxis Pingora | [Praxis AI](https://github.com/praxis-proxy/ai/tree/main/filters/src/inference) |
| `translation` | `ai-gateway-controller` | Part of: Praxis deployment; Adapters: messages_to_chat_completions / openai_chat_completions_to_anthropic (plus _stream); No-op on native dialect | [Praxis AI](https://github.com/praxis-proxy/ai/tree/main/apis/src/anthropic) |
| `guardrails` | `ai-gateway-controller` | Part of: Praxis deployment; Provider: NeMo Guardrails via TrustyAI; Fail mode: fail-closed | |
| `apikey` | `ai-gateway-controller` | Part of: PPE; Secret source: Kubernetes Secret | [Praxis](https://github.com/praxis-proxy/praxis) |
| `lb` | `ai-gateway-controller` | Part of: Praxis deployment; Out: TLS with SNI; Pool: idle connection pool | [Pingora](https://github.com/cloudflare/pingora) |
| `token-count` | `ai-gateway-controller` | Part of: Praxis deployment; Streaming: reads final usage event | [Praxis](https://github.com/praxis-proxy/praxis) |
| `guardrails-resp` | `ai-gateway-controller` | Part of: Praxis deployment; Phase: response | |
| `maas-api` | TBD | Returns: identity + subscription | [MaaS](https://github.com/opendatahub-io/models-as-a-service) |
| `sidecar` | TBD | Part Of: Inference Pool; Role: transaction coordinator; Coordinates: Prefill worker IP ↔ Decode worker; Triggers: KVXfer metadata exchange | [llm-d](https://github.com/llm-d) |
| `decode` | TBD | Part Of: Inference Pool; Engine: vLLM; Function: auto-regressive token generation; Input: KV cache via NIXL pull; Output: streamed response | [vLLM](https://github.com/vllm-project/vllm), [vLLM Docs](https://docs.vllm.ai/) |
| `nixl` | TBD | Part Of: Inference Pool; Full Name: NVIDIA Inference Xfer Library; Transport: GPU-direct RDMA, DCN; Direction: Decode pulls from Prefill; Metadata: KVXfer descriptors | [NIXL](https://github.com/ai-dynamo/nixl) |
| `prefill` | TBD | Part Of: Inference Pool; Engine: vLLM; Function: prompt processing, KV cache generation; Output: KVXfer metadata; Transfer: via NIXL to Decode Pod | [vLLM](https://github.com/vllm-project/vllm), [vLLM Docs](https://docs.vllm.ai/) |
| `sched` | TBD | Part Of: llm-d Scheduler / EPP; Function: pod selection for InferencePool; Output: selected Prefill + Decode pod IPs; Mode: P/D disaggregation or unified | [llm-d Scheduler](https://github.com/llm-d/llm-d-inference-scheduler) |
| `anthropic` | External | Endpoint: api.anthropic.com:443; Dialect: Anthropic native | [Docs](https://docs.anthropic.com) |
| `openai` | External | Endpoint: api.openai.com:443; Dialect: OpenAI | [Docs](https://platform.openai.com/docs) |

## Edges

### Base Flow

Base Flow is inheritance-only. In `diagram.json` it carries `"hidden": true`, is omitted from `flowOrder`, and never appears in the flow selector. It stays in the diagram so child intents can extend it; the selector and playback loop skip it.

1. `user` -> `ingress`: POST /chat/completions.
2. `ingress` -> `model-to-header`: pre-filter buffers the body and promotes `body.model` to `X-Gateway-Model-Name`.
3. `ppe`: lights up — validates the client key and policy.
4. `ppe` -> `maas-api`: validate key.
5. `maas-api` -> `ppe`: identity injected.
6. `model-selection`: lights up — choose the serving model from the controller-rendered candidates.
7. `llmisvc-model-provider-resolver`: lights up — resolve the selected model to its provider.
8. `provider-route`: lights up — finalize the upstream cluster.
9. `translation`: lights up — run the dialect adapter only when client and backend dialects differ.
10. `guardrails`: lights up — request safety check.
11. `apikey`: lights up — provider credential injected.
12. `lb`: lights up — Host, SNI, and TLS pool set.
13. `lb`: lights up — `provider_route` forwards to the selected upstream. A concrete provider is chosen by the child flows below.

### Self-hosted LLMInferenceService

Extends Base Flow through `lb`, then `lb` -> `sched`. One flow covers prefill and decode together, by default. Do not split P/D into separate flows.

1. `sched`: lights up — Endpoint Picker selects the prefill and decode pods.
2. `sched` -> `sidecar`: EPP passes the selected pods to the sidecar.
3. `sidecar`: lights up — coordinates the P/D transaction.
4. `sidecar` -> `prefill`: forward the request to Prefill Pod B.
5. `prefill`: lights up — processes the prompt and builds the KV cache.
6. `prefill` -> `nixl`: emits KVXfer metadata.
7. `nixl` -> `decode`: decode pod pulls the KV cache.
8. `decode`: lights up — generates the output tokens and streams them back.
9. `decode` -> `token-count`: response enters the response filters.
10. `token-count`, `guardrails-resp`: light up in order.
11. `guardrails-resp` -> `ingress` -> `user`: response returns to the client.

### External Provider (Anthropic)

Extends Base Flow through `lb`, then `lb` -> `anthropic`.

1. `anthropic`: lights up — external Anthropic endpoint answers.
2. `anthropic` -> `token-count`: response enters the response filters.
3. `token-count`, `guardrails-resp`: light up in order.
4. `guardrails-resp` -> `ingress` -> `user`: response returns to the client.

### External Provider (OpenAI)

Extends Base Flow through `lb`, then `lb` -> `openai`.

1. `openai`: lights up — external OpenAI endpoint answers.
2. `openai` -> `token-count`: response enters the response filters. `translation` adapts only when the client dialect differs from OpenAI.
3. `token-count`, `guardrails-resp`: light up in order.
4. `guardrails-resp` -> `ingress` -> `user`: response returns to the client.

### Model server descriptions

- **llm-d Scheduler / EPP** — An ext_proc filter. Runs the Endpoint Picker Proxy (EPP) to select the optimal pods for on-cluster inference.
- **Endpoint Picker** — Selects the prefill and decode pods for disaggregated serving, based on KV cache utilization and model affinity.
- **Sidecar** — Coordinates the P/D transaction and the KV transfer between the prefill and decode workers.
- **Prefill Pod B (vLLM)** — Processes the input prompt and builds the initial KV cache, then emits KVXfer metadata.
- **NIXL** — NVIDIA Inference Xfer Library. Moves the KV cache from prefill to decode over GPU-direct RDMA or the data center network.
- **Decode Pod A (vLLM)** — Pulls the KV cache and generates output tokens auto-regressively, streaming the response back through Praxis.

### Auth Failure (401)

Same start. `maas-api` returns invalid key. PPE rejects. Ingress returns 401.

### Provider coverage

`anthropic` and `openai` are the two external providers; `self-hosted` covers on-cluster inference. All three extend Base Flow after `lb`.

## Assumptions and open questions

- **Assumption:** filter order is model-to-header (pre-filter), PPE, model_selection, llmisvc_model_provider_resolver, provider_route, api-translation, guardrails, API Key Injection, headers + load_balancer.
- **Assumption:** api-translation runs after provider_route because the adapter hooks `on_selected_upstream_request_body`. Native-dialect traffic passes through unchanged.
- **Assumption:** guardrails, API Key Injection, and headers + load_balancer sit between provider_route and the provider. Their relative order is not confirmed.
- **Assumption:** response order is token_count, guardrails.
- **Assumption:** every Praxis item — proxy and filters — is deployed and configured by `ai-gateway-controller`. Filters are part of the Praxis deployment, not separate deployments.
- **Assumption:** API Key Injection is a PPE responsibility. PPE authenticates the caller, then injects the provider credential. The diagram shows this by nesting `apikey` under PPE or annotating it "part of PPE".
- **Assumption:** external metering is not part of this baseline.
- **Assumption:** MaaS API is part of the baseline.
- **Assumption:** external providers are Anthropic and OpenAI. Self-hosted inference is an Inference Pool with one Sidecar, a Prefill pod, NIXL, and a Decode pod. One flow covers both phases. Rename or add providers without changing the chain.
- **Open:** confirm the deployment owner for MaaS API and the Inference Pool pods. Their `Deployed By` is `TBD` until confirmed.
- **Open:** whether PPE replaces the reference `api_key_auth` only, or also covers `model_access` and `identity_header_guard`.
- **Open:** API Key Injection is listed at its own chain position after `guardrails`, though it belongs to PPE. Confirm whether it actually runs at PPE time (right after auth) or at the listed position. Keep the current lightup order until confirmed, but label the ownership.
- **Open:** whether `api-translation` runs on the Anthropic-native path. The reference does not translate native Anthropic traffic; this baseline shows it as a filter for provider-format differences.

