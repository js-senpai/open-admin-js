import { spawnSync } from "node:child_process";
const checks = [[process.execPath, ["--test", "scripts/ai/policy.test.mjs"]], [process.execPath, ["scripts/ai/check-policy.mjs"]], ...["lint","typecheck","test"].map(x => ["pnpm", [x]])];
for (const [command,args] of checks) {
  const result = spawnSync(command,args,{stdio:"inherit",timeout:15*60*1000,shell:process.platform==="win32" && command==="pnpm"});
  if (result.error || result.status !== 0) { console.error("Pre-push check failed: " + args.join(" ") + ". Ensure pinned pnpm and dependencies are installed; see CI for full verification."); process.exit(1); }
}
