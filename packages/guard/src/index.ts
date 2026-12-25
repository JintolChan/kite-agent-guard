import { z } from "zod";

// The demo accepts one exact v2 requirement in Base USDC, in millionths.
export const NETWORK = "eip155:8453";
export const ASSET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export interface Merchant {
  id: string;
  name: string;
  domain: string;
  price: number;
  payTo: string;
}

function endpoint(merchant: Merchant) {
  return `https://${merchant.domain}/v1/${merchant.id}`;
}

export function simulatedQuote(merchant: Merchant) {
  return {
    x402Version: 2,
    resource: { url: endpoint(merchant), description: merchant.name, mimeType: "application/json" },
    accepts: [
      {
        scheme: "exact",
        network: NETWORK,
        asset: ASSET,
        amount: String(merchant.price),
        payTo: merchant.payTo,
        maxTimeoutSeconds: 60,
        extra: { name: "USD Coin", version: "2" },
      },
    ],
  };
}

const quote = z.object({
  x402Version: z.literal(2),
  resource: z.object({ url: z.string() }),
  accepts: z.tuple([
    z.object({
      scheme: z.literal("exact"),
      network: z.literal(NETWORK),
      asset: z.literal(ASSET),
      amount: z.string().regex(/^[1-9][0-9]{0,15}$/),
      payTo: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
      maxTimeoutSeconds: z.number().int().positive(),
      extra: z.object({ name: z.literal("USD Coin"), version: z.literal("2") }),
    }),
  ]),
});

// Always validate against the trusted catalog entry, never a user-provided payee or price.
export function readQuote(input: unknown, merchant: Merchant) {
  const {
    resource,
    accepts: [offer],
  } = quote.parse(input);
  const amount = Number(offer.amount);
  if (
    resource.url !== endpoint(merchant) ||
    offer.payTo !== merchant.payTo ||
    !Number.isSafeInteger(amount) ||
    amount !== merchant.price
  ) {
    throw new Error("Quote does not match the selected service");
  }
  return amount;
}

interface Policy {
  active: boolean;
  perPaymentLimit: number;
  dailyLimit: number;
}

export function decide(policy: Policy, spent: number, amount: number) {
  if (
    ![amount, policy.perPaymentLimit, policy.dailyLimit, spent].every(Number.isSafeInteger) ||
    amount <= 0 ||
    spent < 0 ||
    policy.perPaymentLimit <= 0 ||
    policy.dailyLimit <= 0
  ) {
    throw new RangeError("Expected integer USDC micro-units");
  }
  if (!policy.active) return { status: "blocked", reason: "Agent paused" } as const;
  if (amount > policy.perPaymentLimit)
    return { status: "blocked", reason: "Per-payment limit exceeded" } as const;
  if (amount > policy.dailyLimit - spent)
    return { status: "blocked", reason: "Daily limit exceeded" } as const;
  return { status: "paid", reason: "Within budget" } as const;
}
