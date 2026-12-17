// The venue: a night-time breaking court with floodlights, a crowd ring, a DJ booth
// and nine judge desks. Straight-faced broadcast look; the humour stays in the sim.
import * as THREE from 'three';

export interface BeatInfo {
  phase: number; // 0..1 within a beat
  beat: number; // absolute beat index (float)
  bar: number; // 0..3 within a bar
}

interface CrowdMember {
  angle: number;
  radius: number;
  phase: number;
  height: number;
}

export class Arena {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  private crowdBody!: THREE.InstancedMesh;
  private crowdHead!: THREE.InstancedMesh;
  private crowd: CrowdMember[] = [];
  private judgeSliders: THREE.Mesh[] = [];
  private judgeLean: number[] = new Array(9).fill(0);
  private djPanel!: THREE.MeshStandardMaterial;
  private spotA!: THREE.SpotLight;
  private spotB!: THREE.SpotLight;
  private cheerT = 0;
  private cheerPower = 0;
  private _m = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _v = new THREE.Vector3();
  private _s = new THREE.Vector3();
  private t = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;

    this.scene.background = new THREE.Color(0x070a12);
    this.scene.fog = new THREE.Fog(0x070a12, 16, 36);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

    this.buildCourt();
    this.buildLights();
    this.buildCrowd();
    this.buildJudges();
    this.buildDJ();
    this.resize();
  }

  private buildCourt() {
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(17, 48),
      new THREE.MeshStandardMaterial({ color: 0x0c0e13, roughness: 0.98 }),
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = -0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    const court = new THREE.Mesh(
      new THREE.CircleGeometry(5.2, 64),
      new THREE.MeshStandardMaterial({ color: 0x161a21, roughness: 0.92 }),
    );
    court.rotation.x = -Math.PI / 2;
    court.receiveShadow = true;
    this.scene.add(court);

    // painted rings
    const ring = (rIn: number, rOut: number, color: number, opacity: number) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(rIn, rOut, 72),
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.8,
          transparent: true,
          opacity,
          emissive: color,
          emissiveIntensity: 0.12,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.004;
      this.scene.add(m);
    };
    ring(4.9, 5.05, 0xd9b44a, 0.85);
    ring(3.4, 3.48, 0xe8e4da, 0.5);
    ring(1.5, 1.56, 0xd9b44a, 0.6);
    const centre = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 32),
      new THREE.MeshStandardMaterial({ color: 0x1d232c, roughness: 0.9 }),
    );
    centre.rotation.x = -Math.PI / 2;
    centre.position.y = 0.004;
    this.scene.add(centre);
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x2a3550, 0x0d0f14, 0.7));

    const towers: [number, number][] = [
      [-6.8, 6.2],
      [6.8, 6.2],
      [-6.8, -6.2],
      [6.8, -6.2],
    ];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.7, metalness: 0.4 });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x333333,
      emissive: 0xfff2d0,
      emissiveIntensity: 2.2,
    });
    for (const [x, z] of towers) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 6.4, 8), poleMat);
      pole.position.set(x, 3.2, z);
      this.scene.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.35), headMat);
      head.position.set(x, 6.4, z);
      head.lookAt(0, 0, 0);
      this.scene.add(head);
    }

    // two real shadow-casting spots from the camera-side towers
    const mk = (x: number, z: number, intensity: number) => {
      const s = new THREE.SpotLight(0xfff3dc, intensity, 34, 0.62, 0.55, 1.7);
      s.position.set(x, 6.4, z);
      s.target.position.set(0, 0.8, 0);
      s.castShadow = true;
      s.shadow.mapSize.set(2048, 2048);
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.camera.near = 2;
      s.shadow.camera.far = 20;
      this.scene.add(s, s.target);
      return s;
    };
    this.spotA = mk(-6.8, 6.2, 300);
    this.spotB = mk(6.8, 6.2, 220);

    const rim = new THREE.DirectionalLight(0x8fa3cc, 0.65);
    rim.position.set(0, 5, -8);
    this.scene.add(rim);
  }

  private buildCrowd() {
    const N = 150;
    const bodyGeo = new THREE.CapsuleGeometry(0.16, 0.34, 2, 8);
    const headGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    this.crowdBody = new THREE.InstancedMesh(bodyGeo, bodyMat, N);
    this.crowdHead = new THREE.InstancedMesh(headGeo, headMat, N);
    this.crowdBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crowdHead.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const palette = [0x5a6270, 0x705a5a, 0x5a7062, 0x6a5a70, 0x706a5a, 0x4a5568, 0x776655, 0x556677];
    const skin = [0xe8b88a, 0xc68e5e, 0x8d5a3b, 0xf0c8a0, 0x6b4226];
    for (let i = 0; i < N; i++) {
      const ringI = i < 80 ? 0 : 1;
      const angle = (i / (ringI === 0 ? 80 : 70)) * Math.PI * 2 + (ringI === 1 ? 0.2 : 0);
      const radius = (ringI === 0 ? 6.4 : 7.6) + Math.sin(i * 12.9898) * 0.35;
      const m: CrowdMember = {
        angle,
        radius,
        phase: (i * 0.618) % 1,
        height: 0.92 + ((i * 47) % 10) * 0.02,
      };
      this.crowd.push(m);
      const c = new THREE.Color(palette[i % palette.length]);
      this.crowdBody.setColorAt(i, c);
      this.crowdHead.setColorAt(i, new THREE.Color(skin[i % skin.length]));
    }
    if (this.crowdBody.instanceColor) this.crowdBody.instanceColor.needsUpdate = true;
    if (this.crowdHead.instanceColor) this.crowdHead.instanceColor.needsUpdate = true;
    this.scene.add(this.crowdBody, this.crowdHead);
  }

  private buildJudges() {
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.85 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.7 });
    const suitMat = new THREE.MeshStandardMaterial({ color: 0x30363f, roughness: 0.9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd8a878, roughness: 0.7 });
    const sliderMat = new THREE.MeshStandardMaterial({
      color: 0xd9b44a,
      emissive: 0xd9b44a,
      emissiveIntensity: 0.5,
    });
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.95;
      const z = -5.6;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.75, 0.45), deskMat);
      desk.position.set(x, 0.375, z);
      desk.castShadow = true;
      this.scene.add(desk);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.55), topMat);
      top.position.set(x, 0.78, z + 0.03);
      this.scene.add(top);
      // seated judge
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.3, 2, 8), suitMat);
      torso.position.set(x, 0.95, z - 0.28);
      this.scene.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), skinMat);
      head.position.set(x, 1.28, z - 0.28);
      this.scene.add(head);
      // the slider itself: a gold bar that tilts with the judge's lean
      const slider = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.06), sliderMat.clone());
      slider.position.set(x, 0.83, z + 0.12);
      this.scene.add(slider);
      this.judgeSliders.push(slider);
    }
    // a low barrier between court and judges
    const barrier = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.5, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x141821, roughness: 0.9 }),
    );
    barrier.position.set(0, 0.25, -4.9);
    this.scene.add(barrier);
  }

  private buildDJ() {
    const g = new THREE.Group();
    const booth = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.0, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x191e27, roughness: 0.8 }),
    );
    booth.position.y = 0.5;
    booth.castShadow = true;
    g.add(booth);
    this.djPanel = new THREE.MeshStandardMaterial({
      color: 0x101318,
      emissive: 0x3fa34d,
      emissiveIntensity: 0.6,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.04), this.djPanel);
    panel.position.set(0, 0.62, 0.42);
    g.add(panel);
    const spkMat = new THREE.MeshStandardMaterial({ color: 0x0e1116, roughness: 0.95 });
    for (const sx of [-1.15, 1.15]) {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 0.5), spkMat);
      spk.position.set(sx, 0.75, 0);
      spk.castShadow = true;
      g.add(spk);
    }
    g.position.set(-5.4, 0, -3.4);
    g.rotation.y = 0.7;
    this.scene.add(g);
  }

  setJudgeLean(i: number, v: number) {
    if (i >= 0 && i < 9) this.judgeLean[i] = Math.max(-1, Math.min(1, v));
  }

  cheer(power: number) {
    this.cheerPower = Math.max(this.cheerPower, power);
    this.cheerT = 1.6;
  }

  resize() {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, beat: BeatInfo) {
    this.t += dt;
    const t = this.t;

    // camera: broadcast drift, pulled back for portrait
    const portrait = this.camera.aspect < 0.85;
    const dist = portrait ? 10.6 : 8.3;
    const height = portrait ? 4.7 : 3.5;
    const drift = Math.sin(t * 0.07) * 0.14;
    const a = drift + (portrait ? 0 : 0.06);
    this.camera.position.set(Math.sin(a) * dist, height + Math.sin(t * 0.11) * 0.08, Math.cos(a) * dist);
    this.camera.lookAt(0, 1.0, 0);

    // crowd bob: idle sway, bigger on the beat, jumps during cheers
    if (this.cheerT > 0) this.cheerT -= dt;
    const cheering = this.cheerT > 0 ? this.cheerPower : 0;
    const pulse = Math.max(0, 1 - beat.phase * 2.2); // spike at the start of each beat
    for (let i = 0; i < this.crowd.length; i++) {
      const m = this.crowd[i];
      if (m === undefined) continue;
      const bob =
        Math.sin((beat.beat + m.phase) * Math.PI) * 0.03 +
        pulse * 0.05 * (0.5 + m.phase * 0.5) +
        cheering * Math.abs(Math.sin((t + m.phase) * 6)) * 0.22;
      const x = Math.sin(m.angle) * m.radius;
      const z = Math.cos(m.angle) * m.radius;
      const y = m.height * 0.5 + bob;
      this._q.setFromEuler(new THREE.Euler(0, m.angle + Math.PI, 0));
      this._v.set(x, y, z);
      this._s.set(1, 1, 1);
      this._m.compose(this._v, this._q, this._s);
      this.crowdBody.setMatrixAt(i, this._m);
      this._v.set(x, y + 0.34, z);
      this._m.compose(this._v, this._q, this._s);
      this.crowdHead.setMatrixAt(i, this._m);
    }
    this.crowdBody.instanceMatrix.needsUpdate = true;
    this.crowdHead.instanceMatrix.needsUpdate = true;

    // judge sliders tilt with their lean
    for (let i = 0; i < this.judgeSliders.length; i++) {
      const s = this.judgeSliders[i];
      const target = this.judgeLean[i];
      if (s === undefined || target === undefined) continue;
      s.rotation.z += (target * 0.45 - s.rotation.z) * Math.min(1, dt * 3);
      const mat = s.material as THREE.MeshStandardMaterial;
      const heat = Math.abs(target);
      mat.emissive.setHex(target > 0.15 ? 0x4da3ff : target < -0.15 ? 0xd9b44a : 0x888888);
      mat.emissiveIntensity = 0.3 + heat * 0.8;
    }

    // DJ + spots pulse on the beat
    this.djPanel.emissiveIntensity = 0.4 + pulse * 1.4 + cheering * 0.6;
    this.spotA.intensity = 300 + pulse * 24;
    this.spotB.intensity = 220 + pulse * 18;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}