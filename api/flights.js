/*
  지금 대한민국 부근을 날고 있는 우리나라 등록 비행기의 위치 (Vercel 서버 함수, GET /api/flights)
  - 비행기 위치를 알려 주는 곳들은 웹페이지에서 바로 읽을 수 없어서 이 함수가 대신 받아 와요.
  - 먼저 adsb.fi (개인·비상업용, 출처 표시와 링크 필요), 안 되면 adsb.lol (ODbL) 에서 받아요.
  - 열쇠(API 키)는 필요 없어요.
*/
"use strict";

// 중심(위도 36, 경도 127.8)에서 250해리(약 460km) 안
const AREA = "lat/36/lon/127.8/dist/250";
const SOURCES = [
  { name: "adsb.fi", home: "https://adsb.fi", url: `https://opendata.adsb.fi/api/v3/${AREA}` },
  { name: "adsb.lol", home: "https://adsb.lol", url: `https://api.adsb.lol/v2/${AREA}` },
];
const FRESH_MS = 15000;
let cache = null; // { at, body }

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
  // 여러 번 열어도 원본에는 자주 묻지 않도록 잠깐 기억해 둠
  const ok = "public, max-age=0, s-maxage=20, stale-while-revalidate=20";
  if (cache && Date.now() - cache.at < FRESH_MS) return send(res, 200, cache.body, ok);

  const tried = [];
  for (const source of SOURCES) {
    try {
      const body = await load(source);
      cache = { at: Date.now(), body };
      return send(res, 200, body, ok);
    } catch (e) {
      tried.push({ source: source.name, error: String(e.message || e) });
    }
  }
  // 어디서 왜 막혔는지 주소창에서 /api/flights 를 열어 확인할 수 있게 남김
  return send(res, 502, { error: "비행기 정보를 가져오지 못했어요", tried }, "no-store");
};
