import { Inject, Injectable } from '@nestjs/common';
import { extension } from 'mime-types';
import { GetAttachment } from '@/modules/Attachments/GetAttachment';
import { Document } from '@/modules/ChromiumlyTenancy/models/Document';
import {
  PageFile,
  PdfPages,
} from '@/modules/ChromiumlyTenancy/PdfPages.service';
import { ServiceError } from '@/modules/Items/ServiceError';
import { MailAttachmentContent } from '@/modules/MailNotification/MailNotification.types';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { ERRORS } from '../constants';
import { SaleInvoice } from '../models/SaleInvoice';
import { SendInvoiceMailDTO } from '../SaleInvoice.types';

/**
 * iCloud refuses emails over 20 MB, and files grow by a third inside an email.
 */
export const MAX_ATTACHED_BYTES = 14 * 1024 * 1024;

type Selection = Pick<
  SendInvoiceMailDTO,
  'attachmentKeys' | 'attachmentsMode' | 'attachPdf'
>;

/**
 * The files uploaded to an invoice that go out with its email.
 */
@Injectable()
export class InvoiceMailAttachments {
  constructor(
    private readonly getAttachment: GetAttachment,
    private readonly pdfPages: PdfPages,

    @Inject(SaleInvoice.name)
    private readonly saleInvoiceModel: TenantModelProxy<typeof SaleInvoice>,
  ) {}

  /**
   * Refuses files that cannot be sent while the user is still there to see it,
   * as the email itself goes out in the background.
   */
  public async validate(invoiceId: number, selection: Selection) {
    const documents = await this.getSelected(invoiceId, selection);
    const sizes = await Promise.all(
      documents.map(async (document) => {
        try {
          return await this.getAttachment.getAttachmentSize(document.key);
        } catch (error) {
          console.error('Invoice attachment is not readable:', error?.message);
          throw new ServiceError(
            ERRORS.INVOICE_ATTACHMENT_UNREADABLE,
            `Could not read ${document.originName || 'an uploaded file'}. Untick it, or upload it again.`,
          );
        }
      }),
    );
    if (sizes.reduce((sum, size) => sum + size, 0) > MAX_ATTACHED_BYTES) {
      throw new ServiceError(
        ERRORS.INVOICE_ATTACHMENTS_TOO_LARGE,
        'The chosen files are over 14 MB together, which email services refuse. Untick some of them.',
      );
    }
  }

  /**
   * Builds the email's attachments: the invoice PDF, and the chosen files as
   * extra pages of that PDF or next to it.
   */
  public async build(
    invoiceId: number,
    invoicePdf: MailAttachmentContent | null,
    selection: Selection,
  ): Promise<MailAttachmentContent[]> {
    const documents = await this.getSelected(invoiceId, selection);
    const files: PageFile[] = [];

    for (const [index, document] of documents.entries()) {
      files.push({
        filename: fileName(document, index),
        mimeType: document.mimeType,
        content: await this.getAttachment.getAttachmentContent(document.key),
      });
    }
    const separate: MailAttachmentContent[] = [];
    let pdf = invoicePdf;

    for (const file of files) {
      if (
        pdf &&
        selection.attachmentsMode === 'pdf' &&
        PdfPages.supports(file.mimeType)
      ) {
        try {
          pdf = {
            ...pdf,
            content: await this.pdfPages.merge([
              pdf.content,
              await this.pdfPages.toPdf(file),
            ]),
          };
          continue;
        } catch (error) {
          // A locked or damaged file still reaches the client, on its own.
          console.error('Could not add a file to the PDF:', error?.message);
        }
      }
      separate.push({ filename: file.filename, content: file.content });
    }
    return [...(pdf ? [pdf] : []), ...separate];
  }

  /**
   * Retrieves the chosen files, which must be this invoice's own.
   */
  private async getSelected(
    invoiceId: number,
    { attachmentKeys }: Selection,
  ): Promise<Document[]> {
    const keys = Array.isArray(attachmentKeys) ? attachmentKeys : [];
    if (!keys.length) return [];

    const invoice = await this.saleInvoiceModel()
      .query()
      .findById(invoiceId)
      .withGraphFetched('attachments')
      .throwIfNotFound();
    const selected = invoice.attachments.filter((document) =>
      keys.includes(document.key),
    );
    if (selected.length !== new Set(keys).size) {
      throw new ServiceError(
        ERRORS.INVOICE_ATTACHMENT_UNREADABLE,
        'A chosen file is no longer on this invoice. Close this and try again.',
      );
    }
    return selected;
  }
}

function fileName(document: Document, index: number): string {
  if (document.originName) return document.originName;

  const suffix = extension(document.mimeType);
  return `Attachment-${index + 1}${suffix ? `.${suffix}` : ''}`;
}
