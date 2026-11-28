"""Draw the three DTMF paths and where each one breaks. usage: python3 scripts/render_diagram.py docs/dtmf-paths.png"""
import sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

out = sys.argv[1]
fig, ax = plt.subplots(figsize=(12.5, 6.6), dpi=110)
ax.set_xlim(0, 12.5); ax.set_ylim(0, 6.9); ax.axis('off')
fig.patch.set_facecolor('white')
MONO = 'DejaVu Sans Mono'

def box(x, w, title, sub, color):
    ax.add_patch(FancyBboxPatch((x, 0.55), w, 5.55, boxstyle='round,pad=0.02,rounding_size=0.15', fc=color, ec='#555', lw=1.2, alpha=0.35))
    ax.text(x + w / 2, 6.45, title, ha='center', va='center', fontsize=13, weight='bold')
    ax.text(x + w / 2, 5.8, sub, ha='center', va='center', fontsize=9.5, family=MONO)

box(0.15, 2.1, 'Caller', 'phone / browser', '#9ecae1')
box(10.25, 2.1, 'IVR', 'Asterisk / FreeSWITCH', '#c7e9c0')
ax.text(6.25, 6.45, 'Key "5" pressed. Three ways it can travel:', ha='center', fontsize=12, weight='bold')

def lane(y, color, title, detail, fails):
    ax.annotate('', xy=(10.25, y), xytext=(2.25, y), arrowprops=dict(arrowstyle='-|>', color=color, lw=2.6, mutation_scale=20))
    ax.text(6.25, y + 0.42, title, ha='center', va='bottom', fontsize=11.5, weight='bold', color=color)
    ax.text(6.25, y + 0.12, detail, ha='center', va='bottom', fontsize=9, family=MONO, color='#333')
    for i, f in enumerate(fails):
        ax.text(6.25, y - 0.2 - i * 0.27, '✗ ' + f, ha='center', va='top', fontsize=9, color='#cb181d', family=MONO)

lane(4.75, '#2171b5', '1. RFC 4733 telephone-event  (RTP, same stream as audio)',
     'RTP PT = the RECEIVER\'s number from its SDP,  a=rtpmap:<pt> telephone-event/<rate>',
     ['answer drops telephone-event -> nobody may send it (RFC 3264 s.7)',
      'PT 101 vs 96 through a B2BUA -> digits sent with the wrong number are dropped',
      'Opus/48000 + telephone-event/8000 only -> browser disables DTMF (RFC 9429 s.5.10)'])
lane(2.7, '#6a51a3', '2. SIP INFO  (signalling path, through proxies like Kamailio)',
     'Content-Type: application/dtmf-relay   Signal=5  Duration=160',
     ['"legacy INFO usage": proprietary bodies, not negotiated (RFC 6086 s.2)',
      'peer without INFO in Allow, or configured for RFC 4733 only -> ignored'])
lane(1.15, '#d94801', '3. In-band tones  (just audio)',
     'the 770 Hz + 1336 Hz tone pair inside the codec',
     ['G.729 / Opus / GSM can distort tones -> detector misses digits (RFC 4733 s.1.2)'])
ax.text(6.25, 0.2, 'Two paths at once (RFC 4733 + in-band detection, or + INFO) = the same digit counted twice.   Synthetic illustration.',
        ha='center', fontsize=8.8, color='#555')
plt.tight_layout(); plt.savefig(out, facecolor='white'); print(out)
