import {randomUUID} from 'node:crypto';

// Project the resolved npm graph, not an independently resolved package install.
export function projectArtifactSbom(bom, candidate) {
  if (bom?.bomFormat !== 'CycloneDX' || bom.specVersion !== '1.5' || !Array.isArray(bom.components) || !Array.isArray(bom.dependencies)) throw Error('Unsupported npm SBOM graph');
  const consumerRef = bom.metadata?.component?.['bom-ref'];
  if (typeof consumerRef !== 'string' || !consumerRef) throw Error('Missing consumer ref');
  const components = new Map();
  for (const component of bom.components) {
    const ref = component?.['bom-ref'];
    if (typeof ref !== 'string' || !ref || ref === consumerRef || components.has(ref)) throw Error('Invalid or duplicate component ref');
    components.set(ref, component);
  }
  const graph = new Map();
  for (const edge of bom.dependencies) {
    if (typeof edge?.ref !== 'string' || graph.has(edge.ref) || !Array.isArray(edge.dependsOn) || edge.dependsOn.some(ref => typeof ref !== 'string')) throw Error('Invalid or duplicate graph edge');
    graph.set(edge.ref, edge.dependsOn);
  }
  const direct = graph.get(consumerRef);
  if (!direct) throw Error('Missing consumer dependency edge');
  const matches = [...new Set(direct)].map(ref => components.get(ref)).filter(c => c?.name === candidate.name && c.version === candidate.version && c.properties?.some(p => p.name === 'cdx:npm:package:path' && p.value === 'node_modules/' + candidate.name));
  if (matches.length !== 1) throw Error('Missing or ambiguous direct artifact: ' + candidate.name);
  const root = matches[0];
  const expectedHash = candidate.integrity;
  if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(expectedHash) || !root.hashes?.some(h => h.alg === 'SHA-512' && /^[a-f0-9]{128}$/i.test(h.content) && 'sha512-' + Buffer.from(h.content, 'hex').toString('base64') === expectedHash)) throw Error('Artifact SBOM integrity mismatch: ' + candidate.name);
  const rootRef = root['bom-ref'];
  const seen = new Set();
  const pending = [rootRef];
  while (pending.length) {
    const ref = pending.pop();
    if (seen.has(ref)) continue;
    if (!components.has(ref) || !graph.has(ref)) throw Error('Incomplete artifact dependency graph');
    seen.add(ref);
    for (const dependency of graph.get(ref)) if (!seen.has(dependency)) pending.push(dependency);
  }
  return {
    $schema: bom.$schema, bomFormat: bom.bomFormat, specVersion: bom.specVersion,
    serialNumber: 'urn:uuid:' + randomUUID(), version: 1,
    metadata: { ...bom.metadata, component: root },
    components: bom.components.filter(c => c['bom-ref'] !== rootRef && seen.has(c['bom-ref'])),
    dependencies: bom.dependencies.filter(d => seen.has(d.ref)),
  };
}
