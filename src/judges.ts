// The jury: nine judges with live sliders, exactly as the Paris 2024 format —
// each judge's slider drifts in real time toward whichever breaker is winning,
// and at the end of a round each judge casts one vote. Rival rounds are simulated
// from profiles, because only the Australian is on the court.
export interface RivalProfile {
  name: string;
  noc: string;
  flag: string;
  tech: number;
  exec: number;
  musicality: number;
  vocab: number;
  orig: number;
  moves: number; // moves landed in a round
  falls: number;
  signature: string; // what the commentary would say
}

export const RIVALS: RivalProfile[] = [
  {
    name: 'Logistx',
    noc: 'USA',
    flag: '🇺🇸',
    tech: 0.92,
    exec: 0.9,
    musicality: 0.82,
    vocab: 0.85,
    orig: 0.45,
    moves: 9,
    falls: 0,
    signature: 'six-step into windmills, clean every time',
  },
  {
    name: 'Syssy',
    noc: 'FRA',
    flag: '🇫🇷',
    tech: 0.88,
    exec: 0.92,
    musicality: 0.9,
    vocab: 0.8,
    orig: 0.5,
    moves: 8,
    falls: 0,
    signature: 'sixteen years old and entirely at ease',
  },
  {
    name: 'Nicka',
    noc: 'LTU',
    flag: '🇱🇹',
    tech: 0.9,
    exec: 0.88,
    musicality: 0.84,
    vocab: 0.82,
    orig: 0.55,
    moves: 9,
    falls: 1,
    signature: 'flares and freezes, the medal favourite',
  },
];

export interface PlayerRoundPerf {
  moves: { id: number; onBeat: boolean; failed: boolean }[];
  distinct: Set<number>;
  falls: number;
}

export const emptyPerf = (): PlayerRoundPerf => ({ moves: [], distinct: new Set(), falls: 0 });

/** Weighted impression 0..1 across the five official criteria. */
export function impression(p: {
  tech: number;
  exec: number;
  musicality: number;
  vocab: number;
  orig: number;
}): number {
  return (
    0.05 + 0.22 * p.tech + 0.2 * p.exec + 0.16 * p.musicality + 0.14 * p.vocab + 0.28 * p.orig
  );
}

export function playerImpression(perf: PlayerRoundPerf): number {
  const n = perf.moves.length;
  if (n === 0) return 0.12; // standing there is not a routine
  let tech = 0;
  let exec = 0;
  let orig = 0;
  let onBeat = 0;
  for (const m of perf.moves) {
    const def = MOVE_STATS[m.id];
    if (def === undefined) continue;
    tech += def.tech;
    exec += m.failed ? def.exec * 0.3 : def.exec;
    orig += def.orig;
    if (m.onBeat) onBeat++;
  }
  tech /= n;
  exec /= n;
  orig /= n;
  const musicality = onBeat / n;
  const vocab = Math.min(1, perf.distinct.size / 5) * 0.7 + Math.min(1, n / 8) * 0.3;
  return impression({ tech, exec, musicality, vocab, orig });
}

// mirrored from moves.ts to keep this module dependency-free
const MOVE_STATS: Record<number, { tech: number; exec: number; orig: number }> = {
  1: { tech: 0.25, exec: 0.3, orig: 0.95 },
  2: { tech: 0.3, exec: 0.35, orig: 0.9 },
  3: { tech: 0.15, exec: 0.05, orig: 1.0 },
  4: { tech: 0.3, exec: 0.25, orig: 0.85 },
  5: { tech: 0.35, exec: 0.3, orig: 0.8 },
  6: { tech: 0.2, exec: 0.25, orig: 1.0 },
  7: { tech: 0.3, exec: 0.1, orig: 0.9 },
  8: { tech: 0.35, exec: 0.4, orig: 0.85 },
  9: { tech: 0.05, exec: 0.05, orig: 0.9 },
};

export class Jury {
  readonly leans: number[];
  private biases: number[];

  constructor(seedRandom: () => number = Math.random) {
    this.leans = new Array(9).fill(0);
    this.biases = Array.from({ length: 9 }, () => 0.7 + seedRandom() * 0.6);
  }

  reset() {
    this.leans.fill(0);
  }

  /** Drift every slider toward whoever is currently ahead. */
  update(dt: number, playerImp: number, rivalImp: number) {
    const diff = playerImp - rivalImp;
    for (let i = 0; i < 9; i++) {
      const b = this.biases[i] ?? 1;
      const jitter = (Math.random() - 0.5) * 0.02;
      const l = this.leans[i] ?? 0;
      this.leans[i] = Math.max(-1, Math.min(1, l + (diff * 0.5 + jitter) * dt * 0.55 * b));
    }
  }

  /** One vote per judge at the end of a round. */
  votes(): number[] {
    return this.leans.map((l) => (l > 0.06 ? 1 : l < -0.06 ? -1 : 0));
  }
}