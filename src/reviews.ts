// The judges' reviews at the buzzer: mixed, funny, and never mean. Five lines
// from five of the nine judges, picked against what actually happened on the
// court — the more she tried, the more there is to talk about. Affectionate
// bewilderment only: the desk laughs with her, never at her.
import type { PlayerPerf } from './judges';

export type ReviewTone = 'pos' | 'baffled' | 'dry';

export interface Review {
  judge: number;
  text: string;
  tone: ReviewTone;
}

const POS: string[] = [
  'I have judged this sport for twenty years and I have never seen anything quite like it. Keep going.',
  'She treats the court like it is her living room. That kind of confidence is not scored, it is seen.',
  'The crowd is on her side, and the crowd is never on anyone’s side.',
  'Musicality. Actual musicality. Somebody tell the commentary booth.',
  'Every move she chose was a move only she would choose. That is a vocabulary.',
  'She finished like she had planned it for years. She had not. That is the art.',
];

const BAFFLED: string[] = [
  'I have watched breaking for thirty years. I have no idea what I just saw. Ten out of ten.',
  'My scorecard is blank. My heart is not.',
  'I came here to judge breaking. I am leaving with questions.',
  'Somewhere in a textbook a page is being turned to “new approaches”.',
  'I do not understand it, and I have decided that is the point.',
  'The replay was on pause for a full minute. So was I.',
];

const DRY: string[] = [
  'The floor took a few bumps so the court did not have to.',
  'Somewhere in Paris a public fountain is jealous of the sprinkler.',
  'Gravity won that exchange. Gravity does not count on the scorecard.',
  'She fell once. The floor was lucky.',
  'The desk reviewed six angles. One angle made sense. It was hers.',
  'I asked the desk what they saw. They asked me back.',
];

// one or two of these, when the move actually happened
const MOVE_LINES: Record<number, string[]> = {
  1: [
    'The kangaroo hop. I am stealing it for my acceptance speech.',
    'Each hop landed softer than the last, like a promise.',
  ],
  2: [
    'The sprinkler was on full blast. So was the crowd, honestly.',
    'I have seen public fountains with less commitment.',
  ],
  3: ['The spin went around once and the crowd went up once. A fair trade.'],
  4: ['The high kick was aimed at the sky, and the sky did not object.'],
  5: ['The star jump was a star. Astronomy does not get a better review than that.'],
  6: ['The pose held long enough for a postcard. The postcard is me now.'],
  7: ['She stood on her head and took the whole court with her.'],
  8: ['The slow turn was so slow it had time to think about itself.'],
  9: ['The tantrum flail was weather. I mean that as the highest review I have.'],
};

const FALL_LINES: string[] = [
  'She went down and got up faster than the replay could air. That is the whole sport.',
  'Gravity took one exchange. She took the rest of them.',
  'The fall was committed. The recovery was more committed.',
];

const BEAT_HIGH = 'Her timing was the only thing keeping time, and it kept all of it.';
const BEAT_LOW = 'She was in her own metronome band. The band was full of friendship.';
const IDLE = 'Sixty seconds of standing is a statement. I am not sure I am ready to receive it.';

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)] as T;

/** Five mixed reviews, never mean: one warm, one baffled, one dry, plus up to
 *  two lines about what actually happened out there. */
export function pickReviews(perf: PlayerPerf): Review[] {
  const chosen: { text: string; tone: ReviewTone }[] = [
    { text: pick(POS), tone: 'pos' },
    { text: pick(BAFFLED), tone: 'baffled' },
    { text: pick(DRY), tone: 'dry' },
  ];
  const extra: { text: string; tone: ReviewTone }[] = [];
  if (perf.moves.length === 0) {
    extra.push({ text: IDLE, tone: 'baffled' });
  } else {
    const used = [...new Set(perf.moves.map((m) => m.id))];
    const landed = used.filter((id) => MOVE_LINES[id] !== undefined);
    for (let i = 0; i < Math.min(2, landed.length); i++) {
      const id = landed[(Math.floor(Math.random() * landed.length) + i) % landed.length] as number;
      extra.push({ text: pick(MOVE_LINES[id] as string[]), tone: 'pos' });
    }
    if (perf.falls > 0) extra.push({ text: pick(FALL_LINES), tone: 'dry' });
    const beat = perf.moves.filter((m) => m.onBeat).length / perf.moves.length;
    if (beat >= 0.5) extra.push({ text: BEAT_HIGH, tone: 'pos' });
    else if (extra.length < 2) extra.push({ text: BEAT_LOW, tone: 'dry' });
  }
  // de-duplicate the move picks, keep the mixed core, cap at five
  const seen = new Set(chosen.map((c) => c.text));
  for (const e of extra) {
    if (chosen.length >= 5) break;
    if (seen.has(e.text)) continue;
    seen.add(e.text);
    chosen.push(e);
  }
  const judges = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5);
  return chosen.map((c, i) => ({
    judge: judges[i] ?? 1,
    text: c.text,
    tone: c.tone,
  }));
}
