// Regression tests for the WebKit drag-protocol error classifier. Playwright's
// WebKit build throws "Protocol error (Page.dispatchDragEvent): ... can't
// access property dataTransfer" from page.mouse.move during a drag on some
// pages (microsoft/playwright#43082 / #43417 family). The control server must
// swallow exactly this driver bug — and nothing else — instead of toasting it
// on every streamed mouse frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isIgnorableDragError } from '../src/lib/inputErrors.ts';

test('the exact error seen on a MacBook Air drag is ignored', () => {
  const msg =
    'mouse.move: Protocol error (Page.dispatchDragEvent): error in channel "content::11/16/13": exception while running method "dispatchDragEvent" in namespace "page": can\'t access property "dataTransfer"';
  assert.equal(isIgnorableDragError(new Error(msg)), true);
});

test('variants without the channel preamble are ignored', () => {
  assert.equal(
    isIgnorableDragError(new Error('Protocol error (Page.dispatchDragEvent): can\'t access property "dataTransfer"')),
    true,
  );
  assert.equal(
    isIgnorableDragError(new Error('mouse.up: Protocol error (Page.dispatchDragEvent): missing dataTransfer')),
    true,
  );
});

test('other protocol errors are NOT ignored', () => {
  assert.equal(isIgnorableDragError(new Error('Protocol error (Page.dispatchMouseEvent): Node not found')), false);
  assert.equal(isIgnorableDragError(new Error('Target closed')), false);
  assert.equal(isIgnorableDragError(new Error('page.evaluate: Execution context destroyed')), false);
  assert.equal(isIgnorableDragError(new Error('Timeout 30000ms exceeded')), false);
});

test('non-errors and empty input are not ignored', () => {
  assert.equal(isIgnorableDragError(undefined), false);
  assert.equal(isIgnorableDragError(null), false);
  assert.equal(isIgnorableDragError(new Error('')), false);
});
