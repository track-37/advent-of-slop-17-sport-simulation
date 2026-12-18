// 3D ragdoll: verlet particles + distance/range constraints + PD "muscle" targets,
// rendered with three.js capsules. The muscle layer is what lets choreography drive
// a body that is still fully physical — Gang Beasts style. When the muscles let go,
// it is a pure ragdoll.
import * as THREE from 'three';

export const P = {
  HEAD: 0,
  CHEST: 1,
  PELVIS: 2,
  SHOULDER_L: 3,
  SHOULDER_R: 4,
  ELBOW_L: 5,
  ELBOW_R: 6,
  WRIST_L: 7,
  WRIST_R: 8,
  KNEE_L: 9,
  KNEE_R: 10,
  ANKLE_L: 11,
  ANKLE_R: 12,
} as const;

export const N_PARTS = 13;

interface Particle {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  acc: THREE.Vector3;
  invMass: number;
  radius: number;
}

interface Bone {
  a: number;
  b: number;
  rest: number;
  stiff: number;
}

interface Range {
  a: number;
  b: number;
  min: number;
  max: number;
  stiff: number;
}

interface MuscleTarget {
  p: number;
  t: THREE.Vector3;
  kp: number;
  kd: number;
}

const GRAVITY = 9.81;
const MUSCLE_POOL = 48;

export interface KitColors {
  suit: number;
  suitDark: number;
  trim: number;
  skin: number;
  hair: number;
  shoe: number;
}

export class Ragdoll {
  readonly parts: Particle[] = [];
  private bones: Bone[] = [];
  private ranges: Range[] = [];
  private muscles: MuscleTarget[] = [];
  private muscleCount = 0;
  private group = new THREE.Group();
  private limbMeshes: { mesh: THREE.Mesh; a: number; b: number; r: number }[] = [];
  private headMesh!: THREE.Mesh;
  private hairMesh!: THREE.Mesh;
  private bunMesh!: THREE.Mesh;
  private shoeL!: THREE.Mesh;
  private shoeR!: THREE.Mesh;
  private _tmpA = new THREE.Vector3();
  private _tmpB = new THREE.Vector3();
  private _tmpQ = new THREE.Quaternion();
  private _up = new THREE.Vector3(0, 1, 0);

  // controller-facing state
  planted = true; // feet stick to the floor while true
  balance = 1; // 0..1, how hard the upright spring fights gravity
  lean = 0; // radians of forward/back lean applied to the upright spring
  yaw = 0; // facing direction, radians around Y (0 = +z)
  fallen = false;

  constructor(
    scene: THREE.Scene,
    origin: THREE.Vector3,
    facing: number,
    private kit: KitColors,
  ) {
    this.yaw = facing;
    this.buildParticles(origin);
    this.buildConstraints();
    for (let i = 0; i < MUSCLE_POOL; i++) {
      this.muscles.push({ p: 0, t: new THREE.Vector3(), kp: 0, kd: 0 });
    }
    this.buildMeshes();
    scene.add(this.group);
  }

  private mkParticle(x: number, y: number, z: number, invMass: number, radius: number): Particle {
    const pos = new THREE.Vector3(x, y, z);
    return { pos, prev: pos.clone(), acc: new THREE.Vector3(), invMass, radius };
  }

  private buildParticles(origin: THREE.Vector3) {
    const ox = origin.x;
    const oz = origin.z;
    const hipY = 0.78;
    // offsets in root space (x right, y up, z forward), mirrored for L/R where x<0 is left
    const def: [number, number, number, number, number][] = [
      // x, y (above hip), z, invMass, radius
      [0, 0.64, 0.03, 1.6, 0.1], // HEAD
      [0, 0.44, 0.02, 1.1, 0.13], // CHEST
      [0, 0, 0, 1.0, 0.13], // PELVIS
      [-0.17, 0.38, 0, 1.4, 0.06], // SHOULDER_L
      [0.17, 0.38, 0, 1.4, 0.06], // SHOULDER_R
      [-0.22, 0.14, 0.02, 1.8, 0.045], // ELBOW_L
      [0.22, 0.14, 0.02, 1.8, 0.045], // ELBOW_R
      [-0.24, -0.08, 0.06, 2.2, 0.04], // WRIST_L
      [0.24, -0.08, 0.06, 2.2, 0.04], // WRIST_R
      [-0.1, -0.4, 0.02, 1.5, 0.06], // KNEE_L
      [0.1, -0.4, 0.02, 1.5, 0.06], // KNEE_R
      [-0.11, -0.78, 0, 1.3, 0.05], // ANKLE_L
      [0.11, -0.78, 0, 1.3, 0.05], // ANKLE_R
    ];
    for (const [x, y, z, invMass, radius] of def) {
      this.parts.push(this.mkParticle(ox + x, hipY + y, oz + z, invMass, radius));
    }
  }

  private bone(a: number, b: number, stiff = 1): Bone {
    const pa = this.parts[a];
    const pb = this.parts[b];
    const d = pa !== undefined && pb !== undefined ? pa.pos.distanceTo(pb.pos) : 0.3;
    return { a, b, rest: d, stiff };
  }

  private range(a: number, b: number, min: number, max: number, stiff = 0.5): Range {
    return { a, b, min, max, stiff };
  }

  private buildConstraints() {
    this.bones = [
      this.bone(P.HEAD, P.CHEST),
      this.bone(P.CHEST, P.PELVIS),
      this.bone(P.CHEST, P.SHOULDER_L),
      this.bone(P.CHEST, P.SHOULDER_R),
      this.bone(P.SHOULDER_L, P.ELBOW_L),
      this.bone(P.SHOULDER_R, P.ELBOW_R),
      this.bone(P.ELBOW_L, P.WRIST_L),
      this.bone(P.ELBOW_R, P.WRIST_R),
      this.bone(P.PELVIS, P.KNEE_L),
      this.bone(P.PELVIS, P.KNEE_R),
      this.bone(P.KNEE_L, P.ANKLE_L),
      this.bone(P.KNEE_R, P.ANKLE_R),
      this.bone(P.SHOULDER_L, P.SHOULDER_R, 0.9),
    ];
    this.ranges = [
      this.range(P.HEAD, P.PELVIS, 0.5, 0.78, 0.6), // spine cannot fold through itself
      this.range(P.HEAD, P.SHOULDER_L, 0.2, 99, 0.5),
      this.range(P.HEAD, P.SHOULDER_R, 0.2, 99, 0.5),
      this.range(P.WRIST_L, P.SHOULDER_L, 0.14, 0.56, 0.6), // elbow bend limits
      this.range(P.WRIST_R, P.SHOULDER_R, 0.14, 0.56, 0.6),
      this.range(P.KNEE_L, P.PELVIS, 0.2, 0.86, 0.6), // knee bend limits
      this.range(P.KNEE_R, P.PELVIS, 0.2, 0.86, 0.6),
      this.range(P.ANKLE_L, P.PELVIS, 0.3, 0.98, 0.6),
      this.range(P.ANKLE_R, P.PELVIS, 0.3, 0.98, 0.6),
      this.range(P.CHEST, P.KNEE_L, 0.3, 0.92, 0.4),
      this.range(P.CHEST, P.KNEE_R, 0.3, 0.92, 0.4),
      this.range(P.WRIST_L, P.CHEST, 0.12, 99, 0.3), // hands do not enter the torso
      this.range(P.WRIST_R, P.CHEST, 0.12, 99, 0.3),
    ];
  }

  /** Default standing-pose offsets (root space) for every joint. */
  static standingPose(): Record<number, THREE.Vector3> {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    return {
      [P.HEAD]: v(0, 0.64, 0.03),
      [P.CHEST]: v(0, 0.44, 0.02),
      [P.PELVIS]: v(0, 0, 0),
      [P.SHOULDER_L]: v(-0.17, 0.38, 0),
      [P.SHOULDER_R]: v(0.17, 0.38, 0),
      [P.ELBOW_L]: v(-0.22, 0.14, 0.02),
      [P.ELBOW_R]: v(0.22, 0.14, 0.02),
      [P.WRIST_L]: v(-0.24, -0.08, 0.06),
      [P.WRIST_R]: v(0.24, -0.08, 0.06),
      [P.KNEE_L]: v(-0.1, -0.4, 0.02),
      [P.KNEE_R]: v(0.1, -0.4, 0.02),
      [P.ANKLE_L]: v(-0.11, -0.78, 0),
      [P.ANKLE_R]: v(0.11, -0.78, 0),
    };
  }

  // ---- muscle API (used by the controller each frame) ----

  beginFrame() {
    this.muscleCount = 0;
  }

  target(p: number, world: THREE.Vector3, kp: number, kd: number) {
    if (this.muscleCount >= MUSCLE_POOL) return;
    const m = this.muscles[this.muscleCount];
    if (m === undefined) return;
    m.p = p;
    m.t.copy(world);
    m.kp = kp;
    m.kd = kd;
    this.muscleCount++;
  }

  /** Collapse: everything physical, no muscles, optional impulse. */
  collapse(impulse?: THREE.Vector3, at = P.CHEST) {
    this.fallen = true;
    this.balance = 0;
    this.planted = false;
    this.beginFrame(); // stale muscle targets would hold the body upright
    if (impulse) {
      const part = this.parts[at];
      if (part) {
        // velocity += impulse * 3 (impulses are tuned small in moves.ts)
        part.prev.addScaledVector(impulse, -3 / 120);
      }
    }
  }

  recover() {
    this.fallen = false;
    this.balance = 1;
    this.planted = true;
  }

  // ---- impulse API (used by move scripts) ----

  /** Instant velocity change on one particle; dt is the simulation substep. */
  addVelocity(p: number, vx: number, vy: number, vz: number, dt: number) {
    const part = this.parts[p];
    if (part === undefined) return;
    part.prev.x -= vx * dt;
    part.prev.y -= vy * dt;
    part.prev.z -= vz * dt;
  }

  /** Instant velocity change on the whole body (a jump moves all of it). */
  addAllVelocity(vx: number, vy: number, vz: number, dt: number) {
    for (let i = 0; i < this.parts.length; i++) this.addVelocity(i, vx, vy, vz, dt);
  }

  /** Tangential velocity around Y through the pelvis: makes the body turn.
   *  With `ids`, only those particles turn (a twist between body parts). */
  spinImpulse(omega: number, dt: number, ids?: readonly number[]) {
    const pelvis = this.parts[P.PELVIS];
    if (pelvis === undefined) return;
    for (let i = 0; i < this.parts.length; i++) {
      if (ids !== undefined && !ids.includes(i)) continue;
      const part = this.parts[i];
      if (part === undefined) continue;
      const rx = part.pos.x - pelvis.pos.x;
      const rz = part.pos.z - pelvis.pos.z;
      part.prev.x -= omega * rz * dt;
      part.prev.z += omega * rx * dt;
    }
  }

  /** Acceleration for this substep, on top of gravity and muscles. */
  addForce(p: number, ax: number, ay: number, az: number) {
    const part = this.parts[p];
    if (part === undefined) return;
    part.acc.x += ax;
    part.acc.y += ay;
    part.acc.z += az;
  }

  // ---- simulation ----

  step(dt: number) {
    // muscles -> accelerations
    for (let i = 0; i < this.muscleCount; i++) {
      const m = this.muscles[i];
      if (m === undefined) continue;
      const part = this.parts[m.p];
      if (part === undefined) continue;
      const vx = (part.pos.x - part.prev.x) / dt;
      const vy = (part.pos.y - part.prev.y) / dt;
      const vz = (part.pos.z - part.prev.z) / dt;
      part.acc.x += m.kp * (m.t.x - part.pos.x) - m.kd * vx;
      part.acc.y += m.kp * (m.t.y - part.pos.y) - m.kd * vy;
      part.acc.z += m.kp * (m.t.z - part.pos.z) - m.kd * vz;
    }

    // gravity + upright spring
    for (const part of this.parts) part.acc.y -= GRAVITY;
    if (this.balance > 0.01 && !this.fallen) {
      const pelvis = this.parts[P.PELVIS];
      const chest = this.parts[P.CHEST];
      if (pelvis && chest) {
        const leanSin = Math.sin(this.lean);
        const cosY = Math.cos(this.yaw);
        const sinY = Math.sin(this.yaw);
        // upright target: above the pelvis, tilted by lean in the facing plane
        const tx = pelvis.pos.x + leanSin * sinY * 0.44;
        const ty = pelvis.pos.y + Math.cos(this.lean) * 0.44;
        const tz = pelvis.pos.z + leanSin * cosY * 0.44;
        // damping is RELATIVE to the pelvis: the spring fights lean, not a
        // ballistic jump — absolute damping would eat every impulse mid-flight
        const cvx = (chest.pos.x - chest.prev.x) / dt;
        const cvy = (chest.pos.y - chest.prev.y) / dt;
        const cvz = (chest.pos.z - chest.prev.z) / dt;
        const pvx = (pelvis.pos.x - pelvis.prev.x) / dt;
        const pvy = (pelvis.pos.y - pelvis.prev.y) / dt;
        const pvz = (pelvis.pos.z - pelvis.prev.z) / dt;
        const kp = 260 * this.balance;
        const kd = 14 * this.balance;
        const ax = kp * (tx - chest.pos.x) - kd * (cvx - pvx);
        const ay = kp * (ty - chest.pos.y) - kd * (cvy - pvy);
        const az = kp * (tz - chest.pos.z) - kd * (cvz - pvz);
        chest.acc.x += ax;
        chest.acc.y += ay;
        chest.acc.z += az;
        // reaction on the pelvis so the pair does not fly away
        pelvis.acc.x -= ax * 0.55;
        pelvis.acc.y -= ay * 0.25;
        pelvis.acc.z -= az * 0.55;
        // head stays over the chest, loosely
        const head = this.parts[P.HEAD];
        if (head) {
          const hx = chest.pos.x + leanSin * sinY * 0.2;
          const hy = chest.pos.y + 0.2;
          const hz = chest.pos.z + leanSin * cosY * 0.2;
          // head spring damps head-relative-to-chest, same reasoning
          head.acc.x += 90 * (hx - head.pos.x) - 8 * ((head.pos.x - head.prev.x) / dt - cvx);
          head.acc.y += 90 * (hy - head.pos.y) - 8 * ((head.pos.y - head.prev.y) / dt - cvy);
          head.acc.z += 90 * (hz - head.pos.z) - 8 * ((head.pos.z - head.prev.z) / dt - cvz);
        }
        void cosY;
        void sinY;
      }
    }

    // verlet integrate
    const damp = 0.996;
    for (const part of this.parts) {
      const vx = (part.pos.x - part.prev.x) * damp;
      const vy = (part.pos.y - part.prev.y) * damp;
      const vz = (part.pos.z - part.prev.z) * damp;
      part.prev.copy(part.pos);
      part.pos.x += vx + part.acc.x * dt * dt;
      part.pos.y += vy + part.acc.y * dt * dt;
      part.pos.z += vz + part.acc.z * dt * dt;
      part.acc.set(0, 0, 0);
    }

    // constraints
    const ITER = 7;
    for (let it = 0; it < ITER; it++) {
      for (const b of this.bones) this.solveBone(b);
      for (const r of this.ranges) this.solveRange(r);
      this.solveGround();
    }
  }

  private solveBone(b: Bone) {
    const pa = this.parts[b.a];
    const pb = this.parts[b.b];
    if (pa === undefined || pb === undefined) return;
    this._tmpA.subVectors(pb.pos, pa.pos);
    const dist = this._tmpA.length();
    if (dist < 1e-6) return;
    const diff = ((dist - b.rest) / dist) * b.stiff;
    const wSum = pa.invMass + pb.invMass;
    if (wSum <= 0) return;
    const wa = pa.invMass / wSum;
    const wb = pb.invMass / wSum;
    pa.pos.addScaledVector(this._tmpA, diff * wa);
    pb.pos.addScaledVector(this._tmpA, -diff * wb);
  }

  private solveRange(r: Range) {
    const pa = this.parts[r.a];
    const pb = this.parts[r.b];
    if (pa === undefined || pb === undefined) return;
    this._tmpA.subVectors(pb.pos, pa.pos);
    const dist = this._tmpA.length();
    if (dist < 1e-6) return;
    let target = -1;
    if (dist < r.min) target = r.min;
    else if (dist > r.max) target = r.max;
    if (target < 0) return;
    const diff = ((dist - target) / dist) * r.stiff;
    const wSum = pa.invMass + pb.invMass;
    if (wSum <= 0) return;
    const wa = pa.invMass / wSum;
    const wb = pb.invMass / wSum;
    pa.pos.addScaledVector(this._tmpA, diff * wa);
    pb.pos.addScaledVector(this._tmpA, -diff * wb);
  }

  private solveGround() {
    for (const part of this.parts) {
      const floor = part.radius;
      if (part.pos.y < floor) {
        part.pos.y = floor;
        // friction: kill horizontal velocity on contact, harder when planted
        const fr = this.planted && !this.fallen ? 0.55 : 0.85;
        const vx = part.pos.x - part.prev.x;
        const vz = part.pos.z - part.prev.z;
        part.prev.x = part.pos.x - vx * (1 - fr);
        part.prev.z = part.pos.z - vz * (1 - fr);
        // a little bounce absorption
        const vy = part.pos.y - part.prev.y;
        if (vy < 0) part.prev.y = part.pos.y + vy * 0.1;
      }
    }
  }

  /** True when the body is effectively on the floor. */
  isDown(): boolean {
    const chest = this.parts[P.CHEST];
    const head = this.parts[P.HEAD];
    const pelvis = this.parts[P.PELVIS];
    if (chest === undefined || head === undefined || pelvis === undefined) return false;
    return chest.pos.y < 0.42 || head.pos.y < 0.34 || pelvis.pos.y < 0.34;
  }

  speed(): number {
    let s = 0;
    for (const part of this.parts) {
      const dx = part.pos.x - part.prev.x;
      const dy = part.pos.y - part.prev.y;
      const dz = part.pos.z - part.prev.z;
      s += dx * dx + dy * dy + dz * dz;
    }
    return Math.sqrt(s / this.parts.length) * 120;
  }

  // ---- rendering ----

  private mat(color: number, rough = 0.8): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05 });
  }

  private buildMeshes() {
    const g = this.group;
    const suit = this.mat(this.kit.suit);
    const suitDark = this.mat(this.kit.suitDark);
    const trim = this.mat(this.kit.trim, 0.5);
    const skin = this.mat(this.kit.skin, 0.65);
    const hair = this.mat(this.kit.hair, 0.9);
    const shoe = this.mat(this.kit.shoe, 0.6);

    const addLimb = (a: number, b: number, r: number, m: THREE.Material): THREE.Mesh => {
      const geo = new THREE.CapsuleGeometry(r, 1, 3, 10);
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      g.add(mesh);
      this.limbMeshes.push({ mesh, a, b, r });
      return mesh;
    };

    // gold side-stripes: children of the limb meshes so they ride along
    const stripeMat = this.mat(this.kit.trim, 0.5);
    const addStripe = (limb: THREE.Mesh, r: number) => {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1, 0.034), stripeMat);
      s.position.set(r * 0.96, 0, 0);
      limb.add(s);
    };

    // torso (tracksuit) + pelvis block + neck
    addLimb(P.CHEST, P.PELVIS, 0.135, suit);
    addLimb(P.HEAD, P.CHEST, 0.05, skin);
    // arms: sleeve to elbow, forearm suit, hand skin
    addStripe(addLimb(P.SHOULDER_L, P.ELBOW_L, 0.048, suit), 0.048);
    addStripe(addLimb(P.SHOULDER_R, P.ELBOW_R, 0.048, suit), 0.048);
    addLimb(P.ELBOW_L, P.WRIST_L, 0.042, suitDark);
    addLimb(P.ELBOW_R, P.WRIST_R, 0.042, suitDark);
    // legs
    addStripe(addLimb(P.PELVIS, P.KNEE_L, 0.062, suitDark), 0.062);
    addStripe(addLimb(P.PELVIS, P.KNEE_R, 0.062, suitDark), 0.062);
    addStripe(addLimb(P.KNEE_L, P.ANKLE_L, 0.05, suitDark), 0.05);
    addStripe(addLimb(P.KNEE_R, P.ANKLE_R, 0.05, suitDark), 0.05);

    // gold trim ring at the waist
    const waist = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 8, 20), trim);
    waist.rotation.x = Math.PI / 2;
    g.add(waist);
    this.limbMeshes.push({ mesh: waist, a: P.PELVIS, b: P.PELVIS, r: 0 });

    // head + hair + cap (the green-and-gold Australia cap from the photos)
    this.headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 14), skin);
    this.headMesh.castShadow = true;
    g.add(this.headMesh);
    this.hairMesh = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hair);
    g.add(this.hairMesh);
    this.hairMass = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), hair);
    this.hairMass.scale.set(0.95, 1.15, 0.6);
    g.add(this.hairMass);
    this.capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), suit);
    g.add(this.capCrown);
    this.capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.016, 0.11), trim);
    g.add(this.capBrim);

    // hands
    const handGeo = new THREE.SphereGeometry(0.045, 10, 8);
    const handL = new THREE.Mesh(handGeo, skin);
    const handR = new THREE.Mesh(handGeo, skin);
    g.add(handL, handR);
    this.limbMeshes.push({ mesh: handL, a: P.WRIST_L, b: P.WRIST_L, r: 0 });
    this.limbMeshes.push({ mesh: handR, a: P.WRIST_R, b: P.WRIST_R, r: 0 });

    // shoes: point along facing
    const shoeGeo = new THREE.BoxGeometry(0.09, 0.06, 0.2);
    this.shoeL = new THREE.Mesh(shoeGeo, shoe);
    this.shoeR = new THREE.Mesh(shoeGeo, shoe);
    this.shoeL.castShadow = true;
    this.shoeR.castShadow = true;
    g.add(this.shoeL, this.shoeR);

    // eyes give the head a readable facing
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.4 });
    const eyeGeo = new THREE.SphereGeometry(0.017, 8, 6);
    this.eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    this.eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    g.add(this.eyeL, this.eyeR);

    // yellow wristband on the left forearm, sleeve bands and hip patches
    const bandGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.055, 10);
    const forearmL = this.limbMeshes.find((l) => l.a === P.ELBOW_L && l.b === P.WRIST_L);
    if (forearmL !== undefined) {
      const band = new THREE.Mesh(bandGeo, trim);
      band.position.set(0, 0.7, 0);
      forearmL.mesh.add(band);
    }
    const cuffGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10);
    for (const up of [
      this.limbMeshes.find((l) => l.a === P.SHOULDER_L && l.b === P.ELBOW_L),
      this.limbMeshes.find((l) => l.a === P.SHOULDER_R && l.b === P.ELBOW_R),
    ]) {
      if (up === undefined) continue;
      const cuff = new THREE.Mesh(cuffGeo, trim);
      cuff.position.set(0, 0.45, 0);
      up.mesh.add(cuff);
    }
    const patchGeo = new THREE.BoxGeometry(0.018, 0.1, 0.08);
    for (const thigh of [
      this.limbMeshes.find((l) => l.a === P.PELVIS && l.b === P.KNEE_L),
      this.limbMeshes.find((l) => l.a === P.PELVIS && l.b === P.KNEE_R),
    ]) {
      if (thigh === undefined) continue;
      const patch = new THREE.Mesh(patchGeo, trim);
      patch.position.set(0.06, 0.2, 0);
      thigh.mesh.add(patch);
    }
  }

  private eyeL!: THREE.Mesh;
  private eyeR!: THREE.Mesh;
  private hairMass!: THREE.Mesh;
  private capCrown!: THREE.Mesh;
  private capBrim!: THREE.Mesh;

  syncMeshes() {
    const dir = this._tmpB;
    for (const lm of this.limbMeshes) {
      const pa = this.parts[lm.a];
      const pb = this.parts[lm.b];
      if (pa === undefined || pb === undefined) continue;
      if (lm.r === 0) {
        // point-mesh (waist ring, hands): sit it on the particle
        lm.mesh.position.copy(pa.pos);
        if (lm.mesh.geometry instanceof THREE.TorusGeometry) {
          const chest = this.parts[P.CHEST];
          if (chest) lm.mesh.position.lerpVectors(pa.pos, chest.pos, 0.25);
        }
        continue;
      }
      dir.subVectors(pb.pos, pa.pos);
      const len = dir.length();
      if (len < 1e-6) continue;
      lm.mesh.position.copy(pa.pos).addScaledVector(dir, 0.5);
      dir.divideScalar(len);
      this._tmpQ.setFromUnitVectors(this._up, dir);
      lm.mesh.quaternion.copy(this._tmpQ);
      lm.mesh.scale.set(1, Math.max(len, 0.01), 1);
    }
    const head = this.parts[P.HEAD];
    const chest = this.parts[P.CHEST];
    if (head && chest) {
      this.headMesh.position.copy(head.pos);
      // hair cap sits on the back-top of the head, oriented along chest->head
      dir.subVectors(head.pos, chest.pos).normalize();
      this.hairMesh.position.copy(head.pos).addScaledVector(dir, 0.015);
      this._tmpQ.setFromUnitVectors(this._up, dir);
      this.hairMesh.quaternion.copy(this._tmpQ);
      // facing basis for eyes, cap and hair
      const fy = this.yaw;
      const fx = Math.sin(fy);
      const fz = Math.cos(fy);
      const rx = Math.cos(fy);
      const rz = -Math.sin(fy);
      this.capCrown.position.set(head.pos.x, head.pos.y + 0.025, head.pos.z);
      this.capBrim.position.set(head.pos.x + fx * 0.13, head.pos.y + 0.06, head.pos.z + fz * 0.13);
      this.capBrim.rotation.set(-0.38, fy, 0);
      this.hairMass.position.set(head.pos.x - fx * 0.09, head.pos.y - 0.04, head.pos.z - fz * 0.09);
      this.eyeL.position.set(head.pos.x + fx * 0.088 + rx * 0.038, head.pos.y - 0.035, head.pos.z + fz * 0.088 + rz * 0.038);
      this.eyeR.position.set(head.pos.x + fx * 0.088 - rx * 0.038, head.pos.y - 0.035, head.pos.z + fz * 0.088 - rz * 0.038);
    }
    // shoes at the ankles, toe along facing
    const fy = this.yaw;
    const shoeQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, fy, 0));
    const al = this.parts[P.ANKLE_L];
    const ar = this.parts[P.ANKLE_R];
    if (al) {
      this.shoeL.position.set(al.pos.x, Math.max(al.pos.y - 0.02, 0.03), al.pos.z);
      this.shoeL.position.x += Math.sin(fy) * 0.04;
      this.shoeL.position.z += Math.cos(fy) * 0.04;
      this.shoeL.quaternion.copy(shoeQ);
    }
    if (ar) {
      this.shoeR.position.set(ar.pos.x, Math.max(ar.pos.y - 0.02, 0.03), ar.pos.z);
      this.shoeR.position.x += Math.sin(fy) * 0.04;
      this.shoeR.position.z += Math.cos(fy) * 0.04;
      this.shoeR.quaternion.copy(shoeQ);
    }
  }

  /** Teleport the whole body back to a standing pose at (x, z). */
  resetStanding(x: number, z: number, yaw: number) {
    this.yaw = yaw;
    this.fallen = false;
    this.balance = 1;
    this.planted = true;
    const pose = Ragdoll.standingPose();
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      const off = pose[i];
      if (part === undefined || off === undefined) continue;
      // rotate offset by yaw around Y: (x,z) -> (x cos + z sin, -x sin + z cos)
      const wx = x + off.x * cosY + off.z * sinY;
      const wz = z - off.x * sinY + off.z * cosY;
      part.pos.set(wx, 0.78 + off.y, wz);
      part.prev.copy(part.pos);
      part.acc.set(0, 0, 0);
    }
    this.syncMeshes();
  }
}