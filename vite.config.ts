import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * Write the hashed JS/CSS file names into dist/sw.js so the service worker precaches them on install.
 * Without this the first visit cached only index.html, and the app opened blank offline.
 */
function precacheBuildAssets(): Plugin {
  let outDir = "dist";
  const files: string[] = [];
  return {
    name: "balmbench-precache",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    generateBundle(_options, bundle) {
      for (const name of Object.keys(bundle)) {
        if (/\.(js|css|woff2?|png|svg)$/.test(name)) files.push(name);
      }
    },
    closeBundle() {
      const path = join(outDir, "sw.js");
      let source: string;
      try {
        source = readFileSync(path, "utf8");
      } catch {
        return;
      }
      const list = files.sort().map((name) => `./${name}`);
      const buildId = createHash("sha256").update(list.join("\n")).digest("hex").slice(0, 10);
      writeFileSync(
        path,
        source.replace("/*__BUILD_ASSETS__*/ []", JSON.stringify(list)).replace("/*__BUILD_ID__*/ \"dev\"", JSON.stringify(buildId)),
      );
    },
  };
}

export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the site at /BalmBench/. Dev stays at /.
  // Preview uses production mode, so it serves the built files under the same base.
  base: mode === "production" ? "/BalmBench/" : "/",
  plugins: [react(), precacheBuildAssets()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globals: true,
  },
}));
