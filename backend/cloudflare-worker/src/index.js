const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

const encoder = new TextEncoder();
const hex = (bytes) => Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, "0")).join("");
const digest = async (value) => hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const validKey = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const validRoom = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const validSeat = (value) => value === 0 || value === 1;
const validPin = (value) => typeof value === "string" && /^\d{4}$/.test(value);
const clampInt = (value, min, max, fallback) =>
  Number.isInteger(value) && value >= min && value <= max ? value : fallback;
const normalizeCallsign = (value) => typeof value === 'string'
  ? value.normalize('NFKC').trim().replace(/\s+/g, ' ')
  : '';
const validCallsign = (value) => /^[A-Za-z0-9][A-Za-z0-9 _.-]{1,15}$/.test(value);
const validCredential = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const normalizeLinkCode = (value) => typeof value === 'string' ? value.toUpperCase().replace(/[^A-F0-9]/g, '') : '';
const makeLinkCode = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('').toUpperCase();
  return hex.match(/.{1,4}/g).join('-');
};

function setupFrom(value) {
  if (!value || typeof value !== "object") return null;
  return {
    sector: clampInt(value.sector, 0, 5, 0),
    weather: clampInt(value.weather, 0, 3, 0),
    sky: clampInt(value.sky, 0, 2, 0),
    car: clampInt(value.car, 0, 2, 0),
    motion: 2,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "strada-private-drive", protocol: 1 });
    }
    if (!["/api/drive", "/api/leaderboard", "/api/public/join", "/api/public/stats", "/api/public/socket"].includes(url.pathname)) return json({ error: "not_found" }, 404);

    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "https://starkarchitect.github.io")
      .split(",").map((item) => item.trim()).filter(Boolean);
    if (origin && !allowed.includes(origin)) return json({ error: "origin" }, 403);
    const cors = origin ? {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
      "vary": "Origin",
    } : {};
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });


    if (url.pathname === "/api/public/join") {
      if (request.method !== "POST") return json({ error: "request" }, 405, cors);
      let body;
      try {
        const raw = await request.text();
        if (raw.length > 1600) return json({ error: "request" }, 413, cors);
        body = JSON.parse(raw);
      } catch {
        return json({ error: "request" }, 400, cors);
      }
      const worlds = ["passo", "blackpine", "riviera", "desert", "ocean", "highway"];
      const playerId = String(body?.playerId || "");
      const name = normalizeCallsign(body?.name);
      if (!worlds.includes(body?.world) || !/^[a-f0-9-]{36}$/.test(playerId) ||
          !validKey(body?.token) || !validCallsign(name)) return json({ error: "request" }, 400, cors);
      const directory = env.PUBLIC_DIRECTORY.get(env.PUBLIC_DIRECTORY.idFromName(body.world));
      const response = await directory.fetch("https://public-directory.internal/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId, name, token: body.token }),
      });
      return new Response(response.body, {
        status: response.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
      });
    }

    if (url.pathname === "/api/public/stats") {
      if (request.method !== "GET") return json({ error: "request" }, 405, cors);
      const world = url.searchParams.get("world") || "";
      if (!["passo", "blackpine", "riviera", "desert", "ocean", "highway"].includes(world)) return json({ error: "request" }, 400, cors);
      const directory = env.PUBLIC_DIRECTORY.get(env.PUBLIC_DIRECTORY.idFromName(world));
      const response = await directory.fetch("https://public-directory.internal/stats", { method: "GET" });
      return new Response(response.body, {
        status: response.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
      });
    }

    if (url.pathname === "/api/public/socket") {
      if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return json({ error: "websocket_required" }, 426, cors);
      }
      const shard = url.searchParams.get("room") || "";
      const playerId = url.searchParams.get("player") || "";
      if (!/^[a-f0-9-]{36}$/.test(shard) || !/^[a-f0-9-]{36}$/.test(playerId)) {
        return json({ error: "request" }, 400, cors);
      }
      const room = env.PUBLIC_WORLD.get(env.PUBLIC_WORLD.idFromName(shard));
      const internal = new Request("https://public-world.internal/socket?player=" + encodeURIComponent(playerId), request);
      return room.fetch(internal);
    }

    if (url.pathname === "/api/leaderboard") {
      if (!["GET", "POST"].includes(request.method)) return json({ error: "request" }, 405, cors);
      let internalRequest;
      if (request.method === "GET") {
        internalRequest = new Request("https://leaderboard.internal/api/leaderboard" + url.search, { method: "GET" });
      } else {
        let raw;
        try {
          raw = await request.text();
          if (raw.length > 2400) return json({ error: "request" }, 413, cors);
          JSON.parse(raw);
        } catch {
          return json({ error: "request" }, 400, cors);
        }
        internalRequest = new Request("https://leaderboard.internal/api/leaderboard", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: raw,
        });
      }
      const leaderboard = env.LEADERBOARD.get(env.LEADERBOARD.idFromName("global"));
      const response = await leaderboard.fetch(internalRequest);
      return new Response(response.body, {
        status: response.status,
        headers: { ...Object.fromEntries(response.headers), ...cors },
      });
    }

    if (request.method !== "POST") return json({ error: "request" }, 405, cors);

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 18000) return json({ error: "request" }, 413, cors);
      body = JSON.parse(raw);
    } catch {
      return json({ error: "request" }, 400, cors);
    }

    if (!body || !validRoom(body.room) || !validKey(body.key) || !validSeat(body.seat)) {
      return json({ error: "request" }, 400, cors);
    }

    if (body.op === "create") {
      const ip = request.headers.get("cf-connecting-ip") || "unknown";
      const ipHash = await digest(ip);
      const limiterId = env.CREATE_LIMITER.idFromName(ipHash);
      const limiter = env.CREATE_LIMITER.get(limiterId);
      const limitResponse = await limiter.fetch("https://limit.internal/check", { method: "POST" });
      if (!limitResponse.ok) return json({ error: "rate" }, 429, { ...cors, "retry-after": limitResponse.headers.get("retry-after") || "3600" });
    }

    const id = env.DRIVE_ROOMS.idFromName(body.room);
    const room = env.DRIVE_ROOMS.get(id);
    const response = await room.fetch("https://room.internal/drive", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.text();
    return new Response(payload, {
      status: response.status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...cors },
    });
  },
};



const PUBLIC_ROOM_CAPACITY = 20;
const PUBLIC_SHARD_HISTORY = 40;
const PUBLIC_NEARBY_METRES = 1400;
const PUBLIC_STALE_MS = 12000;
const PUBLIC_WORLD_SECTORS = 6;

function validPlayerId(value) {
  return typeof value === "string" && /^[a-f0-9-]{36}$/.test(value);
}

function publicFrame(value) {
  if (typeof value !== "string" || value.length > 1800) return null;
  let row;
  try { row = JSON.parse(value); } catch { return null; }
  if (!Array.isArray(row) || (row.length !== 26 && row.length !== 27) ||
      ![1, 2].includes(row[0]) || !Number.isSafeInteger(row[1]) ||
      !Number.isInteger(row[2]) || row[2] < 0 || row[2] > 2 ||
      !Number.isInteger(row[3]) || row[3] < 0 || row[3] > 7 ||
      !Number.isFinite(row[7]) || row[7] < 0 || row[7] > 24000 ||
      !Number.isFinite(row[8]) || Math.abs(row[8]) > 9.4 ||
      !Number.isFinite(row[9]) || Math.abs(row[9]) > 140 ||
      !Number.isFinite(row[24]) || row[24] < 0 || row[24] > 1 ||
      !Array.isArray(row[25]) || row[25].length > 5) return null;
  return { row, d: row[7], l: row[8], car: row[2], sector: Math.min(5, Math.floor(row[7] / 4000)) };
}

function publicRecords(state, now = Date.now()) {
  const byId = new Map();
  for (const socket of state.getWebSockets()) {
    let item;
    try { item = socket.deserializeAttachment(); } catch { continue; }
    if (!item?.authorized || !validPlayerId(item.playerId) || now - (item.lastSeen || 0) > PUBLIC_STALE_MS) continue;
    byId.set(item.playerId, item);
  }
  return [...byId.values()];
}

function publicSectorCounts(players) {
  const sectors = Array(PUBLIC_WORLD_SECTORS).fill(0);
  for (const player of players) sectors[Math.max(0, Math.min(5, player.sector | 0))]++;
  return sectors;
}

function publicMapRecord(player, includeFrame = false) {
  const row = {
    id: player.playerId,
    name: player.name,
    d: Math.round(player.d || 0),
    l: Math.round((player.l || 0) * 10) / 10,
    car: player.car | 0,
    sector: player.sector | 0,
  };
  if (includeFrame && typeof player.frame === "string") row.frame = player.frame;
  return row;
}

export class PublicDirectory {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.queue = Promise.resolve();
  }

  fetch(request) {
    const work = this.queue.then(() => this.handle(request));
    this.queue = work.then(() => undefined, () => undefined);
    return work;
  }

  async handle(request) {
    const url = new URL(request.url);
    if (url.pathname === "/stats" && request.method === "GET") return this.stats();
    if (url.pathname !== "/join" || request.method !== "POST") return json({ error: "request" }, 405);
    let body;
    try { body = await request.json(); } catch { return json({ error: "request" }, 400); }
    const playerId = String(body?.playerId || "");
    const name = normalizeCallsign(body?.name);
    if (!validPlayerId(playerId) || !validCallsign(name) || !validKey(body?.token)) return json({ error: "request" }, 400);

    const tokenHash = await digest(body.token);
    let rooms = await this.state.storage.get("public_rooms") || [];
    if (!Array.isArray(rooms)) rooms = [];
    const candidates = rooms.slice(-24).reverse();
    for (const shard of candidates) {
      const room = this.env.PUBLIC_WORLD.get(this.env.PUBLIC_WORLD.idFromName(shard));
      const response = await room.fetch("https://public-world.internal/reserve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ playerId, name, tokenHash }),
      });
      if (response.ok) {
        await this.state.storage.delete("public_stats_cache");
        return json({ ok: true, shard, capacity: PUBLIC_ROOM_CAPACITY });
      }
      if (response.status !== 409 && response.status !== 410) return json({ error: "unavailable" }, 503);
    }

    const shard = crypto.randomUUID();
    const room = this.env.PUBLIC_WORLD.get(this.env.PUBLIC_WORLD.idFromName(shard));
    const response = await room.fetch("https://public-world.internal/reserve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ playerId, name, tokenHash }),
    });
    if (!response.ok) return json({ error: "unavailable" }, 503);
    rooms.push(shard);
    if (rooms.length > PUBLIC_SHARD_HISTORY) rooms = rooms.slice(-PUBLIC_SHARD_HISTORY);
    await this.state.storage.put("public_rooms", rooms);
    await this.state.storage.delete("public_stats_cache");
    return json({ ok: true, shard, capacity: PUBLIC_ROOM_CAPACITY });
  }

  async stats() {
    const now = Date.now();
    const cached = await this.state.storage.get("public_stats_cache");
    if (cached?.expiresAt > now && cached.value) return json(cached.value);
    const rooms = await this.state.storage.get("public_rooms") || [];
    let online = 0;
    const sectors = Array(PUBLIC_WORLD_SECTORS).fill(0);
    const players = [];
    let activeShards = 0;
    for (const shard of rooms.slice(-PUBLIC_SHARD_HISTORY)) {
      try {
        const room = this.env.PUBLIC_WORLD.get(this.env.PUBLIC_WORLD.idFromName(shard));
        const response = await room.fetch("https://public-world.internal/stats");
        if (!response.ok) continue;
        const result = await response.json();
        online += Number(result.online) || 0;
        if ((Number(result.online) || 0) > 0) activeShards++;
        for (let i = 0; i < sectors.length; i++) sectors[i] += Number(result.sectors?.[i]) || 0;
        if (Array.isArray(result.players)) players.push(...result.players);
      } catch {}
    }
    const value = { ok: true, online, activeShards, sectors, players, maxPlayersPerLobby: PUBLIC_ROOM_CAPACITY, updatedAt: now };
    await this.state.storage.put("public_stats_cache", { value, expiresAt: now + 15000 });
    return json(value);
  }
}

export class PublicWorld {
  constructor(state) {
    this.state = state;
    this.state.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/reserve" && request.method === "POST") return this.reserve(request);
    if (url.pathname === "/stats" && request.method === "GET") {
      const players = publicRecords(this.state);
      return json({ online: players.length, sectors: publicSectorCounts(players), players: players.map(player => publicMapRecord(player, false)) });
    }
    if (url.pathname !== "/socket" || request.method !== "GET" ||
        request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "websocket_required" }, 426);
    const playerId = url.searchParams.get("player") || "";
    if (!validPlayerId(playerId)) return json({ error: "request" }, 400);
    const reservations = await this.state.storage.get("reservations") || {};
    const reservation = reservations[playerId];
    if (!reservation || reservation.expiresAt < Date.now()) return json({ error: "reservation_expired" }, 403);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ authorized: false, playerId, connectedAt: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async reserve(request) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "request" }, 400); }
    const playerId = String(body?.playerId || "");
    const name = normalizeCallsign(body?.name);
    if (!validPlayerId(playerId) || !validCallsign(name) || !validCredential(body?.tokenHash)) return json({ error: "request" }, 400);

    const now = Date.now();
    const sockets = this.state.getWebSockets();
    const members = publicRecords(this.state, now);
    let reservations = await this.state.storage.get("reservations") || {};
    for (const [id, value] of Object.entries(reservations)) {
      if (!value || value.expiresAt <= now || members.some(member => member.playerId === id)) delete reservations[id];
    }
    if (!members.some(member => member.playerId === playerId) &&
        !reservations[playerId] && members.length + Object.keys(reservations).length >= PUBLIC_ROOM_CAPACITY) {
      await this.state.storage.put("reservations", reservations);
      return json({ error: "full" }, 409);
    }
    reservations[playerId] = { tokenHash: body.tokenHash, name, expiresAt: now + 30000 };
    await this.state.storage.put("reservations", reservations);
    return json({ ok: true, online: members.length, pending: Object.keys(reservations).length, connections: sockets.length });
  }

  send(socket, message) {
    try {
      if (socket.readyState === 1) socket.send(JSON.stringify(message));
    } catch {}
  }

  broadcast(message, except = null, predicate = null) {
    const sockets = this.state.getWebSockets();
    for (const socket of sockets) {
      if (socket === except) continue;
      let attachment;
      try { attachment = socket.deserializeAttachment(); } catch { continue; }
      if (!attachment?.authorized) continue;
      if (predicate && !predicate(attachment)) continue;
      this.send(socket, message);
    }
  }

  roster(nearD = null) {
    const now = Date.now();
    return publicRecords(this.state, now).map(player =>
      publicMapRecord(player, nearD == null || Math.abs(player.d - nearD) < PUBLIC_NEARBY_METRES)
    );
  }

  async webSocketMessage(socket, message) {
    if (typeof message !== "string" || message.length > 2600) {
      try { socket.close(1009, "Message too large"); } catch {}
      return;
    }
    let body;
    try { body = JSON.parse(message); } catch { return; }
    const now = Date.now();
    let attachment;
    try { attachment = socket.deserializeAttachment() || {}; } catch { return; }

    if (!attachment.authorized) {
      if (body?.type !== "hello" || !validKey(body.token)) {
        try { socket.close(1008, "Authentication required"); } catch {}
        return;
      }
      const reservations = await this.state.storage.get("reservations") || {};
      const reservation = reservations[attachment.playerId];
      const tokenHash = await digest(body.token);
      if (!reservation || reservation.expiresAt < now || reservation.tokenHash !== tokenHash) {
        try { socket.close(1008, "Reservation expired"); } catch {}
        return;
      }
      delete reservations[attachment.playerId];
      await this.state.storage.put("reservations", reservations);
      for (const other of this.state.getWebSockets()) {
        if (other === socket) continue;
        let current;
        try { current = other.deserializeAttachment(); } catch { continue; }
        if (current?.authorized && current.playerId === attachment.playerId) {
          try { other.close(4001, "Reconnected"); } catch {}
        }
      }
      const frame = publicFrame(body.frame);
      attachment = {
        authorized: true,
        playerId: attachment.playerId,
        name: reservation.name,
        frame: frame ? body.frame : null,
        d: frame?.d ?? clampInt(body.d, 0, 24000, 0),
        l: frame?.l ?? 0,
        car: frame?.car ?? 0,
        sector: frame?.sector ?? Math.min(5, Math.floor((body.d || 0) / 4000)),
        lastSeen: now,
        raceId: null,
      };
      socket.serializeAttachment(attachment);
      this.send(socket, {
        type: "welcome", now, online: publicRecords(this.state).length,
        capacity: PUBLIC_ROOM_CAPACITY,
        players: this.roster(attachment.d),
      });
      this.broadcast({ type: "joined", now, player: publicMapRecord(attachment, false), online: publicRecords(this.state).length }, socket);
      return;
    }

    if (body?.type === "frame") {
      const frame = publicFrame(body.frame);
      if (!frame) return;
      attachment.frame = body.frame;
      attachment.d = frame.d;
      attachment.l = frame.l;
      attachment.car = frame.car;
      attachment.sector = frame.sector;
      attachment.lastSeen = now;
      socket.serializeAttachment(attachment);
      const player = publicMapRecord(attachment, true);
      this.broadcast({ type: "player", now, player }, socket,
        other => Math.abs((other.d || 0) - frame.d) < PUBLIC_NEARBY_METRES);
      if (attachment.raceId && (frame.row[20] & 4) === 4 && Number.isFinite(body.time)) {
        await this.finishRace(attachment, Math.max(0, Math.min(3600, body.time)), now);
      }
      return;
    }

    if (body?.type === "map") {
      const players = publicRecords(this.state);
      this.send(socket, {
        type: "map", now,
        online: players.length,
        sectors: publicSectorCounts(players),
        players: this.roster(attachment.d),
      });
      return;
    }

    if (body?.type === "race-queue") {
      const sector = clampInt(body.sector, 0, 5, -1);
      if (sector < 0 || attachment.raceId) return;
      const currentRace = await this.state.storage.get("active_race");
      if (currentRace && currentRace.startAt + 180000 > now) {
        this.send(socket, { type: "race-wait", reason: "A public race is already in progress.", now });
        return;
      }
      let queue = await this.state.storage.get("race_queue") || [];
      queue = queue.filter(item => now - item.queuedAt < 90000 && item.playerId !== attachment.playerId);
      queue.push({ playerId: attachment.playerId, name: attachment.name, sector, queuedAt: now });
      const activeIds = new Set(publicRecords(this.state).map(player => player.playerId));
      const matched = queue.filter(item => item.sector === sector && activeIds.has(item.playerId)).slice(0, 8);
      if (matched.length >= 2) {
        const race = {
          id: crypto.randomUUID(),
          sector,
          distance: sector * 4000,
          finishDistance: (sector + 1) * 4000,
          startAt: now + 7000,
          playerIds: matched.map(item => item.playerId),
          grid: matched.map((item, index) => ({
            playerId: item.playerId,
            lane: index % 2 === 0 ? 1.42 : -1.42,
            row: Math.floor(index / 2),
          })),
          results: [],
        };
        await this.state.storage.put("active_race", race);
        const matchedIds = new Set(race.playerIds);
        queue = queue.filter(item => !matchedIds.has(item.playerId));
        for (const peer of this.state.getWebSockets()) {
          let data;
          try { data = peer.deserializeAttachment(); } catch { continue; }
          if (!data?.authorized || !matchedIds.has(data.playerId)) continue;
          peer.serializeAttachment({ ...data, raceId: race.id });
          this.send(peer, { type: "race-start", now, race });
        }
      } else {
        this.send(socket, { type: "race-wait", now, sector, queued: matched.length, needed: 2 });
      }
      await this.state.storage.put("race_queue", queue);
      return;
    }

    if (body?.type === "race-cancel") {
      const queue = (await this.state.storage.get("race_queue") || []).filter(item => item.playerId !== attachment.playerId);
      await this.state.storage.put("race_queue", queue);
      this.send(socket, { type: "race-cancelled", now });
    }
  }

  async finishRace(attachment, time, now) {
    const race = await this.state.storage.get("active_race");
    if (!race || race.id !== attachment.raceId || !race.playerIds.includes(attachment.playerId)) return;
    if (race.results.some(result => result.playerId === attachment.playerId)) return;
    race.results.push({ playerId: attachment.playerId, name: attachment.name, time });
    await this.state.storage.put("active_race", race);
    const result = {
      type: "race-progress",
      now,
      raceId: race.id,
      sector: race.sector,
      results: [...race.results].sort((a, b) => a.time - b.time),
      total: race.playerIds.length,
    };
    this.broadcast(result);
    if (race.results.length >= race.playerIds.length) {
      const final = { ...result, type: "race-results", complete: true };
      this.broadcast(final);
      await this.state.storage.delete("active_race");
      for (const peer of this.state.getWebSockets()) {
        let data;
        try { data = peer.deserializeAttachment(); } catch { continue; }
        if (data?.raceId === race.id) peer.serializeAttachment({ ...data, raceId: null });
      }
    }
  }

  async webSocketClose(socket, code, reason, wasClean) {
    let attachment;
    try { attachment = socket.deserializeAttachment(); } catch { attachment = null; }
    if (attachment?.authorized) {
      if (attachment.raceId) await this.finishRace(attachment, 3600, Date.now());
      this.broadcast({ type: "left", now: Date.now(), playerId: attachment.playerId });
    }
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      try { socket.close(code, reason); } catch {}
    }
  }

  async webSocketError(socket) {
    try { socket.close(1011, "Connection error"); } catch {}
  }
}


export class DriveRoom {
  constructor(state) {
    this.state = state;
    this.queue = Promise.resolve();
  }

  fetch(request) {
    const work = this.queue.then(() => this.handle(request));
    this.queue = work.then(() => undefined, () => undefined);
    return work;
  }

  async handle(request) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "request" }, 400); }
    const { op, room, key, seat } = body || {};
    if (!validRoom(room) || !validKey(key) || !validSeat(seat)) return json({ error: "request" }, 400);
    const now = Date.now();
    const keyHash = await digest(key);
    let data = await this.state.storage.get("room");

    if (op === "create") {
      if (seat !== 0) return json({ error: "request" }, 400);
      if (data && !data.closed && now < data.expiresAt) return json({ error: "busy" }, 409);
      const setup = setupFrom(body.setup);
      if (!setup) return json({ error: "request" }, 400);
      data = {
        room,
        hostKey: keyHash,
        guestKey: null,
        setup,
        pin: null,
        start: 0,
        createdAt: now,
        expiresAt: now + 20 * 60 * 1000,
        lastSeen: [now, 0],
        frames: [null, null],
        frameAt: [0, 0],
        signals: [null, null],
        closed: false,
      };
      await this.state.storage.put("room", data);
      await this.state.storage.setAlarm(data.expiresAt);
      return json(this.snapshot(data, seat, now));
    }

    if (!data || data.closed || data.room !== room) return json({ error: "closed" }, 410);
    if (!data.start && now > data.expiresAt) {
      await this.state.storage.delete("room");
      return json({ error: "closed" }, 410);
    }
    if (data.start && now > data.start + 4 * 60 * 60 * 1000) {
      await this.state.storage.delete("room");
      return json({ error: "closed" }, 410);
    }

    const authenticated = seat === 0
      ? data.hostKey === keyHash
      : data.guestKey === keyHash;
    if (op !== "join" && op !== "close" && !authenticated) return json({ error: "request" }, 403);

    if (op === "join") {
      if (seat !== 1 || data.start || !validPin(body.pin)) return json({ error: "request" }, 400);
      if (data.guestKey && data.guestKey !== keyHash) return json({ error: "busy" }, 409);
      data.guestKey = keyHash;
      data.pin = body.pin;
      data.lastSeen[1] = now;
      await this.state.storage.put("room", data);
      await this.state.storage.setAlarm(data.expiresAt);
      return json(this.snapshot(data, seat, now));
    }

    if (!authenticated) return json({ error: "request" }, 403);

    if (op === "resume") {
      data.lastSeen[seat] = now;
      await this.state.storage.put("room", data);
      return json(this.snapshot(data, seat, now));
    }

    if (op === "admit") {
      if (seat !== 0 || data.start || !data.guestKey) return json({ error: "away" }, 409);
      if (!validPin(body.pin) || body.pin !== data.pin) return json({ error: "request" }, 403);
      data.start = now + 4500;
      data.expiresAt = data.start + 4 * 60 * 60 * 1000;
      data.lastSeen[0] = now;
      await this.state.storage.put("room", data);
      await this.state.storage.setAlarm(data.expiresAt);
      return json(this.snapshot(data, seat, now));
    }

    if (op === "sync") {
      data.lastSeen[seat] = now;
      if (typeof body.frame === "string" && body.frame.length <= 1800) {
        data.frames[seat] = body.frame;
        data.frameAt[seat] = now;
      }
      if (typeof body.signal === "string" && body.signal.length <= 10000) {
        data.signals[seat] = body.signal;
      }
      await this.state.storage.put("room", data);
      return json(this.snapshot(data, seat, now));
    }

    if (op === "close") {
      data.closed = true;
      await this.state.storage.put("room", data);
      await this.state.storage.setAlarm(now + 1000);
      return json({ ok: true });
    }

    return json({ error: "request" }, 400);
  }

  snapshot(data, seat, now) {
    const other = 1 - seat;
    const frameFresh = now - (data.frameAt[other] || 0) < 2400;
    return {
      now,
      start: data.start || 0,
      expires: data.expiresAt,
      seen: data.lastSeen[other] || 0,
      setup: data.setup,
      pin: data.pin || null,
      signal: data.signals[other] || null,
      frame: frameFresh ? data.frames[other] || null : null,
    };
  }

  async alarm() {
    const data = await this.state.storage.get("room");
    if (!data) return;
    const now = Date.now();
    if (data.closed || (!data.start && now >= data.expiresAt) ||
        (data.start && now >= data.start + 4 * 60 * 60 * 1000)) {
      await this.state.storage.delete("room");
      return;
    }
    await this.state.storage.setAlarm(Math.min(data.expiresAt, now + 60 * 1000));
  }
}

export class CreateLimiter {
  constructor(state) {
    this.state = state;
    this.queue = Promise.resolve();
  }

  fetch() {
    const work = this.queue.then(() => this.check());
    this.queue = work.then(() => undefined, () => undefined);
    return work;
  }

  async check() {
    const now = Date.now();
    const windowMs = 60 * 60 * 1000;
    let record = await this.state.storage.get("window");
    if (!record || now - record.startedAt >= windowMs) record = { startedAt: now, count: 0 };
    if (record.count >= 8) {
      const retry = Math.max(1, Math.ceil((record.startedAt + windowMs - now) / 1000));
      return json({ error: "rate" }, 429, { "retry-after": String(retry) });
    }
    record.count++;
    await this.state.storage.put("window", record);
    await this.state.storage.setAlarm(record.startedAt + windowMs);
    return json({ ok: true });
  }

  async alarm() {
    await this.state.storage.delete("window");
  }
}


export class OnlineLeaderboard {
  constructor(state) {
    this.state = state;
    this.ready = null;
    this.queue = Promise.resolve();
  }

  async ensureSchema() {
    if (!this.ready) {
      this.ready = Promise.resolve().then(() => {
        this.state.storage.sql.exec(`
          CREATE TABLE IF NOT EXISTS global_records (
            mode TEXT NOT NULL,
            world TEXT NOT NULL,
            sector INTEGER NOT NULL,
            player_id TEXT NOT NULL,
            name TEXT NOT NULL,
            score INTEGER NOT NULL,
            time REAL NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (mode, world, sector, player_id)
          )
        `);
        this.state.storage.sql.exec(`
          CREATE INDEX IF NOT EXISTS global_records_rank
          ON global_records (mode, world, sector, score DESC, time ASC)
        `);
        this.state.storage.sql.exec(`
          CREATE TABLE IF NOT EXISTS driver_profiles (
            player_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            name_key TEXT NOT NULL UNIQUE,
            credential_hash TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          )
        `);
        this.state.storage.sql.exec(`
          CREATE TABLE IF NOT EXISTS leaderboard_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          )
        `);
        this.state.storage.sql.exec(`
          CREATE TABLE IF NOT EXISTS profile_devices (
            player_id TEXT NOT NULL,
            credential_hash TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            last_seen INTEGER NOT NULL,
            device_id TEXT,
            PRIMARY KEY (player_id, credential_hash)
          )
        `);
        const deviceColumns = this.state.storage.sql.exec('PRAGMA table_info(profile_devices)').toArray();
        if (!deviceColumns.some(column => column.name === 'device_id')) this.state.storage.sql.exec('ALTER TABLE profile_devices ADD COLUMN device_id TEXT');
        this.state.storage.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS profile_devices_device_id ON profile_devices(device_id)');
        this.state.storage.sql.exec(`
          CREATE TABLE IF NOT EXISTS profile_link_codes (
            code_hash TEXT PRIMARY KEY,
            player_id TEXT NOT NULL,
            expires_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            source_device_id TEXT
          )
        `);
        const linkColumns = this.state.storage.sql.exec('PRAGMA table_info(profile_link_codes)').toArray();
        if (!linkColumns.some(column => column.name === 'source_device_id')) this.state.storage.sql.exec('ALTER TABLE profile_link_codes ADD COLUMN source_device_id TEXT');
        this.migrateLegacyProfiles();
        this.migrateProfileDevices();
        this.migrateStableDeviceIds();
      });
    }
    await this.ready;
  }

  migrateLegacyProfiles() {
    const migration = this.state.storage.sql.exec(
      'SELECT value FROM leaderboard_meta WHERE key = ?', 'unique_callsigns_v1'
    ).toArray()[0];
    if (migration) return;
    const players = this.state.storage.sql.exec(`
      SELECT p.player_id,
        (SELECT name FROM global_records r WHERE r.player_id = p.player_id ORDER BY updated_at DESC LIMIT 1) AS name,
        (SELECT MIN(updated_at) FROM global_records r WHERE r.player_id = p.player_id) AS first_seen
      FROM (SELECT DISTINCT player_id FROM global_records) p
      ORDER BY first_seen ASC, p.player_id ASC
    `).toArray();
    const used = new Set(this.state.storage.sql.exec('SELECT name_key FROM driver_profiles').toArray().map(row => row.name_key));
    const now = Date.now();
    for (const player of players) {
      const existing = this.state.storage.sql.exec(
        'SELECT name, name_key FROM driver_profiles WHERE player_id = ? LIMIT 1', player.player_id
      ).toArray()[0];
      if (existing) {
        used.add(existing.name_key);
        this.state.storage.sql.exec('UPDATE global_records SET name = ? WHERE player_id = ?', existing.name, player.player_id);
        continue;
      }
      const original = normalizeCallsign(player.name);
      let name = validCallsign(original) && !used.has(original.toLowerCase()) ? original : '';
      if (!name) {
        const id = String(player.player_id).replace(/-/g, '').toUpperCase();
        let attempt = 0;
        do {
          const suffix = attempt === 0 ? id.slice(0, 9) : `${id.slice(0, Math.max(1, 9 - String(attempt).length))}${attempt}`;
          name = `Driver-${suffix}`.slice(0, 16);
          attempt++;
        } while (used.has(name.toLowerCase()) && attempt < 1000);
      }
      const key = name.toLowerCase();
      used.add(key);
      this.state.storage.sql.exec(
        'INSERT OR IGNORE INTO driver_profiles (player_id, name, name_key, credential_hash, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)',
        player.player_id, name, key, now, now
      );
      this.state.storage.sql.exec('UPDATE global_records SET name = ? WHERE player_id = ?', name, player.player_id);
    }
    this.state.storage.sql.exec(
      'INSERT OR REPLACE INTO leaderboard_meta (key, value) VALUES (?, ?)',
      'unique_callsigns_v1', String(now)
    );
  }

  migrateStableDeviceIds() {
    const rows = this.state.storage.sql.exec('SELECT player_id, credential_hash FROM profile_devices WHERE device_id IS NULL').toArray();
    for (const row of rows) this.state.storage.sql.exec('UPDATE profile_devices SET device_id = ? WHERE player_id = ? AND credential_hash = ? AND device_id IS NULL', crypto.randomUUID().toLowerCase(), row.player_id, row.credential_hash);
  }

  migrateProfileDevices() {
    const migration = this.state.storage.sql.exec(
      'SELECT value FROM leaderboard_meta WHERE key = ?', 'profile_devices_v1'
    ).toArray()[0];
    if (migration) return;
    const now = Date.now();
    this.state.storage.sql.exec(
      `INSERT OR IGNORE INTO profile_devices (player_id, credential_hash, created_at, last_seen)
       SELECT player_id, credential_hash, created_at, updated_at FROM driver_profiles
       WHERE credential_hash IS NOT NULL AND credential_hash != ''`
    );
    this.state.storage.sql.exec(
      'INSERT OR REPLACE INTO leaderboard_meta (key, value) VALUES (?, ?)',
      'profile_devices_v1', String(now)
    );
  }

  fetch(request) {
    const work = this.queue.then(() => this.handle(request));
    this.queue = work.then(() => undefined, () => undefined);
    return work;
  }

  async handle(request) {
    await this.ensureSchema();
    const url = new URL(request.url);
    if (request.method === "GET") return this.readBoard(url);
    if (request.method === "POST") return this.saveRecord(request);
    return json({ error: "request" }, 405);
  }

  boardParams(url, body = null) {
    const mode = body?.mode || url.searchParams.get("mode");
    const world = body?.world || url.searchParams.get("world");
    const sectorValue = body?.sector ?? url.searchParams.get("sector");
    const sector = mode === "sprint" ? Number(sectorValue) : -1;
    if (!["rush", "trial", "sprint"].includes(mode)) return null;
    if (!["passo", "blackpine", "riviera", "highway"].includes(world)) return null;
    if (mode === "sprint" && (!Number.isInteger(sector) || sector < 0 || sector > 5)) return null;
    return { mode, world, sector };
  }

  async readBoard(url) {
    const params = this.boardParams(url);
    if (!params) return json({ error: "board" }, 400);
    const { mode, world, sector } = params;
    const playerId = url.searchParams.get("playerId") || "";
    const order = mode === "rush" ? "score DESC, time ASC, updated_at ASC" : "time ASC, score DESC, updated_at ASC";
    const rows = this.state.storage.sql.exec(
      `SELECT player_id, name, score, time, updated_at FROM global_records
       WHERE mode = ? AND world = ? AND sector = ?
       ORDER BY ${order} LIMIT 25`,
      mode, world, sector
    ).toArray();
    let mine = null;
    if (/^[a-f0-9-]{36}$/.test(playerId)) {
      const own = this.state.storage.sql.exec(
        `SELECT player_id, name, score, time, updated_at FROM global_records
         WHERE mode = ? AND world = ? AND sector = ? AND player_id = ? LIMIT 1`,
        mode, world, sector, playerId
      ).toArray()[0] || null;
      if (own) {
        const betterSql = mode === "rush"
          ? "SELECT COUNT(*) AS n FROM global_records WHERE mode = ? AND world = ? AND sector = ? AND (score > ? OR (score = ? AND time < ?))"
          : "SELECT COUNT(*) AS n FROM global_records WHERE mode = ? AND world = ? AND sector = ? AND (time < ? OR (time = ? AND score > ?))";
        const count = mode === "rush"
          ? this.state.storage.sql.exec(betterSql, mode, world, sector, own.score, own.score, own.time).toArray()[0].n
          : this.state.storage.sql.exec(betterSql, mode, world, sector, own.time, own.time, own.score).toArray()[0].n;
        mine = { ...own, rank: Number(count) + 1 };
      }
    }
    const profile = /^[a-f0-9-]{36}$/.test(playerId) ? this.state.storage.sql.exec(
      'SELECT name, credential_hash FROM driver_profiles WHERE player_id = ? LIMIT 1', playerId
    ).toArray()[0] || null : null;
    const deviceCount = profile ? Number(this.state.storage.sql.exec(
      'SELECT COUNT(*) AS n FROM profile_devices WHERE player_id = ?', playerId
    ).toArray()[0].n) : 0;
    return json({
      ok: true, mode, world, sector,
      profile: profile ? { name: profile.name, reserved: !!profile.credential_hash, deviceCount, maxDevices: 5 } : null,
      entries: rows.map((row, index) => ({
        rank: index + 1, name: row.name, score: row.score,
        time: row.time, updatedAt: row.updated_at,
      })),
      mine: mine ? {
        rank: mine.rank, name: mine.name, score: mine.score,
        time: mine.time, updatedAt: mine.updated_at,
      } : null,
      total: Number(this.state.storage.sql.exec(
        "SELECT COUNT(*) AS n FROM global_records WHERE mode = ? AND world = ? AND sector = ?",
        mode, world, sector
      ).toArray()[0].n),
    });
  }

  async saveRecord(request) {
    let body;
    try { body = await request.json(); } catch { return json({ error: "request" }, 400); }
    if (body?.action === "profile") return this.saveProfile(body);
    if (body?.action === "create_link") return this.createLink(body);
    if (body?.action === "link_device") return this.linkDevice(body);
    if (body?.action === "devices") return this.listDevices(body);
    if (body?.action === "remove_device") return this.removeDevice(body);
    const params = this.boardParams(new URL(request.url), body);
    const playerId = String(body?.playerId || "");
    const credential = body?.credential;
    const score = body?.score;
    const time = body?.time;
    if (!params || !/^[a-f0-9-]{36}$/.test(playerId) || !validCredential(credential) ||
        !Number.isInteger(score) || score < 0 || score > 1000000 ||
        typeof time !== "number" || !Number.isFinite(time) || time < 10 || time > 7200) {
      return json({ error: "record" }, 400);
    }
    if (params.mode === "rush" && (score < 1 || time < 60)) return json({ error: "record" }, 400);
    if (params.mode !== "rush" && score !== 0) return json({ error: "record" }, 400);
    const profile = this.state.storage.sql.exec(
      "SELECT name FROM driver_profiles WHERE player_id = ? LIMIT 1", playerId
    ).toArray()[0];
    const device = this.state.storage.sql.exec(
      'SELECT credential_hash FROM profile_devices WHERE player_id = ? AND credential_hash = ? LIMIT 1',
      playerId, await digest(credential)
    ).toArray()[0];
    if (!profile || !device) return json({ error: "profile" }, 403);
    this.state.storage.sql.exec(
      'UPDATE profile_devices SET last_seen = ? WHERE player_id = ? AND credential_hash = ?',
      Date.now(), playerId, device.credential_hash
    );
    const name = profile.name;
    const { mode, world, sector } = params;
    const existing = this.state.storage.sql.exec(
      "SELECT score, time FROM global_records WHERE mode = ? AND world = ? AND sector = ? AND player_id = ? LIMIT 1",
      mode, world, sector, playerId
    ).toArray()[0];
    const improved = !existing || (mode === "rush"
      ? score > existing.score || (score === existing.score && time < existing.time)
      : time < existing.time);
    if (!improved) return json({ ok: true, accepted: false, reason: "not_better" });
    const now = Date.now();
    this.state.storage.sql.exec(
      `INSERT INTO global_records (mode, world, sector, player_id, name, score, time, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(mode, world, sector, player_id) DO UPDATE SET
         name = excluded.name, score = excluded.score, time = excluded.time, updated_at = excluded.updated_at`,
      mode, world, sector, playerId, name, score, time, now
    );
    return json({ ok: true, accepted: true, mode, world, sector });
  }

  async saveProfile(body) {
    const playerId = String(body?.playerId || '');
    const credential = body?.credential;
    const deviceId = String(body?.deviceId || '').toLowerCase();
    const name = normalizeCallsign(body?.name);
    if (!/^[a-f0-9-]{36}$/.test(playerId) || !/^[a-f0-9-]{36}$/.test(deviceId) || !validCredential(credential) || !validCallsign(name)) {
      return json({ error: 'profile' }, 400);
    }
    const credentialHash = await digest(credential);
    const existing = this.state.storage.sql.exec(
      'SELECT name, name_key, credential_hash FROM driver_profiles WHERE player_id = ? LIMIT 1', playerId
    ).toArray()[0] || null;
    const knownDevice = this.state.storage.sql.exec(
      'SELECT credential_hash FROM profile_devices WHERE player_id = ? AND credential_hash = ? LIMIT 1',
      playerId, credentialHash
    ).toArray()[0];
    if (existing?.credential_hash && existing.credential_hash !== credentialHash && !knownDevice) {
      return json({ error: 'profile' }, 403);
    }
    const nameKey = name.toLowerCase();
    const owner = this.state.storage.sql.exec(
      'SELECT player_id FROM driver_profiles WHERE name_key = ? LIMIT 1', nameKey
    ).toArray()[0];
    if (owner && owner.player_id !== playerId) {
      return json({ error: 'name_taken', suggestedName: existing?.name || null }, 409);
    }
    const now = Date.now();
    try {
      if (existing) {
        this.state.storage.sql.exec(
          'UPDATE driver_profiles SET name = ?, name_key = ?, credential_hash = COALESCE(credential_hash, ?), updated_at = ? WHERE player_id = ?',
          name, nameKey, credentialHash, now, playerId
        );
      } else {
        this.state.storage.sql.exec(
          'INSERT INTO driver_profiles (player_id, name, name_key, credential_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          playerId, name, nameKey, credentialHash, now, now
        );
      }
    } catch (error) {
      if (String(error?.message || error).toLowerCase().includes('unique')) {
        return json({ error: 'name_taken', suggestedName: existing?.name || null }, 409);
      }
      throw error;
    }
    this.state.storage.sql.exec('INSERT OR IGNORE INTO profile_devices (player_id, credential_hash, created_at, last_seen, device_id) VALUES (?, ?, ?, ?, ?)', playerId, credentialHash, now, now, deviceId);
    this.state.storage.sql.exec('UPDATE profile_devices SET device_id = ?, last_seen = ? WHERE player_id = ? AND credential_hash = ?', deviceId, now, playerId, credentialHash);
    this.state.storage.sql.exec('UPDATE global_records SET name = ? WHERE player_id = ?', name, playerId);
    const deviceCount = Number(this.state.storage.sql.exec(
      'SELECT COUNT(*) AS n FROM profile_devices WHERE player_id = ?', playerId
    ).toArray()[0].n);
    return json({ ok: true, profile: { playerId, name, reserved: true, deviceCount, maxDevices: 5 } });
  }

  async createLink(body) {
    const playerId = String(body?.playerId || '');
    const credential = body?.credential;
    const deviceId = String(body?.deviceId || '').toLowerCase();
    if (!/^[a-f0-9-]{36}$/.test(playerId) || !/^[a-f0-9-]{36}$/.test(deviceId) || !validCredential(credential)) return json({ error: 'profile' }, 400);
    const credentialHash = await digest(credential);
    const profile = this.state.storage.sql.exec('SELECT name FROM driver_profiles WHERE player_id = ? LIMIT 1', playerId).toArray()[0];
    const device = this.state.storage.sql.exec('SELECT credential_hash, device_id FROM profile_devices WHERE player_id = ? AND credential_hash = ? LIMIT 1', playerId, credentialHash).toArray()[0];
    if (!profile || !device) return json({ error: 'profile' }, 403);
    this.state.storage.sql.exec('UPDATE profile_devices SET device_id = ?, last_seen = ? WHERE player_id = ? AND credential_hash = ?', deviceId, Date.now(), playerId, credentialHash);
    const now = Date.now();
    this.state.storage.sql.exec('DELETE FROM profile_link_codes WHERE expires_at <= ?', now);
    const count = Number(this.state.storage.sql.exec('SELECT COUNT(*) AS n FROM profile_devices WHERE player_id = ?', playerId).toArray()[0].n);
    if (count >= 5) return json({ error: 'device_limit', deviceCount: count, maxDevices: 5 }, 409);
    this.state.storage.sql.exec('DELETE FROM profile_link_codes WHERE player_id = ?', playerId);
    const code = makeLinkCode();
    const codeHash = await digest(normalizeLinkCode(code));
    const expiresAt = now + 15 * 60 * 1000;
    this.state.storage.sql.exec('INSERT INTO profile_link_codes (code_hash, player_id, expires_at, created_at, source_device_id) VALUES (?, ?, ?, ?, ?)', codeHash, playerId, expiresAt, now, deviceId);
    return json({ ok: true, code, expiresAt, deviceCount: count, maxDevices: 5 });
  }

  async linkDevice(body) {
    const code = normalizeLinkCode(body?.code);
    const credential = body?.credential;
    const deviceId = String(body?.deviceId || '').toLowerCase();
    const currentPlayerId = String(body?.currentPlayerId || '');
    if (!/^[A-F0-9]{32}$/.test(code) || !/^[a-f0-9-]{36}$/.test(deviceId) || !validCredential(credential)) return json({ error: 'link_code' }, 400);
    const codeHash = await digest(code);
    const now = Date.now();
    const link = this.state.storage.sql.exec('SELECT player_id, expires_at FROM profile_link_codes WHERE code_hash = ? LIMIT 1', codeHash).toArray()[0];
    if (!link) return json({ error: 'link_code' }, 404);
    if (Number(link.expires_at) <= now) {
      this.state.storage.sql.exec('DELETE FROM profile_link_codes WHERE code_hash = ?', codeHash);
      return json({ error: 'link_expired' }, 410);
    }
    const profile = this.state.storage.sql.exec('SELECT name FROM driver_profiles WHERE player_id = ? LIMIT 1', link.player_id).toArray()[0];
    if (!profile) return json({ error: 'profile' }, 404);
    if (currentPlayerId === link.player_id || deviceId === link.source_device_id) return json({ error: 'same_device' }, 409);
    const alreadyLinked = this.state.storage.sql.exec('SELECT device_id FROM profile_devices WHERE player_id = ? AND device_id = ? LIMIT 1', link.player_id, deviceId).toArray()[0];
    if (alreadyLinked) return json({ error: 'same_device' }, 409);
    const count = Number(this.state.storage.sql.exec('SELECT COUNT(*) AS n FROM profile_devices WHERE player_id = ?', link.player_id).toArray()[0].n);
    if (count >= 5) return json({ error: 'device_limit', deviceCount: count, maxDevices: 5 }, 409);
    const credentialHash = await digest(credential);
    this.state.storage.sql.exec('INSERT OR IGNORE INTO profile_devices (player_id, credential_hash, created_at, last_seen, device_id) VALUES (?, ?, ?, ?, ?)', link.player_id, credentialHash, now, now, deviceId);
    this.state.storage.sql.exec('DELETE FROM profile_link_codes WHERE code_hash = ?', codeHash);
    return json({ ok: true, profile: { playerId: link.player_id, name: profile.name, reserved: true, deviceCount: count + 1, maxDevices: 5 } });
  }

  async listDevices(body) {
    const playerId=String(body?.playerId||''), deviceId=String(body?.deviceId||'').toLowerCase(), credential=body?.credential;
    if(!/^[a-f0-9-]{36}$/.test(playerId)||!/^[a-f0-9-]{36}$/.test(deviceId)||!validCredential(credential))return json({error:'profile'},400);
    const credentialHash=await digest(credential);
    const current=this.state.storage.sql.exec('SELECT credential_hash FROM profile_devices WHERE player_id = ? AND credential_hash = ? LIMIT 1',playerId,credentialHash).toArray()[0];
    if(!current)return json({error:'profile'},403);
    const now=Date.now();
    this.state.storage.sql.exec('UPDATE profile_devices SET device_id = ?, last_seen = ? WHERE player_id = ? AND credential_hash = ?',deviceId,now,playerId,credentialHash);
    const devices=this.state.storage.sql.exec('SELECT device_id, created_at, last_seen FROM profile_devices WHERE player_id = ? ORDER BY created_at ASC',playerId).toArray().map(row=>({deviceId:row.device_id,createdAt:Number(row.created_at),lastSeen:Number(row.last_seen),isCurrent:row.device_id===deviceId,label:row.device_id===deviceId?'This device':'Device '+String(row.device_id).slice(-6).toUpperCase()}));
    return json({ok:true,devices,deviceCount:devices.length,maxDevices:5});
  }

  async removeDevice(body) {
    const playerId=String(body?.playerId||''),deviceId=String(body?.deviceId||'').toLowerCase(),targetDeviceId=String(body?.targetDeviceId||'').toLowerCase(),credential=body?.credential;
    if(!/^[a-f0-9-]{36}$/.test(playerId)||!/^[a-f0-9-]{36}$/.test(deviceId)||!/^[a-f0-9-]{36}$/.test(targetDeviceId)||!validCredential(credential))return json({error:'profile'},400);
    if(targetDeviceId===deviceId)return json({error:'current_device'},409);
    const credentialHash=await digest(credential);
    const current=this.state.storage.sql.exec('SELECT credential_hash, device_id FROM profile_devices WHERE player_id = ? AND credential_hash = ? LIMIT 1',playerId,credentialHash).toArray()[0];
    if(!current||current.device_id!==deviceId)return json({error:'profile'},403);
    const target=this.state.storage.sql.exec('SELECT device_id FROM profile_devices WHERE player_id = ? AND device_id = ? LIMIT 1',playerId,targetDeviceId).toArray()[0];
    if(!target)return json({error:'device_not_found'},404);
    this.state.storage.sql.exec('DELETE FROM profile_devices WHERE player_id = ? AND device_id = ?',playerId,targetDeviceId);
    this.state.storage.sql.exec('DELETE FROM profile_link_codes WHERE player_id = ? AND source_device_id = ?',playerId,targetDeviceId);
    const deviceCount=Number(this.state.storage.sql.exec('SELECT COUNT(*) AS n FROM profile_devices WHERE player_id = ?',playerId).toArray()[0].n);
    return json({ok:true,removed:true,deviceCount,maxDevices:5});
  }
}
