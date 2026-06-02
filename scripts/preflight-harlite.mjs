import { execFileSync } from "node:child_process";

const harlitePath = process.env.HARLITE_PATH?.trim() || "harlite";

try {
  const version = execFileSync(harlitePath, ["--version"], { encoding: "utf8" }).trim();
  console.log(`ok harlite: ${harlitePath} (${version})`);
} catch {
  console.error(`Missing harlite.

Install:
  cargo install harlite

Or set:
  HARLITE_PATH=/absolute/path/to/harlite`);
  process.exitCode = 1;
}
