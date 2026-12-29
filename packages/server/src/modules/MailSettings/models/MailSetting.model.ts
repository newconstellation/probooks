import { BaseModel } from '@/models/Model';

export class MailSetting extends BaseModel {
  id!: number;
  fromAddress!: string;
  fromName?: string | null;
  smtpHost!: string;
  smtpPort!: number;
  smtpUsername?: string | null;
  passwordEncrypted!: string;
  copyTo?: string | null;
  signature?: string | null;

  static get tableName() {
    return 'mail_settings';
  }

  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Never send the stored password to the browser.
   */
  $formatJson(json) {
    const formatted = super.$formatJson(json);
    delete formatted.passwordEncrypted;
    return formatted;
  }
}
