import { PublicFileUrl } from './PublicFileUrl';
import { PublicFilesController } from './PublicFiles.controller';

const config = (values: Record<string, any>) =>
  ({ get: (key: string) => values[key] }) as any;

const baseConfig = {
  'app.baseUrl': 'https://books.example.com/',
  'jwt.secret': 'test-secret',
  's3.bucket': 'probooks',
};

const paramsOf = (url: string) => {
  const q = new URL(url).searchParams;
  return {
    key: q.get('key') as string,
    exp: q.get('exp') ? Number(q.get('exp')) : undefined,
    name: q.get('name') || undefined,
    sig: q.get('sig') as string,
  };
};

describe('PublicFileUrl', () => {
  const service = new PublicFileUrl(config(baseConfig));

  it('builds a permanent logo link on the public app address', () => {
    const url = service.getLogoUrl('org1/abc');
    expect(url.startsWith('https://books.example.com/api/public/files?')).toBe(
      true,
    );
    const params = paramsOf(url);
    expect(params.key).toBe('org1/abc');
    expect(params.exp).toBeUndefined();
    expect(service.verify(params)).toBe(true);
  });

  it('rejects a link whose key or name was changed', () => {
    const params = paramsOf(service.getDownloadUrl('org1/abc', 'r.jpg'));
    expect(service.verify(params)).toBe(true);
    expect(service.verify({ ...params, key: 'org1/other' })).toBe(false);
    expect(service.verify({ ...params, name: 'x.html' })).toBe(false);
    expect(service.verify({ ...params, sig: '' })).toBe(false);
  });

  it('rejects an expired download link', () => {
    const params = paramsOf(service.getDownloadUrl('org1/abc', 'r.jpg', -10));
    expect(service.verify(params)).toBe(false);
  });

  it('rejects links signed with another secret', () => {
    const other = new PublicFileUrl(
      config({ ...baseConfig, 'jwt.secret': 'x' }),
    );
    expect(service.verify(paramsOf(other.getLogoUrl('org1/abc')))).toBe(false);
  });

  it('turns the proxy on only with S3_PROXY_FILES', () => {
    expect(service.isProxyEnabled).toBe(false);
    expect(
      new PublicFileUrl(config({ 's3.proxyFiles': true })).isProxyEnabled,
    ).toBe(true);
  });
});

describe('PublicFilesController', () => {
  const service = new PublicFileUrl(config(baseConfig));
  const makeRes = () => {
    const out: any = { headers: {}, statusCode: 200 };
    out.setHeader = (k: string, v: string) => (out.headers[k] = v);
    out.status = (c: number) => ((out.statusCode = c), out);
    out.send = (b: string) => ((out.body = b), out);
    return out;
  };
  const s3 = (contentType: string) =>
    ({
      send: jest.fn().mockResolvedValue({
        ContentType: contentType,
        ContentLength: 3,
        Body: { pipe: jest.fn() },
      }),
    }) as any;

  it('serves a logo image inline with caching', async () => {
    const client = s3('image/png');
    const ctrl = new PublicFilesController(service, config(baseConfig), client);
    const p = paramsOf(service.getLogoUrl('org1/logo'));
    const res = makeRes();
    await ctrl.getFile(p.key, undefined as any, undefined as any, p.sig, res);
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Disposition']).toBe('inline');
    expect(res.headers['Content-Type']).toBe('image/png');
    expect(res.headers['Content-Security-Policy']).toContain('sandbox');
  });

  it('forces a download for files that are not images', async () => {
    const client = s3('text/html');
    const ctrl = new PublicFilesController(service, config(baseConfig), client);
    const p = paramsOf(service.getLogoUrl('org1/page'));
    const res = makeRes();
    await ctrl.getFile(p.key, undefined as any, undefined as any, p.sig, res);
    expect(res.headers['Content-Disposition']).toMatch(/^attachment/);
  });

  it('returns 404 for a bad signature without touching storage', async () => {
    const client = s3('image/png');
    const ctrl = new PublicFilesController(service, config(baseConfig), client);
    const res = makeRes();
    await ctrl.getFile(
      'org1/logo',
      undefined as any,
      undefined as any,
      'nope',
      res,
    );
    expect(res.statusCode).toBe(404);
    expect(client.send).not.toHaveBeenCalled();
  });
});
