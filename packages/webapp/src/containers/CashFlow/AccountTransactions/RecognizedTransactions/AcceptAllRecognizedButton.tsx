import { Alert, Button, Intent } from '@blueprintjs/core';
import React, { useState } from 'react';
import { useAccountTransactionsContext } from '../AccountTransactionsProvider';
import { AppToaster } from '@/components';
import { useAcceptRecognizedTransactions } from '@/hooks/query/banking';

interface AcceptAllRecognizedButtonProps {
  total: number;
}

/**
 * "Accept all" for the Recognized tab: categorizes every recognized
 * transaction of this bank account with what its bank rule assigned.
 */
export function AcceptAllRecognizedButton({
  total,
}: AcceptAllRecognizedButtonProps) {
  const { accountId } = useAccountTransactionsContext();
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const [progress, setProgress] = useState(0);
  const { mutateAsync: acceptAll, isPending } =
    useAcceptRecognizedTransactions();

  const handleConfirm = () => {
    setConfirmOpen(false);
    setProgress(0);

    acceptAll({ accountId: Number(accountId), onProgress: setProgress })
      .then(({ accepted, failed }) => {
        AppToaster.show({
          intent: failed.length > 0 ? Intent.WARNING : Intent.SUCCESS,
          message:
            failed.length > 0
              ? `${accepted} transactions categorized. ${failed.length} could not be categorized and are still in the Recognized tab.`
              : `${accepted} transactions categorized.`,
        });
      })
      .catch(() => {
        AppToaster.show({
          intent: Intent.DANGER,
          message: 'Something went wrong while accepting transactions.',
        });
      });
  };

  return (
    <>
      <Button
        intent={Intent.PRIMARY}
        small
        icon={'tick'}
        disabled={isPending || total <= 0}
        onClick={() => setConfirmOpen(true)}
        text={
          isPending
            ? `Accepting… ${progress} of ${total}`
            : `Accept all (${total})`
        }
      />
      <Alert
        isOpen={isConfirmOpen}
        intent={Intent.PRIMARY}
        icon={'tick'}
        cancelButtonText={'Cancel'}
        confirmButtonText={`Accept ${total}`}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
      >
        <p>
          Categorize all {total} recognized transactions using the category each
          bank rule picked?
        </p>
        <p>
          You can still change any of them later: uncategorize it, then
          categorize it again.
        </p>
      </Alert>
    </>
  );
}
