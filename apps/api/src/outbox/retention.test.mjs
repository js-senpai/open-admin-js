import { test } from 'vitest';
import assert from 'node:assert/strict';
import { compactTerminalBatch, resolveUncertain, referenceDigest } from './retention.ts';
const now = new Date('2026-11-30T00:00:00Z'), cutoff = new Date('2026-08-01T00:00:00Z');
const id = 'a'.repeat(64), base = { id, status:'uncertain', attempts:1, reference:'ref', leaseToken:null, leaseUntil:null, archivedAt:null, resolutionDigest:null, referenceDigest:null, updatedAt:new Date('2026-01-01') };
const input = { id, decision:'completed', evidenceId:'case_123', attempt:1 };
function fixture(overrides={}) {
  const row = {...base,...overrides}; let reads=0, writes=0;
  const matches = w => Object.entries(w).every(([k,v]) => v && typeof v==='object' && !(v instanceof Date) ? ('in' in v ? v.in.includes(row[k]) : row[k] <= v.lte) : v instanceof Date ? +v===+row[k] : row[k]===v);
  const db={$transaction(){},outboxEvent:{async findMany({where,take}){reads++;assert.equal(take,100);return matches(where)?[{...row}]:[]},async findUnique(){reads++;return {...row}},async updateMany({where,data}){writes++;if(!matches(where))return{count:0};Object.assign(row,data);return{count:1}}}};
  return {db,row,counts:()=>[reads,writes]};
}
test('manual resolution is idempotent and conflicting decisions fail',async()=>{const f=fixture();assert.equal(await resolveUncertain(f.db,input),true);assert.equal(await resolveUncertain(f.db,input),true);assert.equal(await resolveUncertain(f.db,{...input,decision:'dead'}),false);assert.equal(f.row.status,'completed');assert.match(f.row.resolutionDigest,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(f.row).includes(input.evidenceId));});
test('active lease and wrong attempt cannot resolve',async()=>{for(const o of [{status:'processing'},{leaseToken:'active'},{attempts:2}]){const f=fixture(o);assert.equal(await resolveUncertain(f.db,input),false);assert.equal(f.row.status,o.status??'uncertain')}});
test('concurrent different resolutions only one wins',async()=>{const f=fixture();assert.deepEqual((await Promise.all([resolveUncertain(f.db,input),resolveUncertain(f.db,{...input,decision:'dead'})])).sort(),[false,true]);});
test('invalid or transaction client fails before access',async()=>{const f=fixture();await assert.rejects(resolveUncertain(f.db,{...input,decision:'pending'}),/Invalid/);await assert.rejects(resolveUncertain({outboxEvent:f.db.outboxEvent},input),/Invalid/);await assert.rejects(compactTerminalBatch(f.db,now,now),/Invalid/);assert.deepEqual(f.counts(),[0,0]);});
test('compact only aged terminal, keep stable id and digest',async()=>{const f=fixture({status:'completed'});assert.equal(await compactTerminalBatch(f.db,cutoff,now),1);assert.equal(f.row.id,id);assert.equal(f.row.status,'completed');assert.equal(f.row.reference,'');assert.equal(f.row.referenceDigest,referenceDigest(id,'ref'));assert.equal(await compactTerminalBatch(f.db,cutoff,now),0);});
test('never compact unresolved or recent terminal',async()=>{for(const o of [{status:'pending'},{status:'processing'},{status:'uncertain'},{status:'dead',updatedAt:now},{status:'completed',leaseToken:'active'}]){const f=fixture(o);assert.equal(await compactTerminalBatch(f.db,cutoff,now),0);assert.equal(f.row.reference,'ref')}});
test('stale compaction snapshot cannot overwrite changed row',async()=>{const f=fixture({status:'dead'});const find=f.db.outboxEvent.findMany;f.db.outboxEvent.findMany=async args=>{const result=await find(args);f.row.updatedAt=now;return result};assert.equal(await compactTerminalBatch(f.db,cutoff,now),0);assert.equal(f.row.reference,'ref');});
