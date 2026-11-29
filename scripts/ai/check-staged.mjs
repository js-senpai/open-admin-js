import { execFileSync, spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function scanAddedLines(diff) {
  const findings = new Set();
  let inHunk = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) inHunk = false;
    if (line.startsWith("@@ ")) { inHunk = true; continue; }
    if (!inHunk || !line.startsWith("+")) continue;
    const value = line.slice(1);
    if (/^(<{7} |={7}$|>{7} )/.test(value)) findings.add("merge conflict marker");
    if (/-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|sk_live_[A-Za-z0-9]{16,}|npm_[A-Za-z0-9]{30,})\b/.test(value)) findings.add("potential credential");
  }
  return [...findings];
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const whitespace = spawnSync("git", ["diff","--cached","--check"], {stdio:"ignore", timeout:30000});
    if (whitespace.status !== 0) throw Error("Staged whitespace/conflict check failed");
    const diff = execFileSync("git", ["diff","--cached","--no-renames","--no-ext-diff","--no-textconv","--unified=0","--no-color"], {encoding:"utf8",maxBuffer:8*1024*1024,timeout:30000});
    const findings = scanAddedLines(diff);
    if (findings.length) throw Error("Staged check: " + findings.join(", "));
    console.log("Staged checks passed");
  } catch { console.error("Staged validation failed. Inspect the staged diff privately for whitespace, conflicts, credentials or oversized changes."); process.exitCode = 1; }
}
