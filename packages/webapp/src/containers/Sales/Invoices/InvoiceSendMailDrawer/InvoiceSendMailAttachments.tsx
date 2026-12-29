import {
  Button,
  Checkbox,
  FormGroup,
  Radio,
  RadioGroup,
} from '@blueprintjs/core';
import { useSendInvoiceMailForm } from './_hooks';
import { InvoiceSendMailFormValues } from './_types';
import { useInvoiceSendMailBoot } from './InvoiceSendMailContentBoot';
import { formatBytes } from '@/utils/format-bytes';

/**
 * Chooses which of the files uploaded to the invoice go to the client, and how.
 */
export function InvoiceSendMailAttachments() {
  const { invoiceMailState } = useInvoiceSendMailBoot();
  const { values, setFieldValue } = useSendInvoiceMailForm();
  const attachments = invoiceMailState?.attachments ?? [];

  if (!attachments.length) return null;

  const selected = values.attachmentKeys;
  const allSelected = selected.length === attachments.length;
  // Without the invoice PDF there is nothing to add pages to.
  const mode = values.attachPdf ? values.attachmentsMode : 'files';
  const staysSeparate = attachments.some(
    ({ key, canBePdfPage }) => !canBePdfPage && selected.includes(key),
  );

  const toggle = (key: string) =>
    setFieldValue(
      'attachmentKeys',
      selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key],
    );

  return (
    <FormGroup
      label={'Files on this invoice'}
      labelInfo={
        <Button
          minimal
          small
          onClick={() =>
            setFieldValue(
              'attachmentKeys',
              allSelected ? [] : attachments.map(({ key }) => key),
            )
          }
        >
          {allSelected ? 'Clear all' : 'Select all'}
        </Button>
      }
      style={{ marginTop: 10 }}
    >
      {attachments.map(({ key, name, size }) => (
        <Checkbox
          key={key}
          checked={selected.includes(key)}
          onChange={() => toggle(key)}
          label={size ? `${name} (${formatBytes(size, 1)})` : name}
        />
      ))}

      {selected.length > 0 && (
        <RadioGroup
          label={'Send them as'}
          selectedValue={mode}
          onChange={(event) =>
            setFieldValue(
              'attachmentsMode',
              event.currentTarget
                .value as InvoiceSendMailFormValues['attachmentsMode'],
            )
          }
        >
          <Radio value={'files'} label={'Separate files on the email'} />
          <Radio
            value={'pdf'}
            label={'Extra pages at the end of the invoice PDF'}
            disabled={!values.attachPdf}
          />
        </RadioGroup>
      )}
      {mode === 'pdf' && staysSeparate && (
        <p>
          Only photos and PDFs can become pages. Other files are sent
          separately.
        </p>
      )}
    </FormGroup>
  );
}
