import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthService } from "./auth.service";

describe.skipIf(process.env.OPENADMIN_SESSION_DB_TEST !== "1")("session lifecycle on disposable PostgreSQL", () => {
  let db: PrismaClient, service: AuthService, jwt: JwtService, roleId: string;
  const users: string[] = [];
  const hash = (value:string) => createHash("sha256").update(value).digest("hex");
  beforeAll(async () => {
    if (!/^postgres(?:ql)?:\/\/openadminjs:openadminjs@localhost:5432\/openadminjs(?:\?|$)/.test(process.env.DATABASE_URL ?? "")) throw Error("Disposable CI PostgreSQL required");
    db = new PrismaClient();
    jwt = new JwtService({secret:randomBytes(32).toString("hex"),signOptions:{expiresIn:"15m"}});
    service = new AuthService(db as never,jwt,new ConfigService());
    roleId = (await db.role.create({data:{name:"session-"+randomUUID(),label:"Session fixture",realm:"admin"}})).id;
  });
  afterAll(async()=>{
    if(!db)return;
    try{
      await db.auditLog.deleteMany({where:{userId:{in:users}}});
      await db.user.deleteMany({where:{id:{in:users}}});
      if(roleId)await db.role.delete({where:{id:roleId}});
    }finally{await db.$disconnect();}
  });
  async function fixture(){
    const user=await db.user.create({data:{email:randomUUID()+"@example.test",passwordHash:"old-fixture",roles:{create:{roleId}}}});
    users.push(user.id);
    const issued=await service.issueSession(user.id,"admin",{passwordHash:user.passwordHash});
    const sessionId=(jwt.decode(issued.accessToken) as {sid:string}).sid;
    return {user,issued,sessionId};
  }
  it("rotates exactly once under concurrent replay, then revokes that family only",async()=>{
    const {user,issued,sessionId}=await fixture();
    const independent=await service.issueSession(user.id);
    const results=await Promise.allSettled([service.refresh(issued.refreshToken),service.refresh(issued.refreshToken)]);
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    expect(results.filter(r=>r.status==="rejected")).toHaveLength(1);
    const winner=results.find(r=>r.status==="fulfilled");
    if(winner?.status!=="fulfilled")throw Error("Expected rotation winner");
    expect((await db.session.findUniqueOrThrow({where:{id:sessionId}})).revokedAt).not.toBeNull();
    expect(await db.sessionToken.count({where:{sessionId}})).toBe(2);
    await expect(service.refresh(winner.value.refreshToken)).rejects.toMatchObject({response:{code:"REFRESH_INVALID"}});
    await expect(service.refresh(independent.refreshToken)).resolves.toHaveProperty("accessToken");
  },30000);
  it("rolls back token consumption when signing fails",async()=>{
    const {issued,sessionId}=await fixture();
    const sign=vi.spyOn(jwt,"signAsync").mockRejectedValueOnce(Error("fixture signing failure"));
    try{await expect(service.refresh(issued.refreshToken)).rejects.toThrow("fixture signing failure");}
    finally{sign.mockRestore();}
    expect(await db.sessionToken.count({where:{sessionId}})).toBe(1);
    expect((await db.sessionToken.findUniqueOrThrow({where:{tokenHash:hash(issued.refreshToken)}})).usedAt).toBeNull();
    await expect(service.refresh(issued.refreshToken)).resolves.toHaveProperty("refreshToken");
  },30000);
  it("serializes logout with rotation, rejects wrong realm without revocation and audits once",async()=>{
    const {user,issued,sessionId}=await fixture();
    await expect(service.logoutByRefresh(issued.refreshToken,"public")).resolves.toEqual({ok:true});
    expect((await db.session.findUniqueOrThrow({where:{id:sessionId}})).revokedAt).toBeNull();
    const results=await Promise.allSettled([service.refresh(issued.refreshToken),service.logoutByRefresh(issued.refreshToken)]);
    expect(results[1]).toMatchObject({status:"fulfilled",value:{ok:true}});
    expect((await db.session.findUniqueOrThrow({where:{id:sessionId}})).revokedAt).not.toBeNull();
    if(results[0]?.status==="fulfilled")await expect(service.refresh(results[0].value.refreshToken)).rejects.toBeDefined();
    await expect(service.logoutByRefresh(issued.refreshToken)).resolves.toEqual({ok:true});
    expect(await db.auditLog.count({where:{userId:user.id,action:"logout"}})).toBe(1);
  },30000);
  it("allows only one concurrent reset and rejects stale post-reset issuance",async()=>{
    const {user,issued,sessionId}=await fixture();
    const tokens=[randomBytes(32).toString("base64url"),randomBytes(32).toString("base64url")];
    await db.passwordResetToken.createMany({data:tokens.map(token=>({userId:user.id,tokenHash:hash(token),expiresAt:new Date(Date.now()+60000)}))});
    const results=await Promise.allSettled(tokens.map((token,i)=>service.resetPassword(token,"fixture-new-password-"+i)));
    expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    expect(results.filter(r=>r.status==="rejected")).toHaveLength(1);
    expect(await db.passwordResetToken.count({where:{userId:user.id,usedAt:null}})).toBe(0);
    expect(await db.auditLog.count({where:{userId:user.id,action:"password.reset.completed"}})).toBe(1);
    expect((await db.session.findUniqueOrThrow({where:{id:sessionId}})).revokedAt).not.toBeNull();
    await expect(service.refresh(issued.refreshToken)).rejects.toBeDefined();
    await expect(service.issueSession(user.id,"admin",{passwordHash:user.passwordHash})).rejects.toMatchObject({response:{code:"AUTH_INVALID"}});
    expect(await db.session.count({where:{userId:user.id,revokedAt:null}})).toBe(0);
  },30000);
});
