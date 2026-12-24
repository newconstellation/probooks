import { Injectable } from '@nestjs/common';
import { SecretCrypto } from '@/modules/Encryption/SecretCrypto';

/**
 * Encrypts a company's Stripe secrets at rest.
 */
@Injectable()
export class StripeSecretCrypto extends SecretCrypto {
  protected readonly keyInfo = 'probooks:stripe:secret:v1';
}
