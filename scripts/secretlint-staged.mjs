import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const output = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"], {
  encoding: "utf8",
});
const files = output
  .split("\0")
  .filter(Boolean)
  .filter((file) => fs.existsSync(file) && fs.statSync(file).isFile());

if (files.length === 0) {
  console.log("No staged files to scan for secrets.");
  process.exit(0);
}

const pnpmBin = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const result = spawnSync(
  pnpmBin,
  ["exec", "secretlint", "--secretlintrc", path.join(process.cwd(), ".secretlintrc.json"), "--maskSecrets", ...files],
  {
    stdio: "inherit",
  },
);

process.exit(result.status ?? 1);
