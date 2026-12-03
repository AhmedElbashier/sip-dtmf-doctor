// Minimal SIP message parsing: just enough to find the SDP body, Allow,
// and legacy INFO DTMF bodies. Not a full RFC 3261 parser on purpose.

export interface SipMessage {
  startLine: string;
  isRequest: boolean;
  method?: string; // INVITE, INFO, ...
  status?: number; // 200, ...
  headers: Array<{ name: string; value: string }>;
  body: string;
}

// RFC 3261 section 7.3.3 compact header forms.
const COMPACT: Record<string, string> = {
  v: 'via', m: 'contact', f: 'from', t: 'to', i: 'call-id',
  c: 'content-type', l: 'content-length', k: 'supported', s: 'subject', e: 'content-encoding',
};

export function canonicalName(name: string): string {
  const n = name.trim().toLowerCase();
  return COMPACT[n] ?? n;
}

export function looksLikeSip(raw: string): boolean {
  const first = raw.replace(/\r\n/g, '\n').trimStart().split('\n', 1)[0] ?? '';
  return /^SIP\/2\.0\s+\d{3}/i.test(first) || /^[A-Z]+\s+\S+\s+SIP\/2\.0\s*$/i.test(first);
}

export function parseSipMessage(raw: string): SipMessage {
  const text = raw.replace(/\r\n/g, '\n').replace(/^\n+/, '');
  const split = text.indexOf('\n\n');
  const head = split === -1 ? text : text.slice(0, split);
  const body = split === -1 ? '' : text.slice(split + 2);
  const lines = head.split('\n');
  const startLine = lines.shift()?.trim() ?? '';
  const headers: SipMessage['headers'] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && headers.length) { // header folding
      headers[headers.length - 1].value += ' ' + line.trim();
      continue;
    }
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    headers.push({ name: canonicalName(line.slice(0, idx)), value: line.slice(idx + 1).trim() });
  }
  const resp = /^SIP\/2\.0\s+(\d{3})/i.exec(startLine);
  const req = /^([A-Z]+)\s+\S+\s+SIP\/2\.0$/i.exec(startLine);
  if (!resp && !req) throw new Error(`Not a SIP start line: "${startLine}"`);
  return {
    startLine,
    isRequest: !!req,
    method: req ? req[1].toUpperCase() : undefined,
    status: resp ? Number(resp[1]) : undefined,
    headers,
    body,
  };
}

export function header(msg: SipMessage, name: string): string | undefined {
  const want = canonicalName(name);
  return msg.headers.find((h) => h.name === want)?.value;
}

/**
 * User part of the URI in a From/To/Contact value, e.g. "1006" from
 * `"Desk" <SIP:1006@pbx.example.com>;tag=1`. Takes the URI from inside <...>
 * when present so a display name containing "sip:" is not picked up. The
 * scheme is case-insensitive (RFC 3261 section 19.1.4) and may be sip, sips
 * or tel; for tel the number is returned. Undefined when there is no user part.
 */
export function uriUser(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const uri = /<([^>]*)>/.exec(value)?.[1] ?? value.split(';', 1)[0];
  const m = /^\s*(sips?|tel):([^@;?>\s]+)(@)?/i.exec(uri);
  if (!m) return undefined;
  if (m[1].toLowerCase() === 'tel') return m[2];
  if (!m[3]) return undefined; // sip:host has no user part
  return m[2].split(':', 1)[0]; // drop an RFC 3261 user:password
}

/** Method tokens from all Allow headers (comma separated, possibly repeated). */
export function allowedMethods(msg: SipMessage): string[] | undefined {
  const vals = msg.headers.filter((h) => h.name === 'allow').map((h) => h.value);
  if (!vals.length) return undefined;
  return vals.flatMap((v) => v.split(',')).map((s) => s.trim().toUpperCase()).filter(Boolean);
}

export interface InfoDtmf { contentType: string; signal: string; duration?: number }

/**
 * Legacy INFO DTMF (RFC 6086 section 2: "proprietary and have not been standardized").
 * Two bodies are common in the wild:
 *   application/dtmf-relay:  "Signal=5\r\nDuration=160"
 *   application/dtmf:        "5"
 */
export function parseInfoDtmf(msg: SipMessage): InfoDtmf | null {
  if (msg.method !== 'INFO') return null;
  const ct = (header(msg, 'content-type') ?? '').split(';')[0].trim().toLowerCase();
  const body = msg.body.replace(/\r\n/g, '\n').trim();
  if (ct === 'application/dtmf-relay') {
    const sig = /^\s*Signal\s*=\s*(\S+)/im.exec(body);
    const dur = /^\s*Duration\s*=\s*(\d+)/im.exec(body);
    if (!sig) return null;
    return { contentType: ct, signal: sig[1], duration: dur ? Number(dur[1]) : undefined };
  }
  if (ct === 'application/dtmf' && body) return { contentType: ct, signal: body.split(/\s+/)[0] };
  return null;
}
