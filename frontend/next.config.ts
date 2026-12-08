import path from "node:path";
import type { NextConfig } from "next";

// The frontend folder is the project root. Pinning it stops Next.js guessing
// from stray lock files elsewhere on the machine, and keeps the standalone
// output layout (server.js at its top) that the Dockerfile expects.
const projectRoot = path.resolve(__dirname);

const nextConfig: NextConfig = {
  // Produce a minimal self-contained server in .next/standalone for the Docker image.
  output: "standalone",
  outputFileTracingRoot: projectRoot,
  turbopack: { root: projectRoot },
};

export default nextConfig;
