// ──────────────────────────────────────────────────────────────────────────────
// @openadminjs/payments — payment provider abstraction layer
//
// Usage:
//   import { MockPaymentProvider, type PaymentProvider } from "@openadminjs/payments";
//   const provider = process.env.STRIPE_SECRET_KEY
//     ? new StripePaymentProvider(process.env.STRIPE_SECRET_KEY)
//     : new MockPaymentProvider();
// ──────────────────────────────────────────────────────────────────────────────

import { randomUUID } from "node:crypto";
import { MockReplayCache, providerOperationKey, requestFingerprint } from "./idempotency.js";

export type Currency = string; // ISO 4217, e.g. "USD", "EUR"

export type OrderLineItem = {
  name: string;
  description?: string;
  /** Unit price in smallest currency unit (cents for USD) */
  unitAmount: number;
  quantity: number;
  productId?: string;
};

export type CheckoutInput = {
  /** Your internal order ID */
  orderId: string;
  /** Optional opaque persisted operation key; reuse only for the same immutable request. */
  idempotencyKey?: string;
  lineItems: OrderLineItem[];
  currency: Currency;
  /** Where to redirect after successful payment */
  successUrl: string;
  /** Where to redirect on cancel */
  cancelUrl: string;
  /** Customer email (optional, pre-fills checkout form) */
  customerEmail?: string;
  metadata?: Record<string, string>;
};

export type CheckoutResult = {
  /** URL to redirect the user to for payment */
  checkoutUrl: string;
  /** Provider-side session / intent ID */
  providerSessionId: string;
};

export type WebhookEventType =
  | "payment.succeeded"
  | "payment.failed"
  | "payment.refunded"
  | "checkout.expired"
  | "unknown";

export type WebhookEvent = {
  type: WebhookEventType;
  orderId: string | null;
  providerEventId: string;
  amount?: number;
  currency?: Currency;
  raw: unknown;
};

export type RefundInput = {
  providerTransactionId: string;
  /** Optional opaque persisted operation key; use a distinct key per intended refund. */
  idempotencyKey?: string;
  /** Amount in cents. If omitted → full refund. */
  amount?: number;
  reason?: string;
};

export type RefundResult = {
  providerRefundId: string;
  amount: number;
  status: "succeeded" | "pending" | "failed";
};

// ──────────────────────────────────────────────
// Provider interface
// ──────────────────────────────────────────────

export interface PaymentProvider {
  readonly name: string;

  /** Create a hosted checkout session and return a redirect URL. */
  createCheckout(input: CheckoutInput): Promise<CheckoutResult>;

  /**
   * Verify and parse an inbound webhook payload.
   * @param rawBody - raw Buffer/string as received by the HTTP server
   * @param signature - value of the provider-specific signature header
   */
  verifyWebhook(rawBody: Buffer | string, signature: string): Promise<WebhookEvent>;

  /** Issue a full or partial refund. */
  refund(input: RefundInput): Promise<RefundResult>;
}

// ──────────────────────────────────────────────
// Mock provider (dev / testing)
// ──────────────────────────────────────────────

const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const positiveInt = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const validCurrency = (value: unknown): value is string => typeof value === "string" && /^[a-z]{3}$/i.test(value);

function checkoutRedirect(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("Invalid checkout redirect URL"); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
    throw new Error("Checkout redirect must use HTTPS or loopback HTTP without credentials");
  }
  return url;
}
function validateCheckout(input: CheckoutInput) {
  if (!input || !nonempty(input.orderId) || !validCurrency(input.currency) || !Array.isArray(input.lineItems) || !input.lineItems.length) {
    throw new Error("Invalid checkout input");
  }
  let total = 0;
  for (const item of input.lineItems) {
    if (!item || !nonempty(item.name) || !positiveInt(item.unitAmount) || !positiveInt(item.quantity)) throw new Error("Invalid checkout line");
    total += item.unitAmount * item.quantity;
    if (!positiveInt(total)) throw new Error("Invalid checkout total");
  }
  checkoutRedirect(input.successUrl);
  checkoutRedirect(input.cancelUrl);
}
function validateRefund(input: RefundInput) {
  if (!input || !nonempty(input.providerTransactionId) || (input.amount !== undefined && !positiveInt(input.amount))) throw new Error("Invalid refund input");
  if (input.reason !== undefined && !["duplicate","fraudulent","requested_by_customer"].includes(input.reason)) throw new Error("Invalid refund reason");
}
function checkoutParams(input: CheckoutInput) {
  const metadata = { ...input.metadata, orderId: input.orderId };
  return {
    payment_method_types: ["card" as const],
    mode: "payment" as const,
    line_items: input.lineItems.map(item => ({
      quantity: item.quantity,
      price_data: {
        currency: input.currency.toLowerCase(),
        unit_amount: item.unitAmount,
        product_data: { name: item.name, description: item.description }
      }
    })),
    customer_email: input.customerEmail,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    metadata,
    payment_intent_data: { metadata }
  };
}

function refundParams(input: RefundInput) {
  return {
    payment_intent: input.providerTransactionId,
    reason: (input.reason as "duplicate" | "fraudulent" | "requested_by_customer" | undefined) ?? "requested_by_customer",
    ...(input.amount === undefined ? {} : { amount: input.amount })
  };
}

function assertMockAllowed() {
  if (process.env.NODE_ENV === "production") throw new Error("Mock payment provider is disabled in production");
}
const eventTypes = new Set<WebhookEventType>(["payment.succeeded","payment.failed","payment.refunded","checkout.expired"]);
function unknownMock(raw: unknown): WebhookEvent {
  return { type:"unknown", orderId:null, providerEventId:`mock_evt_${Date.now()}`, raw };
}

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";
  private readonly checkoutReplay = new MockReplayCache<CheckoutResult>();
  private readonly refundReplay = new MockReplayCache<RefundResult>();

  constructor() { assertMockAllowed(); }

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    assertMockAllowed();
    validateCheckout(input);
    const key = providerOperationKey("checkout", input.idempotencyKey);
    const fingerprint = key === undefined ? "" : requestFingerprint(checkoutParams(input));
    return this.checkoutReplay.run(key, fingerprint, () => {
      const sessionId = "mock_sess_" + randomUUID();
      const url = checkoutRedirect(input.successUrl);
      url.searchParams.set("session", sessionId);
      url.searchParams.set("orderId", input.orderId);
      return { checkoutUrl: url.toString(), providerSessionId: sessionId };
    });
  }

  async verifyWebhook(rawBody: Buffer | string, _signature: string): Promise<WebhookEvent> {
    assertMockAllowed();
    let parsed: unknown;
    try { parsed = JSON.parse(typeof rawBody === "string" ? rawBody : rawBody.toString("utf-8")); }
    catch { return unknownMock(rawBody); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return unknownMock(parsed);
    const body = parsed as Record<string, unknown>;
    if (!eventTypes.has(body.type as WebhookEventType) || !nonempty(body.orderId) || !nonempty(body.id) ||
        (body.amount !== undefined && !positiveInt(body.amount)) || (body.currency !== undefined && !validCurrency(body.currency))) {
      return unknownMock(parsed);
    }
    return {
      type: body.type as WebhookEventType,
      orderId: body.orderId,
      providerEventId: body.id,
      amount: body.amount as number | undefined,
      currency: typeof body.currency === "string" ? body.currency.toUpperCase() : undefined,
      raw: parsed
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    assertMockAllowed();
    validateRefund(input);
    const key = providerOperationKey("refund", input.idempotencyKey);
    const fingerprint = key === undefined ? "" : requestFingerprint(refundParams(input));
    return this.refundReplay.run(key, fingerprint, () => ({
      providerRefundId: "mock_re_" + randomUUID(),
      amount: input.amount ?? 0,
      status: "succeeded"
    }));
  }
}

// ──────────────────────────────────────────────
// Stripe provider
// ──────────────────────────────────────────────

export class StripePaymentProvider implements PaymentProvider {
  readonly name = "stripe";

  // We import Stripe lazily so the package doesn't crash when stripe is not installed
  private stripeInstance: unknown = null;

  constructor(private readonly secretKey: string, private readonly webhookSecret?: string) {}

  private async getStripe(): Promise<import("stripe").default> {
    if (!this.stripeInstance) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { default: Stripe } = (await import("stripe")) as { default: typeof import("stripe").default };
      this.stripeInstance = new Stripe(this.secretKey, { apiVersion: "2025-02-24.acacia" });
    }
    return this.stripeInstance as import("stripe").default;
  }

  async createCheckout(input: CheckoutInput): Promise<CheckoutResult> {
    validateCheckout(input);
    const key = providerOperationKey("checkout", input.idempotencyKey);
    const params = checkoutParams(input);
    const stripe = await this.getStripe();
    const session = key === undefined
      ? await stripe.checkout.sessions.create(params)
      : await stripe.checkout.sessions.create(params, { idempotencyKey: key });

    if (!nonempty(session.url) || !nonempty(session.id)) throw new Error("Checkout session unavailable");
    checkoutRedirect(session.url);
    return {
      checkoutUrl: session.url,
      providerSessionId: session.id
    };
  }

  async verifyWebhook(rawBody: Buffer | string, signature: string): Promise<WebhookEvent> {
    if (!this.webhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
    const stripe = await this.getStripe();
    const event = stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);

    const typeMap: Record<string, WebhookEventType> = {
      "checkout.session.completed": "payment.succeeded",
      "checkout.session.expired": "checkout.expired",
      "payment_intent.payment_failed": "payment.failed",
      "charge.refunded": "payment.refunded"
    };

    const session = event.data.object as unknown as Record<string, unknown>;
    const order = (session.metadata as Record<string, unknown> | null)?.orderId;
    const orderId = nonempty(order) ? order : null;
    const rawAmount = event.type === "charge.refunded" ? session.amount_refunded : event.type === "payment_intent.payment_failed" ? session.amount : session.amount_total;
    const amount = positiveInt(rawAmount) ? rawAmount : undefined;
    const currency = validCurrency(session.currency) ? session.currency.toUpperCase() : undefined;
    let type = Object.hasOwn(typeMap, event.type) ? typeMap[event.type]! : "unknown";
    if (!orderId || !nonempty(event.id) || (type === "payment.succeeded" && (session.payment_status !== "paid" || amount === undefined || !currency)) || (type === "payment.refunded" && (amount === undefined || !currency))) type = "unknown";

    return {
      type,
      orderId,
      providerEventId: event.id,
      amount,
      currency,
      raw: event
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    validateRefund(input);
    const key = providerOperationKey("refund", input.idempotencyKey);
    const params = refundParams(input);
    const stripe = await this.getStripe();
    const refund = key === undefined
      ? await stripe.refunds.create(params)
      : await stripe.refunds.create(params, { idempotencyKey: key });
    return {
      providerRefundId: refund.id,
      amount: refund.amount,
      status: refund.status === "succeeded" ? "succeeded" : refund.status === "pending" ? "pending" : "failed"
    };
  }
}

// ──────────────────────────────────────────────
// Factory helper
// ──────────────────────────────────────────────

export type ProviderName = "stripe" | "mock";

export function createPaymentProvider(
  provider: ProviderName = "mock",
  config: { stripeSecretKey?: string; stripeWebhookSecret?: string } = {}
): PaymentProvider {
  if (provider === "stripe") {
    if (!config.stripeSecretKey) throw new Error("STRIPE_SECRET_KEY is required for Stripe provider");
    return new StripePaymentProvider(config.stripeSecretKey, config.stripeWebhookSecret);
  }
  if (provider !== "mock") throw new Error("Unknown payment provider");
  return new MockPaymentProvider();
}
