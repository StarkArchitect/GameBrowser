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
- Adds a small bottom-corner build label (`v1.17.0`) so installed builds can be identified during future updates.
- Keeps vehicle tuning and career credits shared between worlds, while storing sector sprint bests and medals separately for each world.
- Adds a custom road-race creator with 3-, 5- or 6-car grids, Club/Pro AI difficulty and selectable weather conditions.
- Sector sprints use a dedicated mode and do not overwrite the full-route time-trial ghost or personal best.
- Restricts tuning purchases during races and time trials, and prevents upgrades while a career mission is active.
- Adds Rush Hour Survival: a full-route 24 km challenge with 22% denser two-way traffic, clean-overtake scoring, close-pass bonuses, combo multipliers, collision/recovery penalties, finish-time bonuses, medals, and per-world local records. Medal upgrades award career credits and XP.
- Adds four tyre compounds (Road, Sport, Track and Wet) with per-wheel tread wear, temperature and pressure affecting grip. Compounds are saved per car. Adds a parked-only Pit Service option in free drive to refuel, renew tyres, restore pressure, cool brakes and repair accumulated damage.
- Adds fuel consumption linked to engine RPM, throttle and load, a live fuel/range gauge, fuel-weight effects on vehicle dynamics and brakes, low-fuel warnings, engine cut-off when the tank is empty, fuel that persists across route restarts, and refuelling during pit service.

Adds EvoFox One S / Xbox-style gamepad support on iPhone with pairing guidance, live stick/trigger/button diagnostics, adjustable steering deadzone, automatic hiding of touch controls while connected, and a vibration test when the browser exposes the Gamepad vibration API.

Adds per-car Road, Sport and Track chassis setups that change suspension response, steering ratio and brake bias, plus a latest-physics snapshot of lateral G, front/rear slip, brake-disc temperature, tyre pressure and ABS/TCS. Sport preserves the previous handling calibration; setup changes are locked during active events.

Adds STRADA Rivals global leaderboards for full-route time trials, all six sector sprints, and Rush Hour Survival, separated by route world. Each player has an anonymous driver ID and a 2–16 character callsign that must be explicitly saved and globally reserved; names are unique case-insensitively. Driver Passport adds one-time device-link codes that expire after 15 minutes, reject the source or already-linked device, and support up to five linked devices per profile. Owners can view linked devices and revoke another device without revoking the current device.
- Shows the top 25 drivers and each device's own global rank, with a manual refresh and no account sign-in.
- Displays a compact Rush score/time/combo pill only while the challenge is active; it disappears during menus and normal free driving.
- Restores the Private Drive host flow on first launch; players can create an invitation without a pre-issued host pass, or switch to joining with a code.
- Adds a standalone Cloudflare Worker multiplayer API using one SQLite-backed Durable Object per room, preserving the original 12-character room code, 4-digit admission PIN, encrypted WebRTC signalling, and fallback state relay.
- Adds a separate SQLite-backed global leaderboard Durable Object and `/api/leaderboard` endpoint; Private Drive room traffic remains on `/api/drive`.
- Keeps the multiplayer service separate from GitHub Pages; the hosted Worker endpoint is injected at game build time through the `STRADA_API_URL` repository variable.
- Applies per-IP invitation creation throttling, room-key authentication, short invite expiry, and room cleanup.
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

## Private Drive backend setup

GitHub Pages cannot run the original `/api/drive` endpoint. The multiplayer service is included separately in `backend/cloudflare-worker` and must be deployed once to a free Cloudflare Workers account before invitations can be created.

1. Create a Cloudflare API token using the **Edit Cloudflare Workers** template, scope it to your account, and copy the account ID from the Cloudflare dashboard. Cloudflare's docs recommend this template for GitHub Actions. Creating a brand-new Worker may require the Workers product **Admin** role; if deployment reports a permission error, grant that role for the account. Do not paste either secret into chat.
2. In GitHub, open **Settings → Secrets and variables → Actions → Secrets** and add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Open **Actions → Deploy STRADA Private Drive Backend → Run workflow**. The logs show the deployed `workers.dev` URL.
4. In **Settings → Secrets and variables → Actions → Variables**, add `STRADA_API_URL` with the full endpoint, for example `https://strada-private-drive.<your-account-subdomain>.workers.dev/api/drive`.
5. Run **Build and deploy STRADA Mobile Edition** again so the endpoint is included in the game build.

The APIs use Cloudflare Workers Free and SQLite-backed Durable Objects; Cloudflare currently documents a free allowance of 100,000 Worker requests/day and 100 Durable Object classes, with a 5 GB free storage quota. Usage limits apply, and this is not an unlimited hosting promise. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/).

Leaderboard profiles use device-local random IDs and a random 256-bit profile key; the server stores only its hash. Callsigns are reserved globally and case-insensitively, so a second driver cannot claim the same name. Existing duplicate legacy callsigns are disambiguated during the one-time migration. Each linked device stores its own random 256-bit key. A one-time link code expires after 15 minutes, can be used once, and adds another device without removing the existing device. Each profile can have up to five linked devices. Keep at least one linked device available; there is no email-based account recovery yet. The server checks input formats and plausible score/time bounds, but because gameplay results originate on the client these are community rankings, not cheat-proof esports verification. The leaderboard endpoint stores one best result per driver, mode, world and sprint sector. Subsequent backend file updates automatically trigger the Worker deployment workflow.\n\nA room invitation is valid for 20 minutes before admission. Once started, the room is retained for up to four hours. The room code and per-player 256-bit session keys are used to authenticate both seats; the 4-digit PIN is only the host's admission check.


## STRADA v1.17.0 — Race Engineer

Adds saved per-car race engineering with five final-drive ratios, five brake-bias trims, five steering-response levels and four quick setups (Factory, Sprint, Mountain and High speed). Changes affect the existing vehicle simulation, are adjustable with the EvoFox controller, and are locked while moving or during races, time trials, career challenges, Rush Hour and Private Drive. Factory is the unchanged baseline.
