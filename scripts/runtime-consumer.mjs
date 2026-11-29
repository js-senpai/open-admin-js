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
import "@openadminjs/payments";
console.log("Independent npm runtime consumer passed");

