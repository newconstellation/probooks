import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface PublicFileUrlParams {
  key: string;
  /** Unix time (seconds) after which the link stops working. */
  exp?: number;
  /** File name to download as. Set it to force a download. */
  name?: string;
  sig: string;
}

/**
 * Builds links to stored files that are served by the API itself
 * (see PublicFilesController) instead of directly by the S3 storage.
 *
 * Probooks keeps files in a storage service that is only reachable inside
 * the server's network, so browsers and email clients can't open its
 * presigned links. The links built here go through the public app address
 * and are signed with the app secret, so only links the server handed out
 * work.
 */
@Injectable()
export class PublicFileUrl {
  constructor(private readonly configService: ConfigService) {}

  /**
   * A permanent link to a company logo. Used on invoices, PDFs and emails,
   * where the link has to keep working for as long as the email exists.
   * @param {string} key - The storage key of the logo.
   */
  public getLogoUrl(key: string): string {
    return this.buildUrl({ key });
  }

  /**
   * A short-lived link that downloads the file with its original name.
   * @param {string} key - The storage key.
   * @param {string} name - The file name to download as.
   * @param {number} expiresIn - Seconds the link stays valid.
   */
  public getDownloadUrl(key: string, name?: string, expiresIn = 300): string {
    const exp = Math.floor(Date.now() / 1000) + expiresIn;
    return this.buildUrl({ key, exp, name: name || 'download' });
  }

  /**
   * Whether attachment downloads should go through the API instead of
   * presigned storage links. On when S3_PROXY_FILES=true.
   */
  public get isProxyEnabled(): boolean {
    return this.configService.get('s3.proxyFiles') === true;
  }

  /**
   * Checks the signature and expiry of the given link parameters.
   */
  public verify(params: PublicFileUrlParams): boolean {
    if (!params.key || !params.sig) return false;
    if (params.exp && params.exp < Math.floor(Date.now() / 1000)) return false;

    const expected = Buffer.from(this.sign(params));
    const given = Buffer.from(String(params.sig));

    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private buildUrl(params: Omit<PublicFileUrlParams, 'sig'>): string {
    const query = new URLSearchParams({ key: params.key });
    if (params.exp) query.set('exp', String(params.exp));
    if (params.name) query.set('name', params.name);
    query.set('sig', this.sign(params));

    const baseUrl = (this.configService.get<string>('app.baseUrl') || '')
      .trim()
      .replace(/\/+$/, '');

    return `${baseUrl}/api/public/files?${query.toString()}`;
  }

  private sign(params: Omit<PublicFileUrlParams, 'sig'>): string {
    const secret = this.configService.get<string>('jwt.secret') || '';
    const payload = [
      'probooks-file-v1',
      params.key,
      params.exp ? String(params.exp) : '',
      params.name || '',
    ].join('\n');

    return createHmac('sha256', secret)
      .update(payload)
      .digest('base64url')
      .slice(0, 32);
  }
}
