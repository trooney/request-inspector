import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const sourcePath = path.join(root, ".env.local");
const outputPath = path.join(root, ".env.production");
const keysPath = path.join(root, ".env.keys");
const workDir = path.join(root, ".dotenvx-build");
const workEnvPath = path.join(workDir, ".env.production");

if (!fs.existsSync(sourcePath)) {
  console.error("Missing .env.local. Create it before generating the encrypted Docker env file.");
  process.exit(1);
}

fs.rmSync(workDir, { recursive: true, force: true });
fs.mkdirSync(workDir, { recursive: true });

try {
  const localEnv = fs.readFileSync(sourcePath, "utf8");
  const productionEnv = localEnv.match(/^BASIC_AUTH_ENABLED=/m)
    ? localEnv.replace(/^BASIC_AUTH_ENABLED=.*$/m, "BASIC_AUTH_ENABLED=1")
    : `${localEnv.trimEnd()}\nBASIC_AUTH_ENABLED=1\n`;

  fs.writeFileSync(workEnvPath, productionEnv, "utf8");

  const dotenvxBin = process.platform === "win32" ? "dotenvx.cmd" : "dotenvx";
  const result = spawnSync(
    path.join(root, "node_modules", ".bin", dotenvxBin),
    ["encrypt", "-f", workEnvPath, "-fk", keysPath, "--stdout"],
    {
      cwd: root,
      encoding: "utf8",
    },
  );

  if (result.status !== 0) {
    process.stderr.write(result.stderr);
    process.exit(result.status ?? 1);
  }

  fs.writeFileSync(outputPath, result.stdout, "utf8");
  console.log("Encrypted .env.local into .env.production for Docker.");
  console.log("Keep .env.keys private and set DOTENV_PRIVATE_KEY_PRODUCTION in Railway Variables.");
} finally {
  fs.rmSync(workDir, { recursive: true, force: true });
}
