import { StripeCompanyWebhooksController } from './StripeCompanyWebhooks.controller';

const setup = (eventTenantId = '7') => {
  const integration = {
    webhookToken: 'good-token',
    webhookSecretEncrypted: 'enc',
    secretKeyEncrypted: 'enc-key',
  };
  const constructEvent = jest.fn(() => ({
    type: 'checkout.session.completed',
    data: { object: { metadata: { tenantId: eventTenantId } } },
  }));
  const stripePaymentService = {
    clientFor: jest.fn(() => ({ webhooks: { constructEvent } })),
    decryptSecret: jest.fn(() => 'whsec_x'),
  };
  const emitter = { emitAsync: jest.fn() };
  const cls = { set: jest.fn() };
  const tenantModel = {
    query: () => ({
      findOne: () => Promise.resolve({ id: 7, organizationId: 'org-7' }),
    }),
  };
  const integrationQuery = {
    findOne: jest.fn(({ webhookToken }) =>
      Promise.resolve(webhookToken === 'good-token' ? integration : undefined),
    ),
  };
  const controller = new StripeCompanyWebhooksController(
    stripePaymentService as any,
    emitter as any,
    cls as any,
    tenantModel as any,
    (() => ({ query: () => integrationQuery })) as any,
  );
  return { controller, emitter, constructEvent };
};

const req = { rawBody: Buffer.from('{}') } as any;

describe('StripeCompanyWebhooksController', () => {
  it("records the company's paid checkout", async () => {
    const { controller, emitter, constructEvent } = setup();
    await controller.handleWebhook('org-7', 'good-token', req, 'sig');

    expect(constructEvent).toHaveBeenCalledWith(req.rawBody, 'sig', 'whsec_x');
    expect(emitter.emitAsync).toHaveBeenCalledTimes(1);
  });

  it('rejects an unknown webhook token', async () => {
    const { controller, emitter } = setup();
    await expect(
      controller.handleWebhook('org-7', 'wrong', req, 'sig'),
    ).rejects.toThrow('Not found');
    expect(emitter.emitAsync).not.toHaveBeenCalled();
  });

  it("ignores another company's invoice", async () => {
    const { controller, emitter } = setup('8');
    await controller.handleWebhook('org-7', 'good-token', req, 'sig');
    expect(emitter.emitAsync).not.toHaveBeenCalled();
  });
});
