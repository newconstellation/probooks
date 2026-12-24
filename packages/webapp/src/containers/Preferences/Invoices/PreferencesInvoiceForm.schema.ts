import intl from 'react-intl-universal';
import * as Yup from 'yup';

// Built on use, once the labels' translations are loaded.
export const getPreferencesInvoiceFormSchema = () =>
  Yup.object().shape({
    termsConditions: Yup.string().optional(),
    customerNotes: Yup.string().optional(),
    serviceLines: Yup.boolean().optional(),
    overtimeAfter: Yup.number()
      .positive()
      .max(24)
      .required()
      .label(intl.get('pref.invoices.overtimeAfter.field')),
    doubleTimeAfter: Yup.number()
      .min(Yup.ref('overtimeAfter'))
      .max(24)
      .required()
      .label(intl.get('pref.invoices.doubleTimeAfter.field')),
    paymentDetails: Yup.string()
      .max(1000)
      .optional()
      .label(intl.get('pref.invoices.paymentDetails.field')),
  });
