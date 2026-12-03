/**
 * F6: Export a death certificate as Markdown.
 */

import type { SeanceSession } from "./types.js";

export function generateDeathCertificate(session: SeanceSession): string {
  const { ghostName, serviceName, autopsy, createdAt } = session;
  const patterns = autopsy.patterns.map((p) => `- **${p.pattern}** at lines ${p.lines.join(", ")}`).join("\n") || "- None detected";
  const repeated =
    autopsy.repeated.length > 0
      ? autopsy.repeated
          .slice(0, 5)
          .map((r) => `| ${r.count}x | L${r.firstLine}–L${r.lastLine} | \`${r.message.slice(0, 60)}\` |`)
          .join("\n")
      : "| — | — | No repeated errors |";

  return `# 💀 Death Certificate

> *Issued by the Terminal Ghost Debugger*

---

## Identity

| Field | Value |
|---|---|
| **Ghost Name** | ${ghostName} |
| **Service** | \`${serviceName}\` |
| **Séance opened** | ${createdAt.toISOString()} |
| **Time of Death** | ${autopsy.timeOfDeath ?? "Unknown"} |

---

## Cause of Death

> ${autopsy.rootCause ?? "Unknown — the ghost could not recall"}

---

## Death Patterns

${patterns}

---

## Repeated Errors

| Count | Lines | Message |
|---|---|---|
${repeated}

---

## Last Words (final 10 lines)

\`\`\`
${autopsy.lastLines.map((l) => `L${l.lineNo}: ${l.raw}`).join("\n")}
\`\`\`

---

*May your stack traces rest in peace.*
`;
}
