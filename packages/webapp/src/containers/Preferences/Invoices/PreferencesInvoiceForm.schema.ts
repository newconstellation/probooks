import * as Yup from 'yup';

const Schema = Yup.object().shape({
  termsConditions: Yup.string().optional(),
  customerNotes: Yup.string().optional(),
  serviceLines: Yup.boolean().optional(),
});

export const PreferencesInvoiceFormSchema = Schema;
