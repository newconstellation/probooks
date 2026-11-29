import { toStripeAmount } from './CreateInvoiceCheckoutSession';

describe('toStripeAmount', () => {
  it('converts dollars to whole cents without float noise', () => {
    expect(toStripeAmount(19.99)).toBe(1999);
    expect(toStripeAmount(1150.1)).toBe(115010);
    expect(toStripeAmount(0.07)).toBe(7);
  });
});
