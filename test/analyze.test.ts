import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeTrace } from '../src/analyze.ts';

const trace = (f: string) => analyzeTrace(readFileSync(new URL(`../traces/${f}`, import.meta.url), 'utf8'));
const codes = (d: ReturnType<typeof analyzeTrace>, sev?: string) => d.findings.filter((f) => !sev || f.severity === sev).map((f) => f.code);
const raw = (offer: string[], answer: string[]) => {
  const s = (lines: string[]) => ['v=0', 'o=- 1 1 IN IP4 192.0.2.1', 's=-', 'c=IN IP4 192.0.2.1', 't=0 0', ...lines].join('\n');
  return analyzeTrace(`${s(offer)}\n---\n${s(answer)}\n`);
};

test('01 clean G.711: RFC 4733 both ways on PT 101, no errors or warnings', () => {
  const d = trace('01-g711-clean.sip');
  assert.deepEqual(codes(d, 'error'), []);
  assert.deepEqual(codes(d, 'warn'), []);
  assert.deepEqual(d.directions.map((x) => [x.method, x.pt]), [['rfc4733', 101], ['rfc4733', 101]]);
  assert.match(d.verdict.at(-1)!, /looks correct/);
});

test('02 answer drops telephone-event: RFC 4733 off both ways, INFO not allowed by the IVR', () => {
  const d = trace('02-answer-drops-telephone-event.sip');
  assert.ok(codes(d, 'error').includes('TE_DROPPED_IN_ANSWER'));
  assert.ok(codes(d).includes('INFO_NOT_ALLOWED'));
  assert.deepEqual(d.directions.map((x) => x.method), ['fallback', 'fallback']);
  assert.equal(d.directions[0].infoAllowed, false);
});

test('03 B2BUA payload-type mismatch: each side sends with the OTHER side\'s number', () => {
  const d = trace('03-b2bua-payload-type-mismatch.sip');
  assert.deepEqual(codes(d, 'error'), []);
  assert.ok(codes(d, 'warn').includes('TE_PT_MISMATCH'));
  assert.equal(d.directions[0].pt, 96);  // caller -> callee
  assert.equal(d.directions[1].pt, 101); // callee -> caller
});

test('04 WebRTC Opus with telephone-event/8000 only: clock-rate mismatch', () => {
  const d = trace('04-webrtc-opus-te8000-only.sdp');
  assert.equal(d.codec?.encoding, 'opus');
  assert.ok(codes(d, 'error').includes('TE_RATE_MISMATCH'));
  assert.ok(codes(d, 'error').includes('INBAND_COMPRESSED'));
  assert.deepEqual(d.directions.map((x) => x.method), ['rfc4733-broken', 'rfc4733-broken']);
});

test('04b same call, answer keeps telephone-event/48000: fixed', () => {
  const d = raw(
    ['m=audio 9 RTP/AVP 111 126 110', 'a=rtpmap:111 opus/48000/2', 'a=rtpmap:126 telephone-event/8000', 'a=rtpmap:110 telephone-event/48000', 'a=fmtp:110 0-15'],
    ['m=audio 9 RTP/AVP 111 110', 'a=rtpmap:111 opus/48000/2', 'a=rtpmap:110 telephone-event/48000', 'a=fmtp:110 0-15'],
  );
  assert.deepEqual(codes(d, 'error'), []);
  assert.deepEqual(d.directions.map((x) => [x.method, x.pt, x.clockRate]), [['rfc4733', 110, 48000], ['rfc4733', 110, 48000]]);
});

test('05 G.729 without telephone-event: in-band over a compressed codec', () => {
  const d = trace('05-g729-no-telephone-event.sip');
  assert.ok(codes(d, 'warn').includes('TE_NOT_OFFERED'));
  assert.ok(codes(d, 'error').includes('INBAND_COMPRESSED'));
  assert.equal(d.directions[0].infoAllowed, true);
});

test('06 RFC 4733 plus SIP INFO: duplicate-digit risk, INFO digit extracted', () => {
  const d = trace('06-rfc4733-plus-sip-info.sip');
  assert.ok(codes(d, 'warn').includes('DUPLICATE_RISK'));
  assert.deepEqual(d.infoDigits.map((i) => [i.signal, i.duration, i.from]), [['5', 160, '1006']]);
});

test('06 INFO digit keeps its sender when From uses an upper-case SIP: scheme or sips:', () => {
  const text = readFileSync(new URL('../traces/06-rfc4733-plus-sip-info.sip', import.meta.url), 'utf8');
  for (const scheme of ['SIP', 'sips']) {
    const d = analyzeTrace(text.replaceAll('<sip:1006@', `<${scheme}:1006@`));
    assert.deepEqual(d.infoDigits.map((i) => i.from), ['1006'], scheme);
  }
});

test('07 fmtp edge cases: missing fmtp means 0-15; a receiver without * and # is an error', () => {
  const d = trace('07-fmtp-edge-cases.sdp');
  assert.ok(codes(d, 'info').includes('EVENTS_DEFAULT'));
  const e = d.findings.find((f) => f.code === 'EVENTS_MISSING_DIGITS')!;
  assert.match(e.message, /10-11/);
  assert.equal(d.directions[1].events, '0-15 (default)');
});

test('G.722 + telephone-event/8000 is NOT a clock-rate mismatch (RFC 3551 rate quirk)', () => {
  const d = raw(['m=audio 4000 RTP/AVP 9 101', 'a=rtpmap:101 telephone-event/8000'], ['m=audio 4000 RTP/AVP 9 101', 'a=rtpmap:101 telephone-event/8000']);
  assert.ok(!codes(d).includes('TE_RATE_MISMATCH'));
  assert.equal(d.directions[0].method, 'rfc4733');
});

test('sendonly offer (hold): no DTMF expected from answerer to offerer', () => {
  const d = raw(
    ['m=audio 4000 RTP/AVP 0 101', 'a=rtpmap:101 telephone-event/8000', 'a=sendonly'],
    ['m=audio 4000 RTP/AVP 0 101', 'a=rtpmap:101 telephone-event/8000', 'a=recvonly'],
  );
  assert.equal(d.directions[0].method, 'rfc4733');
  assert.equal(d.directions[1].method, 'not-sending');
});

test('no common codec and missing answer are reported, not thrown', () => {
  const d = raw(['m=audio 4000 RTP/AVP 0'], ['m=audio 4000 RTP/AVP 18']);
  assert.ok(codes(d, 'error').includes('NO_COMMON_CODEC'));
  const only = analyzeTrace('v=0\no=- 1 1 IN IP4 192.0.2.1\ns=-\nt=0 0\nm=audio 1 RTP/AVP 0\n');
  assert.ok(codes(only, 'error').includes('NO_OFFER_ANSWER'));
});
