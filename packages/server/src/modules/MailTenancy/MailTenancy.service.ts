import { MailSettingsService } from '../MailSettings/MailSettings.service';
import { Injectable } from '@nestjs/common';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class MailTenancy {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly config: ConfigService,
    private readonly mailSettings: MailSettingsService,
  ) {}

  /**
   * Retrieves the senders mails of the given tenant.
   */
  public async senders() {
    const tenantMetadata = await this.tenancyContext.getTenantMetadata();
    const setting = await this.mailSettings.find();
    const from = this.config.get('mail.from');

    const fromAddress =
      setting?.fromAddress ?? (typeof from === 'string' ? from : from?.address);

    return [
      {
        mail: fromAddress,
        label: setting?.fromName || tenantMetadata.name,
        primary: true,
      },
    ].filter((item) => item.mail);
  }
}
