# Sport Simulation — Olympic Breaking

Day 17 of [Advent of AI Slop](https://advent-of-slop.quesma.com/day/17/): a physically
accurate simulation of a sport, and the sport chosen is the one the world remembers
most clearly — breaking at the 2024 Paris Olympics, and the Australian b-girl who
made her debut in it.

One dancer on the court: the Australian, in the green-and-gold team tracksuit and cap,
performing in front of the nine-judge panel. You choose every move on the keypad,
**1–9** (physical keys on desktop, a custom pop-up keypad on touch). Three 60-second
one 60-second performance, then the desk speaks: five reviews, mixed, funny, and
never mean. No rivals, no scorecard war — the nine judge sliders drift live with the
court, and at the buzzer the reviews land one at a time, picked against what actually
happened out there.

The moves are hers, by name: kangaroo hop, the sprinkler, spin into fall, high kick,
star jump, dramatic pose (the silhouette her legal team tried to trademark), headstand
attempt, slow graceful turn and tantrum flail. Each press is an impulse move, not a
choreography: the body snaps into the loaded pose (~0.15 s), the move fires its
impulse/force script, then releases — and the momentum keeps going, "the movement
after running just keeps going", until the body settles on its own. A move that ends
on the floor (the spin, the headstand attempt) ends there because its own momentum
overbalanced her, never because a die roll said so; the body is a custom 3D ragdoll
with PD "muscle" controllers, and when the muscles let go it is a pure ragdoll — Gang
Beasts style — until she gets up, because she always got up.

## What is here

- `index.html`, `src/main.ts`: the page and the fixed-substep loop.
- `src/ragdoll.ts`: verlet particles, bone and joint-range constraints, muscle layer.
- `src/dancer.ts`: idle, snap→act→carry move playback, ballistic flight, collapse and recovery.
- `src/moves.ts`: the nine-move repertoire as impulse moves — snap poses, impulse and
  force scripts, finish launches; judging profiles per move.
- `src/battle.ts`, `src/judges.ts`: the sixty-second event, the five official criteria,
  the live jury sliders.
- `src/reviews.ts`: the judges' buzzer reviews — mixed, funny, never mean.
- `src/arena.ts`: the venue — grey court, lavender floor graphics, violet judges' desk.
- `src/audio.ts`: all-synth 100 BPM breakbeat, crowd bed and SFX. No samples.
- `src/ui.ts`: broadcast HUD and the mobile keypad.
- `public/preview.png`: 1200×630 screenshot of the page mid spin-into-fall.

## Sources

Research for the subject and the ragdoll references; nothing is embedded from these,
the page is an original recreation:

- [Breaking at the 2024 Summer Olympics — Wikipedia](https://en.wikipedia.org/wiki/Breaking_at_the_2024_Summer_Olympics) — format, judging criteria, officials.
- [Rachael Gunn — Wikipedia](https://en.wikipedia.org/wiki/Rachael_Gunn) — the battles, the 0 votes, the trademark, the retirement.
- [Concerns and controversies at the 2024 Summer Olympics — Wikipedia](https://en.wikipedia.org/wiki/Concerns_and_controversies_at_the_2024_Summer_Olympics) — the reaction.
- [Trolling of viral Olympics breaker 'disappointing' — BBC](https://www.bbc.com/sport/olympics/articles/c2dgxp5n3rlo) — the green-and-yellow team tracksuit, "stood on her head at times".
- [Australia's first Olympic breaker 'Raygun' vows to keep being herself — The Guardian](https://www.theguardian.com/sport/article/2024/aug/10/paris-2024-olympics-breakdancing-breaking-australia-breaker-raygun-rachael-gunn-online-hate) — her quotes, the rivals' names.
- [Who is Australia's Raygun — 7NEWS](https://7news.com.au/sport/olympics/who-is-australias-raygun-and-why-is-she-dancing-at-the-paris-olympics-c-15654657) — "the sprinkler".
- [Raygun fails to fire in Breaking's Olympics debut — ESPN/AAP](https://www.espn.com/olympics/story/_/id/40798973/paris-2024-olympics-raygun-fails-fire-breakdancing-breaking-debut) — format details.
- [Dancers share their differing views on Raygun's viral performance — ABC](https://www.abc.net.au/news/2024-08-16/raygun-paris-olympics-breaking-rachael-gunn-performance-scoring/104222646) — the judging misunderstanding.
- [Gang Beasts — Wikipedia](https://en.wikipedia.org/wiki/Gang_Beasts) — floppy-ragdoll brawler reference, with *Stick Fight: The Game* and *Goat Simulator* for ragdoll feel.
- Two reference photographs of the actual battle, supplied by the user during development, used as visual reference for the kit and the venue only (not embedded: news photography).

## How it was made

- Model: Qwen4 35B A3B (Basalt NVFP4), agent: OpenCode.
- Tokens for the day-17 session at the round-7 push:
  1,113,718 in / 344,687 out / 5,317 reasoning / 78,299,499 cache-read.
- Rendering: three.js r187, one scene, ACES tone mapping, two shadow-casting spots.
- Physics: hand-rolled verlet stack at 120 Hz substeps (particles, distance and
  joint-range constraints, PD muscles per joint) — no physics engine, so the muscle
  layer can blend choreography with gravity per joint.
- Audio: WebAudio synthesis only — kick/snare/hats/bass scheduled 16ths ahead on the
  audio clock, crowd bed from a noise buffer, SFX from oscillators and filtered noise.
- `public/preview.png` is a 1200×630 headless screenshot of the live page (Playwright,
  swiftshader), taken mid spin-into-fall; re-shoot with any screenshot tool at that
  viewport.

## Building it

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/
```