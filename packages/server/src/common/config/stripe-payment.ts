import { registerAs } from '@nestjs/config';

/**
 * Stripe payment modes:
 * - `direct`: invoices are paid straight into the Stripe account that owns
 *   STRIPE_PAYMENT_SECRET_KEY. Best for a self-hosted, single-owner setup.
 * - `connect`: Stripe Connect (OAuth). Each organization links its own Stripe
 *   account to a platform account. Needs STRIPE_PAYMENT_CLIENT_ID.
 *
 * Defaults to `direct` unless a Connect client id is set.
 */
const resolveMode = (): 'direct' | 'connect' => {
  const mode = process.env.STRIPE_PAYMENT_MODE?.trim().toLowerCase();

  if (mode === 'direct' || mode === 'connect') return mode;

  return process.env.STRIPE_PAYMENT_CLIENT_ID?.trim() ? 'connect' : 'direct';
};

export default registerAs('stripePayment', () => ({
  mode: resolveMode(),
  secretKey: process.env.STRIPE_PAYMENT_SECRET_KEY,
  publishableKey: process.env.STRIPE_PAYMENT_PUBLISHABLE_KEY,
  clientId: process.env.STRIPE_PAYMENT_CLIENT_ID,
  webhooksSecret: process.env.STRIPE_PAYMENT_WEBHOOKS_SECRET,
  redirectUrl: process.env.STRIPE_PAYMENT_REDIRECT_URL,
}));
