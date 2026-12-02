import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../common/prisma.service";
import { deliverMailOnce, type MailOperation } from "./mail-delivery";
import {
  createMailDriver,
  type MailDriver,
  type MailMessage,
  type SentInfo
} from "@openadminjs/mail";

/**
 * NestJS wrapper around @openadminjs/mail.
 *
 * Configure via env:
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, APP_NAME
 * If SMTP_HOST is not set → uses MockMailDriver (in-memory simulation).
 */
@Injectable()
export class MailService {
  private readonly driver: MailDriver;
  private readonly logger = new Logger(MailService.name);
  private readonly appName: string;
  private readonly appUrl: string;
  private readonly simulated: boolean;

  constructor(@Inject(ConfigService) private readonly config: ConfigService, @Inject(PrismaService) private readonly prisma: PrismaService) {
    const host = this.config.get<string>("SMTP_HOST");
    this.simulated = !host;
    this.appName = this.config.get<string>("APP_NAME") ?? "OpenAdminJS";
    this.appUrl = this.config.get<string>("APP_URL") ?? "http://localhost:3000";

    this.driver = createMailDriver(
      host
        ? {
            host,
            port: Number(this.config.get<string>("SMTP_PORT") ?? "587"),
            secure: this.config.get<string>("SMTP_SECURE") === "true",
            auth:
              this.config.get<string>("SMTP_USER")
                ? {
                    user: this.config.get<string>("SMTP_USER")!,
                    pass: this.config.get<string>("SMTP_PASS") ?? ""
                  }
                : undefined,
            from: this.config.get<string>("SMTP_FROM"),
            appName: this.appName
          }
        : undefined
    );
    this.logger.log(this.simulated ? "Mail driver: mock" : "Mail driver: smtp");
  }

  async send(message: MailMessage): Promise<SentInfo> {
    return this.driver.send({
      ...message,
      data: { appName: this.appName, appUrl: this.appUrl, ...(message.data ?? {}) }
    });
  }

  private sendOnce(kind: MailOperation, key: string, message: MailMessage): Promise<SentInfo> {
    return deliverMailOnce(this.prisma, kind, key, this.simulated, () => this.send(message));
  }

  async sendWelcome(to: string, name: string, eventId?: string) {
    const message: MailMessage = {
      to,
      subject: `Welcome to ${this.appName}!`,
      template: "welcome",
      data: { name, loginUrl: `${this.appUrl}/login` }
    };
    return eventId === undefined ? this.send(message) : this.sendOnce("welcome", eventId, message);
  }

  async sendPasswordReset(to: string, name: string, token: string) {
    return this.sendOnce("password-reset", token, {
      to,
      subject: `Reset your ${this.appName} password`,
      template: "password-reset",
      data: {
        name,
        resetUrl: `${this.appUrl}/reset-password?token=${encodeURIComponent(token)}`,
        expiresIn: "30 minutes"
      }
    });
  }

  async sendEmailVerification(to: string, name: string, token: string) {
    return this.sendOnce("email-verification", token, {
      to,
      subject: `Verify your email address`,
      template: "email-verification",
      data: {
        name,
        verifyUrl: `${this.appUrl}/verify-email?token=${encodeURIComponent(token)}`,
        expiresIn: "24 hours"
      }
    });
  }

  async sendOrderConfirmation(to: string, customerName: string, orderId: string, total: number, currency: string) {
    return this.sendOnce("order-confirmation", orderId, {
      to,
      subject: `Order confirmation #${orderId}`,
      template: "order-confirmation",
      data: {
        customerName,
        orderId,
        currency,
        totalDisplay: (total / 100).toFixed(2),
        orderUrl: `${this.appUrl}/orders/${orderId}`
      }
    });
  }

  async sendRefundNotification(to: string, customerName: string, orderId: string, total: number, currency: string) {
    return this.sendOnce("order-refunded", orderId, {
      to,
      subject: `Refund processed for order #${orderId}`,
      template: "order-refunded",
      data: { customerName, orderId, currency, totalDisplay: (total / 100).toFixed(2) }
    });
  }
}
