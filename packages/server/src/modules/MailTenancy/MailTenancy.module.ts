import { MailSettingsModule } from '../MailSettings/MailSettings.module';
import { Module } from '@nestjs/common';
import { MailTenancy } from './MailTenancy.service';
import { TenancyModule } from '../Tenancy/Tenancy.module';

@Module({
  imports: [TenancyModule, MailSettingsModule],
  providers: [MailTenancy],
  exports: [MailTenancy],
})
export class MailTenancyModule {}
