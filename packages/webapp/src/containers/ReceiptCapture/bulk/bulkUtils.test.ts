// Run with: node --test src/containers/ReceiptCapture/bulk/bulkUtils.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyToReceipts,
  type BulkReceipt,
  findLikelyDuplicates,
  guessReceiptDate,
  isAcceptedReceiptFile,
  missingFields,
  nextToDo,
  summarize,
  viewReceipts,
} from './bulkUtils.ts';

const TODAY = '2026-12-10';

function receipt(
  id: string,
  values: Partial<BulkReceipt['values']> = {},
  extra: Partial<BulkReceipt> = {},
): BulkReceipt {
  return {
    id,
    fileName: `${id}.jpg`,
    fileType: 'image/jpeg',
    fileSize: 1000,
    addedAt: Number(id.replace(/\D/g, '')) || 0,
    dateGuessed: true,
    status: 'todo',
    values: {
      amount: '',
      date: '2024-01-01',
      description: '',
      categoryAccountId: '',
      paidFromAccountId: '',
      receiptTag: 'other',
      reimbursable: false,
      reimburseCustomerId: '',
      reimburseInvoiceId: '',
      projectId: '',
      ...values,
    },
    ...extra,
  };
}

const ready = {
  amount: '12.50',
  categoryAccountId: '5',
  paidFromAccountId: '9',
};

test('guesses the date from common file names', () => {
  assert.equal(
    guessReceiptDate('IMG_20230514_101112.jpg', 0, TODAY),
    '2023-05-14',
  );
  assert.equal(guessReceiptDate('Scan 2022-11-03.pdf', 0, TODAY), '2022-11-03');
  assert.equal(
    guessReceiptDate('receipt 05-14-2023.png', 0, TODAY),
    '2023-05-14',
  );
});

test('falls back to the file date, then today', () => {
  const lastModified = new Date(2021, 6, 4, 12).getTime();
  assert.equal(
    guessReceiptDate('IMG_4411.HEIC', lastModified, TODAY),
    '2021-07-04',
  );
  assert.equal(guessReceiptDate('IMG_4411.HEIC', undefined, TODAY), TODAY);
  // Not a real date in the name: ignore it.
  assert.equal(guessReceiptDate('IMG_20231345.jpg', undefined, TODAY), TODAY);
  // A file date in the future is not trusted.
  const future = new Date(2030, 0, 1).getTime();
  assert.equal(guessReceiptDate('a.jpg', future, TODAY), TODAY);
});

test('lists what is missing in plain words', () => {
  assert.deepEqual(missingFields(receipt('r1').values), [
    'total',
    'category',
    'paid with',
  ]);
  assert.deepEqual(missingFields(receipt('r1', ready).values), []);
  assert.deepEqual(
    missingFields(receipt('r1', { ...ready, reimbursable: true }).values),
    ['client'],
  );
  assert.deepEqual(
    missingFields(receipt('r1', { ...ready, amount: '0' }).values),
    ['total'],
  );
});

test('filters and sorts without losing the added order on ties', () => {
  const list = [
    receipt('r1', { ...ready, amount: '5', date: '2024-03-01' }),
    receipt('r2', { amount: '50', date: '2023-01-01' }),
    receipt(
      'r3',
      { ...ready, amount: '20', date: '2024-03-01' },
      { status: 'saved' },
    ),
    receipt('r4', { ...ready, amount: '20', date: '2022-06-01' }),
  ];
  const ids = (l: BulkReceipt[]) => l.map((r) => r.id);
  assert.deepEqual(ids(viewReceipts(list, 'all', 'added')), [
    'r1',
    'r2',
    'r3',
    'r4',
  ]);
  assert.deepEqual(ids(viewReceipts(list, 'all', 'date')), [
    'r4',
    'r2',
    'r1',
    'r3',
  ]);
  assert.deepEqual(ids(viewReceipts(list, 'all', 'amount')), [
    'r2',
    'r3',
    'r4',
    'r1',
  ]);
  assert.deepEqual(ids(viewReceipts(list, 'ready', 'added')), ['r1', 'r4']);
  assert.deepEqual(ids(viewReceipts(list, 'todo', 'added')), ['r2']);
  assert.deepEqual(ids(viewReceipts(list, 'saved', 'added')), ['r3']);
});

test('applies a change to selected receipts but never to saved ones', () => {
  const list = [
    receipt('r1'),
    receipt('r2', {}, { status: 'saved' }),
    receipt('r3', {}, { status: 'error', error: 'boom' }),
    receipt('r4'),
  ];
  const out = applyToReceipts(list, new Set(['r1', 'r2', 'r3']), () => ({
    paidFromAccountId: '9',
    date: '2020-02-02',
  }));
  assert.equal(out[0].values.paidFromAccountId, '9');
  assert.equal(out[0].dateGuessed, false);
  assert.equal(out[1].values.paidFromAccountId, '');
  assert.equal(out[2].status, 'todo');
  assert.equal(out[2].error, undefined);
  assert.equal(out[3].values.paidFromAccountId, '');
  assert.equal(out[3].dateGuessed, true);
});

test('summarizes counts and totals', () => {
  const s = summarize([
    receipt('r1', { ...ready, amount: '10.10' }),
    receipt('r2', { ...ready, amount: '0.20' }),
    receipt('r3', { amount: '7' }),
    receipt('r4', { ...ready, amount: '3' }, { status: 'saved' }),
    receipt('r5', { ...ready, amount: '1' }, { status: 'error' }),
  ]);
  assert.equal(s.total, 5);
  assert.equal(s.ready, 3);
  assert.equal(s.readyAmount, 11.3);
  assert.equal(s.todo, 1);
  assert.equal(s.saved, 1);
  assert.equal(s.savedAmount, 3);
  assert.equal(s.failed, 1);
});

test('flags likely duplicates by total and date or by file', () => {
  const dupes = findLikelyDuplicates([
    receipt('r1', { amount: '12.50', date: '2024-01-01' }),
    receipt('r2', { amount: '$12.5', date: '2024-01-01' }),
    receipt('r3', { amount: '12.50', date: '2024-01-02' }),
    { ...receipt('r4'), fileName: 'same.jpg', fileSize: 77 },
    { ...receipt('r5'), fileName: 'same.jpg', fileSize: 77 },
  ]);
  assert.deepEqual([...dupes].sort(), ['r1', 'r2', 'r4', 'r5']);
});

test('moves to the next receipt that still needs saving, wrapping around', () => {
  const list = [
    receipt('r1'),
    receipt('r2', {}, { status: 'saved' }),
    receipt('r3'),
  ];
  assert.equal(nextToDo(list, 'r1')?.id, 'r3');
  assert.equal(nextToDo(list, 'r3')?.id, 'r1');
  assert.equal(nextToDo([receipt('r1')], 'r1'), null);
  assert.equal(nextToDo(list, null)?.id, 'r1');
});

test('accepts photos and PDFs, including HEIC with no type', () => {
  assert.ok(isAcceptedReceiptFile({ type: 'image/jpeg', name: 'a.jpg' }));
  assert.ok(isAcceptedReceiptFile({ type: 'application/pdf', name: 'a.pdf' }));
  assert.ok(isAcceptedReceiptFile({ type: '', name: 'IMG_1.HEIC' }));
  assert.ok(!isAcceptedReceiptFile({ type: 'text/plain', name: 'notes.txt' }));
});
