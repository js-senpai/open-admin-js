import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { resolve, relative, isAbsolute, sep } from "node:path";
import { pathToFileURL } from "node:url";

export function validateSpecs(root) {
  const errors = [];
  const ids = new Set();
  let count = 0;
  const specs = resolve(root, "specs");
  if (!existsSync(specs)) return ["Missing specs directory"];
  const realRoot = realpathSync(root);
  const safeFile = (path) => {
    if (typeof path !== "string" || !path || isAbsolute(path) || path.includes("\\") || path.split("/").some(x => !x || x === "." || x === "..")) return false;
    try {
      const target = realpathSync(resolve(root, path));
      const rel = relative(realRoot, target);
      return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel) && statSync(target).isFile();
    } catch { return false; }
  };
  for (const dir of readdirSync(specs, { withFileTypes: true })) {
    if (dir.name === "_template" || !dir.isDirectory()) continue;
    count++;
    const prefix = "specs/" + dir.name + "/";
    for (const name of ["spec.md", "plan.md", "tasks.md", "acceptance.json"]) {
      if (!safeFile(prefix + name)) errors.push(prefix + "missing " + name);
    }
    if (!safeFile(prefix + "acceptance.json") || !safeFile(prefix + "spec.md")) continue;
    try {
      const manifest = JSON.parse(readFileSync(resolve(root, prefix + "acceptance.json"), "utf8"));
      if (!manifest || typeof manifest.id !== "string" || !/^[A-Z][A-Z0-9-]*-\d+$/.test(manifest.id) || ids.has(manifest.id)) errors.push(prefix + "invalid or duplicate spec ID");
      else ids.add(manifest.id);
      if (!Array.isArray(manifest?.criteria) || !manifest.criteria.length) { errors.push(prefix + "missing criteria"); continue; }
      const spec = readFileSync(resolve(root, prefix + "spec.md"), "utf8");
      const declared = new Set(spec.match(/\bAC-\d{2,}\b/g) ?? []);
      const seen = new Set();
      for (const ac of manifest.criteria) {
        if (!ac || typeof ac.id !== "string" || !/^AC-\d{2,}$/.test(ac.id) || seen.has(ac.id) || !declared.has(ac.id)) errors.push(prefix + "invalid, duplicate or undeclared acceptance ID");
        else seen.add(ac.id);
        if (!Array.isArray(ac?.tests) || !ac.tests.length || !ac.tests.every(safeFile)) errors.push(prefix + "invalid or missing evidence path");
      }
      for (const id of declared) if (!seen.has(id)) errors.push(prefix + "unmapped " + id);
    } catch { errors.push(prefix + "invalid acceptance manifest"); }
  }
  if (!count) errors.push("No concrete specifications found");
  return errors;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateSpecs(process.cwd());
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("Spec structure validated");
}
