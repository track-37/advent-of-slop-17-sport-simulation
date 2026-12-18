// The venue, rebuilt from reference photos of the actual battle: grey court with
// lavender Paris 2024 floor graphics, a long violet judges' desk at the back with
// white-shirted judges, purple tiered backdrop. She performs alone, in front of them.
import * as THREE from 'three';

export interface BeatInfo {
  phase: number; // 0..1 within a beat
  beat: number; // absolute beat index (float)
  bar: number; // 0..3 within a bar
}

export class Arena {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  private judgeSliders: THREE.Mesh[] = [];
  private judgeLean: number[] = new Array(9).fill(0);
  private djPanel!: THREE.MeshStandardMaterial;
  private spotA!: THREE.SpotLight;
  private spotB!: THREE.SpotLight;
  private cheerT = 0;
  private cheerPower = 0;
  private t = 0;
  freeCam = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene.background = new THREE.Color(0x17142a);
    this.scene.fog = new THREE.Fog(0x17142a, 18, 42);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

    this.buildCourt();
    this.buildBackdrop();
    this.buildLights();
    this.buildJudges();
    this.buildDJ();
    this.resize();
  }

  private buildCourt() {
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(18, 48),
      new THREE.MeshStandardMaterial({ color: 0x241f3a, roughness: 0.98 }),
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = -0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // grey battle court
    const court = new THREE.Mesh(
      new THREE.CircleGeometry(5.8, 64),
      new THREE.MeshStandardMaterial({ color: 0x8d939c, roughness: 0.9 }),
    );
    court.rotation.x = -Math.PI / 2;
    court.receiveShadow = true;
    this.scene.add(court);

    // lavender floor graphics: arc fans like the Paris 2024 court paint
    const lav = 0xb9b6da;
    const arc = (rIn: number, rOut: number, start: number, len: number) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(rIn, rOut, 48, 1, start, len),
        new THREE.MeshStandardMaterial({ color: lav, roughness: 0.85 }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.004;
      this.scene.add(m);
    };
    arc(4.6, 4.85, 0.4, 1.5);
    arc(4.0, 4.15, 2.4, 1.2);
    arc(3.3, 3.42, 4.2, 1.4);
    arc(2.6, 2.68, 0.9, 1.1);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(5.55, 5.7, 72),
      new THREE.MeshStandardMaterial({ color: lav, roughness: 0.85 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.004;
    this.scene.add(ring);

    // "PARIS 2024" painted on the court, drawn on a canvas texture
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 128;
    const g2 = cv.getContext('2d');
    if (g2) {
      g2.fillStyle = '#b9b6da';
      g2.font = '700 84px system-ui, sans-serif';
      g2.textAlign = 'center';
      g2.textBaseline = 'middle';
      g2.fillText('P A R I S   2 0 2 4', 512, 64);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    const word = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 0.7),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85 }),
    );
    word.rotation.x = -Math.PI / 2;
    word.position.set(0, 0.006, -3.4);
    this.scene.add(word);
  }

  private buildBackdrop() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x4a3f7a, roughness: 0.95 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 6, 0.4), wallMat);
    wall.position.set(0, 3, -8.2);
    this.scene.add(wall);
    // purple tiers in front of the wall, like the venue steps
    const tierMat = new THREE.MeshStandardMaterial({ color: 0x5b4f96, roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(14 - i * 1.5, 0.5, 1.1), tierMat);
      tier.position.set(0, 0.25 + i * 0.5, -7.4 + i * 0.0);
      tier.position.z = -7.2 - i * 0.0;
      this.scene.add(tier);
    }
    // side wraps so the void does not show
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x372f5c, roughness: 0.95 });
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 16), sideMat);
      side.position.set(sx * 9.5, 2.5, -1);
      this.scene.add(side);
    }
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x9a94c8, 0x241f3a, 0.85));

    const towers: [number, number][] = [
      [-7.2, 5.6],
      [7.2, 5.6],
      [-7.2, -6.6],
      [7.2, -6.6],
    ];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2440, roughness: 0.7, metalness: 0.4 });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x333333,
      emissive: 0xfff2d0,
      emissiveIntensity: 2.0,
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

    const mk = (x: number, z: number, intensity: number) => {
      const s = new THREE.SpotLight(0xfff3dc, intensity, 36, 0.6, 0.55, 1.7);
      s.position.set(x, 6.4, z);
      s.target.position.set(0, 0.8, 0);
      s.castShadow = true;
      s.shadow.mapSize.set(2048, 2048);
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.camera.near = 2;
      s.shadow.camera.far = 22;
      this.scene.add(s, s.target);
      return s;
    };
    this.spotA = mk(-7.2, 5.6, 260);
    this.spotB = mk(7.2, 5.6, 190);
  }

  private buildJudges() {
    // one long violet desk at the back of the court
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x5b4f96, roughness: 0.85 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0x6a5da8, roughness: 0.7 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xb9b6da, roughness: 0.8 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.8, 0.6), deskMat);
    desk.position.set(0, 0.4, -5.4);
    desk.castShadow = true;
    this.scene.add(desk);
    const top = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.06, 0.75), topMat);
    top.position.set(0, 0.83, -5.4);
    this.scene.add(top);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.12, 0.02), stripeMat);
    stripe.position.set(0, 0.62, -5.09);
    this.scene.add(stripe);

    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.85 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd8a878, roughness: 0.7 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f2, roughness: 0.8 });
    const tabletMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.5 });
    const sliderMat = new THREE.MeshStandardMaterial({
      color: 0xf2c230,
      emissive: 0xf2c230,
      emissiveIntensity: 0.5,
    });
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 1.05;
      const z = -5.75;
      // seated judge in team white, facing the court
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.32, 2, 8), shirtMat);
      torso.position.set(x, 0.98, z);
      this.scene.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), skinMat);
      head.position.set(x, 1.3, z);
      this.scene.add(head);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.11, 0.07, 10), capMat);
      cap.position.set(x, 1.38, z);
      this.scene.add(cap);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 0.09), capMat);
      brim.position.set(x, 1.35, z + 0.1);
      this.scene.add(brim);
      // tablet propped on the desk
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.02), tabletMat);
      tablet.position.set(x, 0.95, -5.32);
      tablet.rotation.x = -0.5;
      this.scene.add(tablet);
      // the slider: a gold bar that tilts with the judge's lean
      const slider = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.06), sliderMat.clone());
      slider.position.set(x, 0.88, -5.12);
      this.scene.add(slider);
      this.judgeSliders.push(slider);
    }
  }

  private buildDJ() {
    const g = new THREE.Group();
    const booth = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.95, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x2a2440, roughness: 0.8 }),
    );
    booth.position.y = 0.475;
    booth.castShadow = true;
    g.add(booth);
    this.djPanel = new THREE.MeshStandardMaterial({
      color: 0x101318,
      emissive: 0xb9b6da,
      emissiveIntensity: 0.6,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.45, 0.04), this.djPanel);
    panel.position.set(0, 0.6, 0.37);
    g.add(panel);
    const spkMat = new THREE.MeshStandardMaterial({ color: 0x191527, roughness: 0.95 });
    for (const sx of [-1.0, 1.0]) {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.45), spkMat);
      spk.position.set(sx, 0.7, 0);
      spk.castShadow = true;
      g.add(spk);
    }
    g.position.set(-6.2, 0, -2.6);
    g.rotation.y = 1.0;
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

    // camera: front-on broadcast view, she faces it with the panel behind her
    if (!this.freeCam) {
      const portrait = this.camera.aspect < 0.85;
      const dist = portrait ? 11.8 : 8.9;
      const height = portrait ? 4.5 : 3.4;
      const drift = Math.sin(t * 0.07) * 0.06;
      this.camera.position.set(Math.sin(drift) * dist, height + Math.sin(t * 0.11) * 0.05, Math.cos(drift) * dist);
      this.camera.lookAt(0, 1.05, -0.6);
    }

    if (this.cheerT > 0) this.cheerT -= dt;

    // judge sliders tilt with their lean
    for (let i = 0; i < this.judgeSliders.length; i++) {
      const s = this.judgeSliders[i];
      const target = this.judgeLean[i];
      if (s === undefined || target === undefined) continue;
      s.rotation.z += (target * 0.45 - s.rotation.z) * Math.min(1, dt * 3);
      const mat = s.material as THREE.MeshStandardMaterial;
      const heat = Math.abs(target);
      mat.emissive.setHex(target > 0.15 ? 0x6ab4ff : target < -0.15 ? 0xf2c230 : 0x888888);
      mat.emissiveIntensity = 0.3 + heat * 0.8;
    }

    // DJ + spots pulse on the beat
    const pulse = Math.max(0, 1 - beat.phase * 2.2);
    const cheering = this.cheerT > 0 ? this.cheerPower : 0;
    this.djPanel.emissiveIntensity = 0.4 + pulse * 1.2 + cheering * 0.6;
    this.spotA.intensity = 260 + pulse * 20 + cheering * 40;
    this.spotB.intensity = 190 + pulse * 14 + cheering * 30;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}