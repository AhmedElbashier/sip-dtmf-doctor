# SYNTHETIC example trace written for this repo. Not captured from any real network.
# The INVITE as it left the caller (telephone-event on PT 101) and the 200 OK as a B2BUA
# relayed it back (telephone-event on PT 96). Legal, but each side must now send digits
# with the OTHER side's number: caller -> callee uses 96, callee -> caller uses 101.
INVITE sip:5000@198.51.100.30 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.12:5060;branch=z9hG4bK-03a;rport
Max-Forwards: 70
From: "Agent 2003" <sip:2003@cc.example.com>;tag=a3
To: <sip:5000@cc.example.com>
Call-ID: 03-pt-mismatch@192.0.2.12
CSeq: 1 INVITE
Contact: <sip:2003@192.0.2.12:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO
Content-Type: application/sdp
Content-Length: 219

v=0
o=- 4300003 4300003 IN IP4 192.0.2.12
s=agent
c=IN IP4 192.0.2.12
t=0 0
m=audio 4004 RTP/AVP 8 0 101
a=rtpmap:8 PCMA/8000
a=rtpmap:0 PCMU/8000
a=rtpmap:101 telephone-event/8000
a=fmtp:101 0-15
a=sendrecv
---
SIP/2.0 200 OK
Via: SIP/2.0/UDP 192.0.2.12:5060;branch=z9hG4bK-03a;rport=5060;received=192.0.2.12
From: "Agent 2003" <sip:2003@cc.example.com>;tag=a3
To: <sip:5000@cc.example.com>;tag=b3
Call-ID: 03-pt-mismatch@192.0.2.12
CSeq: 1 INVITE
Contact: <sip:5000@198.51.100.30:5060>
Allow: INVITE, ACK, CANCEL, BYE, OPTIONS, INFO
Content-Type: application/sdp
Content-Length: 199

v=0
o=- 7300003 7300003 IN IP4 198.51.100.30
s=b2bua
c=IN IP4 198.51.100.30
t=0 0
m=audio 30004 RTP/AVP 8 96
a=rtpmap:8 PCMA/8000
a=rtpmap:96 telephone-event/8000
a=fmtp:96 0-15
a=sendrecv
