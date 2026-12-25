import { createApp } from "./app.js";
import { defaultPath } from "./ledger.js";

const app = createApp({
  databasePath: process.env.KITE_GUARD_DB || defaultPath,
  seed: process.env.KITE_GUARD_SEED !== "0",
});

const address = await app.listen({
  host: "127.0.0.1",
  port: Number(process.env.KITE_GUARD_PORT ?? 4311),
});
console.log(`Kite Agent Guard simulation API listening at ${address}`);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await app.close();
  });
}
