# Kite Agent Guard

A local workspace to review [Kite Passport activity](https://github.com/gokite-ai/passport-skills/blob/main/activity/references/commands.md) and try x402 spending rules for AI agents. English and Chinese interfaces are included.

## Run locally

Use Node.js 24 and pnpm 11.7.0 from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the dashboard](http://127.0.0.1:3100). The Next.js app proxies requests to a local Fastify API on port 4311. No wallet, API keys or paid services are required.

- **Sandbox** — Choose Research Agent and simulate Web Search (0.02 USDC), then Image Generation (0.90 USDC). Its initial per-payment limit is 0.50 USDC. Inspect the HTTP 402 quote, review the blocked request in Guard and export the filtered ledger as CSV. Daily limits reset at midnight UTC. The [local API](apps/api/README.md) stores simulated decisions in SQLite and never signs or settles a payment.
- **Kite Passport** — Select **Load sample** to explore the [synthetic fixture](apps/web/fixtures/passport-sample.json). Three completed debits total 0.1455 USDC. The failed debit contributes zero. Filter by agent or network and expand a row for details.

If you already have an authenticated Kite Passport CLI, you can export a page of activity outside this repository and open it with **Choose JSON**.

```sh
kpass activity --kind x402_payment --limit 100 --output json > ~/passport-activity.json
```

Keep exports private. The viewer reads one file up to 2 MiB in the browser and drops the report when you leave the view. It counts completed x402 USDC debits with six decimals, keeping the first valid event per ID. Totals cover the file only. Imported events never affect the sandbox. The app does not verify on-chain settlement or enforce limits on a live wallet.

## Verify

```sh
pnpm test
pnpm build
```

For browser tests, stop any existing server on these ports. Run `KITE_GUARD_DB=:memory: pnpm start` after building, then `GUARD_TEST_URL=http://127.0.0.1:3100 pnpm test:e2e` in another terminal with Chrome installed. The test creates an agent and simulated payments in the disposable workspace.

## Project layout

- [Web dashboard](apps/web) and [local API](apps/api)
- [x402 quote validation and policies](packages/guard/src/index.ts)
- [Passport export parser](packages/passport/src/index.ts)

Independent community project. [MIT license](LICENSE).
