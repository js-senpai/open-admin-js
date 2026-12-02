// ──────────────────────────────────────────────────────────────────────────────
// @openadminjs/mail — email abstraction layer with template engine
//
// Usage (with SMTP):
//   const mailer = new SmtpMailDriver({ host: "smtp.gmail.com", port: 587, ... });
//
// Usage (with mock for dev/tests):
//   const mailer = new MockMailDriver();
// ──────────────────────────────────────────────────────────────────────────────

export type MailAddress = string | { name: string; address: string };

export type MailAttachment = {
  filename: string;
  content: string | Buffer;
  contentType?: string;
};

export type MailMessage = {
  to: MailAddress | MailAddress[];
  from?: MailAddress;
  replyTo?: MailAddress;
  subject: string;
  /** Plain text body */
  text?: string;
  /** Trusted HTML body. Raw renderTemplate() is not an HTML sanitizer. */
  html?: string;
  /** Template name (resolved by the registered template engine) */
  template?: string;
  /** Data passed to the template engine */
  data?: Record<string, unknown>;
  attachments?: MailAttachment[];
};

export type SentInfo = {
  messageId: string;
  accepted: MailAddress[];
};

export interface MailDriver {
  send(message: MailMessage): Promise<SentInfo>;
}

// ──────────────────────────────────────────────
// Minimal built-in template engine
// ──────────────────────────────────────────────

/**
 * Renders a template string with `{{variable}}` placeholders.
 * Supports nested keys via dot notation: `{{user.name}}`.
 */
function templateValue(data: Record<string, unknown>, key: string): unknown {
  let value: unknown = data;
  for (const part of key.split(".")) {
    if (!part || ["__proto__", "prototype", "constructor"].includes(part) || !value || typeof value !== "object") return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(value, part);
    if (!descriptor || !("value" in descriptor)) return undefined;
    value = descriptor.value;
  }
  return value;
}
export function renderTemplate(template: string, data: Record<string, unknown> = {}): string {
  return template.replace(/\{\{([\w.]+)}}/g, (_, key: string) => {
    const value = templateValue(data, key);
    return value != null ? String(value) : "";
  });
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
  return value.replace(/[&<>"']/g, char => entities[char]!);
}
const linkKeys = new Set(["loginUrl", "resetUrl", "verifyUrl", "orderUrl"]);
function safeLink(value: unknown): string {
  if (typeof value !== "string" || /[\x00-\x20\x7f]/.test(value)) throw new Error("Invalid built-in template URL");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Invalid built-in template URL"); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) throw new Error("Unsafe built-in template URL");
  return url.toString();
}

// ──────────────────────────────────────────────
// Built-in HTML email templates
// ──────────────────────────────────────────────

const BASE_LAYOUT = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{{subject}}</title>
<style>
  body{margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
  .wrap{max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.06)}
  .header{background:linear-gradient(135deg,#2454ff,#0ea5a4);padding:32px 40px}
  .header h1{color:#fff;margin:0;font-size:22px;font-weight:700}
  .body{padding:32px 40px}
  .body p{color:#475569;line-height:1.7;margin:0 0 16px}
  .btn{display:inline-block;padding:12px 28px;background:#2454ff;color:#fff;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px}
  .footer{padding:20px 40px;background:#f8fafc;text-align:center}
  .footer p{color:#94a3b8;font-size:12px;margin:0}
  .divider{height:1px;background:#e2e8f0;margin:20px 0}
  .highlight{background:#eef3ff;border-radius:8px;padding:16px;font-family:monospace;word-break:break-all;color:#2454ff;font-size:14px}
</style>
</head>
<body>
<div class="wrap">
  <div class="header"><h1>{{appName}}</h1></div>
  <div class="body">{{bodyContent}}</div>
  <div class="footer"><p>© {{year}} {{appName}}. This email was sent automatically.</p></div>
</div>
</body>
</html>`;

export const EMAIL_TEMPLATES: Record<string, string> = {
  welcome: BASE_LAYOUT.replace(
    "{{bodyContent}}",
    `<p>Hi <strong>{{name}}</strong>,</p>
<p>Welcome to <strong>{{appName}}</strong>! Your account has been created successfully.</p>
<p><a href="{{loginUrl}}" class="btn">Sign in to your account</a></p>
<div class="divider"></div>
<p>If you didn't create this account, you can safely ignore this email.</p>`
  ),

  "password-reset": BASE_LAYOUT.replace(
    "{{bodyContent}}",
    `<p>Hi {{name}},</p>
<p>You requested a password reset. Click the button below to set a new password:</p>
<p><a href="{{resetUrl}}" class="btn">Reset password</a></p>
<div class="divider"></div>
<p>This link expires in <strong>{{expiresIn}}</strong>. If you didn't request a reset, ignore this email.</p>`
  ),

  "email-verification": BASE_LAYOUT.replace(
    "{{bodyContent}}",
    `<p>Hi {{name}},</p>
<p>Please verify your email address to complete your registration:</p>
<p><a href="{{verifyUrl}}" class="btn">Verify email address</a></p>
<div class="divider"></div>
<p>This link expires in <strong>{{expiresIn}}</strong>.</p>`
  ),

  "order-confirmation": BASE_LAYOUT.replace(
    "{{bodyContent}}",
    `<p>Hi {{customerName}},</p>
<p>Thank you for your order! Here's a summary:</p>
<div class="highlight">Order #{{orderId}} — {{currency}} {{totalDisplay}}</div>
<p style="margin-top:16px">You can check your order status at any time:</p>
<p><a href="{{orderUrl}}" class="btn">View order</a></p>`
  ),

  "order-refunded": BASE_LAYOUT.replace(
    "{{bodyContent}}",
    `<p>Hi {{customerName}},</p>
<p>Your refund for order <strong>#{{orderId}}</strong> has been processed.</p>
<div class="highlight">Refund amount: {{currency}} {{totalDisplay}}</div>
<p>The funds will be returned to your original payment method within 5–10 business days.</p>`
  )
};

// ──────────────────────────────────────────────
// Mock driver (dev / testing)
// ──────────────────────────────────────────────

// Snapshot the shipped templates; custom HTML remains trusted caller input.
const builtInTemplates = Object.freeze({ ...EMAIL_TEMPLATES });
function resolveMessage(message: MailMessage, appName = "OpenAdminJS"): MailMessage {
  if (!message.template || !Object.hasOwn(builtInTemplates, message.template)) return message;
  const data = { appName, year: new Date().getFullYear(), ...(message.data ?? {}), subject: message.subject };
  const html = builtInTemplates[message.template]!.replace(/\{\{([\w.]+)}}/g, (_, key: string) => {
    const value = templateValue(data, key);
    if (linkKeys.has(key)) return escapeHtml(safeLink(value));
    return escapeHtml(value == null ? "" : String(value));
  });
  return { ...message, html };
}

function header(value: unknown) {
  if (typeof value !== "string" || /[\x00-\x1f\x7f]/.test(value)) throw new Error("Invalid mail header");
}
function address(value: MailAddress) {
  if (typeof value === "string") { header(value); return; }
  if (!value || typeof value !== "object") throw new Error("Invalid mail address");
  header(value.name);
  header(value.address);
}
function validateMessage(message: MailMessage) {
  header(message.subject);
  const recipients = Array.isArray(message.to) ? message.to : [message.to];
  if (!recipients.length) throw new Error("Missing mail recipient");
  recipients.forEach(address);
  if (message.from !== undefined) address(message.from);
  if (message.replyTo !== undefined) address(message.replyTo);
  for (const attachment of message.attachments ?? []) {
    if (!attachment || typeof attachment !== "object" || "path" in attachment || "href" in attachment ||
        (typeof attachment.content !== "string" && !Buffer.isBuffer(attachment.content))) throw new Error("Invalid mail attachment");
    header(attachment.filename);
    if (attachment.contentType !== undefined) header(attachment.contentType);
  }
}

export type SentMailRecord = MailMessage & { sentAt: Date };

export class MockMailDriver implements MailDriver {
  readonly sent: SentMailRecord[] = [];

  async send(message: MailMessage): Promise<SentInfo> {
    validateMessage(message);
    const resolved = resolveMessage(message);
    this.sent.push({ ...resolved, sentAt: new Date() });
    return {
      messageId: `mock_${Date.now()}@localhost`,
      accepted: Array.isArray(message.to) ? message.to : [message.to]
    };
  }

  last(): SentMailRecord | undefined {
    return this.sent[this.sent.length - 1];
  }

  clear() {
    this.sent.length = 0;
  }
}

// ──────────────────────────────────────────────
// SMTP driver (nodemailer-based)
// ──────────────────────────────────────────────

export type SmtpConfig = {
  host: string;
  port: number;
  secure?: boolean;
  auth?: { user: string; pass: string };
  from?: MailAddress;
  appName?: string;
};

export class SmtpMailDriver implements MailDriver {
  private readonly config: SmtpConfig;
  // Transporter is created lazily so nodemailer is not required unless used
  private transporter: Promise<Awaited<ReturnType<typeof import("nodemailer").createTransport>>> | null = null;

  constructor(config: SmtpConfig) {
    this.config = config;
  }

  private getTransporter() {
    if (!this.transporter) {
      const pending = import("nodemailer").then(nodemailer => nodemailer.createTransport({
        host: this.config.host,
        port: this.config.port,
        secure: this.config.secure ?? this.config.port === 465,
        auth: this.config.auth,
        disableFileAccess: true,
        disableUrlAccess: true
      }));
      this.transporter = pending;
      void pending.catch(() => { if (this.transporter === pending) this.transporter = null; });
    }
    return this.transporter;
  }

  async send(message: MailMessage): Promise<SentInfo> {
    validateMessage(message);
    const resolved = resolveMessage(message, this.config.appName);
    if (this.config.from !== undefined) address(this.config.from);
    const transporter = await this.getTransporter();
    const info = await transporter.sendMail({
      from: resolved.from ?? this.config.from ?? `noreply@${this.config.host}`,
      to: resolved.to,
      replyTo: resolved.replyTo,
      subject: resolved.subject,
      text: resolved.text,
      html: resolved.html,
      attachments: resolved.attachments?.map(({filename, content, contentType}) => ({filename, content, contentType})),
      disableFileAccess: true,
      disableUrlAccess: true
    });
    return { messageId: info.messageId as string, accepted: info.accepted as MailAddress[] };
  }


}

// ──────────────────────────────────────────────
// Factory
// ──────────────────────────────────────────────

export function createMailDriver(config?: SmtpConfig): MailDriver {
  if (config?.host) return new SmtpMailDriver(config);
  return new MockMailDriver();
}
