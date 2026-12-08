// Unit tests for the shared URL normalizer used by both the control server
// and the frontend address bar. They pin the exact behavior that once broke:
// "localhost:3000/foo" must be read as host:port and get an http:// prefix,
// not be rejected as an unknown "localhost:" scheme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl } from '../src/lib/normalizeUrl.ts';

test('localhost:3000/foo is host:port and gets http://', () => {
  assert.equal(normalizeUrl('localhost:3000/foo'), 'http://localhost:3000/foo');
});

test('bare host gets http:// prefix', () => {
  assert.equal(normalizeUrl('example.com'), 'http://example.com/');
});

test('https URL is kept as-is', () => {
  assert.equal(normalizeUrl('https://example.dev/a?b=1'), 'https://example.dev/a?b=1');
});

test('host is lowercased, path preserved', () => {
  assert.equal(normalizeUrl('HTTP://EXAMPLE.com/Path'), 'http://example.com/Path');
});

test('empty input throws', () => {
  assert.throws(() => normalizeUrl(''), /empty/i);
  assert.throws(() => normalizeUrl('   '), /empty/i);
});

test('non-http schemes are rejected', () => {
  assert.throws(() => normalizeUrl('ftp://example.com'), /Only http/i);
  assert.throws(() => normalizeUrl('file:///etc/passwd'), /Only http/i);
});

test('a real scheme with a path is preserved, not double-prefixed', () => {
  assert.equal(normalizeUrl('http://localhost:3000/x'), 'http://localhost:3000/x');
});
