import { getCompanyLogoUri } from './companyLogoUri';

const context = (logoKey?: string) =>
  ({
    organization: { logoKey },
    getLogoUrl: (key: string) => `https://books.example.com/logo/${key}`,
  }) as any;

describe('getCompanyLogoUri', () => {
  it('uses the branding template logo first', () => {
    const template = { attributes: { companyLogoKey: 'org/template' } };
    expect(getCompanyLogoUri(template, context('org/company'))).toBe(
      'https://books.example.com/logo/org/template',
    );
  });

  it('falls back to the company logo', () => {
    expect(getCompanyLogoUri({ attributes: {} }, context('org/company'))).toBe(
      'https://books.example.com/logo/org/company',
    );
    expect(getCompanyLogoUri(null, context('org/company'))).toBe(
      'https://books.example.com/logo/org/company',
    );
  });

  it('returns null when there is no logo', () => {
    expect(getCompanyLogoUri(null, context())).toBeNull();
  });
});
