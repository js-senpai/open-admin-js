/** Authorization uses exact permission slugs; only a literal realm-local star is a wildcard. */
export function hasExactPermission(permissions: readonly string[] | undefined, required: string): boolean {
  return Boolean(required && Array.isArray(permissions) && (permissions.includes(required) || permissions.includes("*")));
}

type ReadResource = { name: string; permissions: { read?: string } };
const blockedResources = new Set(["api-tokens", "settings", "audit-logs", "users", "job-logs", "webhook-logs"]);
const reservedScopes = ["api-tokens.read", "settings.read", "audit-logs.read", "users.read", "jobs.read", "webhook-logs.read"];

/** Both token issuance and use derive the same permitted explicit read slugs. */
export function allowedPersonalTokenScopes(resources: readonly ReadResource[], live: readonly string[]): string[] {
  const denied = new Set(reservedScopes);
  for (const resource of resources) {
    if (blockedResources.has(resource.name) && resource.permissions.read) denied.add(resource.permissions.read);
  }
  const allowed = new Set<string>();
  for (const resource of resources) {
    const scope = resource.permissions.read;
    if (scope && /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.read$/.test(scope) && !denied.has(scope) && hasExactPermission(live, scope)) {
      allowed.add(scope);
    }
  }
  return [...allowed];
}

export function effectivePersonalTokenScopes(resources: readonly ReadResource[], stored: unknown, live: readonly string[]): string[] {
  if (!Array.isArray(stored)) return [];
  const allowed = new Set(allowedPersonalTokenScopes(resources, live));
  return [...new Set(stored.filter((scope): scope is string => typeof scope === "string" && allowed.has(scope)))];
}
