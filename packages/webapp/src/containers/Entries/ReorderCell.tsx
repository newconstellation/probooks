import { Icon } from '@blueprintjs/core';
import React from 'react';
import { createPortal } from 'react-dom';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { getReorderableCount } from './reorderUtils';
import { CellType } from '@/constants';

interface ReorderCellProps {
  row: { index: number };
  data: Array<{ itemId?: string | number }>;
  payload: {
    canReorder?: boolean;
    moveRow: (from: number, to: number) => void;
  };
}

/** The gap between two lines the dragged line would go to. */
interface DropGap {
  index: number;
  top: number;
  left: number;
  width: number;
}

/**
 * Handle that drags a line up or down the table. The arrow keys move it too.
 */
export function ReorderCell({
  row: { index },
  data,
  payload: { canReorder, moveRow },
}: ReorderCellProps) {
  const [gap, setGap] = React.useState<DropGap | null>(null);
  const count = getReorderableCount(data);

  if (count < 2 || index >= count) return null;

  const getRowElement = (handle: HTMLElement) =>
    handle.closest<HTMLElement>('.tr');

  const findGap = (handle: HTMLElement, pointerY: number): DropGap | null => {
    const body = handle.closest('.tbody');
    if (!body) return null;

    const rects = Array.from(body.querySelectorAll('.tr'))
      .slice(0, count)
      .map((element) => element.getBoundingClientRect());
    const below = rects.findIndex(
      (rect) => pointerY < rect.top + rect.height / 2,
    );
    const gapIndex = below === -1 ? rects.length : below;
    const { left, width } = rects[0];

    return {
      index: gapIndex,
      top: gapIndex ? rects[gapIndex - 1].bottom : rects[0].top,
      left,
      width,
    };
  };

  const endDrag = (handle: HTMLElement) => {
    getRowElement(handle)?.style.removeProperty('opacity');
    setGap(null);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !canReorder) return;
    const handle = event.currentTarget;

    handle.setPointerCapture(event.pointerId);
    getRowElement(handle)?.style.setProperty('opacity', '0.4');
    setGap(findGap(handle, event.clientY));
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (gap) setGap(findGap(event.currentTarget, event.clientY));
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!gap) return;
    const target = findGap(event.currentTarget, event.clientY) ?? gap;

    endDrag(event.currentTarget);
    // Taking the line out moves the gaps below it up by one.
    moveRow(index, target.index > index ? target.index - 1 : target.index);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step || !canReorder) return;

    event.preventDefault();
    const to = index + step;
    if (to < 0 || to >= count) return;

    moveRow(index, to);
    // Follow the line, so it can be moved on with the next key press.
    event.currentTarget
      .closest('.tbody')
      ?.querySelectorAll<HTMLElement>('[data-reorder-handle]')
      [to]?.focus();
  };

  return (
    <>
      <Handle
        type={'button'}
        data-reorder-handle
        title={intl.get('item_entries.reorder_row')}
        aria-label={intl.get('item_entries.reorder_row')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={(event) => endDrag(event.currentTarget)}
        onKeyDown={handleKeyDown}
      >
        <Icon icon={'drag-handle-vertical'} size={14} />
      </Handle>
      {gap &&
        createPortal(
          <DropLine
            style={{ top: gap.top - 1, left: gap.left, width: gap.width }}
          />,
          document.body,
        )}
    </>
  );
}
ReorderCell.cellType = CellType.Button;

const Handle = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 30px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #80858f;
  cursor: grab;
  /* Drags the line instead of scrolling the page on touch screens. */
  touch-action: none;

  &:active {
    cursor: grabbing;
  }
`;

const DropLine = styled.div`
  position: fixed;
  z-index: 30;
  height: 2px;
  background: #116cd0;
  pointer-events: none;
`;
