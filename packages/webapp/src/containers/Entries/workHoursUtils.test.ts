// Run with: node --test src/containers/Entries/workHoursUtils.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyItemToWorkHours,
  clearWorkHours,
  enableWorkHours,
  getWorkHoursRequest,
  updateWorkHours,
} from './workHoursUtils.ts';

const line = { rate: 800, quantity: '' };
const enabled = { ...line, ...enableWorkHours(line) };
const worked = {
  ...enabled,
  ...updateWorkHours(enabled, { workStart: '06:00', workEnd: '02:00' }),
};

test('takes the rate of the line as its day rate', () => {
  assert.equal(enabled.dayRate, 800);
  assert.equal(enabled.quantity, 1);
  assert.equal(enabled.overtimeAfter, 10);
  assert.equal(enabled.doubleTimeAfter, 14);
  assert.equal(enableWorkHours(line, { overtimeAfter: 8 }).overtimeAfter, 8);
});

test('works out the rate and gives the day rate back', () => {
  assert.equal(worked.rate, 2240);
  assert.equal(clearWorkHours(worked).rate, 800);
  assert.equal(updateWorkHours(worked, { workEnd: '' }).rate, 800);
});

test('keeps the hours when the service changes', () => {
  const free = applyItemToWorkHours(worked, { rate: 0, quantity: 1 });
  assert.equal(free.rate, 2240);
  const priced = applyItemToWorkHours(worked, { rate: 1000, quantity: 1 });
  assert.equal(priced.rate, 2800);
  assert.equal(applyItemToWorkHours(line, { rate: 50 }).rate, 50);
});

test('sends numbers, and nothing without both times', () => {
  assert.deepEqual(getWorkHoursRequest({ ...worked, overtimeRate: '125.5' }), {
    workStart: '06:00',
    workEnd: '02:00',
    dayRate: 800,
    overtimeAfter: 10,
    overtimeRate: 125.5,
    doubleTimeAfter: 14,
    doubleTimeRate: null,
  });
  assert.deepEqual(getWorkHoursRequest(enabled), {});
});
