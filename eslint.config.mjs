import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    ".next-e2e/**",
    "next-env.d.ts",
    ".agents/**",
    ".impeccable/**",
    ".private/**",
    "public/vendor/**",
    "public/ocr/**",
    "tmp/**",
    "output/**",
    "test-results/**",
    "playwright-report/**",
  ]),
]);
