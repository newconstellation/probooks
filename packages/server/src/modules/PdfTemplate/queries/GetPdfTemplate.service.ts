import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { GetPdfTemplateTransformer } from './GetPdfTemplate.transformer';
import { PdfTemplateModel } from '../models/PdfTemplate';
import { TransformerInjectable } from '../../Transformer/TransformerInjectable.service';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { PublicFileUrl } from '@/modules/Attachments/PublicFileUrl';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class GetPdfTemplateService {
  constructor(
    @Inject(PdfTemplateModel.name)
    private readonly pdfTemplateModel: TenantModelProxy<
      typeof PdfTemplateModel
    >,
    private readonly transformer: TransformerInjectable,
    private readonly publicFileUrl: PublicFileUrl,
    private readonly tenancyContext: TenancyContext,
  ) {}

  /**
   * Retrieves a pdf template by its ID.
   * @param {number} templateId - The ID of the pdf template to retrieve.
   * @return {Promise<any>} - The retrieved pdf template.
   */
  async getPdfTemplate(
    templateId: number,
    trx?: Knex.Transaction,
  ): Promise<any> {
    const template = await this.pdfTemplateModel()
      .query(trx)
      .findById(templateId)
      .throwIfNotFound();

    // A template without its own logo uses the company logo from
    // Preferences > Branding, as invoice PDFs already do.
    const companyLogoKey =
      template.attributes?.companyLogoKey || (await this.getCompanyLogoKey());
    let companyLogoUri: string | null = null;

    if (companyLogoKey) {
      // A permanent link, so the logo keeps showing in sent emails.
      companyLogoUri = this.publicFileUrl.getLogoUrl(companyLogoKey);
    }
    return this.transformer.transform(
      { ...template, companyLogoUri },
      new GetPdfTemplateTransformer(),
    );
  }

  private async getCompanyLogoKey(): Promise<string | null> {
    try {
      const tenant = await this.tenancyContext.getTenant(true);
      return tenant?.metadata?.logoKey || null;
    } catch {
      return null;
    }
  }
}
