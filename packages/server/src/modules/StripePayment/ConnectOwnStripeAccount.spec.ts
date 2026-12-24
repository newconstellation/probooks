import { ServiceError } from '../Items/ServiceError';
import {
  STRIPE_DIRECT_ERRORS,
  companyWebhookUrl,
  validateStripeKeys,
} from './ConnectOwnStripeAccount';
import { StripeSecretCrypto } from './StripeSecretCrypto';

const errorType = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as ServiceError).errorType;
  }
  return null;
};

describe('validateStripeKeys', () => {
  it('accepts a matching live key pair and trims spaces', () => {
    expect(
      validateStripeKeys({
        secretKey: ' sk_live_abc123 ',
        publishableKey: 'pk_live_def456\n',
      }),
    ).toEqual({
      secretKey: 'sk_live_abc123',
      publishableKey: 'pk_live_def456',
    });
  });

  it('rejects a publishable key pasted as the secret key', () => {
    expect(
      errorType(() => validateStripeKeys({ secretKey: 'pk_live_abc' })),
    ).toBe(STRIPE_DIRECT_ERRORS.INVALID_SECRET_KEY);
  });

  it('rejects a test key mixed with a live key', () => {
    expect(
      errorType(() =>
        validateStripeKeys({
          secretKey: 'sk_test_abc',
          publishableKey: 'pk_live_abc',
        }),
      ),
    ).toBe(STRIPE_DIRECT_ERRORS.KEY_MODE_MISMATCH);
  });
});

describe('companyWebhookUrl', () => {
  it('builds the per-company webhook address', () => {
    expect(companyWebhookUrl('https://books.example.com/', 'org1', 'tok')).toBe(
      'https://books.example.com/api/webhooks/stripe/company/org1/tok',
    );
  });
});

describe('StripeSecretCrypto', () => {
  const crypto = new StripeSecretCrypto({
    get: (key: string) => (key === 'jwt.secret' ? 'test-jwt-secret' : null),
  } as any);

  it('round-trips a secret and never stores it in plain text', () => {
    const stored = crypto.encrypt('sk_live_abc123');
    expect(stored).not.toContain('sk_live_abc123');
    expect(crypto.decrypt(stored)).toBe('sk_live_abc123');
  });

  it('refuses a tampered value', () => {
    const [v, iv, tag, text] = crypto.encrypt('whsec_abc').split(':');
    const flipped = text.startsWith('A')
      ? `B${text.slice(1)}`
      : `A${text.slice(1)}`;
    expect(() => crypto.decrypt([v, iv, tag, flipped].join(':'))).toThrow();
  });
});
