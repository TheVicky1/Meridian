import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/** The footer's optional hand photo: checked once at build, so the page never probes for it. */
const hasFooterHand = existsSync(path.join(process.cwd(), "public", "footer-hand.png"));

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  env: { FOOTER_HAND: hasFooterHand ? "1" : "" },
};

export default nextConfig;
