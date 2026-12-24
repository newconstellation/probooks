import { FormGroup, Intent, Position } from '@blueprintjs/core';
import { DateInput } from '@blueprintjs/datetime';
import moment from 'moment';
import React from 'react';
import { CellType } from '@/constants';
import { CLASSES } from '@/constants/classes';
import { useDateInputFormatter } from '@/hooks';

const DATE_FORMAT = 'YYYY-MM-DD';

interface DateFieldCellProps {
  row: { index: number };
  column: { id: string };
  cell: { value?: string | null };
  payload: {
    errors?: Array<Record<string, unknown> | undefined>;
    updateData: (rowIndex: number, columnId: string, value: unknown) => void;
  };
}

/**
 * Date cell. The value is a `YYYY-MM-DD` calendar date or an empty string.
 */
export default function DateFieldCell({
  row: { index },
  column: { id },
  cell: { value },
  payload: { errors, updateData },
}: DateFieldCellProps) {
  const dateInputFormatter = useDateInputFormatter();
  const error = errors?.[index]?.[id];

  const handleChange = (date: Date | null) => {
    updateData(index, id, date ? moment(date).format(DATE_FORMAT) : '');
  };

  return (
    <FormGroup
      intent={error ? Intent.DANGER : undefined}
      className={CLASSES.FILL}
    >
      <DateInput
        {...dateInputFormatter}
        value={value ? moment(value, DATE_FORMAT).toDate() : null}
        onChange={handleChange}
        popoverProps={{ minimal: true, position: Position.BOTTOM_LEFT }}
        inputProps={{ fill: true }}
        fill={true}
      />
    </FormGroup>
  );
}

DateFieldCell.cellType = CellType.Field;
