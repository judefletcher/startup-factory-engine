import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { Opportunity } from "./types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const digestDir = join(__dirname, "..", "digests");

export function renderDigest(opps: Opportunity[], stamp: string): string {
  const lines: string[] = [];
  lines.push(`# Opportunity Digest — ${stamp}`);
  lines.push("");
  lines.push(
    `Top ${opps.length} ranked opportunities. Distribution-accessibility is weighted highest ` +
      `(see ../docs/SCORING-MODEL.md). Log a verdict with: \`npm run verdict <id> <pursue|watch|pass> "note"\``,
  );
  lines.push("");

  opps.forEach((o, i) => {
    lines.push(`## ${i + 1}. ${o.market_tag} — score ${o.total_score.toFixed(2)}/10  (opp #${o.id})`);
    lines.push("");
    lines.push(`**Opportunity:** ${o.summary}`);
    lines.push("");
    lines.push(`**Wedge:** ${o.wedge}`);
    lines.push("");
    lines.push(`**Where customers gather / cheapest channel:** ${o.killer_question_answer}`);
    lines.push("");
    lines.push("**Factor scores (0–10):**");
    lines.push("");
    lines.push("| factor | score |");
    lines.push("|---|---|");
    for (const [k, v] of Object.entries(o.factor_scores)) {
      const star = k === "distribution_accessibility" ? " ⭐" : "";
      lines.push(`| ${k}${star} | ${Number(v).toFixed(1)} |`);
    }
    lines.push("");
    if (o.evidence.length) {
      lines.push("**Evidence:**");
      for (const e of o.evidence.slice(0, 5)) lines.push(`- ${e}`);
      lines.push("");
    }
  });

  return lines.join("\n");
}

export function writeDigest(markdown: string, stamp: string): string {
  mkdirSync(digestDir, { recursive: true });
  const safe = stamp.replace(/[^0-9A-Za-z-]/g, "-");
  const path = join(digestDir, `digest-${safe}.md`);
  writeFileSync(path, markdown, "utf8");
  return path;
}
