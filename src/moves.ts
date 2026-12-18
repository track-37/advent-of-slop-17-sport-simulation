// The nine moves of the Australian b-girl's Olympic routine, as impulse moves on
// the ragdoll: each press snaps the body into a loaded pose (~0.15 s), fires a short
// impulse/force script, then releases — momentum carries ("the movement after
// running just keeps going") and the body recovers on its own, or tumbles if the
// move's momentum overbalances it. No holds, no random failure rolls.
import * as THREE from 'three';
import type { Ragdoll } from './ragdoll';

export interface MoveAux {
  anchor: THREE.Vector3;
  yaw: number;
  seed: number;
}

export interface MoveDef {
  id: number; // 1..9, the keypad
  name: string;
  blurb: string; // one line under the name on the keypad
  snap: number; // seconds to snap into the pose
  act: number; // seconds of impulse/force window after the snap
  pose: Record<number, THREE.Vector3>; // snap pose, root space (x right, y up, z forward)
  airborne?: boolean; // the impulse leaves the ground: root follows the flying body
  inverted?: boolean; // pose is head-down: floor detection watches the pelvis only
  rootYOff?: number; // extra root offset during snap+act (e.g. headstand)
  planted?: boolean; // feet stick during the snap (not the act)
  actStiff?: number; // pose stiffness during the act (default 2.5; low = loose)
  carryHold?: number; // seconds into the carry before the pose eases to standing
  balance?: number; // upright-spring strength during snap+act
  carryBalance?: number; // during the carry, after the act (default 1)
  impulse?: (rag: Ragdoll, dt: number, aux: MoveAux) => void; // once, at act start
  finish?: (rag: Ragdoll, dt: number, aux: MoveAux) => void; // once, at act end
  finishLegs?: number; // seconds after the finish with the legs' muscles given way
  forces?: (t: number, dt: number, rag: Ragdoll, aux: MoveAux) => void; // per substep during act
  // judging profile (0..1): technique and execution are not her strengths
  tech: number;
  exec: number;
  orig: number;
  vocab: string;
}

type PoseT = [number, number, number][];

const mk = (t: PoseT): Record<number, THREE.Vector3> => {
  const r: Record<number, THREE.Vector3> = {};
  t.forEach(([x, y, z], i) => {
    r[i] = new THREE.Vector3(x, y, z);
  });
  return r;
};

// particle order matches Ragdoll: 0 head, 1 chest, 2 pelvis, 3/4 shoulders,
// 5/6 elbows, 7/8 wrists, 9/10 knees, 11/12 ankles

// the moves --------------------------------------------------------------

const kangarooHop: MoveDef = {
  id: 1,
  name: 'Kangaroo Hop',
  blurb: 'Crouch, forepaws up, then up she goes. Each press is one hop.',
  snap: 0.14,
  act: 0.1,
  planted: true,
  airborne: true,
  balance: 1,
  pose: mk([
    [0, 0.64, 0.03], // head
    [0, 0.44, 0.02], // chest
    [0, 0, 0], // pelvis
    [-0.18, 0.4, 0.02],
    [0.18, 0.4, 0.02],
    [-0.26, 0.3, 0.04], // elbows out
    [0.26, 0.3, 0.04],
    [-0.09, 0.5, 0.24], // forepaws up
    [0.09, 0.5, 0.24],
    [-0.1, -0.46, 0.1], // crouched knees
    [0.1, -0.46, 0.1],
    [-0.11, -0.78, 0],
    [0.11, -0.78, 0],
  ]),
  impulse: (rag, dt) => {
    rag.addAllVelocity(0, 2.3, 0, dt);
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
  snap: 0.16,
  act: 0.9,
  balance: 0.9,
  pose: mk([
    [0, 0.64, 0.03],
    [0, 0.44, 0.02],
    [0, 0, 0],
    [-0.19, 0.44, 0], // shoulders lifted
    [0.19, 0.44, 0],
    [-0.24, 0.66, 0.02], // elbows up
    [0.24, 0.66, 0.02],
    [-0.2, 0.84, 0.06], // wrists overhead
    [0.2, 0.84, 0.06],
    [-0.1, -0.4, 0.02],
    [0.1, -0.4, 0.02],
    [-0.11, -0.78, 0],
    [0.11, -0.78, 0],
  ]),
  forces: (t, _dt, rag, aux) => {
    const w = t * 7 + aux.seed;
    rag.addForce(7, 2 * Math.sin(w * 0.5), 3 * Math.sin(w), 0);
    rag.addForce(8, -2 * Math.sin(w * 0.5), 3 * Math.sin(w + Math.PI * 0.8), 0);
    rag.addForce(2, 1.5 * Math.sin(t * 3 + aux.seed), 0, 0);
  },
  tech: 0.3,
  exec: 0.35,
  orig: 0.9,
  vocab: 'toprock',
};

const spinIntoFall: MoveDef = {
  id: 3,
  name: 'Spin Into Fall',
  blurb: 'A full turn on the spot. The momentum is the whole move — including the landing.',
  snap: 0.12,
  act: 1.0,
  planted: true,
  actStiff: 0.6,
  carryHold: 0.3,
  finishLegs: 0.5,
  balance: 0.08,
  carryBalance: 0.25,
  pose: mk([
    [0, 0.64, 0.03],
    [0, 0.44, 0.02],
    [0, 0, 0],
    [-0.17, 0.38, 0],
    [0.17, 0.38, 0],
    [-0.3, 0.42, 0], // elbows out
    [0.3, 0.42, 0],
    [-0.46, 0.44, 0.02], // arms wide
    [0.46, 0.44, 0.02],
    [-0.1, -0.4, 0.02],
    [0.1, -0.4, 0.02],
    [-0.11, -0.78, 0],
    [0.11, -0.78, 0],
  ]),
  impulse: (rag, dt) => {
    // wind up: the whole body starts turning, feet last
    rag.spinImpulse(6, dt);
  },
  forces: (t, dt, rag) => {
    void t;
    // the spin is a motor on the whole body while it winds up
    rag.spinImpulse(10, dt);
    // centrifugal drama: keep the arms pushing out while she turns
    rag.addForce(7, -1.5, 0, 0);
    rag.addForce(8, 1.5, 0, 0);
  },
  finish: (rag, dt, aux) => {
    // the momentum does not stop: it becomes a lean that the given-way legs
    // cannot answer — onto her back
    const cy = Math.cos(aux.yaw);
    const sz = Math.sin(aux.yaw);
    rag.addVelocity(1, 1.2 * cy, 0.2, -1.2 * sz, dt);
    rag.addVelocity(0, 1.0 * cy, 0.3, -1.0 * sz, dt);
  },
  tech: 0.15,
  exec: 0.05,
  orig: 1.0,
  vocab: 'power',
};

const highKick: MoveDef = {
  id: 4,
  name: 'High Kick',
  blurb: 'Chamber, then the leg keeps going — and the torso answers it.',
  snap: 0.16,
  act: 0.25,
  planted: true,
  balance: 0.8,
  pose: mk([
    [0, 0.64, 0.03],
    [0, 0.44, -0.04],
    [0, 0, 0],
    [-0.17, 0.38, 0],
    [0.17, 0.38, 0],
    [-0.3, 0.4, -0.04], // arms out for balance
    [0.26, 0.24, -0.08],
    [-0.4, 0.44, -0.1],
    [0.34, 0.16, -0.16],
    [-0.1, -0.4, 0.02],
    [0.12, 0.0, 0.25], // chambered knee
    [-0.11, -0.78, 0],
    [0.12, -0.35, 0.3],
  ]),
  impulse: (rag, dt, aux) => {
    // directions in body space: forward = (sin yaw, cos yaw); a world-space
    // push would drift her backwards whenever she faced another way
    const s = Math.sin(aux.yaw);
    const c = Math.cos(aux.yaw);
    rag.addVelocity(12, 1.8 * s, 2.6, 1.8 * c, dt); // kicking ankle
    rag.addVelocity(10, 1.2 * s, 1.8, 1.2 * c, dt); // kicking knee
    rag.addVelocity(1, -0.7 * s, 0, -0.7 * c, dt); // torso answers
  },
  tech: 0.3,
  exec: 0.25,
  orig: 0.85,
  vocab: 'footwork',
};

const starJump: MoveDef = {
  id: 5,
  name: 'Star Jump',
  blurb: 'Crouch, explode, spread completely — gravity does the rest.',
  snap: 0.14,
  act: 0.12,
  airborne: true,
  balance: 1,
  pose: mk([
    [0, 0.64, 0.03],
    [0, 0.44, 0.02],
    [0, -0.1, 0], // crouched pelvis
    [-0.17, 0.38, 0],
    [0.17, 0.38, 0],
    [-0.26, 0.2, 0.02],
    [0.26, 0.2, 0.02],
    [-0.3, 0.3, 0.04], // arms gathering
    [0.3, 0.3, 0.04],
    [-0.1, -0.34, 0.1],
    [0.1, -0.34, 0.1],
    [-0.16, -0.68, 0],
    [0.16, -0.68, 0],
  ]),
  impulse: (rag, dt) => {
    rag.addAllVelocity(0, 2.8, 0, dt);
    rag.addVelocity(7, -1.2, 0.6, 0, dt);
    rag.addVelocity(8, 1.2, 0.6, 0, dt);
    rag.addVelocity(11, -1.0, 0.4, 0, dt);
    rag.addVelocity(12, 1.0, 0.4, 0, dt);
  },
  tech: 0.35,
  exec: 0.3,
  orig: 0.8,
  vocab: 'toprock',
};

const dramaticPose: MoveDef = {
  id: 6,
  name: 'Dramatic Pose',
  blurb: 'Lean back, arms wide, hold a breath — the silhouette that got trademarked.',
  snap: 0.16,
  act: 0.6,
  balance: 0.9,
  pose: mk([
    [0, 0.64, -0.05], // head back
    [0, 0.44, 0.06], // chest open
    [0, 0, 0],
    [-0.17, 0.4, 0],
    [0.17, 0.4, 0],
    [-0.32, 0.42, 0.02],
    [0.32, 0.42, 0.02],
    [-0.46, 0.5, -0.08], // arms wide and lifted
    [0.46, 0.5, -0.08],
    [-0.1, -0.4, 0.02],
    [0.1, -0.4, 0.02],
    [-0.11, -0.78, 0],
    [0.13, -0.78, 0.14], // stance foot forward
  ]),
  forces: (_t, _dt, rag, aux) => {
    void _t;
    void _dt;
    // the lean is held in body space (backwards = -forward), then released
    const s = Math.sin(aux.yaw);
    const c = Math.cos(aux.yaw);
    rag.addForce(1, -1.6 * s, 0, -1.6 * c);
    rag.addForce(0, -1.2 * s, 0.8, -1.2 * c);
  },
  tech: 0.2,
  exec: 0.25,
  orig: 1.0,
  vocab: 'freeze',
};

const headstand: MoveDef = {
  id: 7,
  name: 'Headstand Attempt',
  blurb: 'Inverted on head and hands. The wobble is the move; the thump is the consequence.',
  snap: 0.2,
  act: 0.9,
  inverted: true,
  rootYOff: -0.24,
  balance: 0.12,
  carryBalance: 0.5,
  pose: mk([
    [0, -0.5, 0], // head down
    [0, -0.26, 0.02],
    [0, 0, 0],
    [-0.16, -0.22, 0.02],
    [0.16, -0.22, 0.02],
    [-0.24, -0.4, 0.06],
    [0.24, -0.4, 0.06],
    [-0.26, -0.48, 0.1], // hands down in the tripod
    [0.26, -0.48, 0.1],
    [-0.09, 0.38, 0.02], // legs up
    [0.09, 0.38, 0.02],
    [-0.11, 0.75, 0.04],
    [0.11, 0.75, 0.04],
  ]),
  forces: (t, _dt, rag, aux) => {
    void _dt;
    const wob = Math.sin(t * 5.1 + aux.seed);
    rag.addForce(11, 2.5 * wob, 0, 2 * Math.cos(t * 4.3 + aux.seed));
    rag.addForce(12, 2.5 * Math.sin(t * 5.1 + aux.seed + 1.7), 0, -1.5 * Math.sin(t * 3.7));
  },
  tech: 0.3,
  exec: 0.1,
  orig: 0.9,
  vocab: 'freeze',
};

const slowTurn: MoveDef = {
  id: 8,
  name: 'Slow Graceful Turn',
  blurb: 'A rotation in no hurry; the turn keeps going long after the press.',
  snap: 0.16,
  act: 0.3,
  planted: true,
  balance: 0.9,
  pose: mk([
    [0, 0.64, 0.03],
    [0, 0.44, 0.02],
    [0, 0, 0],
    [-0.17, 0.38, 0],
    [0.17, 0.38, 0],
    [-0.24, 0.36, 0.02],
    [0.24, 0.36, 0.02],
    [-0.22, 0.45, 0.05], // arms rising
    [0.22, 0.45, 0.05],
    [-0.1, -0.4, 0.02],
    [0.1, -0.4, 0.02],
    [-0.11, -0.78, 0],
    [0.11, -0.78, 0],
  ]),
  impulse: (rag, dt) => {
    rag.spinImpulse(2.4, dt);
  },
  forces: (_t, dt, rag) => {
    void _t;
    // a slow motor on the upper body: the turn builds, then carries and decays
    rag.spinImpulse(2.5, dt, [0, 1, 3, 4, 5, 6, 7, 8]);
  },
  tech: 0.35,
  exec: 0.4,
  orig: 0.85,
  vocab: 'toprock',
};

const tantrumFlail: MoveDef = {
  id: 9,
  name: 'Tantrum Flail',
  blurb: 'Everything at once, at the wrong tempo. The crowd loves it; the balance usually does not survive.',
  snap: 0.12,
  act: 0.7,
  balance: 0.7,
  pose: mk([
    [0, 0.64, 0.03],
    [0, 0.44, 0.02],
    [0, 0, 0],
    [-0.19, 0.42, 0],
    [0.19, 0.42, 0],
    [-0.26, 0.3, 0.06],
    [0.26, 0.3, 0.06],
    [-0.3, 0.35, 0.15], // mid-flail
    [0.25, 0.2, -0.1],
    [-0.1, -0.34, 0.08],
    [0.1, -0.34, 0.08],
    [-0.13, -0.7, 0.06],
    [0.13, -0.7, 0.06],
  ]),
  impulse: (rag, dt, aux) => {
    const s = aux.seed;
    rag.addVelocity(7, -1.5 * Math.sin(s * 3), 1.4, 1.2 * Math.cos(s), dt);
    rag.addVelocity(8, 1.5 * Math.cos(s * 5), 1.4, -1.2 * Math.sin(s), dt);
    rag.addVelocity(11, -1.2 * Math.sin(s * 7), 1.0, 0, dt);
    rag.addVelocity(12, 1.2 * Math.sin(s * 11), 1.0, 0, dt);
    rag.addVelocity(0, 0.6 * Math.sin(s * 13), 0.8, 0, dt);
  },
  forces: (t, _dt, rag, aux) => {
    void _dt;
    const s = aux.seed;
    rag.addForce(7, 6 * Math.sin(t * 9.1 + s), 5 * Math.sin(t * 12.7), 0);
    rag.addForce(8, 6 * Math.sin(t * 10.3 + s + 2), 5 * Math.sin(t * 8.9 + 1), 0);
    rag.addForce(1, 3 * Math.sin(t * 5.9 + s), 0, 2 * Math.cos(t * 7.7));
    rag.addForce(11, 3 * Math.sin(t * 6.7), 0, 0);
    rag.addForce(12, 3 * Math.sin(t * 7.3 + 1), 0, 0);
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