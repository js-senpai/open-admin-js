import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

// Deliberately scoped to the repository's block-style workflow syntax.
// Review unusual YAML constructs separately; this is not a YAML parser.
export function validateWorkflow(file, source) {
  const lines = source.split(/\r?\n/);
  const errors = [];
  const fail = (index, message) => errors.push(file + ":" + (index + 1) + ": " + message);
  for (let i = 0; i < lines.length; i++) {
    const match = /^( *)(- +)?uses:\s*(.*?)\s*$/.exec(lines[i]);
    if (!match) continue;
    const value = match[3].replace(/\s+#.*$/, "").trim().replace(/^(['"])(.*)\1$/, "$2");
    if (/^\.\/\.github\/workflows\/[\w.-]+\.ya?ml$/.test(value)) continue;
    if (!/^[\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[a-f0-9]{40}$/.test(value)) {
      fail(i, "External action must be pinned to a full upstream commit SHA");
      continue;
    }
    if (!value.startsWith("actions/checkout@")) continue;
    const indent = match[1].length + (match[2]?.length ?? 0);
    let withIndent = -1;
    let credentials = 0;
    let invalid = false;
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j];
      if (!line.trim() || line.trimStart().startsWith("#")) continue;
      const depth = line.length - line.trimStart().length;
      if (depth < indent || (depth === indent && line.trimStart().startsWith("- "))) break;
      if (depth === indent) {
        withIndent = /^with:\s*(?:#.*)?$/.test(line.trim()) ? depth : -1;
        continue;
      }
      if (withIndent >= 0 && /^persist-credentials:/.test(line.trim())) {
        credentials++;
        if (!/^persist-credentials:\s*false\s*(?:#.*)?$/.test(line.trim())) invalid = true;
      }
    }
    if (credentials !== 1 || invalid) fail(i, "Checkout must explicitly set persist-credentials: false");
  }
  return errors;
}

export function validateRepository(root) {
  const directory = join(root, ".github", "workflows");
  return readdirSync(directory).filter(file => /\.ya?ml$/.test(file)).flatMap(file =>
    validateWorkflow(file, readFileSync(join(directory, file), "utf8")));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const errors = validateRepository(process.cwd());
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("Workflow action pins and checkout credentials checked");
}
