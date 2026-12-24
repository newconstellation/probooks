import { Button, Intent } from '@blueprintjs/core';
import { isEmpty } from 'lodash';
import React from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import styled from 'styled-components';
import { useInvoiceFormContext } from './InvoiceFormProvider';
import { FFormGroup, FEditableText, Box, Group, Stack } from '@/components';
import { PaymentOptionsButtonPopver } from '@/containers/PaymentMethods/SelectPaymentMethodPopover';
import { MastercardIcon } from '@/icons/Mastercard';
import { VisaIcon } from '@/icons/Visa';

export function InvoiceFormFooterLeft() {
  const { paymentServices, invoiceSettings, isServiceLines } =
    useInvoiceFormContext();
  const history = useHistory();

  const handleSetupPaymentsClick = () => {
    history.push('/preferences/payment-methods');
  };

  const handleEditPaymentDetailsClick = () => {
    history.push('/preferences/invoices');
  };

  const paymentDetails = invoiceSettings?.paymentDetails as string | undefined;

  return (
    <Stack spacing={20}>
      {/* --------- Invoice message --------- */}
      <InvoiceMsgFormGroup
        name={'invoiceMessage'}
        label={intl.get('invoice_message')}
      >
        <FEditableText
          name={'invoiceMessage'}
          placeholder={intl.get('invoice_form.invoice_message.placeholder')}
          fastField
          multiline
        />
      </InvoiceMsgFormGroup>

      {/* --------- Terms and conditions --------- */}
      <TermsConditsFormGroup
        label={intl.get('invoice_form.label.terms_conditions')}
        name={'termsConditions'}
      >
        <FEditableText
          name={'termsConditions'}
          placeholder={intl.get(
            'invoice_form.terms_and_conditions.placeholder',
          )}
          multiline
          fastField
        />
      </TermsConditsFormGroup>

      {/* --------- Payment Options --------- */}
      <PaymentOptionsFormGroup
        label={'Payment Options'}
        name={'paymentMethodId'}
      >
        <PaymentOptionsText>
          Select an online payment option to get paid faster{' '}
          <Group spacing={6} style={{ marginLeft: 8 }}>
            <VisaIcon />
            <MastercardIcon />
          </Group>
          {isEmpty(paymentServices) ? (
            <PaymentOptionsButton
              intent={Intent.PRIMARY}
              onClick={handleSetupPaymentsClick}
              small
              minimal
            >
              Setup payment gateways
            </PaymentOptionsButton>
          ) : (
            <PaymentOptionsButtonPopver paymentMethods={paymentServices ?? []}>
              <PaymentOptionsButton intent={Intent.PRIMARY} small minimal>
                Payment Options
              </PaymentOptionsButton>
            </PaymentOptionsButtonPopver>
          )}
        </PaymentOptionsText>
      </PaymentOptionsFormGroup>

      {/* --------- Payment details --------- */}
      {(isServiceLines || paymentDetails) && (
        <PaymentOptionsFormGroup
          label={intl.get('invoice_form.payment_details.label')}
          name={'paymentDetails'}
        >
          <PaymentDetailsText>
            {paymentDetails || intl.get('invoice_form.payment_details.empty')}{' '}
            <PaymentOptionsButton
              intent={Intent.PRIMARY}
              onClick={handleEditPaymentDetailsClick}
              small
              minimal
            >
              {intl.get(
                paymentDetails
                  ? 'invoice_form.payment_details.edit'
                  : 'invoice_form.payment_details.add',
              )}
            </PaymentOptionsButton>
          </PaymentDetailsText>
        </PaymentOptionsFormGroup>
      )}
    </Stack>
  );
}

const InvoiceMsgFormGroup = styled(FFormGroup)`
  &.bp4-form-group {
    .bp4-label {
      font-size: 12px;
      margin-bottom: 12px;
    }
    .bp4-form-content {
      margin-left: 10px;
    }
  }
`;

const TermsConditsFormGroup = styled(FFormGroup)`
  &.bp4-form-group {
    .bp4-label {
      font-size: 12px;
      margin-bottom: 12px;
    }
    .bp4-form-content {
      margin-left: 10px;
    }
  }
`;

const PaymentOptionsFormGroup = styled(FFormGroup)`
  &.bp4-form-group {
    .bp4-label {
      font-weight: 500;
      font-size: 12px;
      margin-bottom: 10px;
    }
  }
`;

const PaymentOptionsText = styled(Box)`
  font-size: 13px;
  display: inline-flex;
  align-items: center;
  color: var(--color-muted-text);
`;

const PaymentDetailsText = styled(Box)`
  font-size: 13px;
  white-space: pre-line;
  color: var(--color-muted-text);
`;

const PaymentOptionsButton = styled(Button)`
  font-size: 13px;
  margin-left: 4px;

  &.bp4-minimal.bp4-intent-primary {
    color: #0052cc;
  }
`;
