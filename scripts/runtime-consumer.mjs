import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {defineResource} from "@openadminjs/core";
import {safeData,sanitizeRecord,buildWhere} from "@openadminjs/nest";
import {can} from "@openadminjs/permissions";
import {loadDensity} from "@openadminjs/admin-client";
import {LocalStorage} from "@openadminjs/storage";
import {composeSchema} from "@openadminjs/prisma";
const r=defineResource({name:"things",label:"Things",model:"thing",permissions:{read:"things.read"},fields:{id:{type:"id"},name:{type:"text",searchable:true},passwordHash:{type:"password"}}});
const user={id:"u",permissions:["things.read"]};
assert(can(user.permissions,"things.read"));
assert.deepEqual(safeData(r,{name:"ok"},"create",user),{name:"ok"});
assert.deepEqual(sanitizeRecord(r,{id:"1",name:"x",passwordHash:"secret"},user),{id:"1",name:"x"});
assert(buildWhere(r,{search:"x"},user));
assert.equal(loadDensity("things"),"comfortable");
const storageRoot = await mkdtemp(join(tmpdir(),"oajs-consumer-storage-"));
try {
 const storage = new LocalStorage(storageRoot);
 const stored = await storage.put(Buffer.from("private"),{filename:"test.txt",mimeType:"text/plain",path:"",size:0});
 assert.equal((await storage.read(stored.path)).toString(),"private");
 await assert.rejects(storage.read("../invalid"));
 await storage.delete(stored.path);
 await assert.rejects(storage.read(stored.path));
} finally { await rm(storageRoot,{recursive:true,force:true}); }
assert(composeSchema({provider:"sqlite",modules:["core"]}).includes("model Session"));
import "@openadminjs/auth";
import "@openadminjs/resource";
import "@openadminjs/plugin-sdk";
import "@openadminjs/queue";
import "@openadminjs/notifications";
import "@openadminjs/mail";
import {MockPaymentProvider} from "@openadminjs/payments";
const previousNodeEnv=process.env.NODE_ENV;
try {
 process.env.NODE_ENV="test";
 const payments=new MockPaymentProvider();
 const checkout={orderId:"consumer-fixture",lineItems:[{name:"Fixture",unitAmount:500,quantity:1}],currency:"USD",successUrl:"https://example.test/success",cancelUrl:"https://example.test/cancel",idempotencyKey:"consumer-checkout-fixture"};
 const first=await payments.createCheckout(checkout);
 assert.deepEqual(await payments.createCheckout(checkout),first);
 await assert.rejects(payments.createCheckout({...checkout,lineItems:[{name:"Fixture",unitAmount:501,quantity:1}]}),/Idempotency key conflict/);
 const refund={providerTransactionId:"pi_fixture",amount:200,idempotencyKey:checkout.idempotencyKey};
 const result=await payments.refund(refund);
 assert.deepEqual(await payments.refund(refund),result);
 await assert.rejects(payments.refund({...refund,amount:300}),/Idempotency key conflict/);
 process.env.NODE_ENV="production";
 await assert.rejects(payments.refund(refund),/mock.*production/i);
} finally {
 if(previousNodeEnv===undefined)delete process.env.NODE_ENV;
 else process.env.NODE_ENV=previousNodeEnv;
}
console.log("Independent npm runtime consumer passed");

