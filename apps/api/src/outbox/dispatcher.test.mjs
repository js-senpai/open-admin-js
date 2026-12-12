import {test,vi} from 'vitest';
import assert from 'node:assert/strict';
import {BusinessOutboxDispatcher} from './dispatcher.ts';
const topic='example.sync.v1';
function fixture(n=1){
 let time=1000000; const now=()=>new Date(time); const advance=n=>time+=n;
 const rows=Array.from({length:n},(_,i)=>({id:i.toString(16).padStart(64,'0'),topic,reference:'ref',status:'pending',attempts:0,nextAttemptAt:now(),createdAt:now(),leaseToken:null,leaseUntil:null}));
 const matches=(row,where)=>Object.entries(where).every(([k,v])=>v&&typeof v==='object'&&!(v instanceof Date)?('in'in v?v.in.includes(row[k]):'lte'in v?row[k]!==null&&row[k]<=v.lte:'gt'in v?row[k]!==null&&row[k]>v.gt:false):row[k]===v);
 const db={$transaction(){},outboxEvent:{async findMany({where,take}){return rows.filter(r=>matches(r,where)).slice(0,take).map(r=>({...r}));},async updateMany({where,data}){let count=0;for(const r of rows)if(matches(r,where)){count++;for(const[k,v]of Object.entries(data))r[k]=v&&typeof v==='object'&&'increment'in v?r[k]+v.increment:v;}return{count};}}};
 return{db,rows,now,advance,worker:handler=>new BusinessOutboxDispatcher(db,new Map([[topic,handler]]),now)};
}
test('allowlist and bounded batch',async()=>{const f=fixture(12);f.rows[0].topic='unknown.topic';let calls=0;await f.worker(async()=>{calls++;return'completed'}).runBatch();assert.equal(calls,10);assert.equal(f.rows[0].status,'pending');});
test('two workers claim once',async()=>{const f=fixture();let calls=0;const h=async()=>{calls++;return'completed'};await Promise.all([f.worker(h).runBatch(),f.worker(h).runBatch()]);assert.equal(calls,1);assert.equal(f.rows[0].status,'completed');});
test('retry backoff and exhaustion',async()=>{const f=fixture();let calls=0;const w=f.worker(async()=>{calls++;return'retry'});for(let i=0;i<5;i++){await w.runBatch();await w.runBatch();assert.equal(calls,i+1);f.advance(100000);}assert.equal(f.rows[0].status,'dead');});
test('unknown effect never retries',async()=>{const f=fixture();let calls=0;const w=f.worker(async()=>{calls++;throw Error('secret')});await w.runBatch();f.advance(100000);await w.runBatch();assert.equal(calls,1);assert.equal(f.rows[0].status,'uncertain');});
test('expired lease quarantined and stale completion fenced',async()=>{const f=fixture();let release,entered;const ready=new Promise(r=>entered=r);const w=f.worker(async()=>{entered();return new Promise(r=>release=r)});const run=w.runBatch();await ready;f.advance(61000);await f.worker(async()=>{throw Error('must not run')}).runBatch();release('completed');await run;assert.equal(f.rows[0].status,'uncertain');});
test('claim error never invokes handler',async()=>{const f=fixture();const update=f.db.outboxEvent.updateMany;f.db.outboxEvent.updateMany=async x=>{await update(x);throw Error('ambiguous')};let calls=0;await assert.rejects(f.worker(async()=>{calls++;return'completed'}).runBatch());assert.equal(calls,0);f.db.outboxEvent.updateMany=update;f.advance(61000);await f.worker(async()=>{calls++;return'completed'}).runBatch();assert.equal(calls,0);assert.equal(f.rows[0].status,'uncertain');});
test('malformed reference quarantined',async()=>{const f=fixture();f.rows[0].reference='https://bad';await f.worker(async()=>{throw Error('must not run')}).runBatch();assert.equal(f.rows[0].status,'uncertain');});
test('local batch coalescing and stop',async()=>{const f=fixture();let calls=0;const w=f.worker(async()=>{calls++;return'completed'});const a=w.runBatch();assert.equal(w.runBatch(),a);await a;await w.stop();f.rows[0].status='pending';await w.runBatch();assert.equal(calls,1);});
test('rejects transaction client',()=>{assert.throws(()=>new BusinessOutboxDispatcher({outboxEvent:{}},new Map()),/root Prisma client/);});
test('timeout aborts and holds slot until ignored cancellation settles',async()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
 const f=fixture(2);let release,entered,calls=0,signal;
 const ready=new Promise(r=>entered=r);
 const w=f.worker(async(_event,s)=>{calls++;signal=s;entered();return new Promise(r=>release=r)});
 try{
  const run=w.runBatch();await ready;await vi.advanceTimersByTimeAsync(30000);await run;
  assert.equal(signal.aborted,true);assert.equal(f.rows[0].status,'uncertain');
  await w.runBatch();assert.equal(calls,1);assert.equal(f.rows[1].status,'pending');
  release('completed');await new Promise(r=>setImmediate(r));assert.equal(f.rows[0].status,'uncertain');
 }finally{release?.('uncertain');vi.useRealTimers();}
});
