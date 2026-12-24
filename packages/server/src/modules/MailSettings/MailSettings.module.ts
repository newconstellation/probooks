import { Module } from '@nestjs/common';
import { MailModule } from '../Mail/Mail.module';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { CompanyMailer } from './CompanyMailer.service';
import { MailSecretCrypto } from './MailSecretCrypto';
import { MailSettingsController } from './MailSettings.controller';
import { MailSettingsService } from './MailSettings.service';

@Module({
  imports: [TenancyModule, MailModule],
  controllers: [MailSettingsController],
  providers: [MailSecretCrypto, MailSettingsService, CompanyMailer],
  exports: [MailSettingsService, CompanyMailer],
})
export class MailSettingsModule {}
