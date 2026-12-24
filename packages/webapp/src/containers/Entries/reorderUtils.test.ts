// Run with: node --test src/containers/Entries/reorderUtils.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getReorderableCount, moveLine } from './reorderUtils.ts';

test('moves a line up and down', () => {
  assert.deepEqual(moveLine(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepEqual(moveLine(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveLine(['a', 'b', 'c'], 1, 1), ['a', 'b', 'c']);
});

test('leaves out the blank line at the end', () => {
  assert.equal(getReorderableCount([{ itemId: 1 }, { itemId: '' }]), 1);
  assert.equal(getReorderableCount([{ itemId: 1 }, { itemId: 2 }]), 2);
  assert.equal(getReorderableCount([]), 0);
});
