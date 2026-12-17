// Page entry: canvas, arena, two dancers, the fixed-substep loop and the beat clock.
import * as THREE from 'three';
import { Arena } from './arena';
import { Dancer } from './dancer';
import { Ragdoll } from './ragdoll';
import { MOVES, moveById } from './moves';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

// ---- page chrome ----
const style = document.createElement('style');
style.textContent = `
  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: #070a12; }
  #app { position: fixed; inset: 0; }
  #stage { display: block; width: 100%; height: 100%; touch-action: none; }
  .title-card {
    position: fixed; top: 10px; left: 12px; z-index: 5; pointer-events: none;
    color: #e8e4da; font: 600 13px/1.35 system-ui, sans-serif; letter-spacing: 0.04em;
    text-transform: uppercase; text-shadow: 0 1px 3px #000;
  }
  .title-card small { display: block; font-weight: 400; text-transform: none; letter-spacing: 0;
    color: #9aa3b2; font-size: 11px; }
  .move-legend {
    position: fixed; left: 50%; bottom: calc(8px + env(safe-area-inset-bottom)); transform: translateX(-50%);
    z-index: 5; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 96vw;
    padding: 6px 8px; background: rgba(10, 13, 20, 0.72); border: 1px solid rgba(217, 180, 74, 0.25);
    border-radius: 10px; backdrop-filter: blur(4px);
  }
  .move-legend button {
    flex: none; display: flex; align-items: center; gap: 6px; border: 0; border-radius: 6px;
    background: rgba(255,255,255,0.06); color: #e8e4da; padding: 5px 8px; cursor: pointer;
    font: 500 11px/1.2 system-ui, sans-serif;
  }
  .move-legend button b {
    display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 4px;
    background: #d9b44a; color: #14100a; font-size: 10px;
  }
  .move-legend button:active { background: rgba(217, 180, 74, 0.3); }
`;
document.head.append(style);

const canvas = document.createElement('canvas');
canvas.id = 'stage';
app.append(canvas);

const title = document.createElement('div');
title.className = 'title-card';
title.innerHTML = `Olympic Breaking — Sport Simulation<small>Round robin · Place de la Concorde · you are the Australian b-girl</small>`;
app.append(title);

const legend = document.createElement('div');
legend.className = 'move-legend';
for (const m of MOVES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = `<b>${m.id}</b> ${m.name}`;
  b.addEventListener('click', () => {
    audio.wake();
    player.startMove(m);
  });
  legend.append(b);
}
app.append(legend);

// ---- audio placeholder (real synth engine lands with the battle layer) ----
const audio = {
  ctx: null as AudioContext | null,
  wake() {
    if (this.ctx === null) {
      try {
        this.ctx = new AudioContext();
      } catch {
        this.ctx = null;
      }
    }
    void this.ctx?.resume();
  },
};

// ---- world ----
const arena = new Arena(canvas);

const PLAYER_KIT = { suit: 0x2e7d32, suitDark: 0x245c28, trim: 0xf2c14e, skin: 0xe8b88a, hair: 0x3a2a1e, shoe: 0xf5f2e8 };
const OPP_KIT = { suit: 0x3949ab, suitDark: 0x2c3a8c, trim: 0xffd54f, skin: 0xc68e5e, hair: 0x1c1c1c, shoe: 0xeeeeee };

const playerRag = new Ragdoll(arena.scene, new THREE.Vector3(-1.1, 0, 0.35), 0.4, PLAYER_KIT);
const player = new Dancer(playerRag, -1.1, 0.35, 0.4);
// the opponent faces the player across the cypher
const OPP_X = 1.25;
const OPP_Z = -0.5;
const oppYaw = Math.atan2(-1.1 - OPP_X, 0.35 - OPP_Z);
const oppRag = new Ragdoll(arena.scene, new THREE.Vector3(OPP_X, 0, OPP_Z), oppYaw, OPP_KIT);
const opp = new Dancer(oppRag, OPP_X, OPP_Z, oppYaw);

// ---- beat clock (audio engine will take over scheduling later) ----
class BeatClock {
  readonly bpm = 100;
  private t0 = performance.now() / 1000;
  time(): number {
    return performance.now() / 1000 - this.t0;
  }
  beat(): number {
    return this.time() * (this.bpm / 60);
  }
  info() {
    const b = this.beat();
    return { phase: b % 1, beat: b, bar: Math.floor(b / 4) % 4 };
  }
}
const clock = new BeatClock();

// ---- input ----
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const n = Number(e.key);
  if (Number.isInteger(n) && n >= 1 && n <= 9) {
    audio.wake();
    const mv = moveById(n);
    if (mv !== undefined) player.startMove(mv);
  }
});

// ---- resize (canvas box drives everything; 100vh is a trap on mobile) ----
const doResize = () => arena.resize();
const ro = new ResizeObserver(doResize);
ro.observe(canvas);
window.addEventListener('resize', doResize);
window.visualViewport?.addEventListener('resize', doResize);
doResize();

// ---- main loop: fixed substeps, rAF wrapped so one throw cannot kill it ----
let last = performance.now();
let physAcc = 0;
const SUB = 1 / 120;

function frame(now: number) {
  requestAnimationFrame(frame);
  try {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    physAcc += dt;
    let steps = 0;
    const t = clock.time();
    while (physAcc >= SUB && steps < 10) {
      player.update(SUB, t);
      opp.update(SUB, t);
      playerRag.step(SUB);
      oppRag.step(SUB);
      physAcc -= SUB;
      steps++;
    }
    if (steps >= 10) physAcc = 0;
    playerRag.syncMeshes();
    oppRag.syncMeshes();
    arena.update(dt, clock.info());
    arena.render();
  } catch (err) {
    (window as unknown as Record<string, unknown>).lastFrameError = err instanceof Error ? err.stack : String(err);
  }
}
requestAnimationFrame(frame);

// ---- debug handle for headless verification ----
(window as unknown as Record<string, unknown>).raygun = {
  version: '0.1.0',
  arena,
  player,
  opp,
  moves: MOVES,
  state: () => ({
    pState: player.state,
    oState: opp.state,
    pMove: player.currentMove?.id ?? null,
    pelvis: playerRag.parts[2]?.pos.toArray(),
    chestY: playerRag.parts[1]?.pos.y,
    beat: clock.beat(),
    lastFrameError: (window as unknown as Record<string, unknown>).lastFrameError ?? null,
  }),
  forceMove: (n: number) => {
    const mv = moveById(n);
    return mv !== undefined ? player.startMove(mv) : false;
  },
  forceFall: () => player.forceFall(),
};