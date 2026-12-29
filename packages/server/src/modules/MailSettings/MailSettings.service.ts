import { Inject, Injectable } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { ServiceError } from '../Items/ServiceError';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { ERRORS } from './constants';
import {
  MailSettingsResponseDto,
  SaveMailSettingsDto,
} from './dtos/MailSettings.dto';
import { MailSecretCrypto } from './MailSecretCrypto';
import { MailSetting } from './models/MailSetting.model';

const TIMEOUT_MS = 15_000;

type Connection = Pick<
  MailSetting,
  'fromAddress' | 'smtpHost' | 'smtpPort' | 'smtpUsername'
>;

@Injectable()
export class MailSettingsService {
  constructor(
    private readonly crypto: MailSecretCrypto,
    private readonly tenancyContext: TenancyContext,

    @Inject(MailSetting.name)
    private readonly mailSettingModel: TenantModelProxy<typeof MailSetting>,
  ) {}

  /**
   * Retrieves the company's own mail settings, if it set any.
   */
  public async find(): Promise<MailSetting | undefined> {
    return this.mailSettingModel().query().orderBy('id').first();
  }

  /**
   * Retrieves the settings for the preferences page. The password stays here.
   */
  public async getSettings(): Promise<MailSettingsResponseDto> {
    const setting = await this.find();
    // Copies go to the person setting this up, unless they say otherwise.
    const copyTo = setting
      ? setting.copyTo
      : (await this.tenancyContext.getSystemUser())?.email;

    return {
      connected: !!setting,
      fromAddress: setting?.fromAddress ?? '',
      fromName: setting?.fromName ?? '',
      smtpHost: setting?.smtpHost ?? '',
      smtpPort: setting?.smtpPort ?? 587,
      smtpUsername: setting?.smtpUsername ?? '',
      copyTo: copyTo ?? '',
      signature: setting?.signature ?? '',
    };
  }

  /**
   * Saves the settings, once the mail server has accepted the sign-in.
   */
  public async save(dto: SaveMailSettingsDto): Promise<void> {
    const existing = await this.find();
    const password = this.cleanPassword(dto);

    const values = {
      fromAddress: dto.fromAddress.trim(),
      fromName: dto.fromName?.trim() || null,
      smtpHost: dto.smtpHost.trim().toLowerCase(),
      smtpPort: dto.smtpPort,
      smtpUsername: dto.smtpUsername?.trim() || null,
      copyTo: dto.copyTo?.trim() || null,
      signature: dto.signature?.trim() || null,
    };
    const signInChanged =
      !existing ||
      existing.smtpHost !== values.smtpHost ||
      this.username(existing) !== this.username(values);

    // A saved password only ever goes to the server and account it was given for.
    if (!password && signInChanged) {
      throw new ServiceError(
        ERRORS.MAIL_PASSWORD_REQUIRED,
        'Enter the app password for this email account.',
      );
    }
    if (password || existing.smtpPort !== values.smtpPort) {
      await this.verify(
        this.createTransporter(
          values,
          password || this.crypto.decrypt(existing.passwordEncrypted),
        ),
      );
    }
    const row = {
      ...values,
      ...(password ? { passwordEncrypted: this.crypto.encrypt(password) } : {}),
    };
    if (existing) {
      await this.mailSettingModel().query().findById(existing.id).patch(row);
    } else {
      await this.mailSettingModel().query().insert(row);
    }
  }

  /**
   * Disconnects the company's email account.
   */
  public async remove(): Promise<void> {
    await this.mailSettingModel().query().delete();
  }

  /**
   * Creates the transporter of the given saved settings.
   */
  public transporterOf(setting: MailSetting): Transporter {
    return this.createTransporter(
      setting,
      this.crypto.decrypt(setting.passwordEncrypted),
    );
  }

  private createTransporter(connection: Connection, pass: string): Transporter {
    const secure = connection.smtpPort === 465;

    return createTransport({
      host: connection.smtpHost,
      port: connection.smtpPort,
      secure,
      requireTLS: !secure,
      auth: { user: this.username(connection), pass },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS * 2,
    });
  }

  private username(connection: Connection): string {
    return connection.smtpUsername || connection.fromAddress;
  }

  /**
   * Google shows app passwords in groups with spaces that are not part of it.
   */
  private cleanPassword(dto: SaveMailSettingsDto): string {
    const password = dto.password?.trim() ?? '';

    return dto.smtpHost.trim().toLowerCase() === 'smtp.gmail.com'
      ? password.replace(/\s+/g, '')
      : password;
  }

  private async verify(transporter: Transporter): Promise<void> {
    try {
      await transporter.verify();
    } catch (error) {
      console.error('Mail settings check failed:', error?.message);

      if (error?.code === 'EAUTH') {
        throw new ServiceError(
          ERRORS.MAIL_SIGN_IN_FAILED,
          'The email service refused the sign-in. Check the address, and that the password is an app password rather than the normal one.',
        );
      }
      throw new ServiceError(
        ERRORS.MAIL_SERVER_UNREACHABLE,
        'Could not reach the email service. Check the server name and port, then try again.',
      );
    }
  }
}
