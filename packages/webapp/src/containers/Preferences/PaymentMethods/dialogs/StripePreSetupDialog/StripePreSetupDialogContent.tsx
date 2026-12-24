import {
  Button,
  DialogBody,
  DialogFooter,
  FormGroup,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useState } from 'react';
import styled from 'styled-components';
import { usePaymentMethodsBoot } from '../../PreferencesPaymentMethodsBoot';
import { AppToaster } from '@/components';
import { Stack } from '@/components';
import { useDialogContext } from '@/components/Dialog/DialogProvider';
import { useConnectOwnStripeAccount } from '@/hooks/query/stripe-integration';
import { useDialogActions } from '@/hooks/state';
import { CreditCard2Icon } from '@/icons/CreditCard2';
import { DollarIcon } from '@/icons/Dollar';
import { LayoutAutoIcon } from '@/icons/LayoutAuto';
import { SwitchIcon } from '@/icons/SwitchIcon';

export function StripePreSetupDialogContent() {
  const { name } = useDialogContext();
  const { closeDialog } = useDialogActions();
  const { paymentMethodsState } = usePaymentMethodsBoot();
  const [isRedirecting, setIsRedirecting] = useState<boolean>(false);
  const { mutateAsync: connectOwnAccount, isPending: isConnecting } =
    useConnectOwnStripeAccount();
  const isDirectMode = paymentMethodsState?.stripe.stripeMode !== 'connect';
  const hasServerKeys = !!paymentMethodsState?.stripe.stripeHasServerKeys;
  const [publishableKey, setPublishableKey] = useState<string>('');
  const [secretKey, setSecretKey] = useState<string>('');
  const needsKeys = isDirectMode && !hasServerKeys;
  const canConnect = !needsKeys || !!secretKey.trim();

  const handleSetUpBtnClick = () => {
    // Direct mode: this company's own Stripe keys (or the server's).
    if (isDirectMode) {
      connectOwnAccount(
        secretKey.trim()
          ? {
              secretKey: secretKey.trim(),
              publishableKey: publishableKey.trim() || undefined,
            }
          : undefined,
      )
        .then(() => {
          AppToaster.show({
            intent: Intent.SUCCESS,
            message: 'Stripe is connected. New invoices get a Pay now button.',
          });
          closeDialog(name);
        })
        .catch((error) => {
          AppToaster.show({
            intent: Intent.DANGER,
            message:
              (error as { data?: any })?.data?.errors?.[0]?.message ||
              'Could not connect to Stripe. Check the keys and try again.',
          });
        });
      return;
    }
    if (paymentMethodsState?.stripe.stripeAuthLink) {
      setIsRedirecting(true);
      window.location.href = paymentMethodsState?.stripe.stripeAuthLink;
    }
  };
  // Handle cancel button click.
  const handleCancelBtnClick = () => {
    closeDialog(name);
  };

  return (
    <>
      <DialogBody>
        <Stack style={{ paddingTop: 10, paddingBottom: 20 }}>
          <PaymentFeatureItem>
            <PaymentFeatureIcon>
              <LayoutAutoIcon size={16} />
            </PaymentFeatureIcon>{' '}
            {isDirectMode
              ? "Each company uses its own Stripe account, so its payments go to that company's bank."
              : "If you're already using Stripe, you can connect your Stripe account to Probooks."}
          </PaymentFeatureItem>

          <PaymentFeatureItem>
            <PaymentFeatureIcon>
              <DollarIcon size={16} />
            </PaymentFeatureIcon>{' '}
            Stripe charges a small fee per payment. Probooks adds no fees.
          </PaymentFeatureItem>

          <PaymentFeatureItem>
            <PaymentFeatureIcon>
              <CreditCard2Icon size={16} />
            </PaymentFeatureIcon>{' '}
            Clients pay with a card, Apple Pay, Google Pay or a US bank account
            (ACH). The invoice is marked paid automatically.
          </PaymentFeatureItem>

          <PaymentFeatureItem>
            <PaymentFeatureIcon>
              <SwitchIcon size={16} />
            </PaymentFeatureIcon>{' '}
            Turn online payment on or off for each invoice. Checks and Zelle can
            still be recorded by hand.
          </PaymentFeatureItem>
        </Stack>

        {isDirectMode && (
          <Stack spacing={0}>
            <KeysNote>
              In Stripe, open <b>Developers &gt; API keys</b> for this
              company&apos;s account and copy both keys.
              {hasServerKeys &&
                " Leave them blank to use the server's shared Stripe account."}
            </KeysNote>
            <FormGroup label={'Publishable key'} labelInfo={'(pk_live_...)'}>
              <InputGroup
                value={publishableKey}
                onChange={(e) => setPublishableKey(e.target.value)}
                placeholder={'pk_live_...'}
                autoComplete={'off'}
                spellCheck={false}
              />
            </FormGroup>
            <FormGroup label={'Secret key'} labelInfo={'(sk_live_...)'}>
              <InputGroup
                type={'password'}
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
                placeholder={'sk_live_...'}
                autoComplete={'off'}
                spellCheck={false}
              />
            </FormGroup>
          </Stack>
        )}
      </DialogBody>

      <DialogFooter
        actions={
          <>
            <Button onClick={handleCancelBtnClick}>Cancel</Button>
            <Button
              intent={Intent.PRIMARY}
              onClick={handleSetUpBtnClick}
              loading={isRedirecting || isConnecting}
              disabled={!canConnect}
            >
              {isDirectMode ? 'Connect Stripe' : 'Set Up Stripe'}
            </Button>
          </>
        }
      ></DialogFooter>
    </>
  );
}

const PaymentFeatureItem = styled('div')`
  padding-left: 20px;
  position: relative;
  padding-left: 50px;
`;

const KeysNote = styled('p')`
  font-size: 13px;
  margin: 0 0 12px;
  color: var(--color-muted-text);
`;

const PaymentFeatureIcon = styled('span')`
  position: absolute;
  left: 12px;
  top: 2px;
  color: var(--color-primary);
`;
