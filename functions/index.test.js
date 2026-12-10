'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkAuth, buildZeptoPayload, parseRequestBody, EMAIL_RE, getYesterdayWindow_, buildReportEmailHtml_, fmtNum_, fmtBytes_ } = require('./index.js');

test('parseRequestBody parses a raw JSON string body (text/plain content-type)', () => {
  const req = { body: '{"to_email":"a@example.com","event_name":"Test"}' };
  const data = parseRequestBody(req);
  assert.equal(data.to_email, 'a@example.com');
  assert.equal(data.event_name, 'Test');
});

test('parseRequestBody passes through an already-parsed object body', () => {
  const req = { body: { to_email: 'b@example.com', event_name: 'Test2' } };
  const data = parseRequestBody(req);
  assert.equal(data.to_email, 'b@example.com');
  assert.equal(data.event_name, 'Test2');
});

test('checkAuth accepts matching header', () => {
  process.env.WHENFREE_MAIL_KEY = 'test-key-123';
  const req = { get: (name) => (name === 'X-WhenFree-Key' ? 'test-key-123' : undefined) };
  assert.equal(checkAuth(req), true);
});

test('checkAuth rejects missing header', () => {
  process.env.WHENFREE_MAIL_KEY = 'test-key-123';
  const req = { get: () => undefined };
  assert.equal(checkAuth(req), false);
});

test('checkAuth rejects wrong header value', () => {
  process.env.WHENFREE_MAIL_KEY = 'test-key-123';
  const req = { get: () => 'wrong-value' };
  assert.equal(checkAuth(req), false);
});

test('buildZeptoPayload uses provided subject/body/html_body when present', () => {
  const payload = buildZeptoPayload({
    to_email: 'a@example.com',
    event_name: 'Test Event',
    meeting_url: 'https://whenfree.org/e/abc',
    subject: 'Custom subject',
    body: 'Custom text',
    html_body: '<p>Custom html</p>',
  });
  assert.equal(payload.to[0].email_address.address, 'a@example.com');
  assert.equal(payload.subject, 'Custom subject');
  assert.equal(payload.textbody, 'Custom text');
  assert.equal(payload.htmlbody, '<p>Custom html</p>');
  assert.equal(payload.from.address, 'no-reply@whenfree.org');
});

test('buildZeptoPayload falls back to default subject/body/html_body when absent', () => {
  const payload = buildZeptoPayload({
    to_email: 'b@example.com',
    event_name: 'Fallback Event',
    meeting_url: 'https://whenfree.org/e/xyz',
  });
  assert.equal(payload.subject, 'Your meeting link: Fallback Event');
  assert.match(payload.textbody, /https:\/\/whenfree\.org\/e\/xyz/);
  assert.match(payload.htmlbody, /https:\/\/whenfree\.org\/e\/xyz/);
});

test('EMAIL_RE accepts a plain valid address', () => {
  assert.equal(EMAIL_RE.test('susansjostrom@gmail.com'), true);
});

test('EMAIL_RE rejects a pasted "Name <email>" blob', () => {
  assert.equal(EMAIL_RE.test('susan sjostrom <susansjostrom@gmail.com>'), false);
  assert.equal(EMAIL_RE.test('susan sjostrom <susansjostrom@gmail.com'), false);
});

test('EMAIL_RE rejects strings with no valid email shape', () => {
  assert.equal(EMAIL_RE.test('not an email'), false);
  assert.equal(EMAIL_RE.test(''), false);
});

test('EMAIL_RE accepts multi-dot domains', () => {
  assert.equal(EMAIL_RE.test('a.b@mail.example.co.uk'), true);
});

test('EMAIL_RE runs in linear time on the CodeQL ReDoS input', () => {
  const evil = '!@!.' + '!.'.repeat(50000) + ' ';
  const t = Date.now();
  assert.equal(EMAIL_RE.test(evil), false);
  assert.ok(Date.now() - t < 100, `took ${Date.now() - t}ms`);
});

test('getYesterdayWindow_ produces a ~24h UTC window ending at IST midnight', () => {
  const { start, end, dateLabel } = getYesterdayWindow_();
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  assert.ok(endMs > startMs, 'end must be after start');
  assert.equal(endMs - startMs, 86400000, 'window must span exactly 24h (no DST edge in Asia/Jerusalem this test can hit)');
  // "end" is IST midnight for today, expressed in UTC: either 21:00 or 22:00 the previous UTC day.
  const endUtcHour = new Date(end).getUTCHours();
  assert.ok(endUtcHour === 21 || endUtcHour === 22, `expected IST midnight to land on UTC hour 21 or 22, got ${endUtcHour}`);
  assert.match(dateLabel, /^\w{3}, \d{1,2} \w{3} \d{4}$/, 'dateLabel should read like "Sun, 14 Sep 2026"');
});

test('fmtNum_ inserts thousands separators', () => {
  assert.equal(fmtNum_(0), '0');
  assert.equal(fmtNum_(999), '999');
  assert.equal(fmtNum_(1000), '1,000');
  assert.equal(fmtNum_(1234567), '1,234,567');
});

test('fmtBytes_ picks the right unit at each boundary', () => {
  assert.equal(fmtBytes_(500), '500 B');
  assert.equal(fmtBytes_(2048), '2 KB');
  assert.equal(fmtBytes_(5 * 1024 * 1024), '5.0 MB');
  assert.equal(fmtBytes_(1.5 * 1024 * 1024 * 1024), '1.50 GB');
});

test('daily report email fits a phone: no fixed pixel widths, pills cannot wrap', () => {
  const html = buildReportEmailHtml_({ eventCount: 143, newEvents: 0, reads: 1, writes: 1, deletes: 1, storage: 1, dateLabel: 'Wed, 9 Dec 2026' });
  assert.doesNotMatch(html, /\swidth="\d+"/, 'fixed-width tables overflow phone screens in the Gmail app');
  const pills = html.match(/<(a|span)\b[^>]*border-radius:100px[^>]*>/g) || [];
  assert.ok(pills.length > 0, 'expected at least one pill button');
  pills.forEach((p) => assert.match(p, /white-space:nowrap/, `pill can split across lines: ${p}`));
});
