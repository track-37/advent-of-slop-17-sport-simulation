// The match: one 60-second round decides everything — one and done. The nine
// judges watch her round live; the three rivals dance the same round off-court,
// simulated from their profiles, and at the buzzer she is placed against them.
import { emptyPerf, impression, playerImpression, Jury, RIVALS } from './judges';
import type { PlayerRoundPerf, RivalProfile } from './judges';
import type { MoveDef } from './moves';

export type Phase = 'title' | 'intro' | 'dance' | 'verdict' | 'result';

export const ROUND_LENGTH = 60;

export interface FieldEntry {
  name: string;
  flag: string;
  score: number;
}

export class Battle {
  phase: Phase = 'title';
  roundClock = 0;
  perf: PlayerRoundPerf = emptyPerf();
  jury = new Jury();
  roundVotes: number[] = [];
  /** final placing 1..4, filled at the buzzer */
  place = 0;
  field: FieldEntry[] = [];
  totals = { moves: 0, falls: 0, onBeat: 0, attempts: 0, votes: 0, judgeVotes: 0 };
  private leaderImpLive = 0.3;

  // hooks wired by main
  onPhase: ((p: Phase) => void) | null = null;
  onVerdict: ((votes: number[]) => void) | null = null;
  onRoundEnd: (() => void) | null = null;

  /** the rival whose simulated round is currently the one to beat */
  get leader(): RivalProfile {
    let best: RivalProfile | undefined;
    let bestImp = -1;
    RIVALS.forEach((r, i) => {
      const imp = this.rivalImp(i);
      if (imp > bestImp) {
        bestImp = imp;
        best = r;
      }
    });
    if (best === undefined) throw new Error('no rivals');
    return best;
  }

  private rivalImp(i: number): number {
    const r = RIVALS[i];
    if (r === undefined) return 0.3;
    const u = Math.min(1, this.roundClock / ROUND_LENGTH);
    const ramp = Math.pow(u, 1.6);
    return 0.35 + (impression(r) - 0.35) * ramp + 0.02 * Math.sin(this.roundClock * 0.9 + i * 2.1);
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.onPhase?.(p);
  }

  beginMatch(_rivalIndex: number) {
    this.setPhase('intro');
  }

  beginRound() {
    this.roundClock = 0;
    this.perf = emptyPerf();
    this.jury.reset();
    this.leaderImpLive = 0.3;
    this.setPhase('dance');
  }

  /** A move was accepted and started. */
  onPlayerMove(move: MoveDef, onBeat: boolean) {
    this.perf.moves.push({ id: move.id, onBeat, failed: false });
    this.perf.distinct.add(move.id);
    this.totals.moves++;
    this.totals.attempts++;
    if (onBeat) this.totals.onBeat++;
  }

  /** A move collapsed mid-way. */
  onPlayerFall(move: MoveDef | null) {
    this.perf.falls++;
    this.totals.falls++;
    const last = this.perf.moves[this.perf.moves.length - 1];
    if (last !== undefined && move !== null && last.id === move.id && !last.failed) last.failed = true;
  }

  update(dt: number) {
    if (this.phase !== 'dance') return;
    this.roundClock += dt;

    // the live bar to beat: whoever's simulated round is currently ahead
    let leadImp = -1;
    RIVALS.forEach((_r, i) => {
      const imp = this.rivalImp(i);
      if (imp > leadImp) leadImp = imp;
    });
    this.leaderImpLive = leadImp;

    const playerImp = playerImpression(this.perf);
    this.jury.update(dt, playerImp, this.leaderImpLive);

    if (this.roundClock >= ROUND_LENGTH) {
      this.roundClock = ROUND_LENGTH;
      this.roundVotes = this.jury.votes();
      const p = this.roundVotes.filter((v) => v === 1).length;
      this.totals.votes += p;
      this.totals.judgeVotes += 9;
      // one round, one placing: her impression against the three simulated rounds
      this.field = RIVALS.map((r) => ({ name: r.name, flag: r.flag, score: impression(r) }));
      this.field.push({ name: 'Raygun', flag: '🇦', score: playerImp });
      this.field.sort((a, b) => b.score - a.score);
      this.place = this.field.findIndex((f) => f.name === 'Raygun') + 1;
      this.onRoundEnd?.();
      this.setPhase('verdict');
      this.onVerdict?.(this.roundVotes);
    }
  }

  /** After the verdict card is dismissed: the placing. One round, one and done. */
  advance() {
    if (this.phase !== 'verdict') return;
    this.setPhase('result');
  }

  afterResult(next: 'rival' | 'restart') {
    if (next !== 'restart') return; // single round: there is no next rival
    this.totals = { moves: 0, falls: 0, onBeat: 0, attempts: 0, votes: 0, judgeVotes: 0 };
    this.beginMatch(0);
  }

  /** Musicality: how close to the beat this press was. */
  isOnBeat(beatPhase: number): boolean {
    const d = Math.min(beatPhase, 1 - beatPhase);
    return d < 0.16;
  }
}
