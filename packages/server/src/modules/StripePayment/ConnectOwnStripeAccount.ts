import { Knex } from 'knex';
import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ServiceError } from '../Items/ServiceError';
import { StripePaymentService } from './StripePaymentService';
import { StripeOAuthCodeGrantedEventPayload } from './types';
import { PaymentIntegration } from './models/PaymentIntegration.model';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { events } from '@/common/events/events';

export const STRIPE_DIRECT_ERRORS = {
  NOT_DIRECT_MODE: 'STRIPE_NOT_DIRECT_MODE',
  NOT_CONFIGURED: 'STRIPE_NOT_CONFIGURED',
};

/**
 * Links the Stripe account that owns the server secret key (direct mode).
 * There is no OAuth round trip: the keys set on the server already prove
 * ownership, so we read the account and store it as the payment method.
 */
@Injectable()
export class ConnectOwnStripeAccountService {
  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly eventPublisher: EventEmitter2,
    private readonly uow: UnitOfWork,

    @Inject(PaymentIntegration.name)
    private readonly paymentIntegrationModel: TenantModelProxy<
      typeof PaymentIntegration
    >,
  ) {}

  /**
   * Connects (or refreshes) the server's own Stripe account.
   * @returns {Promise<PaymentIntegration>}
   */
  public async connectOwnAccount() {
    if (!this.stripePaymentService.isDirectMode()) {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.NOT_DIRECT_MODE,
        'Stripe is set up in Connect mode on this server.',
      );
    }
    let account;
    try {
      account = await this.stripePaymentService.stripe.accounts.retrieve();
    } catch {
      throw new ServiceError(
        STRIPE_DIRECT_ERRORS.NOT_CONFIGURED,
        'Could not reach Stripe. Check the Stripe secret key on the server.',
      );
    }
    const name =
      account.business_profile?.name ||
      account.settings?.dashboard?.display_name ||
      'Stripe';

    const existing = await this.paymentIntegrationModel()
      .query()
      .findOne({ service: 'Stripe', accountId: account.id });

    if (existing) {
      return this.paymentIntegrationModel()
        .query()
        .patchAndFetchById(existing.id, {
          paymentEnabled: !!account.charges_enabled,
          payoutEnabled: !!account.payouts_enabled,
        });
    }
    return this.uow.withTransaction(async (trx: Knex.Transaction) => {
      const paymentIntegration = await this.paymentIntegrationModel()
        .query(trx)
        .insert({
          name,
          service: 'Stripe',
          accountId: account.id,
          paymentEnabled: !!account.charges_enabled,
          payoutEnabled: !!account.payouts_enabled,
        });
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
      const account =
        await this.stripePaymentService.stripe.accounts.retrieve();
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
