import { UnauthorizedException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";

vi.mock("bcryptjs", () => ({
  default: {
    compare: vi.fn(),
    hash: vi.fn().mockResolvedValue("hashed")
  }
}));

import bcrypt from "bcryptjs";
import { AuthService } from "./auth.service";

const bcryptCompareMock = bcrypt.compare as unknown as ReturnType<typeof vi.fn>;

function createPrismaMock() {
  const mock = {
    user: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 })
    },
    session: { create: vi.fn().mockResolvedValue({ id: "s1" }) },
    sessionToken: { findUnique: vi.fn() },
    auditLog: {
      create: vi.fn()
    }
  };
  return { ...mock, $transaction: vi.fn(async (fn: (tx: typeof mock) => Promise<unknown>) => fn(mock)) };
}

describe("AuthService", () => {
  it("login succeeds for valid credentials and admin realm", async () => {
    const prisma = createPrismaMock();
    const jwt = { signAsync: vi.fn().mockResolvedValue("jwt") };
    prisma.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "admin@example.test",
      status: "active",
      name: "Admin",
      passwordHash: "hash",
      roles: [{ role: { name: "admin", realm: "admin", permissions: [{ permission: { name: "*" } }] } }]
    });
    bcryptCompareMock.mockResolvedValue(true);

    const config = { get: vi.fn().mockReturnValue(undefined) };
    const service = new AuthService(prisma as never, jwt as never, config as never);
    const result = await service.login("admin@example.test", "password", {}, "admin");

    expect(result.accessToken).toBe("jwt");
    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: "u1", realm: "admin", sid: "s1" });
    expect(result.user.email).toBe("admin@example.test");
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("login fails for wrong realm", async () => {
    const prisma = createPrismaMock();
    const jwt = { signAsync: vi.fn().mockResolvedValue("jwt") };
    prisma.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "admin@example.test",
      status: "active",
      name: "Admin",
      passwordHash: "hash",
      roles: [{ role: { name: "admin", realm: "public", permissions: [] } }]
    });
    bcryptCompareMock.mockResolvedValue(true);

    const config = { get: vi.fn().mockReturnValue(undefined) };
    const service = new AuthService(prisma as never, jwt as never, config as never);
    await expect(service.login("admin@example.test", "password", {}, "admin")).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects blocked accounts before issuing a session", async () => {
    const prisma = createPrismaMock();
    prisma.user.findUnique.mockResolvedValue({ id: "u1", status: "blocked", passwordHash: "hash" });
    const jwt = { signAsync: vi.fn() };
    const service = new AuthService(prisma as never, jwt as never, { get: vi.fn() } as never);
    await expect(service.login("admin@example.test", "password", {}, "admin")).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });

  it("refresh fails when token does not match any user", async () => {
    const prisma = createPrismaMock();
    const jwt = { signAsync: vi.fn().mockResolvedValue("jwt") };
    prisma.sessionToken.findUnique.mockResolvedValue(null);
    bcryptCompareMock.mockResolvedValue(false);

    const config = { get: vi.fn().mockReturnValue(undefined) };
    const service = new AuthService(prisma as never, jwt as never, config as never);
    await expect(service.refresh("a".repeat(64), "admin")).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.sessionToken.findUnique).toHaveBeenCalledOnce();
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});

describe("session issuance credential snapshot", () => {
  it("does not create or sign a session if the credential snapshot is stale", async () => {
    const prisma = createPrismaMock();
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    const jwt = { signAsync: vi.fn() };
    const service = new AuthService(prisma as never, jwt as never, { get: vi.fn() } as never);
    await expect(service.issueSession("u1", "admin", { passwordHash: "old-fixture" })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({id:"u1",status:"active",passwordHash:"old-fixture"}) }));
    expect(prisma.session.create).not.toHaveBeenCalled();
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });
});

describe("password reset request boundary",()=>{
  function fixture(){
    const user={id:"u1",status:"active",email:"user@example.test",name:"Fixture",passwordHash:"fixture"};
    const prisma={
      user:{findUnique:vi.fn().mockResolvedValue(user),updateMany:vi.fn().mockResolvedValue({count:1})},
      passwordResetToken:{findFirst:vi.fn().mockResolvedValue(null),create:vi.fn().mockResolvedValue({id:"reset_1"})},
      auditLog:{create:vi.fn().mockResolvedValue({})},
      $transaction:vi.fn()
    };
    prisma.$transaction.mockImplementation(async(fn:(tx:unknown)=>Promise<unknown>)=>fn(prisma));
    const mail={sendPasswordReset:vi.fn().mockResolvedValue({})};
    const service=new AuthService(prisma as never,{} as never,{} as never,mail as never);
    return {prisma,mail,service,user};
  }
  it("commits a reset token hash and audit before calling mail",async()=>{
    const {prisma,mail,service,user}=fixture();
    let committed=false;
    prisma.$transaction.mockImplementationOnce(async(fn:(tx:unknown)=>Promise<unknown>)=>{const result=await fn(prisma);committed=true;return result;});
    mail.sendPasswordReset.mockImplementationOnce(async()=>{expect(committed).toBe(true);return {};});
    const response=await service.forgotPassword(user.email);
    expect(response.ok).toBe(true);
    expect(prisma.passwordResetToken.create).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    const raw=mail.sendPasswordReset.mock.calls[0]?.[2];
    expect(typeof raw).toBe("string");
    expect(prisma.passwordResetToken.create.mock.calls[0]?.[0].data.tokenHash).not.toBe(raw);
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain(raw);
  });
  it("suppresses recent unused tokens and stale credential snapshots",async()=>{
    const {prisma,mail,service,user}=fixture();
    prisma.passwordResetToken.findFirst.mockResolvedValueOnce({id:"recent"});
    const cooldown=await service.forgotPassword(user.email);
    prisma.user.updateMany.mockResolvedValueOnce({count:0});
    expect(await service.forgotPassword(user.email)).toEqual(cooldown);
    expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    expect(mail.sendPasswordReset).not.toHaveBeenCalled();
  });
  it("returns the same response for unknown accounts, DB failure and mail failure",async()=>{
    const {prisma,mail,service,user}=fixture();
    prisma.user.findUnique.mockResolvedValueOnce(null);
    const unknown=await service.forgotPassword("missing@example.test");
    prisma.user.findUnique.mockRejectedValueOnce(Error("private DB fixture"));
    expect(await service.forgotPassword(user.email)).toEqual(unknown);
    prisma.auditLog.create.mockRejectedValueOnce(Error("private audit fixture"));
    expect(await service.forgotPassword(user.email)).toEqual(unknown);
    expect(mail.sendPasswordReset).not.toHaveBeenCalled();
    mail.sendPasswordReset.mockRejectedValueOnce(Error("private SMTP fixture"));
    expect(await service.forgotPassword(user.email)).toEqual(unknown);
    expect(mail.sendPasswordReset).toHaveBeenCalledTimes(1);
  });
});
