import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSipMessage, allowedMethods, parseInfoDtmf, looksLikeSip, uriUser } from '../src/sip.ts';

test('compact headers and folded Allow are understood', () => {
  const m = parseSipMessage('INVITE sip:5000@198.51.100.20 SIP/2.0\r\nv: SIP/2.0/UDP 192.0.2.1:5060;branch=z9hG4bK-x\r\nc: application/sdp\r\nAllow: INVITE, ACK,\r\n  BYE, INFO\r\n\r\nv=0\r\n');
  assert.equal(m.method, 'INVITE');
  assert.equal(m.headers.find((h) => h.name === 'content-type')?.value, 'application/sdp');
  assert.deepEqual(allowedMethods(m), ['INVITE', 'ACK', 'BYE', 'INFO']);
});

test('no Allow header means "unknown", not "INFO forbidden"', () => {
  assert.equal(allowedMethods(parseSipMessage('SIP/2.0 200 OK\nVia: x\n\n')), undefined);
});

test('legacy INFO bodies: application/dtmf-relay and application/dtmf', () => {
  const relay = parseSipMessage('INFO sip:a@192.0.2.1 SIP/2.0\nContent-Type: application/dtmf-relay\n\nSignal=*\r\nDuration=250\r\n');
  assert.deepEqual(parseInfoDtmf(relay), { contentType: 'application/dtmf-relay', signal: '*', duration: 250 });
  const plain = parseSipMessage('INFO sip:a@192.0.2.1 SIP/2.0\nContent-Type: application/dtmf\n\n#\n');
  assert.equal(parseInfoDtmf(plain)?.signal, '#');
  const other = parseSipMessage('INFO sip:a@192.0.2.1 SIP/2.0\nContent-Type: application/json\n\n{}');
  assert.equal(parseInfoDtmf(other), null);
});

test('looksLikeSip tells SIP from raw SDP', () => {
  assert.equal(looksLikeSip('SIP/2.0 200 OK\n'), true);
  assert.equal(looksLikeSip('\nINVITE sip:x@192.0.2.1 SIP/2.0\n'), true);
  assert.equal(looksLikeSip('v=0\no=- 1 1 IN IP4 192.0.2.1'), false);
});

test('uriUser: user part of From/To values, case-insensitive scheme', () => {
  assert.equal(uriUser('<sip:1006@pbx.example.com>;tag=1'), '1006');
  assert.equal(uriUser('"Desk" <SIP:1006@pbx.example.com>;tag=1'), '1006');
  assert.equal(uriUser('<sips:alice@example.com>'), 'alice');
  assert.equal(uriUser('sip:1006@pbx.example.com;tag=1'), '1006');
  assert.equal(uriUser('"sip:spoof" <sip:1006@pbx.example.com>'), '1006');
  assert.equal(uriUser('<sip:1006:secret@pbx.example.com>'), '1006');
  assert.equal(uriUser('<TEL:+15551234567;phone-context=example.com>'), '+15551234567');
  assert.equal(uriUser('<sip:pbx.example.com>'), undefined);
  assert.equal(uriUser('<mailto:a@example.com>'), undefined);
  assert.equal(uriUser(undefined), undefined);
});
