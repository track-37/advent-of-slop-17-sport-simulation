// The controller that drives one ragdoll: idle breathing, move playback, collapse
// and recovery. Choreography lives in moves.ts; this file owns the body state.
import * as THREE from 'three';
import { Ragdoll, P } from './ragdoll';
import type { MoveDef } from './moves';

export type DancerState = 'stand' | 'move' | 'fallen' | 'rise';

const HIP_Y = 0.78;

export class Dancer {
  readonly ragdoll: Ragdoll;
  state: DancerState = 'stand';
  readonly anchor = new THREE.Vector3(); // root position on the floor
  baseYaw = 0;
  yaw = 0;
  private move: MoveDef | null = null;
  private moveClock = 0;
  private moveFailed = false;
  private moveAnchor = new THREE.Vector3();
  private fallenClock = 0;
  private riseClock = 0;
  private idleSeed = Math.random() * 100;
  private home = new THREE.Vector3();
  private pose: Record<number, THREE.Vector3> = Ragdoll.standingPose();
  private _w = new THREE.Vector3();
  private _off = new THREE.Vector3();

  // scoring hooks filled by the battle layer
  onMoveStart: ((move: MoveDef) => void) | null = null;
  onMoveEnd: ((move: MoveDef, failed: boolean) => void) | null = null;
  onFall: ((move: MoveDef | null) => void) | null = null;

  constructor(ragdoll: Ragdoll, x: number, z: number, yaw: number) {
    this.ragdoll = ragdoll;
    this.anchor.set(x, 0, z);
    this.home.set(x, 0, z);
    this.baseYaw = yaw;
    this.yaw = yaw;
    ragdoll.resetStanding(x, z, yaw);
  }

  get currentMove(): MoveDef | null {
    return this.move;
  }

  /** Start a move; returns false if the body cannot comply right now. */
  startMove(move: MoveDef): boolean {
    if (this.state === 'fallen' || this.state === 'rise') return false;
    if (this.state === 'move' && this.move) {
      // allow cutting into a new move only past 60% of the current one
      if (this.moveClock < this.move.duration * 0.6) return false;
    }
    this.move = move;
    this.moveClock = 0;
    this.moveFailed = false;
    // moves that do not travel hold their spot: the anchor stays put for the
    // whole move so the muscles have something to pull back to
    this.moveAnchor.copy(this.anchor);
    this.state = 'move';
    this.ragdoll.recover();
    this.onMoveStart?.(move);
    return true;
  }

  forceFall(impulse?: THREE.Vector3) {
    if (this.state === 'fallen') return;
    const m = this.move;
    this.move = null;
    this.state = 'fallen';
    this.fallenClock = 0;
    this.ragdoll.collapse(impulse);
    this.onFall?.(m ?? null);
  }

  update(dt: number, time: number) {
    const r = this.ragdoll;
    switch (this.state) {
      case 'stand':
        this.idlePose(time);
        break;
      case 'move':
        this.playMove(dt, time);
        break;
      case 'fallen':
        this.fallenClock += dt;
        // once the body has settled, start getting up (she always got up)
        if (this.fallenClock > 1.1 && r.speed() < 0.35) {
          this.state = 'rise';
          this.riseClock = 0;
          r.recover();
        }
        break;
      case 'rise':
        this.risePose(dt);
        break;
    }
    r.yaw = this.yaw;
  }

  // ---- idle ----

  private idlePose(time: number) {
    const t = time + this.idleSeed;
    const r = this.ragdoll;
    const pose = this.pose;
    const base = Ragdoll.standingPose();
    // breathing + weight shift, written into a fresh record each call is wasteful;
    // instead copy base then perturb
    for (const k of Object.keys(base)) {
      const idx = Number(k);
      const dst = pose[idx];
      const src = base[idx];
      if (dst === undefined || src === undefined) continue;
      dst.copy(src);
    }
    const breath = Math.sin(t * 1.5);
    const sway = Math.sin(t * 0.45);
    const add = (p: number, x: number, y: number, z: number) => {
      const d = pose[p];
      if (d) {
        d.x += x;
        d.y += y;
        d.z += z;
      }
    };
    add(P.CHEST, 0, 0.007 * breath, 0.004 * breath);
    add(P.HEAD, sway * 0.012, 0.009 * Math.sin(t * 1.5 + 0.5), 0);
    add(P.PELVIS, sway * 0.02, 0, 0);
    add(P.SHOULDER_L, 0, 0.006 * breath, 0);
    add(P.SHOULDER_R, 0, 0.006 * breath, 0);
    add(P.WRIST_L, sway * 0.015, 0.004 * breath, 0.004 * Math.sin(t * 0.8));
    add(P.WRIST_R, -sway * 0.015, 0.004 * breath, -0.004 * Math.sin(t * 0.8));
    add(P.KNEE_L, 0, 0.003 * Math.abs(sway), 0);
    add(P.KNEE_R, 0, 0.003 * Math.abs(sway), 0);

    this.yaw = this.baseYaw + 0.08 * Math.sin(t * 0.21);
    // idle holds a fixed home spot; the pelvis may sway around it but not wander
    this.anchor.set(this.home.x, 0, this.home.z);
    this.applyPose(HIP_Y, this.yaw, 1);
    r.planted = true;
    r.balance = 1;
    r.lean = 0;
  }

  // ---- move playback ----

  private playMove(dt: number, time: number) {
    const move = this.move;
    const r = this.ragdoll;
    if (move === null) {
      this.state = 'stand';
      return;
    }
    this.moveClock += dt;
    const u = Math.min(1, this.moveClock / move.duration);

    // root motion
    const hop = move.rootY ? move.rootY(u) : 0;
    const yawDelta = move.rootYaw ? move.rootYaw(u) : 0;
    this.yaw = this.baseYaw + yawDelta;
    if (move.drift) {
      const d = move.drift(u);
      this.moveAnchor.x += d.x * dt;
      this.moveAnchor.z += d.z * dt;
      // keep the dancer inside the cypher
      const rad = Math.hypot(this.moveAnchor.x, this.moveAnchor.z);
      if (rad > 4.3) {
        this.moveAnchor.x *= 4.3 / rad;
        this.moveAnchor.z *= 4.3 / rad;
      }
    }
    this.anchor.copy(this.moveAnchor);

    // pose
    const pose = this.pose;
    const base = Ragdoll.standingPose();
    for (const k of Object.keys(base)) {
      const idx = Number(k);
      const dst = pose[idx];
      const src = base[idx];
      if (dst === undefined || src === undefined) continue;
      dst.copy(src);
    }
    move.pose(u, time, pose, {
      anchor: this.anchor,
      yaw: this.yaw,
      seed: this.idleSeed,
    });

    const stiffness: Partial<Record<number, [number, number]>> = {};
    this.applyPose(HIP_Y + hop, this.yaw, 1, stiffness);
    r.planted = move.planted !== false && hop < 0.03;
    r.balance = move.balance ?? 1;
    r.lean = move.lean ? move.lean(u) : 0;

    // failure: scripted moment or a random roll while dancing
    const rollOk = move.failRollFrom === undefined || u >= move.failRollFrom;
    if (!this.moveFailed && rollOk && move.failRoll !== undefined && Math.random() < move.failRoll * dt * 2) {
      this.failMove(move);
      return;
    }
    if (!this.moveFailed && move.failAt !== undefined && u >= move.failAt) {
      this.failMove(move);
      return;
    }

    if (u >= 1) {
      this.move = null;
      this.state = 'stand';
      this.setHomeFromPelvis();
      this.onMoveEnd?.(move, false);
    }
  }

  private failMove(move: MoveDef) {
    this.moveFailed = true;
    const r = this.ragdoll;
    const impulse = move.failImpulse ?? new THREE.Vector3(0.4, 0.25, 0.2);
    this.move = null;
    this.state = 'fallen';
    this.fallenClock = 0;
    r.collapse(impulse);
    this.onFall?.(move);
    this.onMoveEnd?.(move, true);
  }

  // ---- getting up ----

  private risePose(dt: number) {
    const r = this.ragdoll;
    this.riseClock += dt;
    const u = Math.min(1, this.riseClock / 1.3);
    // crouch then extend: pelvis target rises from the floor back to hip height
    const pelvis = r.parts[P.PELVIS];
    const targetY = THREE.MathUtils.lerp(0.32, HIP_Y, easeOut(u));
    if (pelvis) {
      this.anchor.set(pelvis.pos.x, 0, pelvis.pos.z);
    }
    const pose = this.pose;
    const base = Ragdoll.standingPose();
    for (const k of Object.keys(base)) {
      const idx = Number(k);
      const dst = pose[idx];
      const src = base[idx];
      if (dst === undefined || src === undefined) continue;
      dst.copy(src);
    }
    // tuck limbs close while rising
    const tuck = 1 - easeOut(u);
    const add = (p: number, x: number, y: number, z: number) => {
      const d = pose[p];
      if (d) {
        d.x += x * tuck;
        d.y += y * tuck;
        d.z += z * tuck;
      }
    };
    add(P.ELBOW_L, 0.06, -0.04, 0.05);
    add(P.ELBOW_R, -0.06, -0.04, 0.05);
    add(P.WRIST_L, 0.1, -0.1, 0.1);
    add(P.WRIST_R, -0.1, -0.1, 0.1);
    add(P.KNEE_L, 0.04, 0.1, 0.12);
    add(P.KNEE_R, -0.04, 0.1, 0.12);

    const rootY = Math.max(0, targetY - HIP_Y);
    this.applyPose(HIP_Y + rootY, this.yaw, 1);
    r.planted = u > 0.75;
    r.balance = 0.4 + 0.6 * u;
    r.lean = 0;
    if (u >= 1) {
      this.state = 'stand';
      this.setHomeFromPelvis();
      r.recover();
    }
  }

  // ---- shared ----

  private setHomeFromPelvis() {
    const pelvis = this.ragdoll.parts[P.PELVIS];
    if (pelvis) this.home.set(pelvis.pos.x, 0, pelvis.pos.z);
  }

  /** Write muscle targets for every joint from the current root-space pose. */
  private applyPose(rootY: number, yaw: number, scale: number, stiffness?: Partial<Record<number, [number, number]>>) {
    const r = this.ragdoll;
    r.beginFrame();
    const root = this._w.set(this.anchor.x, rootY, this.anchor.z);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (let i = 0; i < r.parts.length; i++) {
      const off = this.pose[i];
      if (off === undefined) continue;
      // rotate the root-space offset by yaw
      this._off.set(
        root.x + off.x * cosY + off.z * sinY,
        root.y + off.y,
        root.z - off.x * sinY + off.z * cosY,
      );
      let kp = DEFAULT_KP[i] ?? 100;
      let kd = DEFAULT_KD[i] ?? 10;
      const ov = stiffness?.[i];
      if (ov) {
        kp = ov[0];
        kd = ov[1];
      }
      r.target(i, this._off, kp * scale, kd * scale);
    }
  }
}

function easeOut(u: number): number {
  return 1 - (1 - u) * (1 - u);
}

// per-joint default muscle stiffness (kp, kd)
const DEFAULT_KP: Record<number, number> = {
  [P.HEAD]: 90,
  [P.CHEST]: 230,
  [P.PELVIS]: 520,
  [P.SHOULDER_L]: 110,
  [P.SHOULDER_R]: 110,
  [P.ELBOW_L]: 80,
  [P.ELBOW_R]: 80,
  [P.WRIST_L]: 70,
  [P.WRIST_R]: 70,
  [P.KNEE_L]: 150,
  [P.KNEE_R]: 150,
  [P.ANKLE_L]: 420,
  [P.ANKLE_R]: 420,
};
const DEFAULT_KD: Record<number, number> = {
  [P.HEAD]: 8,
  [P.CHEST]: 14,
  [P.PELVIS]: 26,
  [P.SHOULDER_L]: 10,
  [P.SHOULDER_R]: 10,
  [P.ELBOW_L]: 9,
  [P.ELBOW_R]: 9,
  [P.WRIST_L]: 8,
  [P.WRIST_R]: 8,
  [P.KNEE_L]: 12,
  [P.KNEE_R]: 12,
  [P.ANKLE_L]: 26,
  [P.ANKLE_R]: 26,
};