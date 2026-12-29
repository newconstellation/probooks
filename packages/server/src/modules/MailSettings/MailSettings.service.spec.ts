import { createTransport } from 'nodemailer';
import { MailSecretCrypto } from './MailSecretCrypto';
import { MailSettingsService } from './MailSettings.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const dto = {
  fromAddress: 'billing@acme.com',
  smtpHost: 'smtp.gmail.com',
  smtpPort: 587,
  password: 'abcd efgh ijkl mnop',
};

function createService(existing?: Record<string, any>) {
  const verify = jest.fn().mockResolvedValue(true);
  (createTransport as jest.Mock).mockReset().mockReturnValue({ verify });

  const crypto = new MailSecretCrypto({ get: () => 'secret' } as any);
  const patch = jest.fn();
  const insert = jest.fn();
  const query = {
    orderBy: () => ({ first: async () => existing }),
    findById: () => ({ patch }),
    insert,
  };
  const service = new MailSettingsService(
    crypto,
    {} as any,
    (() => ({ query: () => query })) as any,
  );
  return { service, crypto, verify, patch, insert };
}

describe('MailSettingsService', () => {
  it('checks the sign-in, then stores the password encrypted', async () => {
    const { service, crypto, verify, insert } = createService();
    await service.save(dto);

    expect(verify).toHaveBeenCalledTimes(1);
    const row = insert.mock.calls[0][0];
    expect(row.password).toBeUndefined();
    expect(row.passwordEncrypted).not.toContain('abcd');
    expect(crypto.decrypt(row.passwordEncrypted)).toBe('abcdefghijklmnop');
  });

  it('saves nothing when the mail server refuses the sign-in', async () => {
    const { service, verify, insert } = createService();
    verify.mockRejectedValue(
      Object.assign(new Error('535'), { code: 'EAUTH' }),
    );

    await expect(service.save(dto)).rejects.toMatchObject({
      errorType: 'MAIL_SIGN_IN_FAILED',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('keeps the saved password when only the signature changes', async () => {
    const { service, verify, patch } = createService({ ...dto, id: 1 });
    await service.save({ ...dto, password: '', signature: 'Jane' });

    expect(verify).not.toHaveBeenCalled();
    expect(patch.mock.calls[0][0]).toMatchObject({ signature: 'Jane' });
    expect(patch.mock.calls[0][0]).not.toHaveProperty('passwordEncrypted');
  });

  it('never sends a saved password to another mail server', async () => {
    const { service, verify } = createService({ ...dto, id: 1 });

    await expect(
      service.save({ ...dto, password: '', smtpHost: 'smtp.evil.example' }),
    ).rejects.toMatchObject({ errorType: 'MAIL_PASSWORD_REQUIRED' });
    expect(verify).not.toHaveBeenCalled();
  });
});
