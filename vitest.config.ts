import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: [".next/**", "node_modules/**", "captures/**", "artifacts/**", "runs/**"],
  },
});
