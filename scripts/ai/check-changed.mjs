import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function requiresSpec(paths) {
  const dependency = /(^|\/)(package\.json|pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/;
  return paths.some(p => /^(apps|packages|scripts|prisma|examples|\.github\/workflows|\.githooks)\//.test(p) && !/\.(md|mdc)$/i.test(p) && !dependency.test(p));
}
export function hasSpecChange(paths, exists = () => true) {
  const set = new Set(paths);
  return paths.some(p => /^specs\/(?!_template\/)[^/]+\/acceptance\.json$/.test(p) && set.has(p.replace(/acceptance\.json$/, "spec.md")) && exists(p) && exists(p.replace(/acceptance\.json$/, "spec.md")));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const base = process.argv[2];
  if (!/^[a-f0-9]{40}$/.test(base ?? "")) { console.error("Provide a verified 40-character base SHA"); process.exit(1); }
  const paths = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", base + "...HEAD"], { encoding:"utf8", maxBuffer:8*1024*1024 }).split("\0").filter(Boolean);
  if (requiresSpec(paths) && !hasSpecChange(paths, existsSync)) { console.error("Behavior changes require a changed spec.md and acceptance.json (same spec directory; review relevance in PR)"); process.exitCode = 1; }
  else console.log("Changed-path policy checked; PR review must verify relevance and exemptions");
}
