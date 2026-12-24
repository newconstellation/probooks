import { StripePaymentService } from '../StripePayment/StripePaymentService';
import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { SaleInvoice } from '../SaleInvoices/models/SaleInvoice';
import { PaymentLink } from './models/PaymentLink';
import { TenantModel } from '../System/models/TenantModel';
import { StripeInvoiceCheckoutSessionPOJO } from '../StripePayment/StripePayment.types';
import { ModelObject } from 'objection';
import { ConfigService } from '@nestjs/config';
import { assertPaymentLinkAccessible } from './payment-link.utils';
import { ServiceError } from '../Items/ServiceError';

@Injectable()
export class CreateInvoiceCheckoutSession {
  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly configService: ConfigService,
    private readonly clsService: ClsService,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,

    @Inject(PaymentLink.name)
    private readonly paymentLinkModel: typeof PaymentLink,

    @Inject(TenantModel.name)
    private readonly systemTenantModel: typeof TenantModel,
  ) {}

  /**
   * Creates a new Stripe checkout session from the given sale invoice.
   * @param {number} saleInvoiceId - Sale invoice id.
   * @returns {Promise<StripeInvoiceCheckoutSessionPOJO>}
   */
  async createInvoiceCheckoutSession(
    publicPaymentLinkId: string,
  ): Promise<StripeInvoiceCheckoutSessionPOJO> {
    // Retrieves the payment link from the given id.
    const paymentLink = await this.paymentLinkModel
      .query()
      .findOne('linkId', publicPaymentLinkId)
      .where('resourceType', 'SaleInvoice')
      .throwIfNotFound();

    const callerOrganizationId = this.clsService.get<string>('organizationId');

    const tenant = await this.systemTenantModel
      .query()
      .findById(paymentLink.tenantId)
      .throwIfNotFound();

    assertPaymentLinkAccessible(
      paymentLink,
      tenant.organizationId,
      callerOrganizationId,
    );

    // Resolves the tenant database of the payment link owner.
    this.clsService.set('organizationId', tenant.organizationId);

    // Retrieves the invoice from associated payment link.
    const invoice = await this.saleInvoiceModel()
      .query()
      .findById(paymentLink.resourceId)
      .withGraphFetched('paymentMethods.paymentIntegration')
      .withGraphFetched('customer')
      .throwIfNotFound();

    // It will be only one Stripe payment method associated to the invoice.
    const stripePaymentMethod = invoice.paymentMethods?.find(
      (method) =>
        method.enable && method.paymentIntegration?.service === 'Stripe',
    );
    if (!stripePaymentMethod) {
      throw new ServiceError(
        'STRIPE_PAYMENT_NOT_ENABLED',
        'Online payment is not turned on for this invoice.',
      );
    }
    if (!(invoice.dueAmount > 0)) {
      throw new ServiceError(
        'INVOICE_ALREADY_PAID',
        'This invoice is already paid.',
      );
    }
    const stripeAccountId = stripePaymentMethod?.paymentIntegration?.accountId;
    const stripeIntegration = stripePaymentMethod?.paymentIntegration;

    // Creates checkout session for the given invoice.
    const session = await this.createCheckoutSession(
      invoice,
      publicPaymentLinkId,
      stripeIntegration,
      stripeAccountId,
      {
        tenantId: paymentLink.tenantId,
        paymentLinkId: paymentLink.id,
      },
    );
    return {
      sessionId: session.id,
      publishableKey:
        stripeIntegration?.publishableKey ||
        this.configService.get('stripePayment.publishableKey'),
      redirectTo: session.url,
    };
  }

  /**
   * Creates a new Stripe checkout session for the given sale invoice.
   * Charges the amount still due, so partly paid invoices only collect the rest.
   * Payment methods come from the Stripe dashboard settings (card, Apple Pay,
   * Google Pay, US bank account/ACH, ...), so nothing is hard-coded here.
   * @param {SaleInvoice} invoice - The sale invoice to pay.
   * @param {string} publicPaymentLinkId - Public payment link id, to return to.
   * @param {string} stripeAccountId - Connected Stripe account (connect mode).
   * @returns {Promise<Stripe.Checkout.Session>}
   */
  private createCheckoutSession(
    invoice: ModelObject<SaleInvoice>,
    publicPaymentLinkId: string,
    stripeIntegration: { secretKeyEncrypted?: string | null } | undefined,
    stripeAccountId?: string,
    metadata?: Record<string, any>,
  ) {
    const baseUrl = this.configService.get('app.baseUrl');
    const returnUrl = `${baseUrl}/payment/${publicPaymentLinkId}`;
    const sessionMetadata = {
      saleInvoiceId: String(invoice.id),
      resource: 'SaleInvoice',
      ...Object.fromEntries(
        Object.entries(metadata || {}).map(([k, v]) => [k, String(v)]),
      ),
    };
    const customerEmail = invoice.customer?.email || undefined;

    // A company with its own Stripe keys is paid into its own account.
    const stripe = this.stripePaymentService.clientFor(stripeIntegration);

    return stripe.checkout.sessions.create(
      {
        line_items: [
          {
            price_data: {
              currency: invoice.currencyCode.toLowerCase(),
              product_data: {
                name: `Invoice ${invoice.invoiceNo}`,
              },
              unit_amount: toStripeAmount(invoice.dueAmount),
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        ...(customerEmail ? { customer_email: customerEmail } : {}),
        client_reference_id: String(invoice.id),
        success_url: `${returnUrl}?paid=1`,
        cancel_url: returnUrl,
        metadata: sessionMetadata,
        payment_intent_data: {
          description: `Invoice ${invoice.invoiceNo}`,
          metadata: sessionMetadata,
        },
      },
      stripeIntegration?.secretKeyEncrypted
        ? {}
        : this.stripePaymentService.getRequestOptions(stripeAccountId),
    );
  }
}

/**
 * Converts a money amount to Stripe's smallest currency unit (cents).
 * @param {number} amount
 * @returns {number}
 */
export const toStripeAmount = (amount: number): number =>
  Math.round(Number(amount) * 100);
