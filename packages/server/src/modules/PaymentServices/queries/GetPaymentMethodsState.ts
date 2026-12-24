import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GetPaymentMethodsPOJO } from '../types';
import { GetStripeAuthorizationLinkService } from '../../StripePayment/GetStripeAuthorizationLink';
import { ConnectOwnStripeAccountService } from '../../StripePayment/ConnectOwnStripeAccount';
import { PaymentIntegration } from '../models/PaymentIntegration.model';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class GetPaymentMethodsStateService {
  constructor(
    private readonly getStripeAuthorizationLinkService: GetStripeAuthorizationLinkService,
    private readonly configService: ConfigService,
    private readonly connectOwnStripeAccountService: ConnectOwnStripeAccountService,

    @Inject(PaymentIntegration.name)
    private readonly paymentIntegrationModel: TenantModelProxy<
      typeof PaymentIntegration
    >,
  ) {}

  /**
   * Retrieves the payment state provising state.
   * @param {number} tenantId
   * @returns {Promise<GetPaymentMethodsPOJO>}
   */
  public async getPaymentMethodsState(): Promise<GetPaymentMethodsPOJO> {
    const foundStripePayment = await this.paymentIntegrationModel()
      .query()
      .orderBy('createdAt', 'ASC')
      .findOne({
        service: 'Stripe',
      });
    // In direct mode, pick up Stripe's verification finishing on its own.
    const stripePayment = foundStripePayment
      ? await this.connectOwnStripeAccountService.refreshAccountStatus(
          foundStripePayment,
        )
      : foundStripePayment;
    const isStripeAccountCreated = !!stripePayment;
    const isStripePaymentEnabled = stripePayment?.paymentEnabled;
    const isStripePayoutEnabled = stripePayment?.payoutEnabled;
    const isStripeEnabled = stripePayment?.fullEnabled;

    const stripePaymentMethodId = stripePayment?.id || null;
    const stripeAccountId = stripePayment?.accountId || null;
    const stripePublishableKey = this.configService.get(
      'stripePayment.publishableKey',
    );
    const stripeCurrencies = ['USD', 'EUR'];
    const stripeRedirectUrl = 'https://your-stripe-redirect-url.com';
    const isStripeServerConfigured = this.isStripePaymentConfigured();
    const stripeMode =
      this.configService.get('stripePayment.mode') === 'connect'
        ? 'connect'
        : 'direct';
    const stripeAuthLink =
      stripeMode === 'connect'
        ? this.getStripeAuthorizationLinkService.getStripeAuthLink()
        : '';

    const paymentMethodPOJO: GetPaymentMethodsPOJO = {
      stripe: {
        isStripeAccountCreated,
        isStripePaymentEnabled,
        isStripePayoutEnabled,
        isStripeEnabled,
        isStripeServerConfigured,
        stripeAccountId,
        stripePaymentMethodId,
        stripePublishableKey,
        stripeCurrencies,
        stripeAuthLink,
        stripeRedirectUrl,
        stripeMode,
        stripeUsesOwnKeys: !!stripePayment?.secretKeyEncrypted,
        stripeHasServerKeys: !!this.configService.get(
          'stripePayment.secretKey',
        ),
      },
    };
    return paymentMethodPOJO;
  }

  /**
   * Determines if Stripe payment is configured.
   * @returns {boolean}
   */
  private isStripePaymentConfigured() {
    // In direct mode each company can paste its own Stripe keys, so the
    // server needs nothing set up.
    if (this.configService.get('stripePayment.mode') === 'direct') return true;

    return !!(
      this.configService.get('stripePayment.secretKey') &&
      this.configService.get('stripePayment.webhooksSecret') &&
      this.configService.get('stripePayment.publishableKey') &&
      this.configService.get('stripePayment.clientId')
    );
  }
}
