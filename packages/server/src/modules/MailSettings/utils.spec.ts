import { DEFAULT_INVOICE_MAIL_CONTENT } from '../SaleInvoices/constants';
import { addCopyTo, applySignature } from './utils';

describe('applySignature', () => {
  it('puts the signature in place of the closing company name', () => {
    const message = applySignature(
      DEFAULT_INVOICE_MAIL_CONTENT,
      'Jane Doe\nAcme Inc.\n',
    );

    expect(message.endsWith('Thanks,\n\nJane Doe\nAcme Inc.')).toBe(true);
    expect(message).not.toContain('{Company Name}');
  });

  it('leaves the message alone without a signature', () => {
    expect(applySignature('Hi\n{Company Name}', null)).toBe(
      'Hi\n{Company Name}',
    );
  });
});

describe('addCopyTo', () => {
  it('adds the copy to the blind copies', () => {
    expect(
      addCopyTo('me@acme.com', { to: ['client@x.com'], bcc: ['boss@x.com'] }),
    ).toEqual(['boss@x.com', 'me@acme.com']);
  });

  it('does not copy an address that already gets the email', () => {
    expect(addCopyTo('me@acme.com', { to: 'Me@Acme.com' })).toEqual([]);
  });

  it('adds nothing without a copy address', () => {
    expect(addCopyTo(null, { to: ['client@x.com'] })).toEqual([]);
  });
});
