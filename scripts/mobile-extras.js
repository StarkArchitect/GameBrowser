// Lightweight mobile-only STRADA+ dashboard and driving challenges.
export function mountMobileExtras(app) {
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (!touch) return null;

  const root = document.createElement('div');
  root.id = 'strada-mobile-plus';
  root.innerHTML =
    '<button id="strada-plus-toggle" type="button" aria-expanded="false">STRADA <b>+</b></button>' +
    '<section id="strada-plus-panel" hidden aria-label="STRADA Plus dashboard">' +
      '<header class="splus-head"><div><small>PASSO SERA</small><strong>DRIVE +</strong></div><button id="splus-close" type="button" aria-label="Close dashboard">×</button></header>' +
      '<div class="splus-speed"><div><span>LIVE SPEED</span><strong id="splus-speed">0</strong><small>KM/H</small></div><div class="splus-gear"><span>GEAR</span><strong id="splus-gear">1</strong></div></div>' +
      '<div class="splus-rpm"><div><span>ENGINE RPM</span><b id="splus-rpm-text">0</b></div><i><span id="splus-rpm-bar"></span></i></div>' +
      '<div class="splus-grid">' +
        '<div><small>TRIP</small><b id="splus-trip">0.00 km</b></div>' +
        '<div><small>ROUTE</small><b id="splus-route">1 / 6</b></div>' +
        '<div><small>TOP SPEED</small><b id="splus-top">0 km/h</b></div>' +
        '<div><small>FPS</small><b id="splus-fps">—</b></div>' +
      '</div>' +
      '<div class="splus-drift"><div><span>DRIFT SCORE</span><strong id="splus-score">0</strong></div><div><span>ANGLE / COMBO</span><b id="splus-drift-meta">0° · x1</b></div><small id="splus-drift-status">DRIFT CHALLENGE READY</small></div>' +
      '<div class="splus-limit"><label for="splus-limit">SPEED ALERT</label><select id="splus-limit"><option value="0">Off</option><option value="80">80 km/h</option><option value="100">100 km/h</option><option value="120">120 km/h</option><option value="150">150 km/h</option><option value="180">180 km/h</option></select><b id="splus-warning">● CLEAR</b></div>' +
      '<div class="splus-actions">' +
        '<button type="button" data-splus-action="camera">CAMERA</button>' +
        '<button type="button" data-splus-action="pilot">CRUISE</button>' +
        '<button type="button" data-splus-action="recover">REPAIR</button>' +
        '<button type="button" data-splus-action="photo">PHOTO</button>' +
        '<button type="button" data-splus-action="restart">RESTART</button>' +
      '</div>' +
      '<footer id="splus-footer">Personal bests save on this device.</footer>' +
    '</section>';
  document.body.append(root);

  const $ = id => root.querySelector('#' + id);
  const panel = $('strada-plus-panel');
  const toggle = $('strada-plus-toggle');
  const storageKey = 'strada-plus-records-v1';
  const readRecords = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || '{}');
      return {
        topSpeed: Number.isFinite(raw.topSpeed) ? raw.topSpeed : 0,
        drift: Number.isFinite(raw.drift) ? raw.drift : 0,
        limit: [0, 80, 100, 120, 150, 180].includes(raw.limit) ? raw.limit : 120
      };
    } catch {
      return { topSpeed: 0, drift: 0, limit: 120 };
    }
  };
  const records = readRecords();
  let open = false;
  let lastUpdate = 0;
  let lastDistance = app.state.d || 0;
  let lastSimTime = app.state.time || 0;
  let tripMeters = 0;
  let driftScore = 0;
  let driftChain = 0;
  let sessionPeak = 0;
  let bestDirty = false;
  let lastSave = 0;

  $('splus-limit').value = String(records.limit);
  $('splus-limit').addEventListener('change', event => {
    records.limit = Number(event.target.value) || 0;
    saveRecords();
  });
  toggle.addEventListener('click', () => {
    open = !open;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  $('splus-close').addEventListener('click', () => {
    open = false;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  });
  root.querySelectorAll('[data-splus-action]').forEach(button => {
    button.addEventListener('click', () => {
      const action = button.dataset.splusAction;
      if (action === 'restart') app.restart(0, 'drive');
      else app.action(action);
      if (action === 'photo') {
        open = false;
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  });

  function saveRecords() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records));
    } catch {}
  }
  const put = (id, value) => {
    const node = $(id);
    if (node && node.textContent !== String(value)) node.textContent = String(value);
  };
  const fmtTime = seconds => {
    const n = Math.max(0, Math.floor(seconds));
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  };

  function update(now) {
    if (now - lastUpdate < 150) return;
    const dt = Math.min(.35, Math.max(0, (now - (lastUpdate || now)) / 1000));
    lastUpdate = now;

    // Hide the add-on while the original game's menus are in front.
    root.hidden = !!app.menu.page;
    if (root.hidden) {
      panel.hidden = true;
      open = false;
      toggle.setAttribute('aria-expanded', 'false');
      lastDistance = app.state.d || lastDistance;
      lastSimTime = app.state.time || lastSimTime;
      return;
    }

    const s = app.state;
    const speed = Math.max(0, Number(s.kmh) || 0);
    const rpm = Math.max(0, Number(s.rpm) || 0);
    const maxRpm = Math.max(1, Number(s.maxRPM) || 1);
    const gear = s.gear < 0 ? 'R' : (s.manual && !s.autopilot ? 'M' + s.gear : String(s.gear));
    const distance = Math.max(0, Number(s.d) || 0);
    const simTime = Math.max(0, Number(s.time) || 0);

    if (simTime + .1 < lastSimTime) {
      tripMeters = 0;
      driftScore = 0;
      driftChain = 0;
      sessionPeak = 0;
    }
    const gained = distance - lastDistance;
    if (gained > 0) tripMeters += Math.min(gained, 120);
    lastDistance = distance;
    lastSimTime = simTime;

    sessionPeak = Math.max(sessionPeak, speed);
    if (speed > records.topSpeed + .2) {
      records.topSpeed = speed;
      bestDirty = true;
    }

    const lateral = Math.abs(Number(s.lat) || 0);
    const forward = Math.max(1, Math.abs(Number(s.vel) || 0));
    const angle = Math.atan2(lateral, forward) * 180 / Math.PI;
    const drifting = !!s.started && !s.wrecked && speed >= 35 && angle >= 5 && angle <= 34;
    if (drifting) {
      driftChain += dt;
      const multiplier = Math.min(6, 1 + Math.floor(driftChain / 2));
      driftScore += Math.max(0, (angle - 4) * Math.min(2.2, speed / 85) * dt * 5 * multiplier);
      if (driftScore > records.drift) {
        records.drift = driftScore;
        bestDirty = true;
      }
      put('splus-drift-status', 'DRIFTING  ·  x' + multiplier);
    } else {
      driftChain = Math.max(0, driftChain - dt * 2.5);
      put('splus-drift-status', driftChain > .2 ? 'COMBO HOLD' : 'FIND THE SLIDE');
    }

    put('splus-speed', Math.round(speed));
    put('splus-gear', gear);
    put('splus-rpm-text', Math.round(rpm).toLocaleString());
    $('splus-rpm-bar').style.width = Math.min(100, rpm / maxRpm * 100).toFixed(1) + '%';
    put('splus-trip', (tripMeters / 1000).toFixed(2) + ' km');
    put('splus-route', Math.min(6, Math.max(1, (Number(s.sector) || 0) + 1)) + ' / 6');
    put('splus-top', Math.round(Math.max(records.topSpeed, sessionPeak)) + ' km/h');
    put('splus-fps', app.fps > 0 ? Math.round(app.fps) : '—');
    put('splus-score', Math.floor(driftScore).toLocaleString());
    put('splus-drift-meta', Math.round(angle) + '° · x' + Math.min(6, 1 + Math.floor(driftChain / 2)));
    const limit = records.limit;
    const warning = $('splus-warning');
    if (limit && speed >= limit) {
      warning.textContent = '▲ OVER LIMIT';
      warning.classList.add('over');
    } else {
      warning.textContent = '● CLEAR';
      warning.classList.remove('over');
    }
    if (bestDirty && now - lastSave > 1400) {
      saveRecords();
      bestDirty = false;
      lastSave = now;
    }
    if (!panel.hidden) {
      const cruise = s.autopilot;
      const cruiseButton = root.querySelector('[data-splus-action="pilot"]');
      cruiseButton.classList.toggle('active', !!cruise);
      cruiseButton.textContent = cruise ? 'CRUISE ON' : 'CRUISE';
    }
  }

  addEventListener('pagehide', saveRecords, { once: true });
  return { update };
}
