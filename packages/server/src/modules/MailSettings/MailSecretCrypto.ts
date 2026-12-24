import { Injectable } from '@nestjs/common';
import { SecretCrypto } from '@/modules/Encryption/SecretCrypto';

/**
 * Encrypts a company's mail password at rest.
 */
@Injectable()
export class MailSecretCrypto extends SecretCrypto {
  protected readonly keyInfo = 'probooks:mail:secret:v1';
}
