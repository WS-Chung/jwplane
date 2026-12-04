/*
  비행기 한 대가 지금 비행에서 지나온 길 (Vercel 서버 함수, GET /api/trace?hex=71c567&callsign=KAL834)
  - adsb.lol 의 공개 API /1/trace/recent, /1/trace/full 을 씀 (ODbL, 열쇠 없이 접속 주소당 하루 500번)
  - 하루치 기록에는 여러 번의 비행이 섞여 있어서 마지막(지금) 비행만 잘라 돌려 줌
*/
"use strict";

const zlib = require("node:zlib");

const BASE = "https://api.adsb.lol/1/trace";
const GAP_CHECK = 15 * 60;   // 이보다 오래 신호가 끊겼으면 같은 비행인지 편명으로 확인
const GAP_MAX = 12 * 3600;   // 이보다 오래 끊겼으면 다른 비행
const GAP_DRAW = 3 * 60;     // 이보다 오래 끊긴 곳은 지도에서 점선으로
const SPACING_KM = 2;        // 점을 이 간격으로 솎음
const cache = new Map();     // hex+callsign → { at, body }

async function load(kind, hex, quota) {
  const r = await fetch(`${BASE}/${kind}/${hex}`, {
    headers: { Accept: "application/json", "User-Agent": "sky-friends-family-page" },
    signal: AbortSignal.timeout(4500),
  });
  const left = r.headers.get("x-ratelimit-remaining"); // 오늘 남은 횟수
  if (left !== null) quota.remaining = Number(left);
  if (r.status === 404) return [];
  if (r.status === 429) quota.used = true;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  let buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf); // 압축된 채로 올 때
  const data = JSON.parse(buf.toString("utf-8"));
  if (!Array.isArray(data.trace)) throw new Error("unexpected response");
  // [시각(초), 위도, 경도, 고도, 표시(2 = 새 비행 시작), 편명]
  return data.trace.map((p) => [
    data.timestamp + p[0], p[1], p[2], p[3], p[6] || 0,
    p[8] && p[8].flight ? String(p[8].flight).trim() : "",
  ]);
}

// 뒤(지금)에서부터 거슬러 올라가며 이번 비행의 첫 점을 찾음. found = 시작을 확실히 찾았는지
function currentFlight(points, callsign) {
  let i = points.length - 1;
  while (i > 0) {
    const p = points[i];
    if (p[3] === "ground" || p[4] & 2) return { start: i, found: true };
    const gap = p[0] - points[i - 1][0];
    if (gap > GAP_MAX) return { start: i, found: true };
    if (gap > GAP_CHECK) {
      let before = "";
      for (let k = i - 1; k >= 0 && k > i - 60 && !before; k--) before = points[k][5];
      if (before !== callsign) return { start: i, found: true };
    }
    i--;
  }
  return { start: 0, found: false };
}

function km(a, b) {
  const x = (b[2] - a[2]) * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot(x, b[1] - a[1]) * 111.2;
}

// 신호가 끊긴 곳에서 나누고, 점은 적당히 솎음
function toSegments(points) {
  const segments = [];
  let seg = null;
  let kept = null;
  points.forEach((p, i) => {
    const next = points[i + 1];
    const gap = i > 0 && p[0] - points[i - 1][0] > GAP_DRAW;
    if (!seg || gap) { seg = []; segments.push(seg); kept = null; }
    const last = !next || next[0] - p[0] > GAP_DRAW;
    if (!kept || last || km(kept, p) >= SPACING_KM) {
      seg.push([Math.round(p[1] * 1e4) / 1e4, Math.round(p[2] * 1e4) / 1e4]);
      kept = p;
    }
  });
  return segments;
}

const merge = (a, b) => {
  const byTime = new Map();
  a.concat(b).forEach((p) => byTime.set(Math.round(p[0]), p));
  return [...byTime.values()].sort((x, y) => x[0] - y[0]);
};

async function trace(hex, callsign) {
  // 짧은 비행은 recent 만으로 충분. 시작이 안 보일 때만 full 도 받아서 하루 사용 횟수를 아낌
  const errors = [];
  const quota = { remaining: null, used: false };
  const safe = (kind) => load(kind, hex, quota).catch((e) => { errors.push(`${kind}: ${e.message || e}`); return []; });
  let points = await safe("recent");
  let flight = points.length ? currentFlight(points, callsign) : { start: 0, found: false };
  if (!flight.found) {
    points = merge(await safe("full"), points);
    if (points.length) flight = currentFlight(points, callsign);
  }
  if (!points.length && errors.length) throw Object.assign(new Error(errors.join(", ")), { used: quota.used });
  const mine = points.slice(flight.start);
  return {
    source: "adsb.lol",
    remaining: quota.remaining, // adsb.lol 에 오늘 더 물어볼 수 있는 횟수
    end: mine.length ? mine[mine.length - 1][0] : 0,
    segments: toSegments(mine),
  };
}

function send(res, status, body, cacheControl) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cacheControl);
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  const q = new URL(req.url, "http://local").searchParams;
  const hex = String(q.get("hex") || "").toLowerCase();
  const callsign = String(q.get("callsign") || "").toUpperCase();
  const n = parseInt(hex, 16);
  // 대한민국 등록기만 (아무 비행기나 대신 조회해 주지 않도록)
  if (!/^[0-9a-f]{6}$/.test(hex) || n < 0x718000 || n > 0x71ffff || !/^[A-Z0-9]{3,8}$/.test(callsign)) {
    return send(res, 400, { error: "잘못된 요청" }, "no-store");
  }

  const ok = "public, max-age=0, s-maxage=120, stale-while-revalidate=60";
  const key = `${hex}-${callsign}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120000) return send(res, 200, hit.body, ok);
  try {
    const body = await trace(hex, callsign);
    if (cache.size > 200) cache.clear();
    cache.set(key, { at: Date.now(), body });
    return send(res, 200, body, ok);
  } catch (e) {
    const detail = String(e.message || e);
    if (e.used) return send(res, 429, { error: "오늘 지나온 길 횟수를 다 썼어요", detail }, "public, max-age=0, s-maxage=60");
    return send(res, 502, { error: "지나온 길을 가져오지 못했어요", detail }, "no-store");
  }
};
