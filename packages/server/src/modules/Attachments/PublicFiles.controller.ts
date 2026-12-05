import { Readable } from 'node:stream';
import { Response } from 'express';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Controller, Get, Inject, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { PublicRoute } from '@/modules/Auth/guards/jwt.guard';
import { S3_CLIENT } from '../S3/S3.module';
import { PublicFileUrl } from './PublicFileUrl';

const INLINE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
]);

/**
 * Serves files from storage through links signed by PublicFileUrl.
 * Logo links never expire so emails keep showing the logo; download links
 * expire after a few minutes.
 */
@Controller('public/files')
@ApiExcludeController()
@PublicRoute()
export class PublicFilesController {
  constructor(
    private readonly publicFileUrl: PublicFileUrl,
    private readonly configService: ConfigService,
    @Inject(S3_CLIENT) private readonly s3: S3Client,
  ) {}

  @Get()
  async getFile(
    @Query('key') key: string,
    @Query('exp') exp: string,
    @Query('name') name: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    const params = { key, exp: exp ? Number(exp) : undefined, name, sig };

    if (!this.publicFileUrl.verify(params)) {
      return res.status(404).send('Not found');
    }
    let object;
    try {
      object = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.configService.get('s3.bucket'),
          Key: key,
        }),
      );
    } catch {
      return res.status(404).send('Not found');
    }
    const contentType = (object.ContentType || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();

    res.setHeader('Content-Type', contentType);
    if (object.ContentLength) {
      res.setHeader('Content-Length', String(object.ContentLength));
    }
    // Files here were uploaded by users, so never let one run as a page.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    );
    if (!name && INLINE_TYPES.has(contentType)) {
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    } else {
      const fileName = name || 'download';
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
    }
    (object.Body as Readable).pipe(res);
  }
}
