import { BadRequestException, Inject, Injectable, Logger, Optional, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { DEFAULT_AUTH_REALM } from "@openadminjs/permissions";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../common/prisma.service";
import { MailService } from "../mail/mail.service";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Optional() @Inject(MailService) private readonly mail?: MailService
  ) {}

  async login(
    email: string,
    password: string,
    meta: { ipAddress?: string; userAgent?: string },
    realm: string = DEFAULT_AUTH_REALM
  ) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } }
    });
    if (!user || user.status !== "active" || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException({ message: "Invalid email or password", code: "AUTH_INVALID" });
    }
    const assignments = user.roles.filter((ur) => ur.role.realm === realm);
    if (assignments.length === 0) {
      throw new UnauthorizedException({
        message: "Invalid email or password",
        code: "AUTH_REALM_DENIED"
      });
    }
    const session = await this.issueSession(user.id, realm, { passwordHash: user.passwordHash });
    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "login",
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        after: { realm }
      }
    });
    return {
      ...session,
      realm,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        roles: assignments.map((item) => item.role.name),
        permissions: assignments.flatMap((item) => item.role.permissions.map((permission) => permission.permission.name))
      }
    };
  }

  /** OIDC / OAuth2 Authorization Code + PKCE — link by `oidcKey` or existing email. */
  async loginWithOidcProfile(
    profile: { sub: string; issuer: string; email: string; name?: string | null; picture?: string | null },
    meta: { ipAddress?: string; userAgent?: string },
    realm: string = DEFAULT_AUTH_REALM
  ) {
    const issuer = profile.issuer.replace(/\/$/, "");
    const oidcKey = `${issuer}::${profile.sub}`;
    const emailNorm = profile.email.toLowerCase().trim();
    let user = await this.prisma.user.findFirst({
      where: { oidcKey },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } }
    });

    if (!user || user.status !== "active" || user.email.toLowerCase().trim() !== emailNorm) {
      throw new UnauthorizedException({message:"A verified, pre-linked account is required",code:"OIDC_LINK_REQUIRED"});
    }

    const assignments = user.roles.filter((ur) => ur.role.realm === realm);
    if (assignments.length === 0) {
      throw new UnauthorizedException({
        message: "OIDC account has no role in this realm. Ask an admin to assign a role.",
        code: "AUTH_REALM_EMPTY"
      });
    }

    const session = await this.issueSession(user.id, realm, { oidcKey, email: user.email });
    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "login.sso",
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        after: { realm, issuer, oidcKey }
      }
    });

    return {
      ...session,
      realm,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        roles: assignments.map((item) => item.role.name),
        permissions: assignments.flatMap((item) => item.role.permissions.map((permission) => permission.permission.name))
      }
    };
  }

  async issueSession(
    userId: string,
    realm: string = DEFAULT_AUTH_REALM,
    expected: { passwordHash?: string; oidcKey?: string; email?: string } = {}
  ) {
    const refreshToken = randomBytes(48).toString("base64url");
    return this.prisma.$transaction(async tx => {
      // Serialize issuance with password reset. The legacy hash is already
      // invalidated by session migration; this update acquires the user row.
      const locked = await tx.user.updateMany({
        where: {
          id: userId, status: "active", roles: { some: { role: { realm } } },
          ...(expected.passwordHash !== undefined ? { passwordHash: expected.passwordHash } : {}),
          ...(expected.oidcKey !== undefined ? { oidcKey: expected.oidcKey } : {}),
          ...(expected.email !== undefined ? { email: expected.email } : {})
        },
        data: { refreshTokenHash: null }
      });
      if (locked.count !== 1) throw new UnauthorizedException({ message: "Invalid session", code: "AUTH_INVALID" });
      const session = await tx.session.create({
        data: {
          userId, realm,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          tokens: { create: { tokenHash: this.hashToken(refreshToken) } }
        }
      });
      return this.sessionResponse(userId, realm, session.id, refreshToken);
    });
  }

  private async sessionResponse(userId: string, realm: string, sessionId: string, refreshToken: string) {
    return {
      accessToken: await this.jwt.signAsync({ sub: userId, realm, sid: sessionId }),
      refreshToken,
      expiresIn: 900
    };
  }

  async refresh(refreshToken: string, realm: string = DEFAULT_AUTH_REALM) {
    const denied = () => new UnauthorizedException({ message: "Invalid refresh token", code: "REFRESH_INVALID" });
    if (!/^[A-Za-z0-9_-]{64}$/.test(refreshToken)) throw denied();
    const token = await this.prisma.sessionToken.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
      include: { session: { include: { user: { include: { roles: { include: { role: true } } } } } } }
    });
    if (!token || token.session.realm !== realm || token.session.revokedAt || token.session.expiresAt <= new Date()) throw denied();
    if (token.session.user.status !== "active" || !token.session.user.roles.some(r => r.role.realm === realm)) throw denied();
    const nextToken = randomBytes(48).toString("base64url");
    const rotated = await this.prisma.$transaction(async tx => {
      // Lock/claim the family row first so refresh/logout/reuse are serialized.
      const locked = await tx.session.updateMany({
        where: { id: token.sessionId, realm, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { lastUsedAt: new Date() }
      });
      if (locked.count !== 1) return false;
      // Do not rely solely on the account snapshot loaded before the lock.
      const active = await tx.user.findFirst({
        where: { id: token.session.userId, status: "active", roles: { some: { role: { realm } } } },
        select: { id: true }
      });
      if (!active) return false;
      const claimed = await tx.sessionToken.updateMany({
        where: { id: token.id, usedAt: null },
        data: { usedAt: new Date() }
      });
      if (claimed.count !== 1) {
        // Commit revocation even when a rotated token is replayed.
        await tx.session.update({ where: { id: token.sessionId }, data: { revokedAt: new Date() } });
        return false;
      }
      await tx.sessionToken.create({ data: { sessionId: token.sessionId, tokenHash: this.hashToken(nextToken) } });
      // Signing failure must roll back consumption and creation together.
      return this.sessionResponse(token.session.userId, realm, token.sessionId, nextToken);
    });
    if (!rotated) throw denied();
    return rotated;
  }

  async logout(userId: string, sessionId: string, meta: { ipAddress?: string; userAgent?: string }) {
    await this.prisma.$transaction(async tx => {
      const revoked = await tx.session.updateMany({ where: { id: sessionId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
      if (revoked.count === 1) await tx.auditLog.create({ data: { userId, action: "logout", ipAddress: meta.ipAddress, userAgent: meta.userAgent } });
    });
    return { ok: true };
  }

  /** Possession permits revocation only, never rotation or account access. */
  async logoutByRefresh(refreshToken: string, realm: string = DEFAULT_AUTH_REALM, meta: { ipAddress?: string; userAgent?: string } = {}) {
    if (!/^[A-Za-z0-9_-]{64}$/.test(refreshToken)) return { ok: true };
    const token = await this.prisma.sessionToken.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
      select: { sessionId: true, session: { select: { realm: true, userId: true } } }
    });
    if (!token || token.session.realm !== realm) return { ok: true };
    await this.prisma.$transaction(async tx => {
      const revoked = await tx.session.updateMany({
        where: { id: token.sessionId, userId: token.session.userId, realm, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      if (revoked.count === 1) await tx.auditLog.create({
        data: { userId: token.session.userId, action: "logout", ipAddress: meta.ipAddress, userAgent: meta.userAgent }
      });
    });
    return { ok: true };
  }

  async forgotPassword(email: string) {
    const response = { ok: true, message: "If the email exists, reset instructions will be sent." };
    try {
      const user = await this.prisma.user.findUnique({ where: { email } });
      if (!user || user.status !== "active") return response;

      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = this.hashToken(rawToken);
      const issued = await this.prisma.$transaction(async tx => {
        // Acquire the same credential-bound user row as reset/session issuance.
        const locked = await tx.user.updateMany({
          where: { id: user.id, status: "active", email: user.email, passwordHash: user.passwordHash },
          data: { refreshTokenHash: null }
        });
        if (locked.count !== 1) return false;
        const now = Date.now();
        const lifetime = 30 * 60 * 1000;
        // Existing schema has no createdAt. Tokens issued by this service have a
        // fixed 30-minute lifetime, so expiry represents the issuance window.
        const recent = await tx.passwordResetToken.findFirst({
          where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date(now + lifetime - 60000) } },
          select: { id: true }
        });
        if (recent) return false;
        const expiresAt = new Date(now + lifetime);
        await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt } });
        await tx.auditLog.create({
          data: { userId: user.id, action: "password.reset.requested", resource: "auth", after: { expiresAt } }
        });
        return true;
      });
      if (issued && this.mail) {
        // The raw reset credential stays in memory and is never put in the outbox.
        await this.mail.sendPasswordReset(user.email, user.name ?? user.email, rawToken);
      }
    } catch {
      // Do not expose account existence through different DB/transport errors.
      this.logger.warn("Password reset request could not be completed");
    }
    return response;
  }

  async resetPassword(token: string, password: string) {
    const tokenHash = this.hashToken(token);
    const now = new Date();
    const resetToken = await this.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: now }
      },
      include: { user: true }
    });

    if (!resetToken || resetToken.user.status !== "active") throw new BadRequestException({ message: "Invalid or expired reset token", code: "RESET_TOKEN_INVALID" });

    const nextPasswordHash = await bcrypt.hash(password, 12);
    await this.prisma.$transaction(async (tx) => {
      // Lock the user before any reset-token or family row. Concurrent
      // attempts using different tokens cannot each claim a token first.
      const locked = await tx.user.updateMany({
        where: { id: resetToken.userId, status: "active", passwordHash: resetToken.user.passwordHash },
        data: { passwordHash: nextPasswordHash, refreshTokenHash: null }
      });
      if (locked.count !== 1) throw new BadRequestException({ message: "Invalid or expired reset token", code: "RESET_TOKEN_INVALID" });
      const claimed = await tx.passwordResetToken.updateMany({ where: { id: resetToken.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (claimed.count !== 1) throw new BadRequestException({ message: "Invalid or expired reset token", code: "RESET_TOKEN_INVALID" });
      await tx.session.updateMany({ where: { userId: resetToken.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.updateMany({ where: { userId: resetToken.userId, usedAt: null }, data: { usedAt: new Date() } });
      await tx.auditLog.create({ data: { userId: resetToken.userId, action: "password.reset.completed", resource: "auth" } });
    });

    return { ok: true };
  }

  async verifyEmail(token: string) {
    const tokenHash = this.hashToken(token);
    const now = new Date();
    const verification = await this.prisma.emailVerificationToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: now }
      }
    });
    if (!verification) throw new BadRequestException({ message: "Invalid or expired verification token", code: "VERIFY_TOKEN_INVALID" });

    await this.prisma.$transaction(async tx => {
      const claimed = await tx.emailVerificationToken.updateMany({ where: { id: verification.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
      if (claimed.count !== 1) throw new BadRequestException("Invalid or expired verification token");
      const activated = await tx.user.updateMany({ where: { id: verification.userId, status: { in: ["pending", "unverified"] } }, data: { status: "active" } });
      if (activated.count !== 1) throw new BadRequestException("Account is not awaiting verification");
      await tx.auditLog.create({ data: { userId: verification.userId, action: "email.verified", resource: "auth" } });
    });

    return { ok: true };
  }

  async me(userId: string, realm: string = DEFAULT_AUTH_REALM) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } }
    });
    if (!user || user.status !== "active") throw new UnauthorizedException({ message: "Invalid session", code: "AUTH_INVALID" });
    const assignments = user.roles.filter((ur) => ur.role.realm === realm);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      status: user.status,
      realm,
      roles: assignments.map((item) => item.role.name),
      permissions: assignments.flatMap((item) => item.role.permissions.map((permission) => permission.permission.name))
    };
  }

  /** All role bindings across realms (account / picker UI). */
  async membershipSummary(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } }
    });
    if (!user || user.status !== "active") throw new UnauthorizedException({ message: "Invalid session", code: "AUTH_INVALID" });
    const byRealm = new Map<string, { roles: string[]; permissions: string[] }>();
    for (const ur of user.roles) {
      const r = ur.role.realm;
      const bucket = byRealm.get(r) ?? { roles: [], permissions: [] };
      bucket.roles.push(ur.role.name);
      bucket.permissions.push(...ur.role.permissions.map((p) => p.permission.name));
      byRealm.set(r, bucket);
    }
    return {
      id: user.id,
      email: user.email,
      realms: [...byRealm.entries()].map(([realm, data]) => ({
        realm,
        roles: [...new Set(data.roles)].sort(),
        permissions: [...new Set(data.permissions)].sort()
      }))
    };
  }

  private hashToken(value: string) {
    return createHash("sha256").update(value).digest("hex");
  }
}
