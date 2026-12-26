# Kite Agent Guard

A local workspace to review [Kite Passport activity](https://github.com/gokite-ai/passport-skills/blob/main/activity/references/commands.md) and test x402 spending rules for AI agents. Version 0.2 adds a read-only replay of past payments. The dashboard supports English and Chinese.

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

## Replay a spending policy

Open [Kite Passport](http://127.0.0.1:3100/#passport), select **Load sample** or **Choose JSON**, then select **Run replay**. Try the default per-payment limit of **0.10 USDC** and daily budget of **1.00 USDC**.

| Sample result                      | Value                              |
| ---------------------------------- | ---------------------------------- |
| Recorded spending                  | 0.1455 USDC                        |
| Projected spend under these limits | 0.0255 USDC                        |
| Potential savings                  | 0.12 USDC                          |
| Block rate                         | 33.33% (1 of 3 evaluated payments) |

The market agent's 0.12 USDC payment exceeds the single-payment limit. The failed 0.90 USDC request never enters the calculation. Raise the single-payment limit to 0.12 and run again. All three completed payments now pass. Editing either limit clears the previous results. **Reset replay** restores the defaults and keeps the file open.

![Sample Passport replay with one of three completed payments above the per-payment limit](docs/passport-replay.png)

### How to read the results

- Both limits accept positive amounts up to 1,000,000 USDC with at most six decimal places. The single-payment limit must fit within the daily budget. Amounts equal to a limit pass.
- Replay processes the full file oldest first, preserving file order for timestamps tied to the millisecond. Each agent starts with zero spend each UTC day and shares one budget across networks. Missing earlier activity can make available budget look higher than it was.
- Only allowed payments consume budget. The per-payment check runs first. Each row retains its original status and shows the replay outcome. Expand a payment to inspect the agent's previously allowed spend that day.
- Projected spend sums allowed amounts. Potential savings sum blocked amounts. The block rate divides blocked payments by evaluated payments. Failed and pending rows are skipped. Completed payments without an agent ID remain in recorded spending and are excluded from replay. A dash means no payments were eligible.
- Agent and network filters update the displayed rows and totals. Decisions still include earlier spending on other networks and pages. Replay stays in the browser and never sends a payment, uploads the file or writes to the sandbox ledger.

## Verify

```sh
pnpm test
pnpm build
```

For browser tests, stop any existing server on these ports. Run `KITE_GUARD_DB=:memory: pnpm start` after building, then `GUARD_TEST_URL=http://127.0.0.1:3100 pnpm test:e2e` in another terminal with Chrome installed. The test creates an agent and simulated payments in the disposable workspace.

[Replay tests](packages/passport/test/replay.test.ts) cover UTC rollover, independent agent budgets, exact integer amounts, excluded rows and filtered totals. The [browser test](tests/workspace.mjs) also checks input validation, resetting limits, language switching and cross-network decisions while watching for unexpected requests during import and replay.

## Project layout

- [Web dashboard](apps/web) and [local API](apps/api)
- [x402 quote validation and policies](packages/guard/src/index.ts)
- [Passport export parser](packages/passport/src/index.ts) and [policy replay](packages/passport/src/replay.ts)

Independent community project. [MIT license](LICENSE).
