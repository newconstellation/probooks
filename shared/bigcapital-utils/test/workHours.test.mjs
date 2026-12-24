import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateWorkHours,
  formatWorkHours,
  formatWorkRates,
  getWorkedHours,
} from '../dist/index.mjs';

const day = {
  workStart: '06:00',
  workEnd: '02:00',
  dayRate: 800,
  overtimeAfter: 10,
  doubleTimeAfter: 14,
};
const money = (amount) => `$${amount.toFixed(2)}`;

test('bills 6am to 2am on an $800 day with overtime and double time', () => {
  const result = calculateWorkHours(day);

  assert.equal(result.hours, 20);
  assert.equal(result.total, 2240);
  assert.deepEqual(formatWorkRates(day, money), [
    'Day rate (10 hours): $800.00',
    'Overtime: 4 hours × $120.00 = $480.00',
    'Double time: 6 hours × $160.00 = $960.00',
  ]);
});

test('bills the whole day rate up to the overtime hour', () => {
  for (const workEnd of ['09:00', '16:00']) {
    assert.equal(calculateWorkHours({ ...day, workEnd }).total, 800);
  }
  assert.equal(calculateWorkHours({ ...day, workEnd: '16:30' }).total, 860);
});

test('takes its own overtime and double time rates', () => {
  const rates = { overtimeRate: '100', doubleTimeRate: 0 };
  assert.equal(calculateWorkHours({ ...day, ...rates }).total, 1200);
});

test('leaves out what is not set', () => {
  assert.equal(calculateWorkHours({ ...day, doubleTimeAfter: '' }).total, 2000);
  assert.equal(
    calculateWorkHours({ ...day, overtimeAfter: null, doubleTimeAfter: null })
      .total,
    800,
  );
  // Double time can't start before overtime.
  assert.equal(calculateWorkHours({ ...day, doubleTimeAfter: 8 }).total, 2400);
});

test('needs both times', () => {
  assert.equal(calculateWorkHours({ ...day, workEnd: '' }), null);
  assert.equal(getWorkedHours('6am', '14:00'), null);
  assert.deepEqual(formatWorkRates({ ...day, workEnd: null }, money), []);
});

test('formats the hours worked', () => {
  assert.equal(
    formatWorkHours('06:00', '02:00'),
    '6:00 AM – 2:00 AM (20 hours)',
  );
  assert.equal(formatWorkHours('12:00', '13:00'), '12:00 PM – 1:00 PM (1 hour)');
  assert.equal(formatWorkHours('00:15', '08:45'), '12:15 AM – 8:45 AM (8.5 hours)');
  assert.equal(formatWorkHours(null, '08:45'), '');
});
