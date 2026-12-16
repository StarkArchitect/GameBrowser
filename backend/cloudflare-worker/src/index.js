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
    if (!["/api/drive", "/api/leaderboard"].includes(url.pathname)) return json({ error: "not_found" }, 404);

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
      });
    }
    await this.ready;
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
    if (!["passo", "blackpine", "riviera"].includes(world)) return null;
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
    return json({
      ok: true, mode, world, sector,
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
    const params = this.boardParams(new URL(request.url), body);
    const playerId = String(body?.playerId || "");
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const score = body?.score;
    const time = body?.time;
    if (!params || !/^[a-f0-9-]{36}$/.test(playerId) ||
        !/^[A-Za-z0-9][A-Za-z0-9 _.-]{1,15}$/.test(name) ||
        !Number.isInteger(score) || score < 0 || score > 1000000 ||
        typeof time !== "number" || !Number.isFinite(time) || time < 10 || time > 7200) {
      return json({ error: "record" }, 400);
    }
    if (params.mode === "rush" && (score < 1 || time < 60)) return json({ error: "record" }, 400);
    if (params.mode !== "rush" && score !== 0) return json({ error: "record" }, 400);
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
}
