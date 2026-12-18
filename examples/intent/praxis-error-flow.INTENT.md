# Intent: Praxis v3 Inference — Invalid Key

## Extends

- intent: ../../flows/praxis-v3/INTENT.md
- diagram: ../../flows/praxis-v3/diagram.json

This child adds one flow. It does not restate the base nodes, groups, or request chain.

## Additional flow: invalid-key

1. `user` -> `ingress`: POST /v1/messages on :8084.
2. `ingress` -> `model-to-header`: request enters the filter chain.
3. `model-to-header`: promotes `body.model` to `X-Model`.
4. `ppe`: extracts the client key.
5. `ppe` -> `maas`: validate key.
6. `maas` -> `ppe`: key INVALID.
7. `ppe`: rejects the request; chain stops.
8. `ingress` -> `user`: 401 Unauthorized.

## Deltas

- Base flows stay available.
- `defaultFlow` becomes `invalid-key`.
- No new nodes.
