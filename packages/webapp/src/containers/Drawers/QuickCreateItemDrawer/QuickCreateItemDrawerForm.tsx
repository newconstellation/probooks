import * as FF from 'fp-ts/function';
import React from 'react';
import styled from 'styled-components';
import { ItemFormFormik } from '../../Items/ItemFormFormik';
import {
  ItemFormProvider,
  useItemFormContext,
} from '../../Items/ItemFormProvider';
import type { WithDrawerActionsProps } from '@/containers/Drawer/withDrawerActions';
import { Card, DrawerLoading } from '@/components';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';
import { DRAWERS } from '@/constants/drawers';
import { withDrawerActions } from '@/containers/Drawer/withDrawerActions';
import { ITEM_TYPE } from '@/containers/Entries/utils';
import { useAddAutofillRef } from '@/hooks/state/autofill';

// The income account service sales go to, best first. Books imported from
// QuickBooks keep theirs in "Services", next to the unused default account.
const SERVICE_INCOME_SLUGS = ['services', 'sales-of-service-income'];

interface QuickCreateItemDrawerFormProps extends WithDrawerActionsProps {
  itemId?: number;
  itemName?: string;
  itemType?: string;
  autofillRef?: number;
}

function QuickCreateItemDrawerFormInner({
  itemId,
  itemName,
  itemType,
  autofillRef,
  closeDrawer,
}: QuickCreateItemDrawerFormProps): React.ReactElement {
  const addAutofillRef = useAddAutofillRef();

  const handleSubmitSuccess = (
    _values: unknown,
    _form: unknown,
    submitPayload: { redirect?: boolean },
    response: { id: number } | undefined,
  ) => {
    // Hand the new item back to the field that asked for it.
    if (autofillRef && response?.id) {
      addAutofillRef(autofillRef, { itemId: response.id });
    }
    if (submitPayload.redirect) {
      closeDrawer(DRAWERS.QUICK_CREATE_ITEM);
    }
  };

  return (
    <ItemFormProvider itemId={itemId}>
      <DrawerItemFormLoading>
        <ItemFormCard>
          <QuickItemForm
            itemName={itemName}
            itemType={itemType}
            onSubmitSuccess={handleSubmitSuccess}
          />
        </ItemFormCard>
      </DrawerItemFormLoading>
    </ItemFormProvider>
  );
}

type QuickItemFormProps = Pick<
  QuickCreateItemDrawerFormProps,
  'itemName' | 'itemType'
> &
  Pick<React.ComponentProps<typeof ItemFormFormik>, 'onSubmitSuccess'>;

/**
 * Item form filled in as far as it can be, so that saving just works.
 */
function QuickItemForm({
  itemName,
  itemType,
  onSubmitSuccess,
}: QuickItemFormProps): React.ReactElement {
  const { accounts } = useItemFormContext();

  // An item added from a sales line is a service that is sold, not purchased.
  // Its price starts at zero and is set on the line.
  const initialValues = React.useMemo(() => {
    if (itemType !== ITEM_TYPE.SELLABLE) {
      return { name: itemName ?? '' };
    }
    const incomeAccounts = accounts.filter(
      (account) => account.accountType === ACCOUNT_TYPE.INCOME,
    );
    const incomeAccount =
      SERVICE_INCOME_SLUGS.map((slug) =>
        incomeAccounts.find((account) => account.slug === slug),
      ).find(Boolean) ?? incomeAccounts[0];

    return {
      name: itemName ?? '',
      sellable: true,
      purchasable: false,
      sellPrice: 0,
      ...(incomeAccount ? { sellAccountId: incomeAccount.id } : {}),
    };
  }, [accounts, itemName, itemType]);

  return (
    <ItemFormFormik
      initialValues={initialValues}
      onSubmitSuccess={onSubmitSuccess}
    />
  );
}

function DrawerItemFormLoading({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const { isFormLoading } = useItemFormContext();

  return <DrawerLoading loading={isFormLoading}>{children}</DrawerLoading>;
}

export const QuickCreateItemDrawerForm = FF.pipe(
  QuickCreateItemDrawerFormInner,
  withDrawerActions,
);

const ItemFormCard = styled(Card)`
  margin: 15px;
  padding: 25px;
  margin-bottom: calc(15px + 65px);

  .page-form {
    padding: 0;

    &__floating-actions {
      margin-left: -41px;
      margin-right: -41px;
    }
  }
`;
