# Intent: AI Gateway Tokenomics and Metering Service

Source: [opendatahub-io/architecture-decision-records PR #187](https://github.com/opendatahub-io/architecture-decision-records/pull/187), `architecture-decision-records/ai-gateway/ODH-ADR-0001-Tokenomics.md`, commit `5ba49a3`.

Extracted: 2026-12-13. This is the text-intent input for `diagram.json`; it is not the ADR.

## Question the diagram answers

How does a request get admitted against budget state, how is its usage accounted, and how do configuration changes and external metering providers fit around the same admission contract?

## Actors

- Client, sending inference requests.
- Operator, managing rates, budgets, and budget policies through the Metering Service API.
- External metering platform, when `federated` mode is used (M360, OpenMeter, or a custom one).

## Groups

| Group | Purpose |
|---|---|
| Praxis Pod | The enforcement point. Holds the proxy and reads admission flags. |
| Observability | OTEL Collector and Loki. The collector turns Praxis logs into CloudEvents. |
| Redis system | Shared Redis with admission flags and balance counters. |
| Budget system | Metering Service and its durable Postgres backend. |
| Control plane | ODH operator and AI Gateway controllers that install and configure the service. |
| External | Client, model backend, and the optional external metering provider. |

## Nodes

| id | Label | Group | Purpose | Right-side note |
|---|---|---|---|---|
| `client` | Client | — | Sends inference requests | |
| `praxis-pod` | Praxis Pod | — | Contains the proxy | one tenant per gateway |
| `praxis` | Praxis | `praxis-pod` | Resolves identity, reads admission flags, dispatches, emits usage | PEP; reads only |
| `model` | Model backend | — | Serves the inference response | |
| `observability` | Observability | — | Log and event pipeline | |
| `otel-collector` | OTEL Collector | `observability` | Receives OTEL Log usage and emits CloudEvents | |
| `loki` | Loki | `observability` | Audit copy of usage logs | reconciliation copy |
| `redis-system` | Redis system | — | Shared admission state | one instance, soft tenancy |
| `redis` | Redis | `redis-system` | Admission flags plus balance counters | Metering Service is only writer |
| `budget-system` | Budget system | — | Rating, accounting, and flag derivation | |
| `metering-service` | Metering Service | `budget-system` | Owns policies, rates, budgets, accounting, flag computation | single shared instance |
| `postgres` | PostgreSQL | `budget-system` | Durable definitions and usage ledger | default backend |
| `control-plane` | Control plane | — | Install and tenant configuration | |
| `odh-operator` | ODH operator | `control-plane` | Exposes the metering enablement toggle | deploys the module CR |
| `ago` | ai-gateway-operator | `control-plane` | Deploys the Metering Service | reports readiness |
| `agc` | ai-gateway-controller | `control-plane` | Renders admission config and mounts the read-only Redis secret | does not compute flags |
| `operator` | Operator | — | Manages rates, budgets, and policies | uses `X-Tenant` |
| `byom` | External metering | — | M360, OpenMeter, or custom | federated mode only |

## Edges

### Inference and accounting

1. `client` -> `praxis`: inference request.
2. `praxis` -> `redis`: admission read through the crate, using user, groups, organization, and tenant.
3. `praxis` -> `model`: dispatch when `allow`, or when `over` with `x-praxis-over-budget: true`.
4. `model` -> `praxis`: model response.
5. `praxis` -> `otel-collector`: OTEL Log with identity, resource, usage, and request id.
6. `otel-collector` -> `metering-service`: CloudEvent usage.
7. `metering-service` -> `postgres`: price at `event.time` and persist ledger rows.
8. `metering-service` -> `redis`: recompute flags and SET only changed flags.
9. `otel-collector` -> `loki`: keep the OTEL log copy.

### Configuration update

10. `operator` -> `metering-service`: PUT rate, budget, or policy with `X-Tenant`.
11. `metering-service` -> `postgres`: persist the definition.
12. `metering-service` -> `redis`: recompute affected admission flags.
13. `praxis` -> `redis`: next request reads the updated state.

### Control plane

14. `odh-operator` -> `ago`: enable metering through the AI Gateway module.
15. `ago` -> `metering-service`: deploy the shared service.
16. `agc` -> `praxis-pod`: admission configuration and read-only Redis secret.

### Federated metering

17. `praxis` -> `otel-collector`: same usage emission.
18. `otel-collector` -> `metering-service`: same CloudEvent.
19. `metering-service` -> `byom`: forward the CloudEvent, no local persistence.
20. `byom` -> `metering-service`: overage, top-up, or renewal notification.
21. `metering-service` -> `redis`: translate the signal into `allow`, `over`, or `deny`.
22. `praxis` -> `redis`: next request reads the updated flag.

## Assumptions and open questions

- **Assumption:** show four flows: inference and accounting, configuration update, control plane, and federated metering. The ADR defines all four and they share one contract.
- **Assumption:** keep the model backend as a single node. The ADR does not define model-server internals.
- **Assumption:** show the ODH operator and AGO even though the ADR concentrates on the Metering Service, because installation and enablement are part of the decision.
- **Open:** the ADR leaves Redis fail-open or fail-closed behavior open. This draft does not model that branch.
- **Open:** pacing is out of scope in the ADR. It is not shown.
- **Open:** per-tenant enablement does not exist; installation enables metering for every Praxis tenant. The diagram shows one Praxis Pod and notes one tenant per gateway.
