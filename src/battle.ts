// The match: three 60-second rounds against one rival at a time, three rivals in
// the round robin. The Australian is the only breaker on the court; the rivals'
// rounds are simulated from their profiles and judged against hers.
import { emptyPerf, impression, playerImpression, Jury, RIVALS } from './judges';
import type { PlayerRoundPerf, RivalProfile } from './judges';
import type { MoveDef } from './moves';

export type Phase = 'title' | 'intro' | 'dance' | 'verdict' | 'result' | 'final';

export const ROUND_LENGTH = 60;

export class Battle {
  phase: Phase = 'title';
  rivalIndex = 0;
  round = 0; // 0-based within the current match
  roundClock = 0;
  perf: PlayerRoundPerf = emptyPerf();
  jury = new Jury();
  roundVotes: number[] = [];
  matchRounds: { player: number; rival: number }[] = [];
  totals = { moves: 0, falls: 0, onBeat: 0, attempts: 0, votes: 0, judgeVotes: 0 };
  private rivalImpLive = 0.35;

  // hooks wired by main
  onPhase: ((p: Phase) => void) | null = null;
  onVerdict: ((votes: number[]) => void) | null = null;
  onRoundEnd: (() => void) | null = null;

  get rival(): RivalProfile {
    const r = RIVALS[this.rivalIndex % RIVALS.length];
    if (r === undefined) throw new Error('no rival');
    return r;
  }

  get matchWins(): { player: number; rival: number } {
    let p = 0;
    let r = 0;
    for (const m of this.matchRounds) {
      if (m.player > m.rival) p++;
      else if (m.rival > m.player) r++;
    }
    return { player: p, rival: r };
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.onPhase?.(p);
  }

  beginMatch(rivalIndex: number) {
    this.rivalIndex = rivalIndex;
    this.round = 0;
    this.matchRounds = [];
    this.setPhase('intro');
  }

  beginRound() {
    this.roundClock = 0;
    this.perf = emptyPerf();
    this.jury.reset();
    this.rivalImpLive = 0.3;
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
    const u = Math.min(1, this.roundClock / ROUND_LENGTH);

    // the rival's round, simulated: a ramp with landed moves
    const rival = this.rival;
    const target = impression(rival);
    const ramp = Math.pow(u, 1.6);
    this.rivalImpLive = 0.35 + (target - 0.35) * ramp + 0.02 * Math.sin(this.roundClock * 0.9);

    const playerImp = playerImpression(this.perf);
    this.jury.update(dt, playerImp, this.rivalImpLive);

    if (this.roundClock >= ROUND_LENGTH) {
      this.roundClock = ROUND_LENGTH;
      this.roundVotes = this.jury.votes();
      const p = this.roundVotes.filter((v) => v === 1).length;
      const r = this.roundVotes.filter((v) => v === -1).length;
      this.matchRounds.push({ player: p, rival: r });
      this.totals.votes += p;
      this.totals.judgeVotes += 9;
      this.onRoundEnd?.();
      this.setPhase('verdict');
      this.onVerdict?.(this.roundVotes);
    }
  }

  /** After the verdict card is dismissed: next round or the match result. */
  advance() {
    if (this.phase !== 'verdict') return;
    if (this.round < 2) {
      this.round++;
      this.setPhase('intro');
    } else {
      this.setPhase('result');
    }
  }

  afterResult(next: 'rival' | 'restart') {
    if (next === 'restart') {
      this.totals = { moves: 0, falls: 0, onBeat: 0, attempts: 0, votes: 0, judgeVotes: 0 };
      this.beginMatch(0);
      return;
    }
    if (this.rivalIndex >= RIVALS.length - 1) {
      this.setPhase('final');
    } else {
      this.beginMatch(this.rivalIndex + 1);
    }
  }

  /** Musicality: how close to the beat this press was. */
  isOnBeat(beatPhase: number): boolean {
    const d = Math.min(beatPhase, 1 - beatPhase);
    return d < 0.16;
  }
}