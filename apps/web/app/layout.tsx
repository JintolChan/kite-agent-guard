import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata = {
  title: "Kite Agent Guard",
  description: "Review local Kite Passport exports, simulate x402 spending and test agent budgets.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
