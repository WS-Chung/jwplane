/*
  지금 대한민국 부근을 날고 있는 우리나라 등록 비행기의 위치 (Vercel 서버 함수, GET /api/flights)
  - 비행기 위치를 알려 주는 곳들은 웹페이지에서 바로 읽을 수 없어서 이 함수가 대신 받아 와요.
  - 먼저 adsb.fi (개인·비상업용, 출처 표시와 링크 필요), 안 되면 adsb.lol (ODbL) 에서 받아요.
  - 열쇠(API 키)는 필요 없어요.
*/
"use strict";

// 중심(위도 36, 경도 127.8)에서 250해리(약 460km) 안
const AREA = "lat/36/lon/127.8/dist/250";
// interval: 지도가 다시 물어볼 간격(초), keep: 서버가 같은 답을 다시 쓰는 시간(ms)
// adsb.fi 는 접속 주소당 1초에 1번까지, 예비인 adsb.lol 은 하루 500번까지(지나온 길과 함께 씀)라서 천천히
const MAIN = { name: "adsb.fi", home: "https://adsb.fi", url: `https://opendata.adsb.fi/api/v3/${AREA}`, interval: 3, keep: 2000, cdn: 2 };
const SPARE = { name: "adsb.lol", home: "https://adsb.lol", url: `https://api.adsb.lol/v2/${AREA}`, interval: 60, keep: 55000, cdn: 55 };
const REST_MS = 15000;  // 주 제공처가 거절하면 이만큼 쉬었다가 다시
const HOLD_MS = 30000;  // 잠깐 안 될 때는 조금 전 답으로 버팀 (예비 제공처의 하루 횟수를 아낌)
const last = new Map(); // 제공처 이름 → 마지막 답
let restUntil = 0;

// 대한민국 등록기: 등록기호가 HL 로 시작하거나, 고유번호가 대한민국 몫(718000~71FFFF)
function isKorean(a) {
  if (String(a.r || "").startsWith("HL")) return true;
  const n = parseInt(a.hex, 16);
  return n >= 0x718000 && n <= 0x71ffff;
}

const isFlying = (a) =>
  a.alt_baro !== "ground" && typeof a.lat === "number" && typeof a.lon === "number" && !(a.seen_pos > 90);

const num = (v) => (typeof v === "number" ? v : null);

async function load(source) {
  const r = await fetch(source.url, {
    headers: { Accept: "application/json", "User-Agent": "sky-friends-family-page" },
    signal: AbortSignal.timeout(4500), // 두 곳을 차례로 물어도 10초 안에 끝나게
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  const list = data.ac || data.aircraft;
  if (!Array.isArray(list)) throw new Error("unexpected response");
  return {
    source: source.name,
    home: source.home,
    interval: source.interval,
    time: Date.now(),
    flights: list.filter((a) => isKorean(a) && isFlying(a)).map((a) => ({
      hex: a.hex,
      callsign: String(a.flight || "").trim(),
      reg: a.r || "",
      type: a.t || "",
      lat: a.lat,
      lon: a.lon,
      track: num(a.track) ?? num(a.true_heading),
      speed: num(a.gs), // 노트
    })),
  };
}

function send(res, status, body, cacheControl) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cacheControl);
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  const reply = (body, cdn) => send(res, 200, body, `public, max-age=0, s-maxage=${cdn}`);
  const recent = (source, ms) => {
    const body = last.get(source.name);
    return body && Date.now() - body.time < ms ? body : null;
  };
  const tried = [];
  const attempt = async (source) => {
    try {
      const body = await load(source);
      last.set(source.name, body);
      return body;
    } catch (e) {
      tried.push({ source: source.name, error: String(e.message || e) });
      return null;
    }
  };

  let body = recent(MAIN, MAIN.keep);
  if (body) return reply(body, MAIN.cdn);
  if (Date.now() >= restUntil) {
    body = await attempt(MAIN);
    if (body) return reply(body, MAIN.cdn);
    restUntil = Date.now() + REST_MS;
  }
  body = recent(MAIN, HOLD_MS);
  if (body) return reply({ ...body, interval: 5 }, 5);
  body = recent(SPARE, SPARE.keep) || await attempt(SPARE);
  if (body) return reply(body, SPARE.cdn);
  // 어디서 왜 막혔는지 주소창에서 /api/flights 를 열어 확인할 수 있게 남김
  return send(res, 502, { error: "비행기 정보를 가져오지 못했어요", tried }, "no-store");
};
