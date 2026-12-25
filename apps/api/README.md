# Local simulation API

Run `pnpm dev:api` at the repository root with Node 24 after installing dependencies. The server binds to `127.0.0.1:4311`. It is a single-user simulator. Keep the server and any reverse proxy on loopback. There is no authentication, wallet access, signing or external service execution.

## Configuration

| Environment variable | Default | Effect |
| --- | --- | --- |
| `KITE_GUARD_DB` | `.data/agent-guard.sqlite` at the repository root | SQLite file. Use `:memory:` to discard records on exit. |
| `KITE_GUARD_SEED` | enabled | Set to `0` to start an empty **new** database. Opening an existing database preserves its data. |
| `KITE_GUARD_PORT` | `4311` | Local API port. The web proxy must target the same port. |

All amounts are **integer micro-USDC**. For example, `20000` represents 0.02 USDC. The simulator uses UTC timestamps. A blocked event records the quoted amount for inspection and consumes no budget.

## Routes

| Method and path | Behavior |
| --- | --- |
| `GET /api/state` | Returns agents in creation order, the service catalog and the full local ledger, newest first. |
| `GET /api/quotes/:serviceId` | Returns HTTP 402 with the simulated x402 v2 quote in JSON. The `PAYMENT-REQUIRED` header contains the same JSON encoded as Base64. |
| `POST /api/agents` | Accepts `name`, `perPaymentLimit` and `dailyLimit`. Returns the new active agent with HTTP 201. |
| `PATCH /api/agents/:id` | Changes one or more of those fields or the boolean `active`. Earlier spending still counts after budget changes. |
| `POST /api/simulate` | Accepts `agentId`, `serviceId` and a UUID `requestId`. Returns the saved event with HTTP 200 for either a simulated payment or a policy block. |

Send writes with `Content-Type: application/json`. Names must be unique, trimmed and 1–48 characters long. Limits must be positive integers up to 1,000,000,000,000 and the per-payment limit cannot exceed the daily limit. Invalid inputs return HTTP 400, unknown IDs return 404 and conflicts return 409. Errors have a JSON `error` field.

The simulator generates a fresh quote from a fixed catalog. It checks the service URL, amount, payee and Base USDC payment terms locally. Only the demo subset of the x402 v2 exact scheme is supported. The reserved `.example` domains and synthetic addresses are fixtures. **Do not send funds to them.**

## Replay a simulation

With the default seed, run the following commands from another terminal. The first call prints the payment terms. The second records a simulated payment or policy block.

```sh
curl -i http://127.0.0.1:4311/api/quotes/search
curl -X POST http://127.0.0.1:4311/api/simulate \
  -H 'Content-Type: application/json' \
  -d '{"agentId":"research","serviceId":"search","requestId":"89bdb31f-0573-4621-9add-46c73e7c52b6"}'
```

Repeat the POST to retrieve the same event. The request ID is also the ledger event ID. Use a fresh UUID for each new attempt. Reusing a UUID with a different agent or service returns HTTP 409. The ledger checks the replay key, reads the current UTC day's paid total, evaluates the agent policy and writes the result within one SQLite transaction. The `paid` label means the local simulation succeeded. It does not represent an on-chain receipt.

Run `pnpm test` to exercise the API using in-memory and isolated temporary databases.
