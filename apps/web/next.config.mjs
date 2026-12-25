import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export default {
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root },
  outputFileTracingRoot: root,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: "http://127.0.0.1:" + (process.env.KITE_GUARD_PORT || 4311) + "/api/:path*",
      },
    ];
  },
};
