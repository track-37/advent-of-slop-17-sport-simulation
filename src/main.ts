// Page entry: canvas, arena, the dancer, the battle state machine, the broadcast
// HUD and the all-synth audio. Fixed-substep loop; rAF wrapped so one throw cannot
// kill the page.
import * as THREE from 'three';
import { Arena } from './arena';
import { Dancer } from './dancer';
import { Ragdoll } from './ragdoll';
import { moveById } from './moves';
import { Battle } from './battle';
import { UI } from './ui';
import { AudioEngine } from './audio';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

const style = document.createElement('style');
style.textContent = `
  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: #17142a; }
  #app { position: fixed; inset: 0; }
  #stage { display: block; width: 100%; height: 100%; touch-action: none; }
  .title-card {
    position: fixed; top: 10px; left: 12px; z-index: 5; pointer-events: none;
    color: #e8e4da; font: 600 13px/1.35 system-ui, sans-serif; letter-spacing: 0.04em;
    text-transform: uppercase; text-shadow: 0 1px 3px #000;
  }
  .title-card small { display: block; font-weight: 400; text-transform: none; letter-spacing: 0;
    color: #9aa3b2; font-size: 11px; }
`;
document.head.append(style);

const canvas = document.createElement('canvas');
canvas.id = 'stage';
app.append(canvas);

const title = document.createElement('div');
title.className = 'title-card';
title.innerHTML = `Olympic Breaking — Sport Simulation<small>Round robin · Place de la Concorde · you are the Australian b-girl</small>`;
app.append(title);

// ---- world ----
const arena = new Arena(canvas);

// the iconic kit: green-and-yellow Australian Olympic team wear with the cap
// (reference photos, BBC 10 Aug 2024), worn while every rival was in streetwear
const PLAYER_KIT = {
  suit: 0x2e6b57,
  suitDark: 0x2a5f4c,
  trim: 0xf2c230,
  skin: 0xe6b489,
  hair: 0x5b3a24,
  shoe: 0xf2efe6,
};

const playerRag = new Ragdoll(arena.scene, new THREE.Vector3(0, 0, 0), 0.12, PLAYER_KIT);
const player = new Dancer(playerRag, 0, 0, 0.12);

// ---- audio + battle + hud ----
const audio = new AudioEngine();
const battle = new Battle();
const ui = new UI(app);

class BeatClock {
  readonly bpm = 100;
  private t0 = performance.now() / 1000;
  time(): number {
    return performance.now() / 1000 - this.t0;
  }
  info() {
    const b = this.time() * (this.bpm / 60);
    return { phase: b % 1, beat: b, bar: Math.floor(b / 4) % 4 };
  }
}
const clock = new BeatClock();
const beatInfo = () => audio.beatInfo(() => clock.info());

// dancer hooks -> battle + audio
let fallCount = 0;
player.onMoveStart = (move) => {
  audio.wake();
  audio.tick();
  ui.flashMove(move.id);
};
player.onFall = (move) => {
  fallCount++;
  battle.onPlayerFall(move);
  audio.impact();
  if (Math.random() < 0.65) audio.boo();
  arena.cheer(0.45);
};
player.onMoveEnd = (move, failed) => {
  if (!failed && (move.id === 1 || move.id === 5)) audio.thud();
};

// input: physical keypad 1-9 and the on-screen legend / mobile pad
const handleKey = (n: number) => {
  if (battle.phase !== 'dance') return;
  const mv = moveById(n);
  if (mv === undefined) return;
  if (!player.startMove(mv)) return;
  battle.onPlayerMove(mv, battle.isOnBeat(beatInfo().phase));
};
ui.onKey = handleKey;
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const n = Number(e.key);
  if (Number.isInteger(n) && n >= 1 && n <= 9) handleKey(n);
});

// battle phase hooks
battle.onPhase = (p) => {
  ui.setPhase(p, battle);
  title.style.display = p === 'title' || p === 'intro' ? 'block' : 'none';
  if (p === 'dance') {
    audio.wake();
    audio.startCrowd();
    audio.startMusic();
    audio.duckMusic(1);
  } else if (p === 'verdict') {
    audio.buzzer();
    audio.duckMusic(0.35);
  } else if (p === 'result') {
    audio.stopMusic();
  }
};
battle.onVerdict = (votes) => {
  const p = votes.filter((v) => v === 1).length;
  const r = votes.filter((v) => v === -1).length;
  ui.revealVotes(votes, battle.field[0]?.name ?? 'the field');
  audio.sting(p >= r);
  if (p > r) {
    audio.cheer();
    arena.cheer(0.7);
  }
};
ui.onStart = () => {
  audio.wake();
  battle.beginMatch(0);
};
ui.onBeginRound = () => battle.beginRound();
ui.onAdvance = () => battle.advance();
ui.onAfterResult = (next) => battle.afterResult(next);
ui.setPhase('title', battle);
title.style.display = 'block';

// touch: tapping the court opens the custom keypad during a round
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  if (battle.phase === 'dance') ui.openKeypad();
});

// ---- resize (canvas box drives everything; 100vh is a trap on mobile) ----
const doResize = () => arena.resize();
const ro = new ResizeObserver(doResize);
ro.observe(canvas);
window.addEventListener('resize', doResize);
window.visualViewport?.addEventListener('resize', doResize);
doResize();

// ---- main loop ----
let last = performance.now();
let physAcc = 0;
const SUB = 1 / 120;

function frame(now: number) {
  requestAnimationFrame(frame);
  try {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    const bi = beatInfo();
    battle.update(dt);
    physAcc += dt;
    let steps = 0;
    const t = clock.time();
    while (physAcc >= SUB && steps < 10) {
      player.update(SUB, t);
      playerRag.step(SUB);
      physAcc -= SUB;
      steps++;
    }
    if (steps >= 10) physAcc = 0;
    playerRag.syncMeshes();
    // live judge sliders in the scene mirror the jury model
    for (let i = 0; i < 9; i++) arena.setJudgeLean(i, battle.jury.leans[i] ?? 0);
    arena.update(dt, bi);
    arena.render();
    audio.update();
    ui.updateHud(battle, bi.phase);
  } catch (err) {
    (window as unknown as Record<string, unknown>).lastFrameError = err instanceof Error ? err.stack : String(err);
  }
}
requestAnimationFrame(frame);

// ---- debug handle for headless verification ----
(window as unknown as Record<string, unknown>).raygun = {
  version: '0.3.0',
  arena,
  player,
  battle,
  state: () => ({
    phase: battle.phase,
    pState: player.state,
    pMove: player.currentMove?.id ?? null,
    pYaw: player.yaw,
    falls: fallCount,
    pHeadY: playerRag.parts[0]?.pos.y ?? -1,
    pWristY: playerRag.parts[7]?.pos.y ?? -1,
    place: battle.place,
    clock: battle.roundClock,
    votes: battle.roundVotes,
    pelvis: playerRag.parts[2]?.pos.toArray(),
    beat: beatInfo().beat,
    lastFrameError: (window as unknown as Record<string, unknown>).lastFrameError ?? null,
  }),
  forceMove: (n: number) => handleKey(n),
  forceFall: () => player.forceFall(),
  setCam: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
    arena.freeCam = true;
    arena.camera.position.set(x, y, z);
    arena.camera.lookAt(tx, ty, tz);
  },
  skipRound: () => {
    battle.roundClock = 59.5;
  },
};