import { Knex } from 'knex';
import { randomBytes } from 'crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import type Stripe from 'stripe';
import { ServiceError } from '../Items/ServiceError';
import { StripePaymentService } from './StripePaymentService';
import { StripeOAuthCodeGrantedEventPayload } from './types';
import { PaymentIntegration } from './models/PaymentIntegration.model';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { events } from '@/common/events/events';

export const STRIPE_DIRECT_ERRORS = {
  NOT_DIRECT_MODE: 'STRIPE_NOT_DIRECT_MODE',
  NOT_CONFIGURED: 'STRIPE_NOT_CONFIGURED',
  KEYS_REQUIRED: 'STRIPE_KEYS_REQUIRED',
  INVALID_SECRET_KEY: 'STRIPE_INVALID_SECRET_KEY',
  INVALID_PUBLISHABLE_KEY: 'STRIPE_INVALID_PUBLISHABLE_KEY',
  KEY_MODE_MISMATCH: 'STRIPE_KEY_MODE_MISMATCH',
  WEBHOOK_FAILED: 'STRIPE_WEBHOOK_FAILED',
};

/** Events Probooks needs from Stripe to mark invoices paid. */
export const STRIPE_WEBHOOK_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] =
  ['checkout.session.completed', 'checkout.session.async_payment_succeeded'];

export interface ConnectOwnStripeAccountDTO {
  secretKey?: string;
  publishableKey?: string;
}

/**
 * Builds the per-company webhook URL Stripe posts payment events to.
 */
export const companyWebhookUrl = (
  baseUrl: string,
  organizationId: string,
  webhookToken: string,
) =>
  `${String(baseUrl).replace(/\/+$/, '')}/api/webhooks/stripe/company/${organizationId}/${webhookToken}`;

/**
 * Validates the shape of pasted Stripe keys, so typos fail with a clear
 * message instead of a Stripe error.
 */
export const validateStripeKeys = (dto: ConnectOwnStripeAccountDTO) => {
  const secretKey = dto.secretKey?.trim();
  const publishableKey = dto.publishableKey?.trim();

  if (!secretKey || !/^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(secretKey)) {
    throw new ServiceError(
      STRIPE_DIRECT_ERRORS.INVALID_SECRET_KEY,
      'The secret key should start with sk_live_ (or sk_test_ for testing).',
    );
  }
  if (publishableKey && !/^pk_(live|test)_[A-Za-z0-9]+$/.test(publishableKey)) {
    throw new ServiceError(
      STRIPE_DIRECT_ERRORS.INVALID_PUBLISHABLE_KEY,
      'The publishable key should start with pk_live_ (or pk_test_ for testing).',
    );
  }
  if (publishableKey) {
    const secretIsLive = /_live_/.test(secretKey);
    const publishableIsLive = /_live_/.test(publishableKey);
    if (secretIsLive !== publishableIsLive) {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.KEY_MODE_MISMATCH,
        'One key is a test key and the other is a live key. Copy both from the same mode.',
      );
    }
  }
  return { secretKey, publishableKey: publishableKey || null };
};

/**
 * Links a company to a Stripe account in direct mode (no Stripe Connect).
 * Each company can paste its own Stripe keys, so separate businesses get paid
 * into separate Stripe accounts. Without keys it falls back to the server's
 * Stripe account (STRIPE_PAYMENT_SECRET_KEY).
 */
@Injectable()
export class ConnectOwnStripeAccountService {
  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly tenancyContext: TenancyContext,
    private readonly configService: ConfigService,

    @Inject(PaymentIntegration.name)
    private readonly paymentIntegrationModel: TenantModelProxy<
      typeof PaymentIntegration
    >,
  ) {}

  /**
   * Connects (or reconnects) this company's Stripe account.
   * @param {ConnectOwnStripeAccountDTO} dto - The company's own Stripe keys.
   * @returns {Promise<PaymentIntegration>}
   */
  public async connectOwnAccount(dto: ConnectOwnStripeAccountDTO = {}) {
    if (!this.stripePaymentService.isDirectMode()) {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.NOT_DIRECT_MODE,
        'Stripe is set up in Connect mode on this server.',
      );
    }
    const usesOwnKeys = !!dto.secretKey?.trim();

    if (!usesOwnKeys && !this.stripePaymentService.hasServerKeys()) {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.KEYS_REQUIRED,
        "Paste this company's Stripe keys to connect it.",
      );
    }
    const keys = usesOwnKeys ? validateStripeKeys(dto) : null;
    const client = keys
      ? this.stripePaymentService.clientForKey(keys.secretKey)
      : this.stripePaymentService.stripe;

    let account: Stripe.Account;
    try {
      account = await client.accounts.retrieve();
    } catch {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.NOT_CONFIGURED,
        usesOwnKeys
          ? 'Stripe did not accept that secret key. Copy it again from Stripe > Developers > API keys.'
          : 'Could not reach Stripe. Check the Stripe secret key on the server.',
      );
    }
    const name =
      account.business_profile?.name ||
      account.settings?.dashboard?.display_name ||
      'Stripe';

    const existing = await this.paymentIntegrationModel()
      .query()
      .orderBy('createdAt', 'ASC')
      .findOne({ service: 'Stripe' });

    // A company with its own keys gets its own webhook on its Stripe account.
    const webhook = keys ? await this.registerWebhook(client) : null;

    // Reconnecting: drop the webhook Probooks made on the old account.
    if (existing?.webhookEndpointId) {
      await this.removeWebhook(existing);
    }
    const ownKeyFields = keys
      ? {
          secretKeyEncrypted: this.stripePaymentService.encryptSecret(
            keys.secretKey,
          ),
          publishableKey: keys.publishableKey,
          webhookSecretEncrypted: this.stripePaymentService.encryptSecret(
            webhook.secret,
          ),
          webhookToken: webhook.token,
          webhookEndpointId: webhook.endpointId,
        }
      : {
          secretKeyEncrypted: null,
          publishableKey: null,
          webhookSecretEncrypted: null,
          webhookToken: null,
          webhookEndpointId: null,
        };

    const fields = {
      name,
      accountId: account.id,
      paymentEnabled: !!account.charges_enabled,
      payoutEnabled: !!account.payouts_enabled,
      ...ownKeyFields,
    };
    if (existing) {
      return this.paymentIntegrationModel()
        .query()
        .patchAndFetchById(existing.id, fields);
    }
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const paymentIntegration = await this.paymentIntegrationModel()
        .query(trx)
        .insert({ service: 'Stripe', ...fields });

      // Seeds the Stripe clearing and deposit accounts, same as OAuth connect.
      await this.eventPublisher.emitAsync(
        events.stripeIntegration.onOAuthCodeGranted,
        {
          paymentIntegrationId: paymentIntegration.id,
          trx,
        } as StripeOAuthCodeGrantedEventPayload,
      );
      return paymentIntegration;
    });
  }

  /**
   * Creates the webhook on the company's Stripe account that tells Probooks
   * when an invoice is paid.
   * @param {Stripe} client
   */
  private async registerWebhook(client: Stripe) {
    const tenant = await this.tenancyContext.getTenant();
    const token = randomBytes(24).toString('hex');
    const url = companyWebhookUrl(
      this.configService.get('app.baseUrl'),
      tenant.organizationId,
      token,
    );
    try {
      const endpoint = await client.webhookEndpoints.create({
        url,
        enabled_events: STRIPE_WEBHOOK_EVENTS,
        description: 'Probooks: mark invoices paid',
      });
      return { token, secret: endpoint.secret, endpointId: endpoint.id };
    } catch {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.WEBHOOK_FAILED,
        'Stripe would not let Probooks add its payment notices. Use the standard secret key (sk_live_...), not a restricted key.',
      );
    }
  }

  /**
   * Deletes the webhook Probooks created on a company's Stripe account.
   * Best effort: a key that was rolled or removed is not an error.
   * @param {PaymentIntegration} integration
   */
  public async removeWebhook(integration: PaymentIntegration) {
    if (!integration?.webhookEndpointId || !integration.secretKeyEncrypted) {
      return;
    }
    try {
      await this.stripePaymentService
        .clientFor(integration)
        .webhookEndpoints.del(integration.webhookEndpointId);
    } catch {
      // Ignore: the endpoint may already be gone.
    }
  }

  /**
   * Refreshes the payment/payout flags of an existing direct-mode account,
   * so finishing Stripe's verification shows up without reconnecting.
   * @param {PaymentIntegration} integration
   */
  public async refreshAccountStatus(integration: PaymentIntegration) {
    if (!this.stripePaymentService.isDirectMode()) return integration;
    if (integration.paymentEnabled && integration.payoutEnabled) {
      return integration;
    }
    try {
      const account = await this.stripePaymentService
        .clientFor(integration)
        .accounts.retrieve();
      if (account.id !== integration.accountId) return integration;

      return await this.paymentIntegrationModel()
        .query()
        .patchAndFetchById(integration.id, {
          paymentEnabled: !!account.charges_enabled,
          payoutEnabled: !!account.payouts_enabled,
        });
    } catch {
      return integration;
    }
  }
}

/**
 * Cleans up the Stripe webhook when a company deletes its Stripe connection.
 */
@Injectable()
export class RemoveStripeWebhookOnDeleteSubscriber {
  constructor(
    private readonly connectOwnStripeAccount: ConnectOwnStripeAccountService,

    @Inject(PaymentIntegration.name)
    private readonly paymentIntegrationModel: TenantModelProxy<
      typeof PaymentIntegration
    >,
  ) {}

  @OnEvent(events.paymentMethod.onDeleting)
  async handleDeleting({
    paymentIntegrationId,
  }: {
    paymentIntegrationId: number;
  }) {
    const integration = await this.paymentIntegrationModel()
      .query()
      .findById(paymentIntegrationId);

    if (integration) {
      await this.connectOwnStripeAccount.removeWebhook(integration);
    }
  }
}
