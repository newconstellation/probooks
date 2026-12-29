import { Injectable } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { SaleInvoicePdf } from '../queries/SaleInvoicePdf.service';
import { SendSaleInvoiceMailCommon } from './SendInvoiceInvoiceMailCommon.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { mergeAndValidateMailOptions } from '@/modules/MailNotification/utils';
import {
  SaleInvoiceMailOptions,
  SendInvoiceMailDTO,
  SendSaleInvoiceMailJobPayload,
} from '../SaleInvoice.types';
import { ISaleInvoiceMailSend } from '../SaleInvoice.types';
import { InvoiceMailAttachments } from './InvoiceMailAttachments.service';
import { Mail } from '@/modules/Mail/Mail';
import { CompanyMailer } from '@/modules/MailSettings/CompanyMailer.service';
import { SendSaleInvoiceMailJob, SendSaleInvoiceQueue } from '../constants';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class SendSaleInvoiceMail {
  /**
   * @param {SaleInvoicePdf} invoicePdf - Sale invoice pdf service.
   * @param {SendSaleInvoiceMailCommon} invoiceMail - Sale invoice mail service.
   * @param {EventEmitter2} eventEmitter - Event emitter.
   * @param {CompanyMailer} companyMailer - Sends from the company's own account.
   */
  constructor(
    private readonly invoicePdf: SaleInvoicePdf,
    private readonly invoiceMail: SendSaleInvoiceMailCommon,
    private readonly eventEmitter: EventEmitter2,
    private readonly companyMailer: CompanyMailer,
    private readonly mailAttachments: InvoiceMailAttachments,
    private readonly tenancyContect: TenancyContext,

    @InjectQueue(SendSaleInvoiceQueue) private readonly sendInvoiceQueue: Queue,
  ) {}

  /**
   * Sends the invoice mail of the given sale invoice.
   * @param {number} saleInvoiceId - Sale invoice id.
   * @param {SendInvoiceMailDTO} messageDTO - Message DTO.
   */
  public async triggerMail(
    saleInvoiceId: number,
    messageOptions: SendInvoiceMailDTO,
    jobOptions?: JobsOptions,
  ) {
    await this.companyMailer.assertCanSend();
    await this.mailAttachments.validate(saleInvoiceId, messageOptions);

    const tenant = await this.tenancyContect.getTenant();
    const user = await this.tenancyContect.getSystemUser();

    const organizationId = tenant.organizationId;
    const userId = user.id;

    const payload = {
      saleInvoiceId,
      messageOptions,
      userId,
      organizationId,
    } as SendSaleInvoiceMailJobPayload;

    await this.sendInvoiceQueue.add(
      SendSaleInvoiceMailJob,
      payload,
      jobOptions,
    );

    // Triggers the event `onSaleInvoicePreMailSend`.
    await this.eventEmitter.emitAsync(events.saleInvoice.onPreMailSend, {
      saleInvoiceId,
      messageOptions,
    } as ISaleInvoiceMailSend);
  }

  /**
   * Retrieves the formatted mail options.
   * @param {number} saleInvoiceId
   * @param {SendInvoiceMailDTO} messageOptions
   * @returns {Promise<SaleInvoiceMailOptions>}
   */
  async getFormattedMailOptions(
    saleInvoiceId: number,
    messageOptions: SendInvoiceMailDTO,
  ): Promise<SaleInvoiceMailOptions> {
    const defaultMessageOptions =
      await this.invoiceMail.getInvoiceMailOptions(saleInvoiceId);

    // Merges message options with default options and parses the options values.
    const parsedMessageOptions = mergeAndValidateMailOptions(
      defaultMessageOptions,
      messageOptions,
    );
    return this.invoiceMail.formatInvoiceMailOptions(
      saleInvoiceId,
      parsedMessageOptions,
    );
  }

  private async getInvoicePdf(saleInvoiceId: number) {
    const [content, filename] =
      await this.invoicePdf.getSaleInvoicePdf(saleInvoiceId);

    return { filename: `${filename}.pdf`, content };
  }

  /**
   * Triggers the mail invoice.
   * @param {number} saleInvoiceId - Sale invoice id.
   * @param {SendInvoiceMailDTO} messageDTO - Message options.
   * @returns {Promise<void>}
   */
  public async sendMail(
    saleInvoiceId: number,
    messageOptions: SendInvoiceMailDTO,
  ) {
    const formattedMessageOptions = await this.getFormattedMailOptions(
      saleInvoiceId,
      messageOptions,
    );
    const mail = new Mail()
      .setSubject(formattedMessageOptions.subject)
      .setTo(formattedMessageOptions.to)
      .setCC(formattedMessageOptions.cc)
      .setBCC(formattedMessageOptions.bcc)
      .setContent(formattedMessageOptions.message);

    // Attaches the invoice document and the chosen uploaded files.
    mail.setAttachments(
      await this.mailAttachments.build(
        saleInvoiceId,
        formattedMessageOptions.attachInvoice &&
          messageOptions.attachPdf !== false
          ? await this.getInvoicePdf(saleInvoiceId)
          : null,
        messageOptions,
      ),
    );
    const eventPayload = {
      saleInvoiceId,
      messageOptions,
      formattedMessageOptions,
    } as ISaleInvoiceMailSend;

    // Triggers the event `onSaleInvoiceSend`.
    await this.eventEmitter.emitAsync(
      events.saleInvoice.onMailSend,
      eventPayload,
    );

    try {
      await this.companyMailer.sendToClient(mail);
    } catch (error) {
      console.error('Failed to send invoice mail:', error);
      throw error;
    }

    // Triggers the event `onSaleInvoiceSend`.
    await this.eventEmitter.emitAsync(
      events.saleInvoice.onMailSent,
      eventPayload,
    );
  }
}
