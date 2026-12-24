export type MailProvider = 'icloud' | 'gmail' | 'other';

interface ProviderInfo {
  name: string;
  smtpHost: string;
  domains: string[];
  passwordLabel: string;
  passwordUrl?: string;
  passwordHelp: string;
}

export const MAIL_PROVIDERS: Record<MailProvider, ProviderInfo> = {
  icloud: {
    name: 'iCloud',
    smtpHost: 'smtp.mail.me.com',
    domains: ['icloud.com', 'me.com', 'mac.com'],
    passwordLabel: 'App-specific password',
    passwordUrl: 'https://account.apple.com/account/manage',
    passwordHelp:
      'Not your normal Apple password. On the Apple page, open App-Specific Passwords, add one named Probooks, and paste it here.',
  },
  gmail: {
    name: 'Gmail',
    smtpHost: 'smtp.gmail.com',
    domains: ['gmail.com', 'googlemail.com'],
    passwordLabel: 'App password',
    passwordUrl: 'https://myaccount.google.com/apppasswords',
    passwordHelp:
      'Not your normal Google password. On the Google page, create one named Probooks and paste it here. Google asks you to turn on 2-Step Verification first.',
  },
  other: {
    name: 'Another service',
    smtpHost: '',
    domains: [],
    passwordLabel: 'Email password',
    passwordHelp:
      'If your email service offers app passwords, use one of those.',
  },
};

export const MAIL_PORTS = [587, 465, 2525];

export function providerOfHost(host: string): MailProvider {
  const match = (['icloud', 'gmail'] as const).find(
    (key) => MAIL_PROVIDERS[key].smtpHost === host,
  );
  return match ?? 'other';
}

export function providerOfAddress(address: string): MailProvider | undefined {
  const domain = address.trim().toLowerCase().split('@')[1];

  return (['icloud', 'gmail'] as const).find((key) =>
    MAIL_PROVIDERS[key].domains.includes(domain),
  );
}
