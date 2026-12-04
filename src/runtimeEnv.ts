import fs from "node:fs";
import path from "node:path";

/** Load local runtime settings while respecting variables supplied by the host. */
export function loadRuntimeEnv(): void {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const entry = line.match(/^\s*(?:export\s+)?([a-zA-Z_]\w*)\s*=\s*(.*)$/);
    if (!entry || process.env[entry[1]] !== undefined) continue;
    const value = entry[2].trim();
    const quoted = value.match(/^(['"])(.*?)\1(?:\s*#.*)?$/);
    process.env[entry[1]] = quoted?.[2] ?? value.split(/\s+#/, 1)[0].trim();
  }
}
