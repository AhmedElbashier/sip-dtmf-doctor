# SYNTHETIC example trace written for this repo. Not captured from any real network.
# An old trunk gateway offers G.729 and no telephone-event at all; the answer keeps G.729.
# The only paths left for digits are in-band tones inside G.729, or SIP INFO.
INVITE sip:5000@198.51.100.20 SIP/2.0
Via: SIP/2.0/UDP 203.0.113.50:5060;branch=z9hG4bK-05a
Max-Forwards: 70
From: <sip:+10005550100@trunk.example.net>;tag=a5
To: <sip:5000@pbx.example.com>
Call-ID: 05-g729@203.0.113.50
CSeq: 1 INVITE
Contact: <sip:+10005550100@203.0.113.50:5060>
Allow: INVITE, ACK, CANCEL, BYE, INFO
Content-Type: application/sdp
Content-Length: 188

v=0
o=- 4500005 4500005 IN IP4 203.0.113.50
s=gw
c=IN IP4 203.0.113.50
t=0 0
m=audio 18000 RTP/AVP 18 0
a=rtpmap:18 G729/8000
a=fmtp:18 annexb=no
a=rtpmap:0 PCMU/8000
a=sendrecv
---
SIP/2.0 200 OK
Via: SIP/2.0/UDP 203.0.113.50:5060;branch=z9hG4bK-05a;received=203.0.113.50
From: <sip:+10005550100@trunk.example.net>;tag=a5
To: <sip:5000@pbx.example.com>;tag=b5
Call-ID: 05-g729@203.0.113.50
CSeq: 1 INVITE
Contact: <sip:5000@198.51.100.20:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO
Content-Type: application/sdp
Content-Length: 167

v=0
o=- 7500005 7500005 IN IP4 198.51.100.20
s=ivr
c=IN IP4 198.51.100.20
t=0 0
m=audio 20010 RTP/AVP 18
a=rtpmap:18 G729/8000
a=fmtp:18 annexb=no
a=sendrecv
