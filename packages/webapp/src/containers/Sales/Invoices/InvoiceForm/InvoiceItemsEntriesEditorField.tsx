import { FastField } from 'formik';
import React from 'react';
import { useInvoiceFormContext } from './InvoiceFormProvider';
import { entriesFieldShouldUpdate, getInvoiceLineColumns } from './utils';
import type { InvoiceFormValues } from './utils';
import type { FieldProps } from 'formik';
import { ItemsEntriesTable } from '@/containers/Entries/ItemsEntriesTable';
import { ITEM_TYPE } from '@/containers/Entries/utils';
import { TaxType } from '@/interfaces/TaxRates';

/**
 * Invoice items entries editor field.
 */
export function InvoiceItemsEntriesEditorField() {
  const { items, taxRates, isServiceLines, invoiceSettings } =
    useInvoiceFormContext();

  return (
    <FastField
      name={'entries'}
      items={items}
      taxRates={taxRates}
      shouldUpdate={entriesFieldShouldUpdate}
    >
      {({
        form: { values, initialValues, setFieldValue },
        field: { value },
        meta: { error },
      }: FieldProps<any[], InvoiceFormValues>) => (
        <ItemsEntriesTable
          value={value}
          onChange={(entries) => {
            setFieldValue('entries', entries);
          }}
          items={items}
          taxRates={taxRates}
          itemType={ITEM_TYPE.SELLABLE}
          errors={error}
          linesNumber={4}
          currencyCode={values.currencyCode}
          isInclusiveTax={values.inclusiveExclusiveTax === TaxType.Inclusive}
          batchMode="sale"
          enableReorder
          workHoursDefaults={invoiceSettings}
          {...getInvoiceLineColumns(isServiceLines, initialValues.entries)}
        />
      )}
    </FastField>
  );
}
