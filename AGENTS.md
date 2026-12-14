# Working on Badem with an AI agent

Badem is a browser game: low-poly İstanbul and Ankara, built from real map data, explored as Badem the cat.
This file is for anyone changing the code with an AI agent. Read it, and `docs/DESIGN.md`, before you start.
For the current visual and gameplay goals, read [the roadmap](docs/ROADMAP.md) when resuming work.
Ask before starting changes, use a new `codex/` branch from the latest approved work and commit there.
Keep `main` untouched. Never merge or push to it as part of this work.

## Stack and commands

- TypeScript, Vite, three.js, Rapier physics. No UI framework.
- `npm run dev` runs the game; `npm run build` type-checks and builds the static site.
- `npm run build:map -- <city>` rebuilds a city's data in `public/data/<city>/` from OpenStreetMap and
  Copernicus elevation data. Downloads are cached in `raw/`, which is not in the repo.
- Stop the dev server while rebuilding city data: it reads the files being rewritten.
- Every push to `main` deploys to badem.city (`.github/workflows/deploy.yml`), so `main` must always build.

## How it fits together

- `cities/<city>.ts` describes a city: its area, places, sound zones, landmark models and corrections to the
  map data. The engine is city-agnostic: a new city is a new config, not new engine code.
- `pipeline/` turns OSM and elevation data into tiles, terrain and an `index.json` per city.
- `src/world/` draws the city, `src/life/` fills it with people, traffic and animals, `src/game/` is Badem
  and her physics, `src/play/` the things to do, `src/ui/` the interface, `src/audio/` the sound.

## Principles

1. **Real places, faithfully.** Places should look like the real thing. Work from real references (street
   imagery, photos, the map data), never from imagination. Never invent signs, names or text that is not
   really there. If the map data is wrong, correct it in the city config and say why in a short comment.
2. **Follow the design system.** `docs/DESIGN.md` and `src/ui/tokens.css`: warm paper and ink, one red
   accent per screen, Tabler outline icons, Fraunces only for names and titles, calm motion. The city is the
   star; the interface steps back.
3. **Two languages.** Every piece of interface text exists in Turkish and English, in `src/ui/i18n.ts`.
   Write it short and plain: verbs on buttons, sentence case, no exclamation marks, no em dashes.
4. **Phones too.** Everything must work by touch on a mid-range phone. Respect the quality tiers in
   `src/engine/quality.ts`, keep draw calls and triangle counts down, and keep each file under 25 MB.
5. **Only assets we may use.** Models, sounds, fonts and data must be CC0 or under a licence that allows
   this use, and must be credited (`public/sounds/CREDITS.md`, the About page for map data). No
   copyrighted or trademarked material.
6. **Small and clear code.** Match the style around you. Comments explain why, briefly; no history notes,
   no commented-out code.

## Before you finish

- `npm run build` passes.
- You looked at the change in the running game, on a desktop and a phone-sized window.
- After a pipeline or city config change, the city data is rebuilt and committed with it.
