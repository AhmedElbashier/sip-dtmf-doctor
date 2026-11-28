# SYNTHETIC example trace written for this repo. Not captured from any real network.
# RFC 4733 is negotiated correctly, but the caller is ALSO configured to send each key as
# a legacy SIP INFO (application/dtmf-relay). An IVR that accepts both sees "5" twice.
INVITE sip:5000@198.51.100.20 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.16:5060;branch=z9hG4bK-06a;rport
Max-Forwards: 70
From: "Desk 1006" <sip:1006@pbx.example.com>;tag=a6
To: <sip:5000@pbx.example.com>
Call-ID: 06-dual@192.0.2.16
CSeq: 1 INVITE
Contact: <sip:1006@192.0.2.16:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO
Content-Type: application/sdp
Content-Length: 195

v=0
o=- 4600006 4600006 IN IP4 192.0.2.16
s=desk
c=IN IP4 192.0.2.16
t=0 0
m=audio 16006 RTP/AVP 8 101
a=rtpmap:8 PCMA/8000
a=rtpmap:101 telephone-event/8000
a=fmtp:101 0-15
a=sendrecv
---
SIP/2.0 200 OK
Via: SIP/2.0/UDP 192.0.2.16:5060;branch=z9hG4bK-06a;rport=5060;received=192.0.2.16
From: "Desk 1006" <sip:1006@pbx.example.com>;tag=a6
To: <sip:5000@pbx.example.com>;tag=b6
Call-ID: 06-dual@192.0.2.16
CSeq: 1 INVITE
Contact: <sip:5000@198.51.100.20:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO
Content-Type: application/sdp
Content-Length: 200

v=0
o=- 7600006 7600006 IN IP4 198.51.100.20
s=ivr
c=IN IP4 198.51.100.20
t=0 0
m=audio 20006 RTP/AVP 8 101
a=rtpmap:8 PCMA/8000
a=rtpmap:101 telephone-event/8000
a=fmtp:101 0-15
a=sendrecv
---
INFO sip:5000@198.51.100.20:5060 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.16:5060;branch=z9hG4bK-06b;rport
Max-Forwards: 70
From: "Desk 1006" <sip:1006@pbx.example.com>;tag=a6
To: <sip:5000@pbx.example.com>;tag=b6
Call-ID: 06-dual@192.0.2.16
CSeq: 2 INFO
Contact: <sip:1006@192.0.2.16:5060>
Content-Type: application/dtmf-relay
Content-Length: 24

Signal=5
Duration=160
