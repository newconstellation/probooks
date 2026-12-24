import { formatWorkHours, formatWorkRates } from '@bigcapital/utils';
import { Transformer } from '../Transformer/Transformer';
import { ItemEntry } from './models/ItemEntry';

interface ItemEntryTransformerContext {
  currencyCode: string;
}

export class ItemEntryTransformer extends Transformer<
  object,
  ItemEntryTransformerContext
> {
  /**
   * Include these attributes to item entry object.
   * @returns {Array}
   */
  public includeAttributes = (): string[] => {
    return [
      'serviceDateFormatted',
      'workHoursFormatted',
      'workRatesFormatted',
      'quantityFormatted',
      'rateFormatted',
      'discountFormatted',
      'totalFormatted',
    ];
  };

  /**
   * Retrieves the formatted service date of item entry.
   * @param {IItemEntry} entry
   * @returns {string}
   */
  protected serviceDateFormatted = (entry: ItemEntry): string => {
    return this.formatDate(entry.serviceDate);
  };

  /**
   * Retrieves the formatted hours worked of item entry.
   * @param {IItemEntry} entry
   * @returns {string}
   */
  protected workHoursFormatted = (entry: ItemEntry): string => {
    return formatWorkHours(entry.workStart, entry.workEnd);
  };

  /**
   * Retrieves how the hours worked are billed, one text per rate.
   * @param {IItemEntry} entry
   * @returns {string[]}
   */
  protected workRatesFormatted = (entry: ItemEntry): string[] => {
    return formatWorkRates(entry, (amount) =>
      this.formatMoney(amount, { currencyCode: this.context.currencyCode }),
    );
  };

  /**
   * Retrieves the formatted quantitty of item entry.
   * @param {IItemEntry} entry
   * @returns {string}
   */
  protected quantityFormatted = (entry: ItemEntry): string => {
    return this.formatNumber(entry.quantity, { money: false });
  };

  /**
   * Retrieves the formatted rate of item entry.
   * @param {IItemEntry} itemEntry -
   * @returns {string}
   */
  protected rateFormatted = (entry: ItemEntry): string => {
    return this.formatNumber(entry.rate, {
      currencyCode: this.context.currencyCode,
      money: false,
    });
  };

  /**
   * Retrieves the formatted discount amount of item entry.
   * @param {IItemEntry} entry
   * @returns {string}
   */
  protected discountFormatted = (entry: ItemEntry): string => {
    return this.formatNumber(entry.discountAmount, {
      currencyCode: this.context.currencyCode,
      excerptZero: true,
    });
  };

  /**
   * Retrieves the formatted total of item entry.
   * @param {IItemEntry} entry
   * @returns {string}
   */
  protected totalFormatted = (entry: ItemEntry): string => {
    return this.formatNumber(entry.total, {
      currencyCode: this.context.currencyCode,
      money: false,
    });
  };
}
