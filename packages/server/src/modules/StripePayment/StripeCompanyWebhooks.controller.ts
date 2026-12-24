import {
  Controller,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiExcludeController } from '@nestjs/swagger';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClsService } from 'nestjs-cls';
import { timingSafeEqual } from 'crypto';
import { StripePaymentService } from './StripePaymentService';
import { events } from '@/common/events/events';
import { StripeCheckoutSessionCompletedEventPayload } from './StripePayment.types';
import { PublicRoute } from '../Auth/guards/jwt.guard';
import { TenantModel } from '../System/models/TenantModel';
import { PaymentIntegration } from './models/PaymentIntegration.model';
import { TenantModelProxy } from '../System/models/TenantBaseModel';

const sameToken = (a: string, b: string) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Receives Stripe webhooks for a company that uses its own Stripe account.
 * The URL names the company and a random token; the event is then verified
 * with that company's own webhook signing secret.
 */
@Controller('/webhooks/stripe/company')
@ApiExcludeController()
@PublicRoute()
export class StripeCompanyWebhooksController {
  constructor(
    private readonly stripePaymentService: StripePaymentService,
    private readonly eventEmitter: EventEmitter2,
    private readonly clsService: ClsService,

    @Inject(TenantModel.name)
    private readonly tenantModel: typeof TenantModel,

    @Inject(PaymentIntegration.name)
    private readonly paymentIntegrationModel: TenantModelProxy<
      typeof PaymentIntegration
    >,
  ) {}

  @Post('/:organizationId/:webhookToken')
  @HttpCode(200)
  async handleWebhook(
    @Param('organizationId') organizationId: string,
    @Param('webhookToken') webhookToken: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    if (!signature) {
      throw new HttpException(
        'Stripe signature header is missing',
        HttpStatus.BAD_REQUEST,
      );
    }
    const tenant = await this.tenantModel.query().findOne({ organizationId });

    if (!tenant) {
      throw new HttpException('Not found', HttpStatus.NOT_FOUND);
    }
    this.clsService.set('organizationId', tenant.organizationId);

    const integration = await this.paymentIntegrationModel()
      .query()
      .findOne({ service: 'Stripe', webhookToken });

    if (
      !integration?.webhookSecretEncrypted ||
      !sameToken(integration.webhookToken, webhookToken)
    ) {
      throw new HttpException('Not found', HttpStatus.NOT_FOUND);
    }
    let event;
    try {
      event = this.stripePaymentService
        .clientFor(integration)
        .webhooks.constructEvent(
          req.rawBody || req.body,
          signature,
          this.stripePaymentService.decryptSecret(
            integration.webhookSecretEncrypted,
          ),
        );
    } catch (err) {
      throw new HttpException(
        `Webhook Error: ${err.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
    // Only this company's own invoices can be paid through its webhook.
    const metadata = event.data?.object?.metadata || {};
    if (metadata.tenantId && parseInt(metadata.tenantId, 10) !== tenant.id) {
      return { received: true };
    }
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await this.eventEmitter.emitAsync(
          events.stripeWebhooks.onCheckoutSessionCompleted,
          { event } as StripeCheckoutSessionCompletedEventPayload,
        );
        break;
      default:
        break;
    }
    return { received: true };
  }
}
