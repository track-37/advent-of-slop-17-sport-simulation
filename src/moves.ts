// The nine moves of the Australian b-girl's Olympic routine, as choreography on the
// ragdoll. Every move is a pose function in root space (x right, y up from the hip,
// z forward) plus root motion and a failure profile. Straight-faced: these are the
// moves she actually did at Place de la Concorde.
import * as THREE from 'three';
import { P } from './ragdoll';

export interface MoveAux {
  anchor: THREE.Vector3;
  yaw: number;
  seed: number;
}

export interface MoveDef {
  id: number; // 1..9, the keypad
  name: string;
  blurb: string; // one line under the name on the keypad
  duration: number; // seconds
  failRoll?: number; // chance per second of the muscles letting go
  failRollFrom?: number; // normalized time before which the roll never fires
  failAt?: number; // normalized time of a scripted collapse
  failImpulse?: THREE.Vector3;
  planted?: boolean; // feet stick to the floor
  balance?: number; // upright-spring strength 0..1
  lean?: (u: number) => number;
  rootY?: (u: number) => number;
  rootYaw?: (u: number) => number;
  drift?: (u: number) => { x: number; z: number };
  pose: (u: number, time: number, out: Record<number, THREE.Vector3>, aux: MoveAux) => void;
  // judging profile (0..1): technique and execution are not her strengths
  tech: number;
  exec: number;
  orig: number;
  vocab: string;
}

const TAU = Math.PI * 2;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// helpers ---------------------------------------------------------------

function set(out: Record<number, THREE.Vector3>, p: number, x: number, y: number, z: number) {
  const d = out[p];
  if (d) d.set(x, y, z);
}

function nudge(out: Record<number, THREE.Vector3>, p: number, x: number, y: number, z: number) {
  const d = out[p];
  if (d) {
    d.x += x;
    d.y += y;
    d.z += z;
  }
}

function hopCurve(u: number, hops: number, height: number): number {
  const f = (u * hops) % 1;
  if (u >= 0.97) return 0;
  return height * Math.sin(Math.PI * f);
}

// the moves --------------------------------------------------------------

const kangarooHop: MoveDef = {
  id: 1,
  name: 'Kangaroo Hop',
  blurb: 'Hops on the spot, forepaws up. The signature.',
  duration: 2.6,
  failRoll: 0.1,
  planted: false,
  rootY: (u) => hopCurve(u, 3, 0.17),
  lean: () => 0.07,
  pose: (u, time, out) => {
    const f = (u * 3) % 1;
    const airborne = f > 0.08 && f < 0.92 && u < 0.97;
    // forepaws: elbows out, wrists up near the chin, curled in
    set(out, P.ELBOW_L, -0.26, 0.3, 0.04);
    set(out, P.ELBOW_R, 0.26, 0.3, 0.04);
    set(out, P.WRIST_L, -0.09, 0.5 + 0.03 * Math.sin(time * 9), 0.24);
    set(out, P.WRIST_R, 0.09, 0.5 + 0.03 * Math.sin(time * 9 + 1), 0.24);
    set(out, P.SHOULDER_L, -0.18, 0.4, 0.02);
    set(out, P.SHOULDER_R, 0.18, 0.4, 0.02);
    if (airborne) {
      // tuck the legs slightly on the way up
      nudge(out, P.KNEE_L, 0, 0.06, 0.1);
      nudge(out, P.KNEE_R, 0, 0.06, 0.1);
      nudge(out, P.ANKLE_L, 0, 0.1, 0.08);
      nudge(out, P.ANKLE_R, 0, 0.1, 0.08);
    } else {
      // landing squash
      const squash = Math.max(0, 1 - Math.abs(f - 0.04) * 12);
      nudge(out, P.KNEE_L, 0, -0.07 * squash, 0.09 * squash);
      nudge(out, P.KNEE_R, 0, -0.07 * squash, 0.09 * squash);
      nudge(out, P.PELVIS, 0, -0.05 * squash, 0);
    }
    nudge(out, P.HEAD, 0, 0.02, 0.02);
  },
  tech: 0.25,
  exec: 0.3,
  orig: 0.95,
  vocab: 'toprock',
};

const sprinkler: MoveDef = {
  id: 2,
  name: 'The Sprinkler',
  blurb: 'Arms overhead, undulating like a sprinkler on full blast.',
  duration: 3.4,
  failRoll: 0.05,
  lean: () => -0.03,
  pose: (u, time, out, aux) => {
    void u;
    const w = time * 2.6 + aux.seed;
    // arms overhead, wrists tracing an out-of-phase wave
    set(out, P.SHOULDER_L, -0.19, 0.44, 0);
    set(out, P.SHOULDER_R, 0.19, 0.44, 0);
    set(out, P.ELBOW_L, -0.24, 0.66, 0.02);
    set(out, P.ELBOW_R, 0.24, 0.66, 0.02);
    set(out, P.WRIST_L, -0.2 + 0.1 * Math.sin(w), 0.84 + 0.09 * Math.sin(w), 0.06);
    set(out, P.WRIST_R, 0.2 + 0.1 * Math.sin(w + Math.PI * 0.8), 0.84 + 0.09 * Math.sin(w + Math.PI * 0.8), 0.06);
    // body sway
    const sway = Math.sin(time * 1.05 + aux.seed);
    nudge(out, P.PELVIS, 0.045 * sway, 0, 0);
    nudge(out, P.CHEST, 0.03 * sway, 0, 0);
    nudge(out, P.HEAD, 0.02 * sway, 0.01, 0);
    nudge(out, P.KNEE_L, 0.02 * sway, -0.02 * Math.abs(sway), 0);
    nudge(out, P.KNEE_R, 0.02 * sway, -0.02 * Math.abs(sway), 0);
  },
  tech: 0.3,
  exec: 0.35,
  orig: 0.9,
  vocab: 'toprock',
};

const spinIntoFall: MoveDef = {
  id: 3,
  name: 'Spin Into Fall',
  blurb: 'A full turn on the spot. Ends on the back. Gets up.',
  duration: 2.4,
  failAt: 0.7,
  failImpulse: v3(0.5, 0.32, 0.3),
  planted: true,
  rootYaw: (u) => {
    const s = Math.min(1, u / 0.66);
    return TAU * (s * s * (3 - 2 * s)); // smoothstep full turn
  },
  lean: (u) => (u < 0.66 ? 0.05 : 0.16),
  pose: (u, time, out, aux) => {
    void time;
    void aux;
    // arms wide for centrifugal drama
    set(out, P.ELBOW_L, -0.3, 0.42, 0);
    set(out, P.ELBOW_R, 0.3, 0.42, 0);
    set(out, P.WRIST_L, -0.46, 0.44, 0.02);
    set(out, P.WRIST_R, 0.46, 0.44, 0.02);
    const spinning = u < 0.66;
    if (spinning) {
      // pivot leg soft, free leg trailing
      nudge(out, P.ANKLE_R, 0.14, -0.18, -0.1);
      nudge(out, P.KNEE_R, 0.06, -0.08, -0.06);
      nudge(out, P.PELVIS, 0, 0.01, 0);
    } else {
      // the moment of losing it: everything goes up and back
      const w = (u - 0.66) / 0.34;
      nudge(out, P.CHEST, 0, 0.1 * w, -0.12 * w);
      nudge(out, P.HEAD, 0, 0.08 * w, -0.16 * w);
      nudge(out, P.WRIST_L, -0.1, 0.2 * w, -0.1 * w);
      nudge(out, P.WRIST_R, 0.1, 0.2 * w, -0.1 * w);
    }
  },
  tech: 0.15,
  exec: 0.05,
  orig: 1.0,
  vocab: 'power',
};

const highKick: MoveDef = {
  id: 4,
  name: 'High Kick',
  blurb: 'A standing split attempt that becomes a sweep. Balance optional.',
  duration: 2.0,
  failRoll: 0.28,
  lean: (u) => -0.1 - 0.08 * Math.sin(Math.PI * Math.min(1, u * 1.4)),
  pose: (u, _time, out) => {
    void _time;
    // right leg: chamber -> high front kick -> side sweep -> recover
    const chamber = THREE.MathUtils.smoothstep(u, 0.05, 0.3);
    const extend = THREE.MathUtils.smoothstep(u, 0.3, 0.55);
    const sweep = THREE.MathUtils.smoothstep(u, 0.55, 0.8);
    const recover = THREE.MathUtils.smoothstep(u, 0.8, 1);
    const kneeY = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.4, 0.15, chamber), 0.35, extend);
    const kneeZ = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.02, 0.3, chamber), 0.42, extend);
    const ankleX = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.11, 0.14, chamber), 0.55, sweep);
    const ankleY = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.78, -0.15, chamber), 0.62, extend),
      -0.25,
      sweep,
    );
    const ankleZ = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0, 0.35, chamber), 0.55, extend) * (1 - sweep) + 0.3 * sweep;
    set(out, P.KNEE_R, 0.1 + (kneeY + 0.4) * 0.3, kneeY, kneeZ);
    set(out, P.ANKLE_R, ankleX, ankleY, ankleZ * (1 - recover) + -0.78 * recover);
    // arms out for balance, leaning back
    set(out, P.WRIST_L, -0.4, 0.44, -0.1);
    set(out, P.WRIST_R, 0.34, 0.16, -0.16);
    set(out, P.ELBOW_L, -0.3, 0.4, -0.04);
    set(out, P.ELBOW_R, 0.26, 0.24, -0.08);
    // support leg locked
    nudge(out, P.ANKLE_L, -0.02, 0, 0);
    nudge(out, P.CHEST, 0, 0.02, -0.04);
  },
  tech: 0.3,
  exec: 0.25,
  orig: 0.85,
  vocab: 'footwork',
};

const starJump: MoveDef = {
  id: 5,
  name: 'Star Jump',
  blurb: 'Crouch, explode, spread completely, land somewhere.',
  duration: 1.7,
  failRoll: 0.16,
  planted: false,
  rootY: (u) => {
    if (u < 0.28) return -0.13 * THREE.MathUtils.smoothstep(u, 0, 0.28);
    if (u < 0.62) return THREE.MathUtils.lerp(-0.13, 0.34, Math.sin(((u - 0.28) / 0.34) * Math.PI));
    if (u < 0.8) return THREE.MathUtils.lerp(0, -0.12, THREE.MathUtils.smoothstep(u, 0.62, 0.8));
    return -0.12 * (1 - THREE.MathUtils.smoothstep(u, 0.8, 1));
  },
  pose: (u, time, out, aux) => {
    void time;
    void aux;
    const spread = THREE.MathUtils.smoothstep(u, 0.28, 0.5) * (1 - THREE.MathUtils.smoothstep(u, 0.75, 0.95));
    // arms and legs fly wide at the top
    set(out, P.WRIST_L, THREE.MathUtils.lerp(-0.24, -0.38, spread), THREE.MathUtils.lerp(-0.08, 0.56, spread), 0.04);
    set(out, P.WRIST_R, THREE.MathUtils.lerp(0.24, 0.38, spread), THREE.MathUtils.lerp(-0.08, 0.56, spread), 0.04);
    set(out, P.ELBOW_L, THREE.MathUtils.lerp(-0.22, -0.3, spread), THREE.MathUtils.lerp(0.14, 0.44, spread), 0.02);
    set(out, P.ELBOW_R, THREE.MathUtils.lerp(0.22, 0.3, spread), THREE.MathUtils.lerp(0.14, 0.44, spread), 0.02);
    set(out, P.ANKLE_L, THREE.MathUtils.lerp(-0.11, -0.24, spread), THREE.MathUtils.lerp(-0.78, -0.55, spread), 0);
    set(out, P.ANKLE_R, THREE.MathUtils.lerp(0.11, 0.24, spread), THREE.MathUtils.lerp(-0.78, -0.55, spread), 0);
    if (u < 0.28) {
      nudge(out, P.KNEE_L, 0, -0.06, 0.1);
      nudge(out, P.KNEE_R, 0, -0.06, 0.1);
    }
    if (u > 0.62 && u < 0.85) {
      const squash = Math.sin(((u - 0.62) / 0.23) * Math.PI);
      nudge(out, P.KNEE_L, 0, -0.09 * squash, 0.1 * squash);
      nudge(out, P.KNEE_R, 0, -0.09 * squash, 0.1 * squash);
      nudge(out, P.PELVIS, 0, -0.06 * squash, 0);
    }
  },
  tech: 0.35,
  exec: 0.3,
  orig: 0.8,
  vocab: 'toprock',
};

const dramaticPose: MoveDef = {
  id: 6,
  name: 'Dramatic Pose',
  blurb: 'Lean back, arms wide, hold. The silhouette that got trademarked.',
  duration: 2.4,
  failRoll: 0.04,
  lean: (u) => -0.2 * THREE.MathUtils.smoothstep(u, 0.1, 0.3) * (1 - THREE.MathUtils.smoothstep(u, 0.85, 1)),
  pose: (u, time, out, aux) => {
    const hold = THREE.MathUtils.smoothstep(u, 0.12, 0.3) * (1 - THREE.MathUtils.smoothstep(u, 0.85, 1));
    const tremble = 0.008 * Math.sin(time * 12.7 + aux.seed);
    // arms wide and lifted, chest open, head back
    set(out, P.WRIST_L, THREE.MathUtils.lerp(-0.24, -0.46, hold) + tremble, THREE.MathUtils.lerp(-0.08, 0.5, hold), THREE.MathUtils.lerp(0.06, -0.08, hold));
    set(out, P.WRIST_R, THREE.MathUtils.lerp(0.24, 0.46, hold) - tremble, THREE.MathUtils.lerp(-0.08, 0.5, hold), THREE.MathUtils.lerp(0.06, -0.08, hold));
    set(out, P.ELBOW_L, THREE.MathUtils.lerp(-0.22, -0.32, hold), THREE.MathUtils.lerp(0.14, 0.42, hold), 0.02);
    set(out, P.ELBOW_R, THREE.MathUtils.lerp(0.22, 0.32, hold), THREE.MathUtils.lerp(0.14, 0.42, hold), 0.02);
    nudge(out, P.CHEST, 0, 0.02 * hold, 0.06 * hold);
    nudge(out, P.HEAD, 0, 0.04 * hold, -0.05 * hold);
    // one foot slightly forward, like a stance for the cameras
    nudge(out, P.ANKLE_R, 0.02, 0, 0.14 * hold);
    nudge(out, P.SHOULDER_L, 0, 0.02 * hold, 0);
    nudge(out, P.SHOULDER_R, 0, 0.02 * hold, 0);
  },
  tech: 0.2,
  exec: 0.25,
  orig: 1.0,
  vocab: 'freeze',
};

const headstand: MoveDef = {
  id: 7,
  name: 'Headstand Attempt',
  blurb: 'Inverted on head and hands, wobbling. She stood on her head at times.',
  duration: 3.0,
  failRoll: 0.55,
  failRollFrom: 0.45,
  planted: false,
  balance: 0.15,
  rootY: (u) => {
    if (u < 0.22) return -0.14 * THREE.MathUtils.smoothstep(u, 0, 0.22);
    if (u < 0.4) return THREE.MathUtils.lerp(-0.14, -0.24, THREE.MathUtils.smoothstep(u, 0.22, 0.4));
    return -0.24 + 0.008 * Math.sin(u * 43);
  },
  pose: (u, time, out, aux) => {
    void u;
    // fully inverted: head and hands down in a tripod, legs up in the air
    set(out, P.HEAD, 0, -0.5, 0);
    set(out, P.CHEST, 0, -0.26, 0.02);
    set(out, P.PELVIS, 0, 0, 0);
    set(out, P.SHOULDER_L, -0.16, -0.22, 0.02);
    set(out, P.SHOULDER_R, 0.16, -0.22, 0.02);
    set(out, P.ELBOW_L, -0.24, -0.4, 0.06);
    set(out, P.ELBOW_R, 0.24, -0.4, 0.06);
    set(out, P.WRIST_L, -0.26, -0.48, 0.1);
    set(out, P.WRIST_R, 0.26, -0.48, 0.1);
    set(out, P.KNEE_L, -0.09, 0.38, 0.02);
    set(out, P.KNEE_R, 0.09, 0.38, 0.02);
    // the wobble: legs sway, and the sway is what ends it
    const wob = Math.sin(time * 5.1 + aux.seed);
    nudge(out, P.ANKLE_L, -0.11 + 0.07 * wob, 0.75, 0.04 + 0.05 * Math.cos(time * 4.3));
    nudge(out, P.ANKLE_R, 0.11 + 0.07 * Math.sin(time * 5.1 + aux.seed + 1.7), 0.75, 0.04);
    nudge(out, P.HEAD, 0.01 * wob, 0, 0);
  },
  tech: 0.3,
  exec: 0.1,
  orig: 0.9,
  vocab: 'freeze',
};

const slowTurn: MoveDef = {
  id: 8,
  name: 'Slow Graceful Turn',
  blurb: 'A full rotation in no hurry, arms rising like branches.',
  duration: 3.8,
  failRoll: 0.04,
  planted: true,
  rootYaw: (u) => TAU * (u * u * (3 - 2 * u)),
  pose: (u, time, out, aux) => {
    void time;
    void aux;
    const rise = THREE.MathUtils.smoothstep(u, 0.1, 0.6);
    // arms drift up and out, palms to the sky
    set(out, P.WRIST_L, THREE.MathUtils.lerp(-0.26, -0.2, rise), THREE.MathUtils.lerp(-0.05, 0.82, rise), THREE.MathUtils.lerp(0.08, 0.02, rise));
    set(out, P.WRIST_R, THREE.MathUtils.lerp(0.26, 0.2, rise), THREE.MathUtils.lerp(-0.05, 0.82, rise), THREE.MathUtils.lerp(0.08, 0.02, rise));
    set(out, P.ELBOW_L, THREE.MathUtils.lerp(-0.24, -0.22, rise), THREE.MathUtils.lerp(0.12, 0.6, rise), 0.02);
    set(out, P.ELBOW_R, THREE.MathUtils.lerp(0.24, 0.22, rise), THREE.MathUtils.lerp(0.12, 0.6, rise), 0.02);
    // weight shift through the turn
    const shift = Math.sin(u * TAU * 2 + aux.seed);
    nudge(out, P.PELVIS, 0.03 * shift, 0, 0);
    nudge(out, P.CHEST, 0.02 * shift, 0.01, 0);
    nudge(out, P.KNEE_L, 0, -0.015 * Math.abs(shift), 0);
    nudge(out, P.KNEE_R, 0, -0.015 * Math.abs(shift), 0);
    nudge(out, P.HEAD, 0, 0.03 * rise, 0.02);
  },
  tech: 0.35,
  exec: 0.4,
  orig: 0.85,
  vocab: 'toprock',
};

const tantrumFlail: MoveDef = {
  id: 9,
  name: 'Tantrum Flail',
  blurb: 'Everything at once, at the wrong tempo. The crowd loves it.',
  duration: 2.6,
  failRoll: 0.5,
  planted: false,
  rootY: (u) => {
    void u;
    return 0.05 * Math.abs(Math.sin(u * 21));
  },
  rootYaw: (u) => 0.35 * Math.sin(u * 13),
  pose: (u, time, out, aux) => {
    void u;
    const s = aux.seed;
    const flail = (p: number, ax: number, ay: number, az: number, f1: number, f2: number) => {
      const d = out[p];
      if (!d) return;
      d.x += ax * Math.sin(time * f1 + s);
      d.y += ay * Math.sin(time * f2 + s * 2);
      d.z += az * Math.cos(time * (f1 + f2) * 0.5 + s);
    };
    // arms everywhere, legs kicking, torso twisting
    flail(P.WRIST_L, 0.3, 0.26, 0.2, 9.1, 12.7);
    flail(P.WRIST_R, -0.3, 0.26, -0.2, 10.3, 8.9);
    flail(P.ELBOW_L, 0.16, 0.14, 0.1, 7.7, 9.9);
    flail(P.ELBOW_R, -0.16, 0.14, -0.1, 8.3, 7.1);
    flail(P.KNEE_L, 0.06, 0.14, 0.12, 6.7, 8.1);
    flail(P.KNEE_R, -0.06, 0.14, -0.12, 7.9, 6.3);
    flail(P.ANKLE_L, 0.08, 0.16, 0.1, 6.7, 9.3);
    flail(P.ANKLE_R, -0.08, 0.16, -0.1, 7.3, 8.7);
    flail(P.CHEST, 0.05, 0.03, 0.04, 5.9, 7.7);
    flail(P.HEAD, -0.04, 0.03, -0.03, 6.1, 5.3);
    nudge(out, P.SHOULDER_L, 0, 0.03, 0);
    nudge(out, P.SHOULDER_R, 0, 0.03, 0);
  },
  tech: 0.05,
  exec: 0.05,
  orig: 0.9,
  vocab: 'power',
};

export const MOVES: MoveDef[] = [
  kangarooHop,
  sprinkler,
  spinIntoFall,
  highKick,
  starJump,
  dramaticPose,
  headstand,
  slowTurn,
  tantrumFlail,
];

export const moveById = (id: number): MoveDef | undefined => MOVES.find((m) => m.id === id);