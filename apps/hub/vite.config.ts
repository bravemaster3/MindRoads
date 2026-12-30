import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [reactRouter()],
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  // Everything the server needs goes into its own files, so the image holds no node_modules.
  ssr: { noExternal: true },
  environments: {
    ssr: { build: { target: "node24", rollupOptions: { input: "./src/server/main.ts" } } },
  },
});
