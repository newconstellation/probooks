import { Injectable, Scope } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import stripe from 'stripe';
import { StripeSecretCrypto } from './StripeSecretCrypto';

const STRIPE_API_VERSION = '2024-06-20';

@Injectable({ scope: Scope.DEFAULT })
export class StripePaymentService {
  public stripe: stripe;

  /**
   * Constructor method.
   * @param {ConfigService} config - ConfigService instance
   */
  constructor(
    private readonly config: ConfigService,
    private readonly secretCrypto: StripeSecretCrypto,
  ) {
    const secretKey = this.config.get('stripePayment.secretKey');
    this.stripe = new stripe(secretKey, {
      apiVersion: STRIPE_API_VERSION,
    });
  }

  /**
   * Whether the server itself has Stripe keys (shared by every company that
   * didn't enter its own).
   */
  public hasServerKeys(): boolean {
    return !!this.config.get('stripePayment.secretKey');
  }

  /**
   * A Stripe client for the given secret key.
   * @param {string} secretKey
   */
  public clientForKey(secretKey: string): stripe {
    return new stripe(secretKey, { apiVersion: STRIPE_API_VERSION });
  }

  /**
   * The Stripe client a company's payment integration should use: its own
   * account when it saved keys, otherwise the server's account.
   * @param {{ secretKeyEncrypted?: string | null }} integration
   */
  public clientFor(integration?: {
    secretKeyEncrypted?: string | null;
  }): stripe {
    if (integration?.secretKeyEncrypted) {
      return this.clientForKey(
        this.secretCrypto.decrypt(integration.secretKeyEncrypted),
      );
    }
    return this.stripe;
  }

  /**
   * Decrypts a stored secret (webhook signing secret).
   * @param {string} value
   */
  public decryptSecret(value: string): string {
    return this.secretCrypto.decrypt(value);
  }

  /**
   * Encrypts a secret for storage.
   * @param {string} value
   */
  public encryptSecret(value: string): string {
    return this.secretCrypto.encrypt(value);
  }

  /**
   * Whether payments go straight into the Stripe account that owns the
   * server secret key (no Stripe Connect).
   * @returns {boolean}
   */
  public isDirectMode(): boolean {
    return this.config.get('stripePayment.mode') === 'direct';
  }

  /**
   * Request options that route a Stripe API call to the given account.
   * In direct mode calls always run against the key owner's own account.
   * @param {string} stripeAccountId
   */
  public getRequestOptions(stripeAccountId?: string): stripe.RequestOptions {
    if (this.isDirectMode() || !stripeAccountId) return {};

    return { stripeAccount: stripeAccountId };
  }

  /**
   * Creates a new Stripe account session.
   * @param {number} accountId
   * @returns {Promise<string>}
   */
  public async createAccountSession(accountId: string): Promise<string> {
    try {
      const accountSession = await this.stripe.accountSessions.create({
        account: accountId,
        components: {
          account_onboarding: { enabled: true },
        },
      });
      return accountSession.client_secret;
    } catch (_error) {
      throw new Error(
        'An error occurred when calling the Stripe API to create an account session',
      );
    }
  }

  /**
   * Creates a new Stripe account link.
   * @param {number} accountId - Account id.
   * @returns {Promise<stripe.Response<stripe.AccountLink>}
   */
  public async createAccountLink(accountId: string) {
    const origin = this.config.get('app.baseUrl');
    try {
      const accountLink = await this.stripe.accountLinks.create({
        account: accountId,
        return_url: `${origin}/return/${accountId}`,
        refresh_url: `${origin}/refresh/${accountId}`,
        type: 'account_onboarding',
      });
      return accountLink;
    } catch (_error) {
      throw new Error(
        'An error occurred when calling the Stripe API to create an account link:',
      );
    }
  }

  /**
   * C
   * @returns {Promise<stripe.Response<stripe.Account>>}
   */
  public async createAccount() {
    try {
      const account = await this.stripe.accounts.create({
        type: 'standard',
      });
      return account;
    } catch (_error) {
      throw new Error(
        'An error occurred when calling the Stripe API to create an account',
      );
    }
  }
}
