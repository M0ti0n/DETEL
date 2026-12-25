import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync } from "node:fs";

// In development the server runs on :8097 and Vite passes /api on to it. The build goes into the server's wwwroot.
export default defineConfig({
  plugins: [react(), {
    // what PDFs without their own fonts, and scans, need to be drawn
    name: "pdf-files",
    apply: "build",
    closeBundle() { for (const d of ["cmaps", "standard_fonts", "wasm", "iccs"]) cpSync(`node_modules/pdfjs-dist/${d}`, `../backend/src/Detel.Api/wwwroot/pdf/${d}`, { recursive: true }); },
  }],
  worker: { format: "es" },
  server: { port: 5176, proxy: { "/api": "http://localhost:8097" } },
  build: { outDir: "../backend/src/Detel.Api/wwwroot", emptyOutDir: true, assetsInlineLimit: 0 },
});
