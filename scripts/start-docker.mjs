import { spawn } from "node:child_process";
import fs from "node:fs";

const encryptedEnvPath = ".env.production";
const hasEncryptedEnv =
  fs.existsSync(encryptedEnvPath) && fs.readFileSync(encryptedEnvPath, "utf8").includes("encrypted:");

if (hasEncryptedEnv && !process.env.DOTENV_PRIVATE_KEY_PRODUCTION?.trim()) {
  console.error("DOTENV_PRIVATE_KEY_PRODUCTION is required to decrypt .env.production.");
  process.exit(1);
}

const pnpmBin = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const child = spawn(pnpmBin, ["dotenvx", "run", "-f", encryptedEnvPath, "--", "next", "start"], {
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
