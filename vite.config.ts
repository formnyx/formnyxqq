import { randomBytes } from "node:crypto";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";
export default defineConfig({
  plugins: [
    react(),
    cloudflare({
      // Wrangler captures test messages locally. This binding is never remote.
      config: process.env.FORMNYX_TEST_STATE
        ? {
            vars: { FORMNYX_SETUP_KEY: randomBytes(32).toString("base64url") },
            send_email: [{ name: "EMAIL", remote: false }],
          }
        : undefined,
      persistState: process.env.FORMNYX_TEST_STATE
        ? { path: process.env.FORMNYX_TEST_STATE }
        : true,
    }),
  ],
  server: { host: "127.0.0.1" },
});
