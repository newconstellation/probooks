import { Button, DialogBody, DialogFooter, Intent } from '@blueprintjs/core';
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

  const handleSetUpBtnClick = () => {
    // Direct mode: the server already holds this business's Stripe keys.
    if (isDirectMode) {
      connectOwnAccount()
        .then(() => {
          AppToaster.show({
            intent: Intent.SUCCESS,
            message: 'Stripe is connected. New invoices get a Pay now button.',
          });
          closeDialog(name);
        })
        .catch(() => {
          AppToaster.show({
            intent: Intent.DANGER,
            message:
              'Could not connect to Stripe. Check the Stripe keys on the server.',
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
              ? 'Uses the Stripe account whose keys are set on this server.'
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
      </DialogBody>

      <DialogFooter
        actions={
          <>
            <Button onClick={handleCancelBtnClick}>Cancel</Button>
            <Button
              intent={Intent.PRIMARY}
              onClick={handleSetUpBtnClick}
              loading={isRedirecting || isConnecting}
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

const PaymentFeatureIcon = styled('span')`
  position: absolute;
  left: 12px;
  top: 2px;
  color: var(--color-primary);
`;
