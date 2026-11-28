# sip-dtmf-doctor

[![ci](https://github.com/AhmedElbashier/sip-dtmf-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/AhmedElbashier/sip-dtmf-doctor/actions/workflows/ci.yml)

Paste a SIP `INVITE` and its `200 OK` (or a raw SDP offer and answer) and find out **why the IVR hears the caller but ignores every key press**.

DTMF can travel three ways: RFC 4733 `telephone-event` packets inside the RTP stream, SIP `INFO` requests, or plain tones in the audio. Which one is used is decided (or not) in the SDP offer/answer. This small, dependency-free TypeScript CLI reads that negotiation and tells you, **per direction**, what each side must send and what will break.

![terminal output for trace 04](docs/terminal-04.png)

## What it checks

| Code | Severity | What it means |
|---|---|---|
| `TE_DROPPED_IN_ANSWER` | error | the offer had `telephone-event`, the answer dropped it. RFC 3264 section 7: the offerer must send with a format from the answer, so RFC 4733 is off **both** ways |
| `TE_NOT_OFFERED` | warn | no `telephone-event` anywhere: only in-band tones or SIP INFO are left |
| `TE_NOT_IN_OFFER` | warn | the answer lists `telephone-event` although the offer did not |
| `TE_RATE_MISMATCH` | error | the audio codec runs at one clock rate (Opus: 48000) but `telephone-event` is only negotiated at another (8000). RFC 4733 section 2.5.1.2: events share the audio stream's timestamp base; JSEP ([RFC 9429](https://www.rfc-editor.org/rfc/rfc9429) section 5.10) disables DTMF for that codec |
| `TE_RATE_NO_OVERLAP` | error | both sides list `telephone-event`, at different rates |
| `TE_PT_MISMATCH` | warn | `telephone-event` has a different dynamic payload type on each side (e.g. 101 vs 96). Legal, but each side must send with the **other** side's number |
| `EVENTS_DEFAULT` / `EVENTS_MISSING_DIGITS` / `EVENTS_NO_ABCD` / `EVENT_16` / `EVENTS_MALFORMED` | info / error / info / info / warn | what `a=fmtp:<pt> 0-16` says the receiver accepts (no fmtp means 0-15, RFC 4733 section 2.5.1.1) |
| `INBAND_COMPRESSED` | error | no usable RFC 4733 and the codec is G.729, Opus, GSM, iLBC, AMR... In-band tones may not survive (RFC 4733 section 1.2) |
| `INBAND_ONLY` / `INBAND_UNKNOWN` | warn | no RFC 4733; in-band over G.711/G.722 works only if both ends are configured for it |
| `INFO_ALLOWED` / `INFO_NOT_ALLOWED` | info / warn | whether each side lists `INFO` in `Allow`. INFO DTMF is "legacy INFO usage" ([RFC 6086](https://www.rfc-editor.org/rfc/rfc6086) section 2): proprietary bodies, nothing to negotiate |
| `INFO_DTMF` | info | a SIP INFO with `application/dtmf-relay` or `application/dtmf` found in the trace, and its digit |
| `DUPLICATE_RISK` / `DUAL_PATH` | warn / info | two paths for the same key press: every digit can count twice |
| `CODEC_PT_DIFFERS` | info | the audio codec also has different payload types per side |

## Usage

Node 22.18+ (runs `.ts` directly via Node's built-in type stripping, no build step).

```bash
git clone https://github.com/AhmedElbashier/sip-dtmf-doctor && cd sip-dtmf-doctor
npm ci           # dev deps for typecheck only; the CLI has zero runtime dependencies
npm test         # 23 tests, node:test
node src/cli.ts traces/03-b2bua-payload-type-mismatch.sip
node src/cli.ts traces/*.sip traces/*.sdp --json
```

Exit code is `2` when any `error` finding exists, so it can run in CI against recorded traces.

Sample output (trace 03, a B2BUA that renumbers `telephone-event`):

```
== traces/03-b2bua-payload-type-mismatch.sip
  caller (INVITE)  PCMA/8000(8) PCMU/8000(0) | te/8000 pt=101 ev=0-15
  callee (200)     PCMA/8000(8) | te/8000 pt=96 ev=0-15
  audio codec: PCMA/8000
    WARN  TE_PT_MISMATCH        telephone-event/8000 is PT 101 in the offer but PT 96 in the answer. Legal (RFC 3264 section 6.1 only says SHOULD match), but each side must send with the OTHER side's number: caller -> callee uses 96, callee -> caller uses 101. A stack or B2BUA that reuses its own number sends digits the far end discards.
    INFO  DUAL_PATH             RFC 4733 over PCMA/8000: the tones may ALSO be audible in the audio (RFC 7874 asks WebRTC senders to suppress them; other senders may not). Do not run in-band detection on top of RFC 4733 or digits can double.
  Diagnosis:
    -> caller -> callee: RFC 4733, send PT 96 telephone-event/8000, events 0-15, audio PCMA/8000
    -> callee -> caller: RFC 4733, send PT 101 telephone-event/8000, events 0-15, audio PCMA/8000
    -> DTMF can work, but depends on configuration (TE_PT_MISMATCH).
```

### Input format

Raw SIP messages or raw SDP bodies, LF or CRLF, separated by a line of `---`. Lines starting with `#` are comments. The first SDP found is the offer, the second the answer (so a late offer in a `200 OK` with the answer in the `ACK` works too). SIP `INFO` requests in the same file are picked up as INFO DTMF.

### Library

```ts
import { analyzeTrace } from './src/analyze.ts';
const { directions, findings, verdict } = analyzeTrace(text);
// directions[0] = offerer -> answerer: { method: 'rfc4733', pt: 96, clockRate: 8000, events: '0-15', ... }
```

## Three DTMF paths, and where each breaks

![DTMF paths](docs/dtmf-paths.png)

## What to configure

| | Setting | Notes |
|---|---|---|
| Asterisk (PJSIP) | `dtmf_mode` on the endpoint: `rfc4733` (default), `inband`, `info`, `auto` (RFC 4733 if the peer supports it, else in-band), `auto_info` (RFC 4733, else INFO), `none` | `auto` is the forgiving choice for mixed trunks; plain `rfc4733` expects `telephone-event` in the peer's SDP |
| FreeSWITCH (Sofia profile) | `dtmf-type` (`rfc2833`, `info`, `none`), `rfc2833-pt` (default 101), `liberal-dtmf`, `pass-rfc2833` | in-band detection is the `start_dtmf` dialplan app; generating in-band towards a leg is `start_dtmf_generate` |
| Kamailio | nothing for RFC 4733: it is a SIP proxy and never touches RTP | INFO requests pass through like any in-dialog request; with rtpengine in the path, the telephone-event packets are relayed with the media |

## The sample traces are synthetic

Every file in [`traces/`](traces) was written by hand for this repo. None was captured from a real network. Addresses are RFC 5737 documentation ranges (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`); domains are `example.com` / `example.net`.

| Trace | Scenario | Verdict |
|---|---|---|
| `01-g711-clean.sip` | PCMU + telephone-event/8000 on PT 101 both ways | looks correct |
| `02-answer-drops-telephone-event.sip` | IVR answers PCMU only, no INFO in Allow | key presses lost (`TE_DROPPED_IN_ANSWER`) |
| `03-b2bua-payload-type-mismatch.sip` | offer PT 101, answer PT 96 | works only if each side sends the other's number |
| `04-webrtc-opus-te8000-only.sdp` | browser-style offer (te/8000 + te/48000), answer keeps Opus + te/8000 | key presses lost (`TE_RATE_MISMATCH`, `INBAND_COMPRESSED`) |
| `05-g729-no-telephone-event.sip` | G.729 trunk, no telephone-event | key presses lost (`INBAND_COMPRESSED`) |
| `06-rfc4733-plus-sip-info.sip` | RFC 4733 negotiated and a SIP INFO `Signal=5` | duplicate-digit risk |
| `07-fmtp-edge-cases.sdp` | no fmtp on one side, `0-9` on the other | `*` and `#` cannot be sent |

Full output of one run (7 traces: 5 errors, 5 warnings, 11 info findings): [`docs/demo-output.txt`](docs/demo-output.txt). Test run: [`docs/test-output.txt`](docs/test-output.txt).

## Limits

It reads the negotiation; it does not decode RTP. It cannot tell you whether a sender really used the right payload type, whether tones are audible in the audio, or what an SBC changed mid-path. Treat findings as "where to look first", then confirm in a capture (Wireshark: *Telephony > RTP > RTP Streams*, filter `rtpevent`).

## License

MIT. By [Ahmed Elbashier](https://github.com/AhmedElbashier) · [portfolio](https://ahmedelbashier-portfolio.netlify.app/)
