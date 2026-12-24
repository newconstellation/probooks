import React from 'react';
import { QuickCreateItemDrawerForm } from './QuickCreateItemDrawerForm';
import {
  DrawerHeaderContent,
  DrawerBody,
  FormattedMessage as T,
} from '@/components';
import { DRAWERS } from '@/constants/drawers';

interface QuickCreateItemDrawerContentProps {
  itemName?: string;
  itemType?: string;
  autofillRef?: number;
}

export function QuickCreateItemDrawerContent({
  itemName,
  itemType,
  autofillRef,
}: QuickCreateItemDrawerContentProps): React.ReactElement {
  return (
    <React.Fragment>
      <DrawerHeaderContent
        name={DRAWERS.QUICK_CREATE_ITEM}
        title={<T id={'create_a_new_item'} />}
      />
      <DrawerBody>
        <QuickCreateItemDrawerForm
          itemName={itemName}
          itemType={itemType}
          autofillRef={autofillRef}
        />
      </DrawerBody>
    </React.Fragment>
  );
}
