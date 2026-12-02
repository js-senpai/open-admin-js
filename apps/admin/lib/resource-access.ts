type AccessResource = {permissions:Record<string,string>;actions?:Record<string,{permission:string}>};
export function projectResourceAccess<T extends AccessResource>(resource:T, grants:readonly string[] | null): T {
  const can = (permission: string | undefined) => Boolean(permission && Array.isArray(grants) && (grants.includes("*") || grants.includes(permission)));
  return {...resource,
    permissions:Object.fromEntries(Object.entries(resource.permissions).filter(([,permission])=>can(permission))),
    actions:Object.fromEntries(Object.entries(resource.actions ?? {}).filter(([,action])=>can(action.permission)))
  };
}
