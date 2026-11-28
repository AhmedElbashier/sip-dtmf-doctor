#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { analyzeTrace, codecName, type Severity } from './analyze.ts';

const args = process.argv.slice(2);
const json = args.includes('--json');
const color = !args.includes('--no-color') && (process.stdout.isTTY || args.includes('--color'));
const files = args.filter((a) => !a.startsWith('--'));
if (!files.length) {
  console.error('usage: sip-dtmf-doctor <trace.sip|offer-answer.sdp>... [--json] [--color|--no-color]');
  process.exit(64);
}

const paint = (code: string, s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const TAG: Record<Severity, string> = {
  error: paint('1;31', 'ERROR'), warn: paint('33', 'WARN '), info: paint('36', 'INFO '), ok: paint('32', 'OK   '),
};

let worst = 0;
const out: unknown[] = [];
for (const file of files) {
  const d = analyzeTrace(readFileSync(file, 'utf8'));
  if (d.findings.some((f) => f.severity === 'error')) worst = 2;
  if (json) {
    out.push({ file, codec: d.codec, directions: d.directions, findings: d.findings, infoDigits: d.infoDigits, verdict: d.verdict });
    continue;
  }
  console.log(paint('1', `== ${file}`));
  for (const s of [d.offer, d.answer]) {
    if (!s) continue;
    const te = s.telephoneEvents.map((f) => `te/${f.clockRate} pt=${f.pt}${f.fmtp !== undefined ? ` ev=${f.fmtp}` : ''}`).join(', ') || 'no telephone-event';
    const codecs = s.media.payloadOrder.map((pt) => s.media.formats.get(pt)).filter((f) => f && f.encoding !== 'telephone-event').map((f) => `${codecName(f!)}(${f!.pt})`).join(' ');
    console.log(`  ${paint('1', s.label.padEnd(16))} ${codecs} | ${te}`);
  }
  if (d.codec) console.log(`  audio codec: ${codecName(d.codec)}`);
  for (const f of d.findings) console.log(`    ${TAG[f.severity]} ${f.code.padEnd(21)} ${f.message}`);
  console.log(paint('1', '  Diagnosis:'));
  for (const v of d.verdict) console.log(`    -> ${v}`);
  console.log();
}
if (json) console.log(JSON.stringify(out, null, 2));
process.exit(worst);
