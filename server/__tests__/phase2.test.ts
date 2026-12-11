import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GmailService, GmailApiError } from '../gmailService';
import { extractVerification } from '../extractVerification';

test('Gmail transport uses account-specific bearer credentials, GET only, and bounded pagination', async () => {
  const calls: Array<{ url: URL; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: new URL(String(input)), init });
    return new Response(JSON.stringify({ messages: [{ id: 'abc' }], nextPageToken: 'next' }));
  };
  const gmail = new GmailService(async id => `token-${id}`, fetcher);
  const result = await gmail.listMessages('account-a', { maxResults: 10, pageToken: 'p', q: 'from:person@example.com' });
  assert.equal(result.nextPageToken, 'next');
  assert.equal(calls[0].url.hostname, 'gmail.googleapis.com');
  assert.equal(calls[0].url.searchParams.get('q'), 'from:person@example.com');
  assert.equal(calls[0].url.searchParams.get('pageToken'), 'p');
  assert.equal((calls[0].init?.headers as Record<string, string>).Authorization, 'Bearer token-account-a');
  assert.equal(calls[0].init?.method, 'GET');
  await gmail.message('account-b', 'abc', 'full');
  assert.equal((calls[1].init?.headers as Record<string, string>).Authorization, 'Bearer token-account-b');
  assert.throws(() => gmail.message('account-a', '../profile'));
  assert.throws(() => gmail.listMessages('account-a', { maxResults: 101 }));
});

test('Gmail errors are sanitized and response bodies are bounded', async () => {
  const denied = new GmailService(async () => 'secret-token', async () => new Response('sensitive', { status: 401 }));
  await assert.rejects(() => denied.profile('a'), (e: unknown) => e instanceof GmailApiError && e.code === 'gmail_unauthorized' && !e.message.includes('secret'));
  const large = new GmailService(async () => 'secret', async () => new Response('x'.repeat(5 * 1024 * 1024 + 1)));
  await assert.rejects(() => large.profile('a'), (e: unknown) => e instanceof GmailApiError && e.code === 'gmail_response_too_large');
});

test('verification extraction requires context and does not automatically open links', () => {
  assert.equal(extractVerification('Invoice', 'Order 123456, phone 555-123-4567, date 2026-12-09').code, null);
  const result = extractVerification('Sign-in verification', 'Your security code is 123456.\nVerify your account: https://example.com/verify?token=abc');
  assert.equal(result.code?.value, '123456');
  assert.equal(result.code?.confidence, 'medium');
  assert.equal(result.link?.url, 'https://example.com/verify?token=abc');
  assert.equal(extractVerification('Hello', 'See https://example.com/news').link, null);
});
