// The event: one dancer, sixty seconds, nine judges. No rivals on the court and
// no scorecard war — at the buzzer the desk simply gives its reviews: mixed,
// funny, and never mean.
import { emptyPerf, playerImpression, Jury } from './judges';
import type { PlayerPerf } from './judges';
import { pickReviews } from './reviews';
import type { Review } from './reviews';
import type { MoveDef } from './moves';

export type Phase = 'title' | 'intro' | 'dance' | 'reviews';

export const EVENT_SECONDS = 60;

/** the fixed bar the judges' sliders drift against: above it, they lean her way */
const BAR = 0.45;

export class Battle {
  phase: Phase = 'title';
  clock = 0;
  perf: PlayerPerf = emptyPerf();
  jury = new Jury();
  reviews: Review[] = [];
  totals = { moves: 0, falls: 0, onBeat: 0, attempts: 0 };

  // hooks wired by main
  onPhase: ((p: Phase) => void) | null = null;
  onReviews: ((reviews: Review[]) => void) | null = null;

  private setPhase(p: Phase) {
    this.phase = p;
    this.onPhase?.(p);
  }

  beginMatch() {
    this.setPhase('intro');
  }

  begin() {
    this.clock = 0;
    this.perf = emptyPerf();
    this.jury.reset();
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
    this.clock += dt;
    // the sliders drift toward whichever side of the bar her live performance is on
    this.jury.update(dt, playerImpression(this.perf), BAR);
    if (this.clock >= EVENT_SECONDS) {
      this.clock = EVENT_SECONDS;
      this.reviews = pickReviews(this.perf);
      this.setPhase('reviews');
      this.onReviews?.(this.reviews);
    }
  }

  restart() {
    this.totals = { moves: 0, falls: 0, onBeat: 0, attempts: 0 };
    this.beginMatch();
  }

  /** Musicality: how close to the beat this press was. */
  isOnBeat(beatPhase: number): boolean {
    const d = Math.min(beatPhase, 1 - beatPhase);
    return d < 0.16;
  }
}
