import { InvoiceMailAttachments } from './InvoiceMailAttachments.service';

const documents = [
  { key: 'a', mimeType: 'image/jpeg', originName: 'parking.jpg' },
  { key: 'b', mimeType: 'application/msword', originName: 'notes.doc' },
  { key: 'c', mimeType: 'application/pdf', originName: null },
];
const invoicePdf = { filename: 'Invoice-1.pdf', content: Buffer.from('inv') };

function createService({ size = 10 } = {}) {
  const query: any = {
    findById: () => query,
    withGraphFetched: () => query,
    throwIfNotFound: async () => ({ attachments: documents }),
  };
  const getAttachment = {
    getAttachmentSize: jest.fn().mockResolvedValue(size),
    getAttachmentContent: jest.fn(async (key) => Buffer.from(key)),
  };
  const pdfPages = {
    toPdf: jest.fn(async (file) => file.content),
    merge: jest.fn(async (pdfs) => Buffer.concat(pdfs)),
  };
  const service = new InvoiceMailAttachments(
    getAttachment as any,
    pdfPages as any,
    (() => ({ query: () => query })) as any,
  );
  return { service, pdfPages, getAttachment };
}

const summary = (attachments) =>
  attachments.map(({ filename, content }) => [filename, content.toString()]);

describe('InvoiceMailAttachments', () => {
  it('sends only the invoice when no file is chosen', async () => {
    const { service } = createService();

    expect(summary(await service.build(1, invoicePdf, {}))).toEqual([
      ['Invoice-1.pdf', 'inv'],
    ]);
  });

  it('sends the chosen files next to the invoice', async () => {
    const { service } = createService();
    const result = await service.build(1, invoicePdf, {
      attachmentKeys: ['a', 'c'],
      attachmentsMode: 'files',
    });

    expect(summary(result)).toEqual([
      ['Invoice-1.pdf', 'inv'],
      ['parking.jpg', 'a'],
      ['Attachment-2.pdf', 'c'],
    ]);
  });

  it('adds photos and PDFs as pages, and other files separately', async () => {
    const { service } = createService();
    const result = await service.build(1, invoicePdf, {
      attachmentKeys: ['a', 'b', 'c'],
      attachmentsMode: 'pdf',
    });

    expect(summary(result)).toEqual([
      ['Invoice-1.pdf', 'invac'],
      ['notes.doc', 'b'],
    ]);
  });

  it('sends a file separately when it cannot be merged', async () => {
    const { service, pdfPages } = createService();
    pdfPages.merge.mockRejectedValueOnce(new Error('encrypted'));
    const result = await service.build(1, invoicePdf, {
      attachmentKeys: ['c'],
      attachmentsMode: 'pdf',
    });

    expect(summary(result)).toEqual([
      ['Invoice-1.pdf', 'inv'],
      ['Attachment-1.pdf', 'c'],
    ]);
  });

  it('refuses a file that is not on the invoice', async () => {
    const { service, getAttachment } = createService();

    await expect(
      service.validate(1, { attachmentKeys: ['other-company/x'] }),
    ).rejects.toMatchObject({ errorType: 'INVOICE_ATTACHMENT_UNREADABLE' });
    expect(getAttachment.getAttachmentSize).not.toHaveBeenCalled();
  });

  it('refuses files that are too large together', async () => {
    const { service } = createService({ size: 8 * 1024 * 1024 });

    await expect(
      service.validate(1, { attachmentKeys: ['a', 'b'] }),
    ).rejects.toMatchObject({ errorType: 'INVOICE_ATTACHMENTS_TOO_LARGE' });
  });
});
