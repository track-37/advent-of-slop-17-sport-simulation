// The broadcast layer: match card, live jury sliders, the centre cards (title,
// intro, the judges' reviews) and the custom keypad that pops up on touch
// devices. Straight-faced typography throughout — the humour is the sim.
import { MOVES } from './moves';
import type { Battle, Phase } from './battle';
import { EVENT_SECONDS } from './battle';
import type { Review } from './reviews';

const css = `
  .hud { position: fixed; inset: 0; pointer-events: none; z-index: 10; font-family: system-ui, sans-serif; }
  .hud .panel { pointer-events: auto; }
  .match-card {
    position: absolute; top: 10px; left: 12px; display: none; flex-direction: column; gap: 4px;
    background: rgba(12, 10, 24, 0.78); border: 1px solid rgba(185, 182, 218, 0.35); border-radius: 8px;
    padding: 8px 12px; color: #eceaf4; min-width: 210px;
  }
  .match-card .vs { font: 700 13px/1.2 system-ui; letter-spacing: 0.03em; }
  .match-card .vs .you { color: #ffd75e; }
  .match-card .meta { display: flex; align-items: center; gap: 10px; font: 500 11px/1 system-ui; color: #b9b6da; }
  .match-card .timer { font: 700 20px/1 ui-monospace, monospace; color: #eceaf4; min-width: 44px; }
  .beat-dot { width: 8px; height: 8px; border-radius: 50%; background: #b9b6da; transform: scale(1); }
  .jury-strip {
    position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: none; gap: 5px;
    background: rgba(12, 10, 24, 0.78); border: 1px solid rgba(185, 182, 218, 0.35); border-radius: 8px;
    padding: 6px 10px; align-items: flex-end;
  }
  .jury-strip .col { display: flex; flex-direction: column; align-items: center; gap: 3px; }
  .jury-strip .track { width: 6px; height: 30px; border-radius: 3px; background: rgba(255,255,255,0.12); position: relative; }
  .jury-strip .dot { position: absolute; left: -1px; width: 8px; height: 8px; border-radius: 50%; background: #888; }
  .jury-strip .lab { font: 600 8px/1 system-ui; color: #8f8bb0; }
  .card-wrap {
    position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 16px;
  }
  .card {
    pointer-events: auto; max-width: 560px; width: 100%; background: rgba(14, 12, 26, 0.92);
    border: 1px solid rgba(242, 194, 48, 0.4); border-radius: 12px; padding: 22px 26px; color: #eceaf4;
    box-shadow: 0 12px 40px rgba(0,0,0,0.5); text-align: center;
  }
  .card .kicker { font: 700 11px/1 system-ui; letter-spacing: 0.22em; color: #f2c230; text-transform: uppercase; }
  .card h1 { margin: 8px 0 4px; font: 800 26px/1.15 system-ui; letter-spacing: 0.01em; }
  .card h2 { margin: 6px 0 2px; font: 800 20px/1.2 system-ui; }
  .card p { margin: 8px 0; font: 400 13px/1.55 system-ui; color: #c9c5de; }
  .card .quote { font-style: italic; color: #b9b6da; }
  .card button.go {
    margin-top: 14px; border: 0; border-radius: 8px; background: #f2c230; color: #17142a; cursor: pointer;
    font: 700 14px/1 system-ui; padding: 12px 22px; letter-spacing: 0.04em;
  }
  .card button.go:active { transform: translateY(1px); }
  .revs { display: flex; flex-direction: column; gap: 9px; margin: 12px 0 4px; text-align: left; }
  .rev { margin: 0; font: 400 13px/1.5 system-ui; color: #d9d6e6; }
  .rev b { font-weight: 700; color: #8886a0; margin-right: 7px; }
  .rev.pos b { color: #ffd75e; }
  .rev.baffled b { color: #9fd0ff; }
  .rev.dry b { color: #b9b6da; }
  .stats { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 12px; }
  .stats .st { background: rgba(255,255,255,0.06); border-radius: 8px; padding: 8px 12px; min-width: 84px; }
  .stats .st b { display: block; font: 800 18px/1.1 system-ui; color: #ffd75e; }
  .stats .st span { font: 500 10px/1.2 system-ui; color: #8f8bb0; letter-spacing: 0.05em; text-transform: uppercase; }
  .moves-btn {
    position: absolute; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); display: none;
    pointer-events: auto; border: 1px solid rgba(242,194,48,0.5); border-radius: 10px; background: rgba(14,12,26,0.9);
    color: #f2c230; font: 700 13px/1 system-ui; padding: 12px 16px; cursor: pointer;
  }
  .keypad {
    position: absolute; inset: 0; display: none; align-items: flex-end; justify-content: center;
    background: rgba(8, 7, 16, 0.6); pointer-events: auto; padding: 12px;
  }
  .keypad .grid {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; max-width: 520px;
    background: rgba(14, 12, 26, 0.96); border: 1px solid rgba(242,194,48,0.4); border-radius: 12px; padding: 10px;
  }
  .keypad button {
    border: 0; border-radius: 8px; background: rgba(255,255,255,0.07); color: #eceaf4; cursor: pointer;
    padding: 10px 8px; text-align: left; display: flex; flex-direction: column; gap: 3px;
  }
  .keypad button b { font: 800 15px/1 system-ui; color: #f2c230; }
  .keypad button span { font: 600 11px/1.25 system-ui; }
  .keypad button i { font: 400 9.5px/1.3 system-ui; color: #8f8bb0; font-style: normal; }
  .keypad .close { grid-column: 1 / -1; justify-content: center; align-items: center; text-align: center; background: rgba(242,194,48,0.15); }
  @media (max-width: 760px) {
    .jury-strip { top: auto; bottom: calc(64px + env(safe-area-inset-bottom)); }
    .match-card { min-width: 0; top: 48px; }
  }
  .move-legend {
    position: absolute; display: none; flex-wrap: wrap; justify-content: center; gap: 6px; max-width: 96vw;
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

export class UI {
  private root: HTMLDivElement;
  private matchCard: HTMLDivElement;
  private juryStrip: HTMLDivElement;
  private cardWrap: HTMLDivElement;
  private movesBtn: HTMLButtonElement;
  private keypad: HTMLDivElement;
  private legend: HTMLDivElement;
  private vsEl: HTMLSpanElement;
  private timerEl: HTMLSpanElement;
  private beatEl: HTMLDivElement;
  private revsEl: HTMLDivElement | null = null;
  private coarse: boolean;

  onStart: (() => void) | null = null;
  onKey: ((n: number) => void) | null = null;
  onBegin: (() => void) | null = null;
  onRestart: (() => void) | null = null;

  constructor(app: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);

    this.root = document.createElement('div');
    this.root.className = 'hud';
    app.append(this.root);

    this.coarse = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;

    this.matchCard = document.createElement('div');
    this.matchCard.className = 'match-card panel';
    this.matchCard.innerHTML = `<div class="vs"></div>
      <div class="meta"><span class="timer"></span><span class="beat-dot"></span></div>`;
    this.root.append(this.matchCard);
    this.vsEl = this.matchCard.querySelector('.vs') as HTMLSpanElement;
    this.timerEl = this.matchCard.querySelector('.timer') as HTMLSpanElement;

    this.juryStrip = document.createElement('div');
    this.juryStrip.className = 'jury-strip panel';
    for (let i = 0; i < 9; i++) {
      const col = document.createElement('div');
      col.className = 'col';
      col.innerHTML = `<div class="track"><div class="dot"></div></div><span class="lab">J${i + 1}</span>`;
      this.juryStrip.append(col);
    }
    this.root.append(this.juryStrip);
    this.beatEl = this.matchCard.querySelector('.beat-dot') as HTMLDivElement;

    this.cardWrap = document.createElement('div');
    this.cardWrap.className = 'card-wrap';
    this.root.append(this.cardWrap);

    // move legend (desktop keypad reference)
    this.legend = document.createElement('div');
    this.legend.className = 'move-legend panel';
    this.legend.style.position = 'absolute';
    this.legend.style.left = '50%';
    this.legend.style.bottom = 'calc(8px + env(safe-area-inset-bottom))';
    this.legend.style.transform = 'translateX(-50%)';
    for (const m of MOVES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.move = String(m.id);
      b.innerHTML = `<b>${m.id}</b> ${m.name}`;
      b.addEventListener('click', () => this.onKey?.(m.id));
      this.legend.append(b);
    }
    this.root.append(this.legend);

    this.movesBtn = document.createElement('button');
    this.movesBtn.type = 'button';
    this.movesBtn.className = 'moves-btn panel';
    this.movesBtn.textContent = 'MOVES ▾';
    this.movesBtn.addEventListener('click', () => this.openKeypad());
    this.root.append(this.movesBtn);

    this.keypad = document.createElement('div');
    this.keypad.className = 'keypad';
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const m of MOVES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<b>${m.id}</b><span>${m.name}</span><i>${m.blurb}</i>`;
      b.addEventListener('click', () => {
        this.onKey?.(m.id);
        this.closeKeypad();
      });
      grid.append(b);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.innerHTML = `<span>close</span>`;
    close.addEventListener('click', () => this.closeKeypad());
    grid.append(close);
    this.keypad.append(grid);
    this.root.append(this.keypad);
  }

  openKeypad() {
    this.keypad.style.display = 'flex';
  }
  closeKeypad() {
    this.keypad.style.display = 'none';
  }

  setPhase(p: Phase, battle: Battle) {
    const inMatch = p === 'intro' || p === 'dance';
    this.matchCard.style.display = inMatch ? 'flex' : 'none';
    this.juryStrip.style.display = p === 'dance' ? 'flex' : 'none';
    this.legend.style.display = p === 'dance' ? 'flex' : 'none';
    this.movesBtn.style.display = this.coarse && p === 'dance' ? 'block' : 'none';
    if (p !== 'dance') this.closeKeypad();

    const card = document.createElement('div');
    card.className = 'card';
    this.cardWrap.replaceChildren(card);
    this.revsEl = null;

    if (p === 'title') {
      card.innerHTML = `
        <div class="kicker">Sport simulation · Breaking</div>
        <h1>Olympic debut, Place de la Concorde</h1>
        <p>One dancer on the court: the Australian b-girl, in the green-and-gold team
        tracksuit. Nine judges behind her. You choose every move on the keypad, 1–9.</p>
        <p class="quote">“I was never going to beat these girls on what they do best, the dynamic
        and the power moves, so I wanted to move differently.”</p>
        <button class="go" type="button">Take the floor</button>`;
      this.cardWrap.style.display = 'flex';
      card.querySelector('button')?.addEventListener('click', () => this.onStart?.());
    } else if (p === 'intro') {
      card.innerHTML = `
        <div class="kicker">Olympic debut · B-girls · Place de la Concorde</div>
        <h2>Sixty seconds. Nine judges. That is it.</h2>
        <p>You choose every move on the keypad, 1–9. The judges watch live and
        their sliders lean whichever way the court goes. At the buzzer they give
        their reviews: mixed, funny, and never mean.</p>
        <button class="go" type="button">Take the floor</button>`;
      this.cardWrap.style.display = 'flex';
      card.querySelector('button')?.addEventListener('click', () => this.onBegin?.());
    } else if (p === 'reviews') {
      card.innerHTML = `
        <div class="kicker">The verdict · mixed, funny, and never mean</div>
        <div class="revs"></div>
        ${statsHtml(battle)}
        <button class="go" type="button">Dance again</button>`;
      this.cardWrap.style.display = 'flex';
      this.revsEl = card.querySelector('.revs');
      card.querySelector('button')?.addEventListener('click', () => this.onRestart?.());
    } else {
      this.cardWrap.style.display = 'none';
    }
  }

  /** The five reviews land one at a time, like the desk reading them out. */
  revealReviews(reviews: Review[]) {
    if (this.revsEl === null) return;
    this.revsEl.replaceChildren();
    const els = reviews.map(() => {
      const p = document.createElement('p');
      p.className = 'rev';
      p.innerHTML = '<b>J·</b> <i>…</i>';
      this.revsEl?.append(p);
      return p;
    });
    reviews.forEach((r, i) => {
      window.setTimeout(() => {
        const el = els[i];
        if (el === undefined) return;
        el.className = `rev ${r.tone}`;
        el.innerHTML = `<b>J${r.judge}</b> “${r.text}”`;
      }, 500 + i * 750);
    });
  }

  updateHud(battle: Battle, beatPhase: number) {
    if (battle.phase !== 'dance') return;
    this.vsEl.innerHTML = `<span class="you">RAYGUN 🇦🇺</span> · PARIS 2024`;
    const left = Math.max(0, Math.ceil(EVENT_SECONDS - battle.clock));
    this.timerEl.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    this.beatEl.style.transform = `scale(${1 + Math.max(0, 1 - beatPhase * 3) * 0.9})`;
    const cols = this.juryStrip.querySelectorAll('.col .dot');
    cols.forEach((el, i) => {
      const d = el as HTMLDivElement;
      const lean = battle.jury.leans[i] ?? 0;
      d.style.top = `${15 - lean * 12}px`;
      d.style.background = lean > 0.06 ? '#ffd75e' : lean < -0.06 ? '#9a97b8' : '#555';
    });
  }

  flashMove(n: number) {
    const b = this.legend.querySelector(`button[data-move="${n}"]`);
    if (b === null) return;
    (b as HTMLElement).style.background = 'rgba(242,194,48,0.35)';
    window.setTimeout(() => {
      (b as HTMLElement).style.background = '';
    }, 220);
  }
}

function statsHtml(battle: Battle): string {
  const pct = battle.totals.attempts === 0 ? 0 : Math.round((battle.totals.onBeat / battle.totals.attempts) * 100);
  return `<div class="stats">
    <div class="st"><b>${battle.totals.moves}</b><span>moves</span></div>
    <div class="st"><b>${battle.totals.falls}</b><span>falls</span></div>
    <div class="st"><b>${pct}%</b><span>on beat</span></div>
    <div class="st"><b>9</b><span>judges</span></div>
  </div>`;
}

