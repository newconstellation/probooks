import {
  calculateWorkHours,
  formatWorkHours,
  formatWorkRates,
  getWorkRates,
} from '@bigcapital/utils';
import { Button, Checkbox, FormGroup, InputGroup } from '@blueprintjs/core';
import { Popover2 } from '@blueprintjs/popover2';
import React from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import {
  clearWorkHours,
  enableWorkHours,
  updateWorkHours,
} from './workHoursUtils';
import type { WorkHoursDefaults, WorkHoursRow } from './workHoursUtils';
import { FormattedMessage as T } from '@/components';
import { CellType } from '@/constants';
import { formattedAmount } from '@/utils';

interface WorkHoursCellProps {
  row: { index: number; original: WorkHoursRow };
  payload: {
    currencyCode?: string;
    workHoursDefaults?: WorkHoursDefaults;
    updateRow: (rowIndex: number, patch: Partial<WorkHoursRow>) => void;
  };
}

/**
 * Hours cell: a checkbox that bills the line by the hours worked, and a popover
 * with the times and rates the line's rate is worked out from.
 */
export function WorkHoursCell({
  row: { index, original },
  payload: { currencyCode, workHoursDefaults, updateRow },
}: WorkHoursCellProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const enabled = !!original.workHoursEnabled;

  const handleToggle = (event: React.FormEvent<HTMLInputElement>) => {
    const { checked } = event.currentTarget;
    updateRow(
      index,
      checked
        ? enableWorkHours(original, workHoursDefaults)
        : clearWorkHours(original),
    );
    setIsOpen(checked);
  };

  return (
    <CellRoot>
      <Checkbox
        checked={enabled}
        onChange={handleToggle}
        aria-label={intl.get('work_hours.checkbox')}
      />
      {enabled && (
        <Popover2
          isOpen={isOpen}
          onInteraction={setIsOpen}
          placement={'bottom-start'}
          content={
            <WorkHoursForm
              value={original}
              currencyCode={currencyCode}
              onChange={(patch) =>
                updateRow(index, updateWorkHours(original, patch))
              }
              onDone={() => setIsOpen(false)}
            />
          }
        >
          <Button minimal small>
            {formatWorkHours(original.workStart, original.workEnd) || (
              <T id={'work_hours.set'} />
            )}
          </Button>
        </Popover2>
      )}
    </CellRoot>
  );
}
WorkHoursCell.cellType = CellType.Button;

interface WorkHoursFormProps {
  value: WorkHoursRow;
  currencyCode?: string;
  onChange: (patch: Partial<WorkHoursRow>) => void;
  onDone: () => void;
}

/**
 * The times and rates of a line, with how they add up.
 */
function WorkHoursForm({
  value,
  currencyCode,
  onChange,
  onDone,
}: WorkHoursFormProps) {
  const rates = getWorkRates(value);
  const result = calculateWorkHours(value);
  const formatMoney = (amount: number) => formattedAmount(amount, currencyCode);

  const renderField = (
    name: keyof WorkHoursRow,
    props: React.ComponentProps<typeof InputGroup> = {},
  ) => (
    <FormGroup label={intl.get(`work_hours.${name}`)}>
      <InputGroup
        aria-label={intl.get(`work_hours.${name}`)}
        inputMode={'decimal'}
        {...props}
        value={String(value[name] ?? '')}
        onChange={(event) => onChange({ [name]: event.currentTarget.value })}
      />
    </FormGroup>
  );

  return (
    <FormRoot>
      <FormGrid>
        {renderField('workStart', { type: 'time', autoFocus: true })}
        {renderField('workEnd', { type: 'time' })}
        {renderField('dayRate')}
        <span />
        {renderField('overtimeAfter')}
        {renderField('overtimeRate', {
          placeholder: String(rates.overtimeRate),
        })}
        {renderField('doubleTimeAfter')}
        {renderField('doubleTimeRate', {
          placeholder: String(rates.doubleTimeRate),
        })}
      </FormGrid>

      {result ? (
        <Summary>
          {formatWorkRates(value, formatMoney).map((text) => (
            <div key={text}>{text}</div>
          ))}
          <strong>
            <T id={'total'} />: {formatMoney(result.total)}
          </strong>
        </Summary>
      ) : (
        <Summary>
          <T id={'work_hours.hint'} />
        </Summary>
      )}
      <Button small onClick={onDone}>
        <T id={'done'} />
      </Button>
    </FormRoot>
  );
}

const CellRoot = styled.div`
  display: flex;
  align-items: center;
  padding-left: 8px;

  .bp4-checkbox {
    margin: 0;
  }
  .bp4-button {
    padding: 0 4px;
    font-size: 12px;
    text-align: left;
  }
`;

const FormRoot = styled.div`
  width: 320px;
  padding: 16px;
`;

const FormGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 12px;

  .bp4-form-group {
    margin-bottom: 10px;
  }
`;

const Summary = styled.div`
  margin: 4px 0 12px;
  font-size: 12px;
  line-height: 1.6;
`;
