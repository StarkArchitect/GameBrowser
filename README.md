# STRADA — Passo Sera (Mobile Edition)

This repository builds a mobile-tuned edition of [STRADA — Passo Sera](https://github.com/Leonxlnx/Strada), using its original game code and assets as the source of truth.

## What this repository changes

- Keeps the original 24 km road, three cars, cockpit views, driving simulation, traffic, weather, damage, races and time trials.
- Improves touch target sizes and safe-area spacing on iPhone landscape.
- Uses km/h for new player profiles.
- Shows a dismissible landscape-orientation hint on touch devices.
- Requests the Screen Wake Lock API while playing when the browser supports it.
- Adds a mobile-only STRADA+ dashboard with live speed, gear, RPM, trip distance, route sector and FPS telemetry.
- Adds a drift-scoring challenge with combo multipliers and on-device personal-best records.
- Adds a configurable 80–180 km/h speed alert and quick actions for camera, cruise, repair, photo mode and restarting a drive.
- Keeps the added dashboard DOM-only and updates it at a low refresh rate so it does not add 3D scene workload.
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
