import Fastify from "fastify";
import { ZodError } from "zod";
import { simulatedQuote } from "../../../packages/guard/src/index.js";
import { DomainError, merchantFor, openLedger, type LedgerOptions } from "./ledger.js";

const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

export function createApp(options: LedgerOptions = {}) {
  const ledger = openLedger(options);
  const app = Fastify({ bodyLimit: 8192 });
  app.addHook("onClose", async () => ledger.close());

  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { host, origin } = request.headers;
    if (
      !localHost.test(host ?? "") ||
      (origin !== undefined && !localOrigin.test(origin)) ||
      request.headers["sec-fetch-site"] === "cross-site"
    ) {
      throw new DomainError(403, "This API is available only from the local app");
    }
    if (request.method === "POST" || request.method === "PATCH") {
      const type = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
      if (type !== "application/json") throw new DomainError(415, "Expected application/json");
    }
  });

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Route not found" }));
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof DomainError) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    if (error instanceof ZodError) {
      const problem = error.issues[0]!;
      const field = problem.path.length ? problem.path.join(".") : "Request";
      return reply.code(400).send({ error: `${field}: ${problem.message}` });
    }
    if (
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      return reply.code(error.statusCode).send({ error: "Invalid request body" });
    }
    request.log.error(error);
    return reply.code(500).send({ error: "Could not process this request" });
  });

  app.get("/api/state", async () => ledger.state());
  app.get<{ Params: { serviceId: string } }>("/api/quotes/:serviceId", async (request, reply) => {
    const quote = simulatedQuote(merchantFor(request.params.serviceId));
    reply.header("PAYMENT-REQUIRED", Buffer.from(JSON.stringify(quote)).toString("base64"));
    return reply.code(402).send(quote);
  });
  app.post("/api/agents", async (request, reply) => reply.code(201).send(ledger.save(request.body)));
  app.patch<{ Params: { id: string } }>("/api/agents/:id", async (request) =>
    ledger.save(request.body, request.params.id),
  );
  app.post("/api/simulate", async (request) => ledger.simulate(request.body));
  return app;
}
