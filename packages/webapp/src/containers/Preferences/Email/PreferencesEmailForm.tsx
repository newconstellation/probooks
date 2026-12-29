import { Button, Callout, Intent } from '@blueprintjs/core';
import { Form, Formik, useFormikContext } from 'formik';
import { useState } from 'react';
import styled from 'styled-components';
import * as Yup from 'yup';
import {
  MAIL_PORTS,
  MAIL_PROVIDERS,
  MailProvider,
  providerOfAddress,
  providerOfHost,
} from './constants';
import type { MailSettings, SaveMailSettingsBody } from '@bigcapital/sdk-ts';
import {
  AppToaster,
  FFormGroup,
  FInputGroup,
  FSelect,
  FTextArea,
} from '@/components';
import {
  useRemoveMailSettings,
  useSaveMailSettings,
  useSendTestMail,
} from '@/hooks/query';

interface EmailFormValues {
  fromAddress: string;
  fromName: string;
  provider: MailProvider;
  smtpHost: string;
  smtpPort: SaveMailSettingsBody['smtpPort'];
  smtpUsername: string;
  password: string;
  copyTo: string;
  signature: string;
}

const PROVIDER_ITEMS = Object.entries(MAIL_PROVIDERS).map(([key, info]) => ({
  key,
  name: info.name,
}));
const PORT_ITEMS = MAIL_PORTS.map((port) => ({ key: port, name: `${port}` }));

const emailFormSchema = Yup.object().shape({
  fromAddress: Yup.string()
    .email('Enter a valid email address')
    .required('Enter the address to send from'),
  copyTo: Yup.string().email('Enter a valid email address'),
  smtpHost: Yup.string().when('provider', {
    is: 'other',
    then: (schema: Yup.StringSchema) =>
      schema.required('Enter the mail server name'),
  }),
});

const showError = (error: unknown, fallback: string) => {
  AppToaster.show({
    intent: Intent.DANGER,
    message: (error as { data?: any })?.data?.errors?.[0]?.message || fallback,
  });
};

interface PreferencesEmailFormProps {
  settings: MailSettings;
}

export function PreferencesEmailForm({ settings }: PreferencesEmailFormProps) {
  const { mutateAsync: saveSettings } = useSaveMailSettings();

  const initialValues: EmailFormValues = {
    fromAddress: settings.fromAddress,
    fromName: settings.fromName,
    provider: settings.connected ? providerOfHost(settings.smtpHost) : 'icloud',
    smtpHost: settings.smtpHost,
    smtpPort: settings.smtpPort as EmailFormValues['smtpPort'],
    smtpUsername: settings.smtpUsername,
    password: '',
    copyTo: settings.copyTo,
    signature: settings.signature,
  };

  const handleSubmit = async ({ provider, ...values }: EmailFormValues) => {
    const isOther = provider === 'other';
    try {
      await saveSettings({
        ...values,
        smtpHost: isOther ? values.smtpHost : MAIL_PROVIDERS[provider].smtpHost,
        smtpPort: isOther ? values.smtpPort : 587,
      });
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: 'Saved. Your email account is connected.',
      });
    } catch (error) {
      showError(error, 'Could not save the email settings.');
    }
  };

  return (
    <Formik
      initialValues={initialValues}
      validationSchema={emailFormSchema}
      onSubmit={handleSubmit}
      enableReinitialize
    >
      <EmailFormFields connected={settings.connected} />
    </Formik>
  );
}

function EmailFormFields({ connected }: { connected: boolean }) {
  const { values, setFieldValue, isSubmitting, dirty } =
    useFormikContext<EmailFormValues>();
  const { mutateAsync: sendTest, isPending: isTesting } = useSendTestMail();
  const { mutateAsync: remove, isPending: isRemoving } =
    useRemoveMailSettings();
  const [confirmsRemove, setConfirmsRemove] = useState(false);

  const provider = MAIL_PROVIDERS[values.provider];

  const handleAddressChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const address = event.target.value;
    const detected = providerOfAddress(address);

    setFieldValue('fromAddress', address);
    if (detected) setFieldValue('provider', detected);
  };

  const handleTest = async () => {
    try {
      const { sentTo } = await sendTest();
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: `Test email sent to ${sentTo}.`,
      });
    } catch (error) {
      showError(error, 'Could not send the test email.');
    }
  };

  const handleRemove = async () => {
    try {
      await remove();
    } catch (error) {
      showError(error, 'Could not disconnect the email account.');
    }
    setConfirmsRemove(false);
  };

  return (
    <Form>
      <Callout
        intent={connected ? Intent.SUCCESS : Intent.PRIMARY}
        style={{ marginBottom: 20 }}
      >
        {connected
          ? 'Connected. Invoices, estimates and receipts for this company are emailed from the address below.'
          : 'Connect the email account this company sends invoices from. Each company has its own.'}
      </Callout>

      <FFormGroup name={'fromAddress'} label={'Send from'}>
        <FInputGroup
          name={'fromAddress'}
          type={'email'}
          placeholder={'you@example.com'}
          onChange={handleAddressChange}
          fill
        />
      </FFormGroup>

      <FFormGroup name={'provider'} label={'Email service'}>
        <FSelect
          name={'provider'}
          items={PROVIDER_ITEMS}
          valueAccessor={'key'}
          textAccessor={'name'}
          popoverProps={{ minimal: true }}
          filterable={false}
        />
      </FFormGroup>

      {values.provider === 'other' && (
        <>
          <FFormGroup name={'smtpHost'} label={'Mail server (SMTP)'}>
            <FInputGroup
              name={'smtpHost'}
              placeholder={'smtp.example.com'}
              fill
            />
          </FFormGroup>
          <FFormGroup name={'smtpPort'} label={'Port'}>
            <FSelect
              name={'smtpPort'}
              items={PORT_ITEMS}
              valueAccessor={'key'}
              textAccessor={'name'}
              popoverProps={{ minimal: true }}
              filterable={false}
            />
          </FFormGroup>
        </>
      )}

      <FFormGroup
        name={'password'}
        label={provider.passwordLabel}
        helperText={
          <>
            {provider.passwordHelp}{' '}
            {provider.passwordUrl && (
              <a href={provider.passwordUrl} target="_blank" rel="noreferrer">
                Open the {provider.name} password page
              </a>
            )}
          </>
        }
      >
        <FInputGroup
          name={'password'}
          type={'password'}
          autoComplete={'new-password'}
          placeholder={connected ? 'Saved. Leave empty to keep it.' : ''}
          fill
        />
      </FFormGroup>

      <FFormGroup
        name={'smtpUsername'}
        label={'Sign-in address'}
        helperText={
          'Only if you sign in to this email account with a different address.'
        }
      >
        <FInputGroup name={'smtpUsername'} autoComplete={'off'} fill />
      </FFormGroup>

      <FFormGroup
        name={'fromName'}
        label={'Sender name'}
        helperText={'Leave empty to use the company name.'}
      >
        <FInputGroup name={'fromName'} fill />
      </FFormGroup>

      <FFormGroup
        name={'copyTo'}
        label={'Always send a copy to'}
        helperText={
          'Gets a blind copy of every email to clients, with the PDF. Clients do not see it.'
        }
      >
        <FInputGroup name={'copyTo'} type={'email'} fill />
      </FFormGroup>

      <FFormGroup
        name={'signature'}
        label={'Signature'}
        helperText={
          'Ends every email. You can still change it before you send one.'
        }
      >
        <FTextArea name={'signature'} rows={6} fill />
      </FFormGroup>

      <FooterActions>
        <Button loading={isSubmitting} intent={Intent.PRIMARY} type="submit">
          Save
        </Button>
        <Button
          onClick={handleTest}
          loading={isTesting}
          disabled={!connected || dirty}
          title={dirty ? 'Save first' : undefined}
        >
          Send test email
        </Button>
        {connected && (
          <Button
            minimal
            intent={Intent.DANGER}
            loading={isRemoving}
            onClick={
              confirmsRemove ? handleRemove : () => setConfirmsRemove(true)
            }
          >
            {confirmsRemove ? 'Click again to disconnect' : 'Disconnect'}
          </Button>
        )}
      </FooterActions>
    </Form>
  );
}

const FooterActions = styled.div`
  display: flex;
  gap: 10px;
  padding-top: 16px;
  margin-top: 30px;
  border-top: 1px solid rgba(128, 128, 128, 0.25);
`;
