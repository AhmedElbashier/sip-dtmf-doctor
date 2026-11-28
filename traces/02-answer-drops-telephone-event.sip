# SYNTHETIC example trace written for this repo. Not captured from any real network.
# The caller offers telephone-event, but the IVR side answers with PCMU only.
# RFC 3264 section 7: the offerer must send with a format from the answer, so RFC 4733 is
# now off in both directions, and the IVR's Allow has no INFO either.
INVITE sip:5000@198.51.100.20 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.11:5060;branch=z9hG4bK-02a;rport
Max-Forwards: 70
From: "Softphone 1002" <sip:1002@pbx.example.com>;tag=a2
To: <sip:5000@pbx.example.com>
Call-ID: 02-answer-drops-te@192.0.2.11
CSeq: 1 INVITE
Contact: <sip:1002@192.0.2.11:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO, NOTIFY
Content-Type: application/sdp
Content-Length: 223

v=0
o=- 4200002 4200002 IN IP4 192.0.2.11
s=softphone
c=IN IP4 192.0.2.11
t=0 0
m=audio 4002 RTP/AVP 0 8 101
a=rtpmap:0 PCMU/8000
a=rtpmap:8 PCMA/8000
a=rtpmap:101 telephone-event/8000
a=fmtp:101 0-16
a=sendrecv
---
SIP/2.0 200 OK
Via: SIP/2.0/UDP 192.0.2.11:5060;branch=z9hG4bK-02a;rport=5060;received=192.0.2.11
From: "Softphone 1002" <sip:1002@pbx.example.com>;tag=a2
To: <sip:5000@pbx.example.com>;tag=b2
Call-ID: 02-answer-drops-te@192.0.2.11
CSeq: 1 INVITE
Contact: <sip:5000@198.51.100.20:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS
Content-Type: application/sdp
Content-Length: 144

v=0
o=- 7200002 7200002 IN IP4 198.51.100.20
s=ivr
c=IN IP4 198.51.100.20
t=0 0
m=audio 20002 RTP/AVP 0
a=rtpmap:0 PCMU/8000
a=sendrecv
