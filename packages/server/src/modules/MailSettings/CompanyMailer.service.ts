import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServiceError } from '../Items/ServiceError';
import { Mail } from '../Mail/Mail';
import { MailTransporter } from '../Mail/MailTransporter.service';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { ERRORS } from './constants';
import { MailSettingsService } from './MailSettings.service';
import { MailSetting } from './models/MailSetting.model';
import { addCopyTo, applySignature } from './utils';

/**
 * Sends a company's mail from its own email account, or from the server's
 * account when the company has not set one up.
 */
@Injectable()
export class CompanyMailer {
  constructor(
    private readonly mailSettings: MailSettingsService,
    private readonly mailTransporter: MailTransporter,
    private readonly tenancyContext: TenancyContext,
    private readonly config: ConfigService,
  ) {}

  /**
   * Sends mail to a client, with the copy the company always wants.
   */
  public async sendToClient(mail: Mail): Promise<void> {
    const setting = await this.mailSettings.find();

    mail.setBCC(addCopyTo(setting?.copyTo, mail));
    await this.deliver(mail, setting);
  }

  /**
   * Sends mail that is not to a client, such as an invite, without a copy.
   */
  public async send(mail: Mail): Promise<void> {
    await this.deliver(mail, await this.mailSettings.find());
  }

  /**
   * Refuses early when there is no account to send from, as the mail itself
   * goes out in the background where nobody would see the failure.
   */
  public async assertCanSend(): Promise<void> {
    if (this.config.get('mail.host') || (await this.mailSettings.find())) {
      return;
    }
    throw new ServiceError(
      ERRORS.MAIL_NOT_SET_UP,
      'Email is not set up for this company yet. Add it in Preferences > Email.',
    );
  }

  /**
   * Sends a test email to the person who gets the copies.
   * @returns {Promise<string>} Where it went.
   */
  public async sendTest(): Promise<string> {
    const setting = await this.mailSettings.find();
    if (!setting) {
      throw new ServiceError(
        ERRORS.MAIL_NOT_SET_UP,
        'Save the email settings first.',
      );
    }
    const { name } = await this.tenancyContext.getTenantMetadata();
    const sentTo = setting.copyTo || setting.fromAddress;
    const text = applySignature(
      `Hi,\n\nThis is a test from Probooks. ${name} can now email invoices from ${setting.fromAddress}.\n\nThanks,\n{Company Name}`,
      setting.signature,
    ).replace('{Company Name}', name);

    const mail = new Mail()
      .setSubject(`Test email from ${name}`)
      .setTo(sentTo)
      .setContent(textToHtml(text));

    try {
      await this.deliver(mail, setting);
    } catch (error) {
      console.error('Failed to send the test mail:', error?.message);
      throw new ServiceError(
        ERRORS.MAIL_SEND_FAILED,
        `The email service did not accept the email: ${error?.message}`,
      );
    }
    return sentTo;
  }

  private async deliver(mail: Mail, setting?: MailSetting): Promise<void> {
    if (!setting) {
      await this.mailTransporter.send(mail);
      return;
    }
    const metadata = await this.tenancyContext.getTenantMetadata();
    mail.setFrom({
      name: setting.fromName || metadata.name,
      address: setting.fromAddress,
    });
    const transporter = this.mailSettings.transporterOf(setting);
    try {
      await transporter.sendMail(mail.mailOptions);
    } finally {
      transporter.close();
    }
  }
}

function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<p style="font-family: sans-serif">${escaped.replace(/\n/g, '<br />')}</p>`;
}
