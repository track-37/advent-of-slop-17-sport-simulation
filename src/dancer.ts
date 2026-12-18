// The controller that drives one ragdoll: idle breathing, impulse-move playback
// (snap -> act -> carry), collapse and recovery. Choreography lives in moves.ts;
// this file owns the body state. A move never holds a pose: the press snaps the
// body in, fires its impulse, and then momentum carries until the body settles.
import * as THREE from 'three';
import { Ragdoll, P } from './ragdoll';
import type { MoveDef, MoveAux } from './moves';

export type DancerState = 'stand' | 'move' | 'fallen' | 'rise';

const HIP_Y = 0.78;
const SIM_DT = 1 / 120;
/** how far a move may leave her from the centre spot before idle walks back */
const DRIFT_RADIUS = 1.3;

export class Dancer {
  readonly ragdoll: Ragdoll;
  state: DancerState = 'stand';
  readonly anchor = new THREE.Vector3();
  baseYaw = 0;
  yaw = 0;
  private move: MoveDef | null = null;
  private moveClock = 0;
  private impulseFired = false;
  private finishFired = false;
  private fallenClock = 0;
  private riseClock = 0;
  private idleSeed = Math.random() * 100;
  private home = new THREE.Vector3();
  private center = new THREE.Vector3();
  private floorGrace = 0;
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
    this.center.set(x, 0, z);
    this.baseYaw = yaw;
    this.yaw = yaw;
    ragdoll.resetStanding(x, z, yaw);
  }

  get currentMove(): MoveDef | null {
    return this.move;
  }

  /** Start a move. Any press during a move snaps straight into the new one. */
  startMove(move: MoveDef): boolean {
    // every press interrupts: even mid-tumble or mid-rise the next move takes
    // over at once — a pop impulse stands her up and a short floor grace keeps
    // the collapse check from re-triggering while she is still scrambled up
    const wasDown = this.state === 'fallen' || this.state === 'rise';
    const pelvis = this.ragdoll.parts[P.PELVIS];
    if (pelvis !== undefined) this.home.set(pelvis.pos.x, 0, pelvis.pos.z);
    this.move = move;
    this.moveClock = 0;
    this.impulseFired = false;
    this.finishFired = false;
    this.state = 'move';
    this.ragdoll.recover();
    if (wasDown) {
      this.ragdoll.addAllVelocity(0, 2.0, 0, SIM_DT);
      this.floorGrace = 0.5;
    }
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
    // facing follows the shoulder line, so spins turn the face and the shoes
    this.yaw = this.bodyYaw();
    switch (this.state) {
      case 'stand':
        this.idlePose(dt, time);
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

  private bodyYaw(): number {
    const r = this.ragdoll;
    const sl = r.parts[P.SHOULDER_L];
    const sr = r.parts[P.SHOULDER_R];
    if (sl === undefined || sr === undefined) return this.baseYaw;
    const rx = sr.pos.x - sl.pos.x;
    const rz = sr.pos.z - sl.pos.z;
    if (rx * rx + rz * rz < 1e-6) return this.baseYaw;
    return Math.atan2(-rz, rx);
  }

  // ---- idle ----

  private idlePose(dt: number, time: number) {
    const t = time + this.idleSeed;
    // a move left her off-centre: step back toward the centre spot while idle,
    // so wander never accumulates into a corner
    const ox = this.home.x - this.center.x;
    const oz = this.home.z - this.center.z;
    const od = Math.hypot(ox, oz);
    if (od > 0.22) {
      const k = Math.min(1, dt * 0.9);
      this.home.x -= ox * k;
      this.home.z -= oz * k;
    }
    const r = this.ragdoll;
    const pose = this.pose;
    const base = Ragdoll.standingPose();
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

    // idle holds a fixed home spot; the pelvis may sway around it but not wander
    this.anchor.set(this.home.x, 0, this.home.z);
    this.applyPose(HIP_Y, this.yaw, 1);
    r.planted = true;
    r.balance = 1;
    r.lean = 0;
  }

  // ---- impulse-move playback: snap -> act -> carry ----

  private playMove(dt: number, time: number) {
    const move = this.move;
    const r = this.ragdoll;
    if (move === null) {
      this.state = 'stand';
      return;
    }
    this.moveClock += dt;
    const t = this.moveClock;
    const snapEnd = move.snap;
    const actEnd = move.snap + move.act;
    const inSnap = t < snapEnd;
    const inAct = !inSnap && t < actEnd;
    const inCarry = t >= actEnd;

    this.anchor.copy(this.home);

    // A projectile is not posed mid-air: while an airborne move's body is
    // genuinely flying (impulse = real velocity, pelvis off the ground), the
    // pose muscles step aside and the body coasts ballistically. Pose muscles
    // fighting the flight ate ~60% of every jump; landing re-engages them.
    const pelvis = r.parts[P.PELVIS];
    const flying = move.airborne === true && !inSnap && pelvis !== undefined && pelvis.pos.y > 0.6;
    // limp acts: the snap winds up, then the muscles let go and the body is
    // pure ragdoll until the flop plays out and she gets up
    const limp = move.limp === true && !inSnap;
    const rootY = HIP_Y + (move.rootYOff ?? 0);
    const blend = inCarry
      ? Math.min(1, Math.max(0, t - actEnd - (move.carryHold ?? 0)) / 0.4)
      : 0;

    if (flying || limp) {
      r.beginFrame(); // no pose muscles: pure verlet flight, or pure ragdoll
    } else {
      // pose: the snap pose, easing into standing through the carry
      const pose = this.pose;
      const base = Ragdoll.standingPose();
      for (const k of Object.keys(base)) {
        const idx = Number(k);
        const dst = pose[idx];
        const mv = move.pose[idx];
        const src = base[idx];
        if (dst === undefined || src === undefined) continue;
        if (mv !== undefined) dst.copy(mv);
        else dst.copy(src);
        if (blend > 0 && mv !== undefined) dst.lerp(src, blend);
      }

      const hold = move.carryHold ?? 0;
      const fl = move.finishLegs ?? 0;
      const inGiveWay = t >= actEnd && t < actEnd + fl;
      const mult = inSnap
        ? 5
        : inAct
          ? (move.actStiff ?? 2.5)
          : inGiveWay
            ? 0
            : t < actEnd + hold
              ? 0.3
              : 1;
      const legScale = inGiveWay ? 0.15 : 1;
      // damping softens once the impulse is live so momentum survives the pose
      const kdScale = inSnap ? 1 : inAct ? 0.35 : 0.6;
      this.applyPose(rootY, this.yaw, mult, false, kdScale, legScale);
    }
    r.planted = (move.planted ?? false) && !inAct && !flying && !limp;
    const balSnap = move.balance ?? 1;
    const balCarry = move.carryBalance ?? 1;
    r.balance = limp ? 0 : inCarry ? balSnap + (balCarry - balSnap) * blend : balSnap;
    r.lean = 0;

    // impulse once at the act boundary, forces per substep inside it
    if (inAct && !this.impulseFired) {
      this.impulseFired = true;
      move.impulse?.(r, dt, this.aux());
    }
    if (inAct) move.forces?.(t - snapEnd, dt, r, this.aux());
    if (t >= actEnd && !this.finishFired) {
      this.finishFired = true;
      move.finish?.(r, dt, this.aux());
    }

    // the flop is the act: once it has played out, she gets up, as always
    if (move.limp === true && t >= actEnd + 0.5) {
      const m = this.move;
      this.move = null;
      this.state = 'rise';
      this.riseClock = 0;
      r.recover();
      if (m !== null) this.onMoveEnd?.(m, false);
      return;
    }

    // floored by the move's own momentum? (inverted moves judge on the pelvis;
    // limp acts are down on purpose, so the floor check is theirs to skip)
    // floorGrace: a press from the floor scrambles her up — do not re-fall mid-scramble
    this.floorGrace = Math.max(0, this.floorGrace - dt);
    if (move.limp !== true && this.floorGrace <= 0 && t > snapEnd * 0.6 && this.isFloored(move)) {
      const m = this.move;
      this.move = null;
      this.state = 'fallen';
      this.fallenClock = 0;
      r.collapse();
      if (m !== null) {
        this.onFall?.(m);
        this.onMoveEnd?.(m, true);
      }
      return;
    }

    // settled: back to idle, ready for the next press
    if (inCarry && t > actEnd + 0.45 && r.speed() < 0.6 && !this.isFloored(move)) {
      const m = this.move;
      this.move = null;
      this.state = 'stand';
      this.setHomeFromPelvis();
      if (m !== null) this.onMoveEnd?.(m, false);
    }
  }

  private isFloored(move: MoveDef): boolean {
    const r = this.ragdoll;
    const pelvis = r.parts[P.PELVIS];
    const chest = r.parts[P.CHEST];
    const head = r.parts[P.HEAD];
    if (pelvis === undefined) return false;
    if (move.inverted) return pelvis.pos.y < 0.42;
    return (
      pelvis.pos.y < 0.34 ||
      (chest !== undefined && chest.pos.y < 0.42) ||
      (head !== undefined && head.pos.y < 0.34)
    );
  }

  private aux(): MoveAux {
    return { anchor: this.anchor, yaw: this.yaw, seed: this.idleSeed };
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
    if (pelvis === undefined) return;
    // clamp the drift radius so no sequence of moves walks her off the court
    let dx = pelvis.pos.x - this.center.x;
    let dz = pelvis.pos.z - this.center.z;
    const d = Math.hypot(dx, dz);
    if (d > DRIFT_RADIUS) {
      dx *= DRIFT_RADIUS / d;
      dz *= DRIFT_RADIUS / d;
    }
    this.home.set(this.center.x + dx, 0, this.center.z + dz);
  }

  /** Write muscle targets for every joint from the current root-space pose. */
  private applyPose(rootY: number, yaw: number, scale: number, skipPelvis = false, kdScale = 1, legScale = 1) {
    const r = this.ragdoll;
    r.beginFrame();
    const root = this._w.set(this.anchor.x, rootY, this.anchor.z);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (let i = 0; i < r.parts.length; i++) {
      if (skipPelvis && i === P.PELVIS) continue;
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
      if (legScale !== 1 && i >= P.KNEE_L) {
        kp *= legScale;
        kd *= legScale;
      }
      r.target(i, this._off, kp * scale, kd * kdScale * scale);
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