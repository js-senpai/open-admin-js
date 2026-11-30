type Hit = {resource:string;resourceLabel:string;id:string;title:string;href:string};

export function normalizeWorkspaceQuery(raw:string):string {
  return raw.slice(0,256).trim();
}

export function workspaceHitLinks(raw:unknown,known:readonly {name:string}[]):Hit[] {
  if (!Array.isArray(raw)) throw Error("Invalid search response");
  const allowed = new Set(known.map(resource=>resource.name));
  const seen = new Set<string>();
  const hits:Hit[] = [];
  for (const item of raw.slice(0,60)) {
    if (!item || typeof item!=="object") continue;
    const {resource,resourceLabel,id,title}=item;
    if (typeof resource!=="string" || !allowed.has(resource) || !/^[A-Za-z0-9_-]{1,128}$/.test(resource) ||
        typeof id!=="string" || !id.trim() || id.length>256 || id==="." || id===".." || /[\\/\u0000-\u001f\u007f]/.test(id) ||
        typeof title!=="string" || !title.trim() || typeof resourceLabel!=="string") continue;
    const key=JSON.stringify([resource,id]);
    if (seen.has(key)) continue;
    try {
      const href="/resources/"+encodeURIComponent(resource)+"/"+encodeURIComponent(id);
      seen.add(key);
      hits.push({resource,resourceLabel:resourceLabel.slice(0,128),id,title:title.slice(0,256),href});
    } catch { /* malformed Unicode cannot be encoded as a path segment */ }
  }
  return hits;
}
