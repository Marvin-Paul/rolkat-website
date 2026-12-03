const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");

function loadEnvFile(filePath) {
  const resolved = filePath || path.join(process.cwd(), ".env");
  if (!existsSync(resolved)) return false;
  const raw = readFileSync(resolved, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
  return true;
}

module.exports = { loadEnvFile };
