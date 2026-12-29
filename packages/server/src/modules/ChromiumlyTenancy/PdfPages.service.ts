import { Injectable } from '@nestjs/common';
import axios from 'axios';
import * as FormData from 'form-data';
import { Chromiumly } from '@/libs/chromiumly/Chromiumly';

export interface PageFile {
  filename: string;
  mimeType: string;
  content: Buffer;
}

const IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
];

const PAGE_STYLE = `
  @page { size: Letter; margin: 0; }
  body { margin: 0; }
  img { display: block; width: 7.5in; height: 10in; margin: 0.5in; object-fit: contain; }
`;

// Redraws the image upright at print size. Phone photos are stored sideways, and
// Chromium would otherwise put them in the PDF uncompressed, many times larger.
const PAGE_SCRIPT = `
  const image = document.querySelector('img');
  const redraw = async () => {
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, 2000 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.src = canvas.toDataURL('image/jpeg', 0.85);
    await image.decode();
    window.pageReady = true;
  };
  redraw();
`;

/**
 * Puts images and PDFs behind another PDF as extra pages. The files go straight
 * to Gotenberg and never through the public documents folder.
 */
@Injectable()
export class PdfPages {
  /**
   * Whether a file of this type can be a page in a PDF.
   */
  public static supports(mimeType: string): boolean {
    return mimeType === 'application/pdf' || IMAGE_TYPES.includes(mimeType);
  }

  /**
   * Converts the given file to a PDF. A PDF is returned as it is.
   */
  public async toPdf(file: PageFile): Promise<Buffer> {
    if (file.mimeType === 'application/pdf') return file.content;

    const image = `data:${file.mimeType};base64,${file.content.toString('base64')}`;
    const data = new FormData();
    data.append(
      'files',
      Buffer.from(
        `<!DOCTYPE html><html><head><style>${PAGE_STYLE}</style></head><body><img src="${image}"><script>${PAGE_SCRIPT}</script></body></html>`,
      ),
      { filename: 'index.html' },
    );
    data.append('preferCssPageSize', 'true');
    // An image that cannot be read never gets ready, which fails the request.
    data.append('waitForExpression', 'window.pageReady === true');

    return this.post(
      `${Chromiumly.CHROMIUM_PATH}/${Chromiumly.CHROMIUM_ROUTES.html}`,
      data,
    );
  }

  /**
   * Merges the given PDFs in order.
   */
  public async merge(pdfs: Buffer[]): Promise<Buffer> {
    const data = new FormData();
    // Gotenberg merges in the alphabetical order of the file names.
    pdfs.forEach((pdf, index) => {
      data.append('files', pdf, {
        filename: `${String(index).padStart(4, '0')}.pdf`,
      });
    });
    return this.post(
      `${Chromiumly.PDF_ENGINES_PATH}/${Chromiumly.PDF_ENGINE_ROUTES.merge}`,
      data,
    );
  }

  private async post(path: string, data: FormData): Promise<Buffer> {
    const response = await axios.post(
      `${Chromiumly.GOTENBERG_ENDPOINT}/${path}`,
      data,
      {
        headers: data.getHeaders(),
        responseType: 'arraybuffer',
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      },
    );
    return Buffer.from(response.data);
  }
}
