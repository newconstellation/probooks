import { StripeWebhooksSubscriber } from './StripeWebhooksSubscriber';

const makeQuery = (result: any) => {
  const query: any = {
    findOne: jest.fn(() => query),
    modify: jest.fn(() => query),
    throwIfNotFound: jest.fn(() => Promise.resolve(result)),
  };
  return query;
};

const setup = () => {
  const createPayment = { createPaymentReceived: jest.fn() };
  const cls = { set: jest.fn() };
  const tenantQuery = makeQuery({ id: 7, organizationId: 'org-7' });
  const userQuery = makeQuery({ id: 3 });
  const subscriber = new StripeWebhooksSubscriber(
    createPayment as any,
    cls as any,
    { query: () => userQuery } as any,
    (() => ({})) as any,
    { query: () => tenantQuery } as any,
  );
  return { subscriber, createPayment, cls };
};

const sessionEvent = (session: Record<string, any>) => ({
  event: {
    data: {
      object: {
        id: 'cs_test_1',
        amount_total: 12345,
        payment_intent: 'pi_test_1',
        payment_status: 'paid',
        metadata: {
          resource: 'SaleInvoice',
          tenantId: '7',
          saleInvoiceId: '42',
        },
        ...session,
      },
    },
  },
});

describe('StripeWebhooksSubscriber.handleCheckoutSessionCompleted', () => {
  it('records a paid invoice checkout with the payment intent as reference', async () => {
    const { subscriber, createPayment, cls } = setup();
    await subscriber.handleCheckoutSessionCompleted(sessionEvent({}));

    expect(cls.set).toHaveBeenCalledWith('organizationId', 'org-7');
    expect(createPayment.createPaymentReceived).toHaveBeenCalledWith(
      42,
      123.45,
      'pi_test_1',
    );
  });

  it('waits for bank (ACH) payments to clear before recording', async () => {
    const { subscriber, createPayment } = setup();
    await subscriber.handleCheckoutSessionCompleted(
      sessionEvent({ payment_status: 'unpaid' }),
    );
    expect(createPayment.createPaymentReceived).not.toHaveBeenCalled();
  });

  it('ignores checkouts that did not come from a Probooks invoice', async () => {
    const { subscriber, createPayment } = setup();
    await subscriber.handleCheckoutSessionCompleted(
      sessionEvent({ metadata: {} }),
    );
    expect(createPayment.createPaymentReceived).not.toHaveBeenCalled();
  });
});
