import { BaseModel } from '@/models/Model';

export class PaymentIntegration extends BaseModel {
  readonly name!: string;
  readonly service!: string;
  readonly paymentEnabled!: boolean;
  readonly payoutEnabled!: boolean;
  readonly accountId!: string;
  readonly options!: Record<string, any>;
  readonly secretKeyEncrypted?: string | null;
  readonly publishableKey?: string | null;
  readonly webhookSecretEncrypted?: string | null;
  readonly webhookToken?: string | null;
  readonly webhookEndpointId?: string | null;

  static get tableName() {
    return 'payment_integrations';
  }

  static get idColumn() {
    return 'id';
  }

  /**
   * Never send the stored Stripe secrets to the browser.
   */
  $formatJson(json) {
    const formatted = super.$formatJson(json);
    delete formatted.secretKeyEncrypted;
    delete formatted.webhookSecretEncrypted;
    delete formatted.webhookToken;
    return formatted;
  }

  /**
   * Whether this company uses its own Stripe keys (not the server's).
   */
  get hasOwnKeys(): boolean {
    return !!this.secretKeyEncrypted;
  }

  static get virtualAttributes() {
    return ['fullEnabled'];
  }

  static get jsonAttributes() {
    return ['options'];
  }

  get fullEnabled() {
    return this.paymentEnabled && this.payoutEnabled;
  }

  /**
   *
   */
  static get modifiers() {
    return {
      /**
       * Query to filter enabled payment and payout.
       */
      fullEnabled(query) {
        query.where('paymentEnabled', true).andWhere('payoutEnabled', true);
      },
    };
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['name', 'service'],
      properties: {
        id: { type: 'integer' },
        service: { type: 'string' },
        paymentEnabled: { type: 'boolean' },
        payoutEnabled: { type: 'boolean' },
        accountId: { type: 'string' },
        options: {
          type: 'object',
          properties: {
            bankAccountId: { type: 'number' },
            clearingAccountId: { type: 'number' },
          },
        },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
      },
    };
  }
}
