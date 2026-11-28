// SDP parsing focused on the audio m= line: payload types, rtpmap, fmtp, direction.

export interface PayloadFormat {
  pt: number;
  encoding: string;   // lower-case, e.g. "pcmu", "opus", "telephone-event"
  clockRate: number;  // from rtpmap, or the RFC 3551 static table
  channels?: number;
  fmtp?: string;
  fromStaticTable?: boolean;
}

export interface AudioMedia {
  port: number;
  proto: string;
  payloadOrder: number[];         // order on the m= line (= preference)
  formats: Map<number, PayloadFormat>;
  direction: 'sendrecv' | 'sendonly' | 'recvonly' | 'inactive';
  ptime?: number;
}

// RFC 3551 section 6, static audio payload types that still show up in SIP.
// G722 really is 8000 here: RFC 3551 keeps the clock rate "erroneously assigned in RFC 1890".
export const STATIC_PT: Record<number, { encoding: string; clockRate: number }> = {
  0: { encoding: 'pcmu', clockRate: 8000 },
  3: { encoding: 'gsm', clockRate: 8000 },
  4: { encoding: 'g723', clockRate: 8000 },
  8: { encoding: 'pcma', clockRate: 8000 },
  9: { encoding: 'g722', clockRate: 8000 },
  13: { encoding: 'cn', clockRate: 8000 },
  18: { encoding: 'g729', clockRate: 8000 },
};

export function parseSdp(body: string): AudioMedia | null {
  if (!/^v=0/m.test(body)) return null;
  let sessionDir: AudioMedia['direction'] | undefined;
  let audio: AudioMedia | null = null;
  let inAudio = false;
  let audioDir: AudioMedia['direction'] | undefined;
  const rtpmap = new Map<number, string>();
  const fmtp = new Map<number, string>();

  for (const raw of body.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (line.length < 2 || line[1] !== '=') continue;
    const t = line[0], v = line.slice(2);
    if (t === 'm') {
      if (audio) { inAudio = false; continue; } // only the first audio stream is analysed
      const [kind, port, proto, ...fmts] = v.split(/\s+/);
      inAudio = kind === 'audio';
      if (inAudio) {
        audio = {
          port: Number(port.split('/')[0]), proto,
          payloadOrder: fmts.map(Number).filter((n) => Number.isInteger(n)),
          formats: new Map(), direction: 'sendrecv',
        };
      }
      continue;
    }
    if (t !== 'a') continue;
    const dir = /^(sendrecv|sendonly|recvonly|inactive)$/.exec(v)?.[1] as AudioMedia['direction'] | undefined;
    if (!audio && dir) { sessionDir = dir; continue; }
    if (!inAudio || !audio) continue;
    if (dir) audioDir = dir;
    let m = /^rtpmap:(\d+)\s+(.+)$/i.exec(v);
    if (m) { rtpmap.set(Number(m[1]), m[2].trim()); continue; }
    m = /^fmtp:(\d+)\s+(.*)$/i.exec(v);
    if (m) { fmtp.set(Number(m[1]), m[2].trim()); continue; }
    m = /^ptime:(\d+)/i.exec(v);
    if (m) audio.ptime = Number(m[1]);
  }
  if (!audio) return null;
  audio.direction = audioDir ?? sessionDir ?? 'sendrecv';
  for (const pt of audio.payloadOrder) {
    const map = rtpmap.get(pt);
    let f: PayloadFormat | undefined;
    if (map) {
      const [enc, rate, ch] = map.split('/');
      f = { pt, encoding: enc.toLowerCase(), clockRate: Number(rate), channels: ch ? Number(ch) : undefined };
    } else if (STATIC_PT[pt]) {
      f = { pt, ...STATIC_PT[pt], fromStaticTable: true };
    }
    if (f) {
      if (fmtp.has(pt)) f.fmtp = fmtp.get(pt);
      audio.formats.set(pt, f);
    }
  }
  return audio;
}

/** Parse an RFC 4733 "events" list like "0-15,66,70". Returns null if malformed. */
export function parseEvents(list: string | undefined): Set<number> | null {
  if (list === undefined) return null;
  const out = new Set<number>();
  for (const part of list.split(',').map((s) => s.trim())) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    if (b < a || b > 255) return null;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return out;
}

/** Compact a set of event codes back into "0-15,66" form. */
export function formatEvents(events: Set<number>): string {
  const xs = [...events].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < xs.length; ) {
    let j = i;
    while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
    parts.push(i === j ? `${xs[i]}` : `${xs[i]}-${xs[j]}`);
    i = j + 1;
  }
  return parts.join(',');
}
