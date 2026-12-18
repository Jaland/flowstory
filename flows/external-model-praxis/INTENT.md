# Intent: Routing External Models through Praxis

Source: [opendatahub-io/architecture-decision-records PR #191](https://github.com/opendatahub-io/architecture-decision-records/pull/191), `architecture-decision-records/ai-gateway/external-model-praxis-routing-adr-11-23.md`, commit `27991b4`.

Extracted: 2026-12-13. This is the text-intent input for `diagram.json`; it is not the ADR.

## Question the diagram answers

How does a request to an external model reach a third-party provider today, and how does it reach that provider with Praxis as the proxy?

## Actors

- Client, using a hostname and a model ID in the request body.
- Provider, outside the cluster (OpenAI, Anthropic, and similar).

## Groups

| Group | Purpose |
|---|---|
| Gateway today | Envoy / Istio path with two ExtProc calls and a per-model HTTPRoute |
| Praxis proxy | Per-tenant proxy that routes, injects credentials, and originates TLS |
| Control plane | Controllers that write the routing and policy objects |

## Nodes

| id | Label | Group | Purpose | Right-side note |
|---|---|---|---|---|
| `client` | Client | — | Sends the request | body model ID |
| `today-gw` | Gateway (Envoy, Istio) | — | Today's dataplane group | today |
| `extproc-before` | ext_proc, before Kuadrant | `today-gw` | Reads the model name from the body | calls Praxis |
| `kuadrant` | Kuadrant | `today-gw` | Auth and token limits on the HTTPRoute | MaaS writes the policies |
| `extproc-after` | ext_proc, after Kuadrant | `today-gw` | Chooses the provider and adds the credential | calls Praxis |
| `httproute` | HTTPRoute, one per model | `today-gw` | Matches the chosen provider to an ExternalName Service | AGC writes it; removed under Praxis |
| `se-dr` | ServiceEntry / DestinationRule | `today-gw` | Host reachability, TLS, SNI, CA, egress allowlist | AGC writes them; kept until Praxis owns egress |
| `tenant-gateway` | Tenant Gateway | — | Forward-only ingress entry | ingress host |
| `praxis-proxy` | Praxis proxy, one per tenant | — | Runs routing, credential injection, translation in-process | proposed |
| `policy-slot` | Policy | `praxis-proxy` | Auth and per-model token limits | maas-controller writes |
| `routing` | intelligent_route | `praxis-proxy` | Chooses the provider by model name and weight | AGC writes the entry |
| `credential-inject` | credential_inject | `praxis-proxy` | Adds the credential and translates the API format | in-process |
| `upstream-cluster` | Upstream cluster, one per provider | `praxis-proxy` | TLS, SNI, CA to the provider | AGC writes it |
| `provider` | Provider | — | Third-party API outside the cluster | OpenAI or Anthropic |
| `control-plane` | Control plane | — | Controllers and their objects | — |
| `agc` | ai-gateway-controller | `control-plane` | Sole tenant Proxy writer; publishes routing facts and Ready | owns ExternalModel |
| `maas-controller` | maas-controller | `control-plane` | Writes the tenant Policy and owns subscriptions | does not write Proxy |
| `gateway-controller` | gateway-controller | `control-plane` | Renders Proxy + Policy into proxy config | one rendered config owner |

## Edges

### Today

1. `client` -> `extproc-before`: request enters the Gateway.
2. `extproc-before` -> `kuadrant`: model name is in `X-Gateway-Model-Name`.
3. `kuadrant` -> `extproc-after`: auth and token limits pass.
4. `extproc-after` -> `httproute`: provider choice becomes a route match.
5. `httproute` -> `se-dr`: Envoy connects through the service entry.
6. `se-dr` -> `provider`: TLS originates in Istio.

### With Praxis

7. `client` -> `tenant-gateway`: same client entry.
8. `tenant-gateway` -> `policy-slot`: forwards to the tenant proxy.
9. `policy-slot` -> `routing`: policy passes, routing runs in-process.
10. `routing` -> `credential-inject`: provider chosen, credential added.
11. `credential-inject` -> `upstream-cluster`: upstream cluster selected.
12. `upstream-cluster` -> `provider`: Praxis originates TLS.

### Control plane

13. `agc` -> `routing`: writes the routing entry and upstream cluster.
14. `maas-controller` -> `policy-slot`: writes the Policy.
15. `gateway-controller` -> `praxis-proxy`: renders Proxy + Policy.

### Migration

16. `tenant-gateway`: annotate `serving.kserve.io/inference-routing: delegated`.
17. `agc` -> `routing`: apply every external-model entry before deleting routes.
18. `gateway-controller` -> `praxis-proxy`: Proxy serves the entries.
19. `maas-controller` -> `policy-slot`: Policy must be applied and effective.
20. `httproute`: delete only after the model's entry is applied.
21. `se-dr`: keep until Praxis owns TLS / SNI / CA / egress.
22. `tenant-gateway` -> `policy-slot`: traffic moves; rollback removes the annotation and recreates routes.

## Assumptions and open questions

- **Assumption:** show today and Praxis on one canvas with two flows, not two separate diagrams. The ADR compares them, and shared start/end nodes make the trade-off visible.
- **Assumption:** show the control plane, because "one routing writer per Proxy" is a central decision.
- **Assumption:** add a third flow for the cut-over sequence. It marks the tenant Gateway annotation, the writer order, the per-model HTTPRoute deletion, the SE/DR retention, and rollback.
- **Open:** weighted provider selection is not available on static Praxis candidates today. The draft does not model that gap separately.
- **Open:** whether the interim egress step deserves its own flow. This draft keeps `se-dr` on the today path and marks it "keep" in the migration flow.
