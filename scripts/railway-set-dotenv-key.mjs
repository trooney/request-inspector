import { spawnSync } from "node:child_process";
import fs from "node:fs";

const keyFile = ".env.keys";
const keyName = "DOTENV_PRIVATE_KEY_PRODUCTION";

if (!fs.existsSync(keyFile)) {
  console.error(`Missing ${keyFile}. Run pnpm run env:encrypt:docker first.`);
  process.exit(1);
}

const keyLine = fs
  .readFileSync(keyFile, "utf8")
  .split("\n")
  .find((line) => line.startsWith(`${keyName}=`));
const keyValue = keyLine?.slice(`${keyName}=`.length).trim();

if (!keyValue) {
  console.error(`Missing ${keyName} in ${keyFile}. Run pnpm run env:encrypt:docker first.`);
  process.exit(1);
}

const pnpmBin = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const result = spawnSync(
  pnpmBin,
  ["dlx", "@railway/cli", "variable", "set", keyName, "--stdin", "--skip-deploys", ...process.argv.slice(2)],
  {
    input: keyValue,
    stdio: ["pipe", "inherit", "inherit"],
    encoding: "utf8",
  },
);

process.exit(result.status ?? 1);
