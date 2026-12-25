import type { Merchant } from "../../../packages/guard/src/index.js";

// Reserved example domains and synthetic payees. The simulator never signs or sends.
export const catalog: Merchant[] = [
  {
    id: "search",
    name: "Web Search",
    domain: "search.example",
    price: 20_000,
    payTo: "0x" + "11".repeat(20),
  },
  {
    id: "inference",
    name: "Model Inference",
    domain: "inference.example",
    price: 160_000,
    payTo: "0x" + "22".repeat(20),
  },
  {
    id: "market",
    name: "Market Data",
    domain: "market.example",
    price: 50_000,
    payTo: "0x" + "33".repeat(20),
  },
  {
    id: "web",
    name: "Web Check",
    domain: "webcheck.example",
    price: 80_000,
    payTo: "0x" + "44".repeat(20),
  },
  {
    id: "image",
    name: "Image Generation",
    domain: "images.example",
    price: 900_000,
    payTo: "0x" + "55".repeat(20),
  },
];

export const services = catalog.map(({ id, name, domain, price }) => ({ id, name, domain, price }));
