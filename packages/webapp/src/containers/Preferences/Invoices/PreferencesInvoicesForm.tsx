import { Button, Intent } from '@blueprintjs/core';
import { Form } from 'formik';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import styled from 'styled-components';
import type { InvoicesPreferencesFormValues } from './types';
import {
  FormattedMessage as T,
  FCheckbox,
  FFormGroup,
  FInputGroup,
  FTextArea,
} from '@/components';

export interface PreferencesInvoicesFormProps {
  isSubmitting: boolean;
  values: InvoicesPreferencesFormValues;
}

/**
 * Invoices preferences form.
 */
export function PreferencesInvoicesForm({
  isSubmitting,
  values,
}: PreferencesInvoicesFormProps) {
  const history = useHistory();

  // Handle close click.
  const handleCloseClick = () => {
    history.go(-1);
  };

  return (
    <Form>
      {/* ---------- Customer Notes ----------  */}
      <FFormGroup
        name={'customerNotes'}
        label={intl.get('pref.invoices.customerNotes.field')}
        fastField={true}
      >
        <FTextArea name={'customerNotes'} fastField={true} fill={true} />
      </FFormGroup>

      {/* ---------- Terms & Conditions ----------  */}
      <FFormGroup
        name={'termsConditions'}
        label={intl.get('pref.invoices.termsConditions.field')}
        fastField={true}
      >
        <FTextArea name={'termsConditions'} fastField={true} fill={true} />
      </FFormGroup>

      {/* ---------- Service lines ----------  */}
      <FFormGroup
        name={'serviceLines'}
        label={intl.get('pref.invoices.serviceLines.field')}
        helperText={intl.get('pref.invoices.serviceLines.hint')}
        fastField={true}
      >
        <FCheckbox
          name={'serviceLines'}
          label={intl.get('pref.invoices.serviceLines.label')}
          fastField={true}
        />
      </FFormGroup>

      {/* ---------- Overtime & double time ----------  */}
      {values.serviceLines && (
        <>
          <FFormGroup
            name={'overtimeAfter'}
            label={intl.get('pref.invoices.overtimeAfter.field')}
            fastField={true}
          >
            <FInputGroup name={'overtimeAfter'} fastField={true} />
          </FFormGroup>
          <FFormGroup
            name={'doubleTimeAfter'}
            label={intl.get('pref.invoices.doubleTimeAfter.field')}
            helperText={intl.get('pref.invoices.doubleTimeAfter.hint')}
            fastField={true}
          >
            <FInputGroup name={'doubleTimeAfter'} fastField={true} />
          </FFormGroup>
        </>
      )}

      {/* ---------- Payment details ----------  */}
      <FFormGroup
        name={'paymentDetails'}
        label={intl.get('pref.invoices.paymentDetails.field')}
        helperText={intl.get('pref.invoices.paymentDetails.hint')}
        fastField={true}
      >
        <FTextArea name={'paymentDetails'} fastField={true} fill={true} />
      </FFormGroup>

      <CardFooterActions>
        <Button loading={isSubmitting} intent={Intent.PRIMARY} type="submit">
          <T id={'save'} />
        </Button>
        <Button onClick={handleCloseClick}>
          <T id={'close'} />
        </Button>
      </CardFooterActions>
    </Form>
  );
}

const CardFooterActions = styled.div`
  --x-color-border: #e0e7ea;

  .bp4-dark & {
    --x-color-border: rgba(255, 255, 255, 0.15);
  }
  padding-top: 16px;
  border-top: 1px solid var(--x-color-border);
  margin-top: 30px;

  .bp4-button {
    min-width: 70px;

    + .bp4-button {
      margin-left: 10px;
    }
  }
`;
