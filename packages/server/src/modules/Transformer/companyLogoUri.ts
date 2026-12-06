import { TransformerContext } from './Transformer.types';

/**
 * The logo link for a document's emails: the logo of its branding template,
 * or else the company logo from Preferences > Branding.
 */
export const getCompanyLogoUri = (
  pdfTemplate: { attributes?: Record<string, any> } | null | undefined,
  context: TransformerContext,
): string | null => {
  const key =
    pdfTemplate?.attributes?.companyLogoKey || context?.organization?.logoKey;

  return key && context?.getLogoUrl ? context.getLogoUrl(key) : null;
};
