import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { validateSpecs } from "./check-spec.mjs";

export const roles = ["planner", "architect", "implementer", "qa", "security", "docs", "release", "reviewer"];
export const workflows = ["feature", "bugfix", "refactor", "release", "migration"];
export function validatePolicy(root) {
  const required = ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".github/copilot-instructions.md", ".ai/README.md",
    "apps/api/AGENTS.md", "apps/admin/AGENTS.md", "packages/AGENTS.md", "packages/cli/AGENTS.md", "packages/prisma/AGENTS.md", "site/AGENTS.md",
    ".githooks/pre-commit", ".githooks/pre-push", "architecture/adr/README.md", "specs/README.md",
    ...roles.map(x => ".ai/roles/" + x + ".md"), ...workflows.map(x => ".ai/workflows/" + x + ".md")];
  const errors = required.filter(p => !existsSync(resolve(root,p))).map(p => "Missing " + p);
  for (const p of ["CLAUDE.md", "GEMINI.md", ".github/copilot-instructions.md", ".cursor/rules/agent-workflow.mdc"]) {
    if (!existsSync(resolve(root,p)) || !readFileSync(resolve(root,p),"utf8").includes("AGENTS.md")) errors.push("Canonical policy reference missing: " + p);
  }
  return [...errors, ...validateSpecs(root)];
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validatePolicy(process.cwd());
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("Agent policy structure validated");
}
