import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'crypto';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

/**
 * Encrypts secrets at rest with AES-256-GCM, keyed from APP_JWT_SECRET. Each
 * kind of secret has its own subclass, and so its own derived key. Stored as
 * `v1:<iv>:<auth tag>:<ciphertext>` (base64url).
 */
@Injectable()
export abstract class SecretCrypto {
  /** Separates the derived key of one kind of secret from the others. */
  protected abstract readonly keyInfo: string;

  constructor(private readonly configService: ConfigService) {}

  public encrypt(plainText: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.getKey(), iv);
    const cipherText = Buffer.concat([
      cipher.update(plainText, 'utf8'),
      cipher.final(),
    ]);
    return [
      VERSION,
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      cipherText.toString('base64url'),
    ].join(':');
  }

  public decrypt(value: string): string {
    const [version, iv, tag, cipherText] = String(value).split(':');

    if (version !== VERSION || !iv || !tag || cipherText === undefined) {
      throw new Error('Unsupported secret format.');
    }
    const decipher = createDecipheriv(
      ALGORITHM,
      this.getKey(),
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));

    return Buffer.concat([
      decipher.update(Buffer.from(cipherText, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  private getKey(): Buffer {
    const material = this.configService.get<string>('jwt.secret');
    if (!material) {
      throw new Error('APP_JWT_SECRET is not configured.');
    }
    return Buffer.from(
      hkdfSync('sha256', material, Buffer.alloc(0), this.keyInfo, 32),
    );
  }
}
