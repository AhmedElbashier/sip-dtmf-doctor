import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSdp, parseEvents, formatEvents } from '../src/sdp.ts';

const sdp = (...lines: string[]) => ['v=0', 'o=- 1 1 IN IP4 192.0.2.1', 's=-', 'c=IN IP4 192.0.2.1', 't=0 0', ...lines].join('\r\n');

test('rtpmap, fmtp and m= order are parsed (CRLF input)', () => {
  const m = parseSdp(sdp('m=audio 4000 RTP/AVP 0 101', 'a=rtpmap:0 PCMU/8000', 'a=rtpmap:101 telephone-event/8000', 'a=fmtp:101 0-16'))!;
  assert.deepEqual(m.payloadOrder, [0, 101]);
  assert.equal(m.formats.get(101)?.encoding, 'telephone-event');
  assert.equal(m.formats.get(101)?.clockRate, 8000);
  assert.equal(m.formats.get(101)?.fmtp, '0-16');
});

test('static payload types without rtpmap come from the RFC 3551 table (G722 is 8000 on purpose)', () => {
  const m = parseSdp(sdp('m=audio 4000 RTP/AVP 18 9 8'))!;
  assert.equal(m.formats.get(18)?.encoding, 'g729');
  assert.equal(m.formats.get(9)?.clockRate, 8000);
  assert.equal(m.formats.get(8)?.fromStaticTable, true);
});

test('opus channels and rate are read from rtpmap', () => {
  const f = parseSdp(sdp('m=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=rtpmap:111 opus/48000/2'))!.formats.get(111)!;
  assert.equal(f.clockRate, 48000);
  assert.equal(f.channels, 2);
});

test('direction: media-level wins, session-level is the fallback', () => {
  assert.equal(parseSdp(sdp('a=sendonly', 'm=audio 4000 RTP/AVP 0'))!.direction, 'sendonly');
  assert.equal(parseSdp(sdp('a=sendonly', 'm=audio 4000 RTP/AVP 0', 'a=recvonly'))!.direction, 'recvonly');
  assert.equal(parseSdp(sdp('m=audio 4000 RTP/AVP 0'))!.direction, 'sendrecv');
});

test('only the first audio m= line is analysed; video attributes do not leak in', () => {
  const m = parseSdp(sdp('m=audio 4000 RTP/AVP 0', 'm=video 5000 RTP/AVP 101', 'a=rtpmap:101 telephone-event/8000'))!;
  assert.equal(m.formats.has(101), false);
});

test('not SDP returns null', () => {
  assert.equal(parseSdp('Signal=5\nDuration=160'), null);
});

test('parseEvents handles ranges, singles and rejects junk', () => {
  assert.deepEqual([...parseEvents('0-3,10,11')!], [0, 1, 2, 3, 10, 11]);
  assert.equal(parseEvents('0-15')!.size, 16);
  assert.equal(parseEvents('0 - 15'), null);
  assert.equal(parseEvents('15-0'), null);
  assert.equal(parseEvents(undefined), null);
});

test('formatEvents compacts back to ranges', () => {
  assert.equal(formatEvents(new Set([0, 1, 2, 3, 10, 11, 16])), '0-3,10-11,16');
});
