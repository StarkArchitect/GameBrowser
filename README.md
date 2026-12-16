# STRADA — Passo Sera (Mobile Edition)

This repository builds a mobile-tuned edition of [STRADA — Passo Sera](https://github.com/Leonxlnx/Strada), using its original game code and assets as the source of truth.

## What this repository changes

- Keeps the original 24 km road, three cars, cockpit views, driving simulation, traffic, weather, damage, races and time trials.
- Improves touch target sizes and safe-area spacing on iPhone landscape.
- Uses km/h for new player profiles.
- Shows a dismissible landscape-orientation hint on touch devices.
- Requests the Screen Wake Lock API while playing when the browser supports it.
- Adds six playable career missions across the six route sectors, including traffic overtakes, a heavy-rain stage, a mountain-speed target and a 6-car podium race.
- Saves career progress, earned credits, driver XP and mission unlocks locally on the device.
- Adds four three-stage performance upgrades per car: engine power, tyre grip, weight reduction and gearbox/top-speed tuning. These modifiers affect the player's actual driving physics; AI opponents remain stock.
- Adds six standalone 4 km sector sprints across the full route, each with bronze/silver/gold medal thresholds, local personal-best times and first-clear credit/XP rewards.
- Adds selectable route worlds: the original Passo Sera, Black Pine Rally and Riviera Run. Each uses a different deterministic road layout, elevation profile, terrain noise and forest/village distribution while retaining the original driving physics and scenery pipeline.
- Adds a small bottom-corner build label (`v1.7.0`) so installed builds can be identified during future updates.
- Keeps vehicle tuning and career credits shared between worlds, while storing sector sprint bests and medals separately for each world.
- Adds a custom road-race creator with 3-, 5- or 6-car grids, Club/Pro AI difficulty and selectable weather conditions.
- Sector sprints use a dedicated mode and do not overwrite the full-route time-trial ghost or personal best.
- Restricts tuning purchases during races and time trials, and prevents upgrades while a career mission is active.
- Adds Rush Hour Survival: a full-route 24 km challenge with 22% denser two-way traffic, clean-overtake scoring, close-pass bonuses, combo multipliers, collision/recovery penalties, finish-time bonuses, medals, and per-world local records. Medal upgrades award career credits and XP.
- Displays a compact Rush score/time/combo pill only while the challenge is active; it disappears during menus and normal free driving.
- Builds the game as a static site for GitHub Pages.

The upstream game already has touch controls; this edition tunes them rather than replacing the original driving system.

## Build

GitHub Actions clones the upstream public repository at build time, applies the mobile patch in `scripts/patch-mobile.mjs`, runs `npm ci` and `npm run build`, then deploys `dist/` to GitHub Pages.

The original upstream MIT license and the included Three.js license remain part of the built source. See the upstream repository for its complete source, asset credits and license details.

## Source

- Upstream: https://github.com/Leonxlnx/Strada
- Upstream game: https://strada-passo-sera.lexn8.chatgpt.site/


## First-time publishing

If the first Actions run stops at **Configure GitHub Pages** with “Get Pages site failed”, open [GameBrowser → Settings → Pages](https://github.com/StarkArchitect/GameBrowser/settings/pages), set **Build and deployment → Source** to **GitHub Actions**, then save. After that, open [Actions](https://github.com/StarkArchitect/GameBrowser/actions), select **Build and deploy STRADA Mobile Edition**, and choose **Run workflow**. The next run builds and publishes the game.
