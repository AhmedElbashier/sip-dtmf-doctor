# SYNTHETIC example trace written for this repo. Not captured from any real network.
# RFC 5737 documentation addresses only. A desk phone calls an IVR; both sides agree on
# PCMU + telephone-event/8000 with the same payload type. This is what "working" looks like.
INVITE sip:5000@198.51.100.20 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-01a;rport
Max-Forwards: 70
From: "Desk 1001" <sip:1001@pbx.example.com>;tag=a1
To: <sip:5000@pbx.example.com>
Call-ID: 01-g711-clean@192.0.2.10
CSeq: 1 INVITE
Contact: <sip:1001@192.0.2.10:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO, UPDATE
Content-Type: application/sdp
Content-Length: 231

v=0
o=- 4100001 4100001 IN IP4 192.0.2.10
s=desk
c=IN IP4 192.0.2.10
t=0 0
m=audio 16000 RTP/AVP 0 8 101
a=rtpmap:0 PCMU/8000
a=rtpmap:8 PCMA/8000
a=rtpmap:101 telephone-event/8000
a=fmtp:101 0-16
a=ptime:20
a=sendrecv
---
SIP/2.0 200 OK
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-01a;rport=5060;received=192.0.2.10
From: "Desk 1001" <sip:1001@pbx.example.com>;tag=a1
To: <sip:5000@pbx.example.com>;tag=b1
Call-ID: 01-g711-clean@192.0.2.10
CSeq: 1 INVITE
Contact: <sip:5000@198.51.100.20:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO, UPDATE
Content-Type: application/sdp
Content-Length: 212

v=0
o=- 7100001 7100001 IN IP4 198.51.100.20
s=ivr
c=IN IP4 198.51.100.20
t=0 0
m=audio 20000 RTP/AVP 0 101
a=rtpmap:0 PCMU/8000
a=rtpmap:101 telephone-event/8000
a=fmtp:101 0-16
a=ptime:20
a=sendrecv
