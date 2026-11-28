import { looksLikeSip, parseSipMessage, allowedMethods, parseInfoDtmf, header, type InfoDtmf } from './sip.ts';
import { parseSdp, parseEvents, formatEvents, type AudioMedia, type PayloadFormat } from './sdp.ts';

export type Severity = 'error' | 'warn' | 'info' | 'ok';
export interface Finding { severity: Severity; code: string; message: string }

export interface SideReport {
  label: string;               // "caller (INVITE)", "callee (200 OK)", "offer", "answer"
  party: string;               // "caller" | "callee" | "offerer" | "answerer"
  media: AudioMedia;
  telephoneEvents: PayloadFormat[];
  allow?: string[];
  userAgent?: string;
}

export type Method = 'rfc4733' | 'rfc4733-broken' | 'fallback' | 'not-sending';

export interface DirectionReport {
  from: string;
  to: string;
  method: Method;
  pt?: number;                 // payload type the sender must put in RTP (the RECEIVER's number)
  clockRate?: number;
  events?: string;             // what the receiver said it can take
  codec?: string;              // negotiated audio codec, e.g. "PCMU/8000"
  fallbackReliable?: boolean;  // in-band tones over this codec are realistic
  infoAllowed?: boolean;       // receiver lists INFO in Allow
  summary: string;
}

export interface Diagnosis {
  offer?: SideReport;
  answer?: SideReport;
  codec?: PayloadFormat;
  directions: DirectionReport[];
  findings: Finding[];
  infoDigits: Array<InfoDtmf & { from: string }>;
  verdict: string[];
}

const NOT_AUDIO = new Set(['telephone-event', 'cn', 'red', 'ulpfec', 'rtx']);
// Codecs that carry DTMF tones well enough for detection: 64 kbit/s waveform/ADPCM codecs.
const TONE_SAFE = new Set(['pcmu', 'pcma', 'l16', 'g722']);
// Low-rate / perceptual codecs. RFC 4733 section 1.2: "low-rate voice codecs cannot be guaranteed
// to reproduce these tone signals accurately enough for automatic recognition".
const COMPRESSED = new Set(['g729', 'g729a', 'g723', 'gsm', 'ilbc', 'opus', 'amr', 'amr-wb', 'speex', 'silk', 'evs']);

export const codecName = (f: PayloadFormat) =>
  `${f.encoding === 'pcmu' || f.encoding === 'pcma' || f.encoding.startsWith('g') ? f.encoding.toUpperCase() : f.encoding}/${f.clockRate}`;

const teName = (f: PayloadFormat) => `telephone-event/${f.clockRate} (PT ${f.pt})`;

function telephoneEvents(m: AudioMedia): PayloadFormat[] {
  return m.payloadOrder.map((pt) => m.formats.get(pt)).filter((f): f is PayloadFormat => !!f && f.encoding === 'telephone-event');
}

const sends = (d: AudioMedia['direction']) => d === 'sendrecv' || d === 'sendonly';
const receives = (d: AudioMedia['direction']) => d === 'sendrecv' || d === 'recvonly';

/** Pick the audio codec the offerer SHOULD send (RFC 3264 section 7: first format in the answer that the offer also had). */
export function negotiatedCodec(offer: AudioMedia, answer: AudioMedia): PayloadFormat | undefined {
  for (const pt of answer.payloadOrder) {
    const a = answer.formats.get(pt);
    if (!a || NOT_AUDIO.has(a.encoding)) continue;
    for (const o of offer.formats.values()) if (o.encoding === a.encoding && o.clockRate === a.clockRate) return a;
  }
  return undefined;
}

/** Split a trace file into blocks separated by "---" lines; drop "#" comment lines. */
export function splitBlocks(text: string): string[] {
  return text.replace(/\r\n/g, '\n').split(/^---\s*$/m)
    .map((b) => b.split('\n').filter((l) => !/^#/.test(l)).join('\n').trim())
    .filter(Boolean);
}

export function analyzeTrace(text: string): Diagnosis {
  const sides: SideReport[] = [];
  const infoDigits: Diagnosis['infoDigits'] = [];
  let rawCount = 0;
  for (const block of splitBlocks(text)) {
    if (looksLikeSip(block)) {
      const msg = parseSipMessage(block);
      const info = parseInfoDtmf(msg);
      if (info) {
        const from = /<?sip:([^@>;]+)/.exec(header(msg, 'from') ?? '')?.[1] ?? '?';
        infoDigits.push({ ...info, from });
        continue;
      }
      const media = parseSdp(msg.body);
      if (!media) continue;
      const party = msg.isRequest ? 'caller' : 'callee';
      sides.push({
        label: `${party} (${msg.isRequest ? msg.method : `${msg.status}`})`, party, media,
        telephoneEvents: telephoneEvents(media), allow: allowedMethods(msg),
        userAgent: header(msg, 'user-agent') ?? header(msg, 'server'),
      });
    } else {
      const media = parseSdp(block);
      if (!media) continue;
      const party = rawCount++ === 0 ? 'offerer' : 'answerer';
      sides.push({ label: party === 'offerer' ? 'offer' : 'answer', party, media, telephoneEvents: telephoneEvents(media) });
    }
  }
  return diagnose(sides[0], sides[1], infoDigits);
}

export function diagnose(offer: SideReport | undefined, answer: SideReport | undefined, infoDigits: Diagnosis['infoDigits'] = []): Diagnosis {
  const findings: Finding[] = [];
  const add = (severity: Severity, code: string, message: string) => findings.push({ severity, code, message });
  const d: Diagnosis = { offer, answer, directions: [], findings, infoDigits, verdict: [] };
  if (!offer || !answer) {
    add('error', 'NO_OFFER_ANSWER', 'Need an SDP offer and an SDP answer (e.g. INVITE + 200 OK, separated by a line of ---).');
    d.verdict.push('Cannot diagnose: offer/answer pair not found.');
    return d;
  }
  const codec = negotiatedCodec(offer.media, answer.media);
  d.codec = codec;
  if (!codec) add('error', 'NO_COMMON_CODEC', 'No audio codec appears in both offer and answer.');

  const oTE = offer.telephoneEvents, aTE = answer.telephoneEvents;
  const rate = codec?.clockRate;

  // 1. Is telephone-event there at all?
  if (!oTE.length && !aTE.length) {
    add('warn', 'TE_NOT_OFFERED', 'Neither side lists telephone-event: RFC 4733 DTMF is off. Digits can only travel as in-band tones or SIP INFO.');
  } else if (oTE.length && !aTE.length) {
    add('error', 'TE_DROPPED_IN_ANSWER',
      `The ${offer.party} offered ${oTE.map(teName).join(', ')} but the answer dropped it. RFC 3264 section 7: the offerer MUST send using a format listed in the answer, so RFC 4733 is off in BOTH directions.`);
  } else if (!oTE.length && aTE.length) {
    add('warn', 'TE_NOT_IN_OFFER', `The answer lists ${aTE.map(teName).join(', ')} although the offer had no telephone-event. The answerer cannot send a format the offer did not list.`);
  }

  // 2. Common clock rates, and one that matches the audio codec.
  const commonRates = [...new Set(aTE.map((f) => f.clockRate))].filter((r) => oTE.some((o) => o.clockRate === r));
  if (oTE.length && aTE.length && !commonRates.length) {
    add('error', 'TE_RATE_NO_OVERLAP', `telephone-event rates do not overlap: offer ${oTE.map((f) => f.clockRate).join('/')}, answer ${aTE.map((f) => f.clockRate).join('/')}.`);
  }
  const oAtRate = rate ? oTE.find((f) => f.clockRate === rate) : undefined;
  const aAtRate = rate ? aTE.find((f) => f.clockRate === rate) : undefined;
  const negotiated = !!(oAtRate && aAtRate);
  if (codec && commonRates.length && !negotiated) {
    add('error', 'TE_RATE_MISMATCH',
      `Audio is ${codecName(codec)} but telephone-event is only negotiated at ${commonRates.join('/')} Hz. RFC 4733 section 2.5.1.2: events MUST share the audio stream's timestamp base. ` +
      `JSEP (RFC 9429 section 5.10) disables DTMF for codecs without a telephone-event at the same clock rate, so a browser will not send digits at all.`);
  }

  // 3. Payload type numbers per direction.
  if (oAtRate && aAtRate && oAtRate.pt !== aAtRate.pt) {
    add('warn', 'TE_PT_MISMATCH',
      `telephone-event/${rate} is PT ${oAtRate.pt} in the offer but PT ${aAtRate.pt} in the answer. Legal (RFC 3264 section 6.1 only says SHOULD match), but each side must send with the OTHER side's number: ` +
      `${offer.party} -> ${answer.party} uses ${aAtRate.pt}, ${answer.party} -> ${offer.party} uses ${oAtRate.pt}. A stack or B2BUA that reuses its own number sends digits the far end discards.`);
  }
  if (codec) {
    const oCodec = [...offer.media.formats.values()].find((f) => f.encoding === codec.encoding && f.clockRate === codec.clockRate);
    if (oCodec && oCodec.pt !== codec.pt) add('info', 'CODEC_PT_DIFFERS', `${codecName(codec)} is PT ${oCodec.pt} in the offer and PT ${codec.pt} in the answer.`);
  }

  // 4. Events each receiver accepts (RFC 4733 section 2.5.1.1: send only what the receiver listed; none listed = assume 0-15).
  for (const [side, te] of [[offer, oAtRate], [answer, aAtRate]] as const) {
    if (!te) continue;
    if (te.fmtp === undefined) {
      add('info', 'EVENTS_DEFAULT', `${side.label}: ${teName(te)} has no a=fmtp, so the sender SHOULD assume events 0-15 only (RFC 4733 section 2.5.1.1).`);
      continue;
    }
    const ev = parseEvents(te.fmtp);
    if (!ev) { add('warn', 'EVENTS_MALFORMED', `${side.label}: a=fmtp:${te.pt} ${te.fmtp} is not a valid events list (expected e.g. 0-15).`); continue; }
    const missingDigits = [...Array(12).keys()].filter((e) => !ev.has(e));
    if (missingDigits.length) add('error', 'EVENTS_MISSING_DIGITS', `${side.label}: a=fmtp:${te.pt} ${te.fmtp} does not accept events ${formatEvents(new Set(missingDigits))} (0-9 are digits, 10 is *, 11 is #). The peer must not send them.`);
    else if (![12, 13, 14, 15].every((e) => ev.has(e))) add('info', 'EVENTS_NO_ABCD', `${side.label}: a=fmtp:${te.pt} ${te.fmtp} has no A-D (12-15). Fine for keypads, worth knowing for test tools.`);
    if (ev.has(16)) add('info', 'EVENT_16', `${side.label}: a=fmtp:${te.pt} ${te.fmtp} includes 16 (flash from RFC 2833; reserved in RFC 4733). Harmless and very common.`);
  }

  // 5. Fallback quality when RFC 4733 is not usable.
  const tonesOk = codec ? TONE_SAFE.has(codec.encoding) : false;
  const tonesBad = codec ? COMPRESSED.has(codec.encoding) : false;
  if (!negotiated && codec) {
    if (tonesBad) add('error', 'INBAND_COMPRESSED', `Without RFC 4733 the only media path for digits is in-band tones inside ${codecName(codec)}. RFC 4733 section 1.2: low-rate codecs cannot be guaranteed to reproduce tones well enough for automatic recognition.`);
    else if (tonesOk) add('warn', 'INBAND_ONLY', `Without RFC 4733 digits must be detected in-band from ${codecName(codec)} audio. That works only if BOTH ends are configured for in-band (e.g. Asterisk dtmf_mode=inband) or SIP INFO.`);
    else add('warn', 'INBAND_UNKNOWN', `Without RFC 4733 digits must survive ${codecName(codec)} as tones; not a codec known to carry DTMF reliably.`);
    for (const s of [offer, answer]) {
      if (!s.allow) continue;
      if (s.allow.includes('INFO')) add('info', 'INFO_ALLOWED', `${s.label} lists INFO in Allow. SIP INFO DTMF is possible, but it is "legacy INFO usage": proprietary bodies, no SDP or Recv-Info negotiation (RFC 6086 section 2), so both sides must be configured for it.`);
      else add('warn', 'INFO_NOT_ALLOWED', `${s.label} does not list INFO in Allow: SIP INFO DTMF towards it will likely be rejected.`);
    }
  }
  if (negotiated && infoDigits.length) {
    add('warn', 'DUPLICATE_RISK', `RFC 4733 is negotiated AND the trace carries ${infoDigits.length} SIP INFO DTMF request(s). If the receiver honours both, every key press can count twice.`);
  } else if (negotiated && tonesOk) {
    add('info', 'DUAL_PATH', `RFC 4733 over ${codecName(codec!)}: the tones may ALSO be audible in the audio (RFC 7874 asks WebRTC senders to suppress them; other senders may not). Do not run in-band detection on top of RFC 4733 or digits can double.`);
  }
  for (const i of infoDigits) add('info', 'INFO_DTMF', `SIP INFO from ${i.from}: ${i.contentType} Signal=${i.signal}${i.duration !== undefined ? ` Duration=${i.duration}` : ''}`);

  // 6. Per-direction result.
  const dir = (from: SideReport, to: SideReport, te: PayloadFormat | undefined): DirectionReport => {
    const base = { from: from.party, to: to.party, codec: codec ? codecName(codec) : undefined };
    if (!sends(from.media.direction) || !receives(to.media.direction)) {
      return { ...base, method: 'not-sending', summary: `${from.party} -> ${to.party}: stream not sending in this direction (${from.media.direction}/${to.media.direction}).` };
    }
    if (negotiated && te) {
      const events = te.fmtp === undefined ? '0-15 (default)' : te.fmtp;
      return { ...base, method: 'rfc4733', pt: te.pt, clockRate: te.clockRate, events,
        summary: `${from.party} -> ${to.party}: RFC 4733, send PT ${te.pt} telephone-event/${te.clockRate}, events ${events}, audio ${base.codec}` };
    }
    const infoAllowed = to.allow ? to.allow.includes('INFO') : undefined;
    const method: Method = commonRates.length ? 'rfc4733-broken' : 'fallback';
    const why = method === 'rfc4733-broken' ? 'telephone-event clock rate does not match the audio codec' : 'no RFC 4733';
    const info = infoAllowed === undefined ? '' : infoAllowed ? '; SIP INFO possible (receiver allows INFO)' : '; receiver does not allow INFO';
    const tones = !codec ? 'no common codec' : tonesBad ? `in-band tones over ${base.codec} are UNRELIABLE` : tonesOk ? `in-band tones over ${base.codec} only if both ends detect in-band` : `in-band over ${base.codec} untested`;
    return { ...base, method, fallbackReliable: tonesOk, infoAllowed, summary: `${from.party} -> ${to.party}: ${why}; ${tones}${info}` };
  };
  d.directions.push(dir(offer, answer, aAtRate), dir(answer, offer, oAtRate));

  // 7. Verdict.
  for (const x of d.directions) d.verdict.push(x.summary);
  const errs = findings.filter((f) => f.severity === 'error');
  const warns = findings.filter((f) => f.severity === 'warn');
  if (errs.length) d.verdict.push(`KEY PRESSES WILL LIKELY BE LOST OR IGNORED (${errs.map((e) => e.code).join(', ')}).`);
  else if (warns.length) d.verdict.push(`DTMF can work, but depends on configuration (${warns.map((w) => w.code).join(', ')}).`);
  else d.verdict.push('DTMF negotiation looks correct in both directions.');
  return d;
}
