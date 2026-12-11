import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const resolvePath = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  /* Relative asset paths so the built page works wherever it is served from. */
  base: "./",
  plugins: [react()],
  resolve: {
    alias: [
      /* The configured usage imports the component through the package
         specifier. The implementation behind it is the registered source
         vendored into src/shaders, so the specifier is mapped onto it and the
         usage snippet stays exactly as configured. Replace these two aliases
         with the published package if it is ever installed from the registry. */
      { find: "@designcodeio/threeui/style.css", replacement: resolvePath("./src/shaders/threeui.css") },
      { find: "@designcodeio/threeui", replacement: resolvePath("./src/shaders/index.ts") },
    ],
  },
  build: {
    /* One JS chunk: the single-file build inlines the script, and a dynamic
       import would have nothing to fetch at runtime. */
    rollupOptions: { output: { inlineDynamicImports: true } },
    chunkSizeWarningLimit: 2000,
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
