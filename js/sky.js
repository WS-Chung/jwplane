/*
  지금 우리 하늘: 대한민국 부근을 날고 있는 우리나라 항공사 비행기를 지도 팝업으로 보여 줘요.
  - 위치·기종: /api/flights (서버 함수)
  - 지나온 길: /api/trace (서버 함수). 못 가져오면 지도를 연 뒤에 지난 곳만 그려요.
  - 출발지·도착지: Virtual Radar Server 공개 노선 자료 (CC0). 실제 오늘 노선과 다를 수 있어요.
  - 출발·도착 시간: 거리와 빠르기로 계산한 어림값 (공식 시간표가 아니에요. 아이가 보는 화면에는 설명을 적지 않음)
  - 지도가 팝업을 가득 채우고, 버튼과 비행기 정보는 지도 위에 띄움. 빈 곳을 누르면 선택이 풀려요.
  - 지도 크게·작게: 마우스 휠, + − 버튼, 지도 위에서 두 손가락. 끌면 옮겨져요.
  - 새로 고침: 서버가 알려 주는 간격 (보통 3초, 예비 제공처일 때는 1분)
*/
(function () {
  "use strict";

  const INFO = window.SKY_INFO;
  const MAP = window.SKY_MAP;
  const INTERVAL = 3;       // 보통 새로 고치는 간격(초)
  const SIZE_PER_M = 0.75;  // 지도 위 비행기 크기: 실제 1m = 0.75px (A380 57px, 737 29px)
  const TRACE_FRESH_MS = 5 * 60000;
  const GAP_SEC = 180;      // 이보다 오래 신호가 없었던 곳은 점선
  // 지도 단위: 비행기를 받아 오는 범위가 가로·세로 0~1000
  const CORE = { x: 130, y: 140, w: 810, h: 780 }; // "전체" 보기에서 화면에 꽉 차게 담는 한반도 둘레
  const MIN_SPAN = 90;      // 가장 크게 봤을 때 화면 짧은 쪽 (약 85km)
  const WHOLE = 1000;       // 가장 작게 볼 때는 받아 오는 범위가 모두 보이게
  const DETAIL_SPAN = 650;  // 이보다 크게 보면 작은 공항 이름도 보임
  const STEP = 1.6;         // + − 버튼 한 번에 커지는 비율
  // 노선 자료는 번호 앞의 0을 빼고 저장돼 있음 (KAL018 → KAL18)
  const ROUTE_URL = (callsign) => {
    const cs = callsign.replace(/^([A-Z]{3})0+(?=\d)/, "$1");
    return `https://vrs-standing-data.adsb.lol/routes/${cs.slice(0, 2)}/${cs}.json`;
  };

  // 지도 보기: [이름, 중심 경도, 중심 위도, 화면 짧은 쪽에 담을 길이(지도 단위)]. 전체는 CORE
  const VIEWS = [
    ["전체"],
    ["인천 근처", 126.6, 37.35, 270],
    ["부산 근처", 128.7, 35.3, 300],
    ["제주 근처", 126.8, 33.7, 300],
  ];
  // [이름, 위도, 경도, 전체 보기에도 보이기, 글씨를 점 왼쪽에]
  const AIRPORTS = [
    ["인천공항", 37.463, 126.440, true, true], ["김포공항", 37.558, 126.791, true],
    ["김해공항", 35.180, 128.938, true], ["제주공항", 33.511, 126.493, true],
    ["청주공항", 36.717, 127.499], ["대구공항", 35.894, 128.659], ["광주공항", 35.126, 126.809],
    ["무안공항", 34.991, 126.383, false, true], ["여수공항", 34.842, 127.617],
    ["울산공항", 35.594, 129.352], ["양양공항", 38.061, 128.669],
  ];
  // [글씨, 위도, 경도, 종류]
  const PLACES = [
    ["대한민국", 36.45, 128.0, "land"], ["북한", 38.9, 126.4, "land"], ["중국", 38.9, 122.9, "land"],
    ["일본", 34.25, 131.25, "land"], ["서해", 36.2, 124.1, "sea"], ["동해", 38.6, 130.2, "sea"],
    ["남해", 34.0, 128.3, "sea"], ["울릉도", 37.74, 130.87, "isle"], ["독도", 37.45, 131.87, "isle"],
  ];
  // 아이가 잘 아는 곳 [이름, 위도, 경도]: 서울역, 송도 포스코타워, 수지 동천역
  const HOMES = [["정우네 집", 37.5554, 126.9723], ["송도", 37.3894, 126.6442], ["수지", 37.3379, 127.1028]];
  // 위(북쪽)를 보는 비행기 모양
  const PLANE_PATH = "M12 1.5c.9 0 1.5 1.1 1.5 2.6V9l8.5 5v2.2l-8.5-2.7v4.8l2.4 1.8v1.7L12 20.7l-3.9 1.1v-1.7l2.4-1.8v-4.8L2 16.2V14l8.5-5V4.1c0-1.5.6-2.6 1.5-2.6z";

  const routes = new Map(); // 호출부호 → 노선 (없으면 null)
  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(["ko"], { type: "region" }); } catch (e) { /* 아주 오래된 기기 */ }

  let ui = null; // 팝업이 열려 있을 때만 값이 있음

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const xy = (lat, lon) => ({ x: (lon - MAP.w) * MAP.k * MAP.scale, y: (MAP.n - lat) * MAP.scale });
  const edgeOf = (airline) => airline.edge || "#fff"; // 밝은 색 비행기는 진한 테두리

  // ───────── 거리·방향 ─────────
  const rad = (d) => (d * Math.PI) / 180;
  function km(a, b) {
    const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
      Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  // 노선 자료의 구간 가운데 지금 위치·방향과 맞는 것만 고름. 맞는 구간이 없으면 틀린 자료로 보고 버림
  function matchLeg(airports, p) {
    let best = null;
    for (let i = 0; i + 1 < airports.length; i++) {
      const from = airports[i];
      const to = airports[i + 1];
      const total = km(from, to);
      const d1 = km(from, p);
      const d2 = km(p, to);
      const extra = d1 + d2 - total;
      if (extra > Math.max(150, total * 0.2)) continue;
      if (p.track != null && d1 > 60 && d2 > 60) {
        const off = Math.abs(((p.track - bearing(p, to) + 540) % 360) - 180);
        if (off > 110) continue; // 도착지 반대쪽으로 날고 있음
      }
      if (!best || extra < best.extra) best = { from, to, total, d1, d2, extra };
    }
    return best;
  }

  const legOf = (p) => {
    const list = routes.get(p.callsign);
    return list ? matchLeg(list, p) : null;
  };

  // 출발·도착 시간 어림: 거리 ÷ 빠르기 + 뜨고 내리는 데 걸리는 시간
  function estimate(leg, p) {
    const usual = leg.total > 3000 ? 800 : 700; // 시속 km
    const now = (p.speed || 0) * 1.852;
    const ahead = now > 600 && leg.d2 > 300 ? now : usual;
    const before = leg.d1 / usual * 60 + Math.min(10, leg.d1 / 15);
    const after = leg.d2 / ahead * 60 + Math.min(10, leg.d2 / 10);
    const step = (leg.total > 3000 ? 10 : 5) * 60000;
    const round = (t) => Math.round(t / step) * step;
    return { depart: round(Date.now() - before * 60000), arrive: round(Date.now() + after * 60000) };
  }

  function koreanTime(t) {
    const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", hourCycle: "h23",
    }).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
    const a = parts(t);
    const b = parts(Date.now());
    const days = Math.round((Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / 86400000);
    const day = { "-1": "어제 ", 1: "내일 " }[days] || "";
    const h = a.hour % 12 || 12;
    return `${day}${a.hour < 12 ? "오전" : "오후"} ${h}시${a.minute ? ` ${a.minute}분` : ""}`;
  }

  function airportName(a) {
    const country = (regionNames && a.countryiso2 && regionNames.of(a.countryiso2)) || "";
    const name = INFO.airports[a.icao];
    if (!name) return `${country || "다른 나라"} 공항 (${a.iata || a.icao})`;
    if (a.countryiso2 === "KR" || ["HK", "MO", "SG", "GU", "MP", "PW", "BN", "KW"].includes(a.countryiso2) || !country) return name;
    return `${country} ${name}`;
  }

  async function loadRoute(callsign) {
    if (routes.has(callsign)) return routes.get(callsign);
    const r = await fetch(ROUTE_URL(callsign));
    if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`);
    const data = r.ok ? await r.json() : null;
    const list = data && Array.isArray(data._airports) && data._airports.length > 1 ? data._airports : null;
    routes.set(callsign, list);
    return list;
  }

  // ───────── 받아 온 목록을 우리 항공사 비행기만 남기기 ─────────
  function toPlanes(list) {
    return list.map((f) => {
      const m = /^([A-Z]{3})(\d[0-9A-Z]*)$/.exec(f.callsign);
      const airline = m && INFO.airlines[m[1]];
      if (!airline) return null;
      const type = INFO.types[f.type];
      return {
        ...f,
        airline,
        prefix: m[1],
        number: airline.code + m[2],
        typeName: type ? type[0] : f.type || "아직 몰라요",
        family: type ? type[1] : null,
        size: Math.round((type ? type[2] : 38) * SIZE_PER_M),
      };
    }).filter(Boolean);
  }

  // ───────── 비행기 사진: 항공사 도장이 맞는 것이 먼저, 기종이 같으면 더 좋음 ─────────
  function photoHtml(p) {
    const key = p.airline.borrow || p.prefix;
    const owner = INFO.airlines[key];
    const has = (family) => owner.photos.includes(family);
    const cousin = { a320: "a321", a321: "a320" }[p.family];
    const family = has(p.family) ? p.family : has(cousin) ? cousin : owner.main;
    return `<img class="sky-livery" src="images/liveries/${key.toLowerCase()}_${family}.webp" alt="${p.airline.name} 비행기">`;
  }

  // ───────── 화면 ─────────
  function template() {
    const paths = Object.entries(MAP.paths).map(([k, d]) => `<path class="sky-land ${k}" d="${d}"/>`).join("");
    return `
      <div class="sky-popup" role="dialog" aria-modal="true" aria-labelledby="sky-title">
        <h2 id="sky-title" class="sr-only">지금 우리 하늘</h2>
        <div class="sky-map">
          <svg class="sky-base" aria-hidden="true">${paths}<g class="sky-trail"></g></svg>
          <div class="sky-labels" aria-hidden="true"></div>
          <div class="sky-planes"></div>
          <div class="sky-homes" aria-hidden="true"></div>
        </div>
        <div class="sky-top">
          <div class="sky-views" role="group" aria-label="지도 크게 보기">
            ${VIEWS.map((v, i) => `<button type="button" class="sky-view" data-view="${i}">${v[0]}</button>`).join("")}
          </div>
          <button type="button" class="sky-close">✕ 닫기</button>
        </div>
        <div class="sky-zoom">
          <button type="button" class="sky-in" aria-label="지도 크게">+</button>
          <button type="button" class="sky-out" aria-label="지도 작게">−</button>
        </div>
        <p class="sky-status" aria-live="polite">비행기를 찾고 있어요…</p>
        <div class="sky-card" aria-live="polite" hidden></div>
        <a class="sky-about" href="credits.html" target="_blank" rel="noopener" aria-label="자료와 사진 출처">ⓘ</a>
        <!-- 출처 줄은 가려 둠(아이 한 명이 보는 화면). 널리 공개할 때는 hidden 을 지우면 다시 보임 -->
        <p class="sky-source" hidden>비행기 위치: <a class="sky-from" href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>
          · 지나온 길: <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a>
          · 노선: <a href="https://github.com/vradarserver/standing-data" target="_blank" rel="noopener">Virtual Radar Server 공개 자료</a>
          · 지도: Natural Earth · <a href="credits.html" target="_blank" rel="noopener">사진 출처</a></p>
      </div>`;
  }

  function place(el, pos) {
    const v = ui.box;
    el.style.left = `${(pos.x - v.x) / v.w * 100}%`;
    el.style.top = `${(pos.y - v.y) / v.h * 100}%`;
  }

  // ───────── 이름표: 글자끼리 겹치지 않게 가까운 빈자리를 찾아 줌 ─────────
  function buildLabels(detail) {
    const under = ui.root.querySelector(".sky-labels");
    const over = ui.root.querySelector(".sky-homes"); // 아이가 아는 곳은 비행기보다 위에
    under.innerHTML = '<svg class="sky-leads"></svg>';
    over.innerHTML = '<svg class="sky-leads"></svg>';
    ui.detail = detail;
    ui.labels = [];
    const add = (layer, cls, text, lat, lon, dot, first) => {
      const tag = document.createElement("span");
      tag.className = `sky-tag ${cls}`;
      tag.textContent = text;
      layer.appendChild(tag);
      let mark = null;
      if (dot) {
        mark = document.createElement("i");
        mark.className = `sky-dot ${dot}`;
        layer.appendChild(mark);
      }
      ui.labels.push({ tag, mark, layer, first, pos: xy(lat, lon) });
    };
    // 자리를 먼저 잡는 차례: 아이가 아는 곳 → 공항 → 지역 이름. 마지막 값 = 먼저 놓아 볼 방향
    HOMES.forEach(([t, la, lo]) => add(over, "home", t, la, lo, "home", [1, 0]));
    // 가장 큰 인천공항 이름은 비행기에 가려지지 않게 위에
    AIRPORTS.filter((a) => detail || a[3]).forEach(([t, la, lo, , left]) => add(t === "인천공항" ? over : under, "airport", t, la, lo, "airport", [left ? -1 : 1, 0]));
    PLACES.forEach(([t, la, lo, kind]) => add(under, `sky-place ${kind}`, t, la, lo, kind === "isle" ? "isle" : null, [0, kind === "isle" ? 1 : 0]));
  }

  function findSpot(label, ax, ay, w, h, W, H, used) {
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const far of [0, 14, 28, 42, 58, 76]) {
      const dirs = !label.mark && !far ? [[0, 0]] : [label.first, ...around];
      for (const [dx, dy] of dirs) {
        if (label.mark && !dx && !dy) continue;
        const gap = ((label.mark ? 7 : 0) + far) * (dx && dy ? 0.75 : 1);
        const l = ax - w / 2 + dx * (w / 2 + gap);
        const t = ay - h / 2 + dy * (h / 2 + gap);
        const r = l + w;
        const b = t + h;
        if (l < 1 || t < 1 || r > W - 1 || b > H - 1) continue;
        if (!used.some((u) => l < u.r + 1 && r > u.l - 1 && t < u.b + 1 && b > u.t - 1)) return { l, t, r, b };
      }
    }
    return null;
  }

  // 지도 위에 띄운 것(버튼, 정보 카드 등)이 지도에서 차지하는 자리. 열릴 때의 크기 변화 효과와 상관없게 잼
  function areaOf(el) {
    let l = 0;
    let t = 0;
    for (let e = el; e && !e.classList.contains("sky-popup"); e = e.offsetParent) { l += e.offsetLeft; t += e.offsetTop; }
    return { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight };
  }

  const mapSize = () => {
    const map = ui.root.querySelector(".sky-map");
    return { map, W: map.clientWidth, H: map.clientHeight };
  };

  function layoutLabels() {
    if (!ui.box || !ui.labels) return;
    const { map, W, H } = mapSize();
    map.style.setProperty("--scale", clamp(Math.min(W, H) / 700, 0.65, 1.15).toFixed(2)); // 지도가 작으면 비행기도 같은 비율로 작게
    const { x, y, w } = ui.box;
    const unit = w / W;
    const items = ui.labels.map((label) => {
      const ax = (label.pos.x - x) / unit;
      const ay = (label.pos.y - y) / unit;
      return { label, ax, ay, seen: ax >= 0 && ax <= W && ay >= 0 && ay <= H };
    });
    // 점과 지도 위에 띄운 것들의 자리는 비워 둠
    const used = items.filter((it) => it.label.mark && it.seen).map((it) => ({ l: it.ax - 5, t: it.ay - 5, r: it.ax + 5, b: it.ay + 5 }));
    ui.root.querySelectorAll(".sky-view, .sky-close, .sky-zoom, .sky-status, .sky-card:not([hidden]), .sky-about")
      .forEach((el) => used.push(areaOf(el)));
    const leads = new Map();
    items.forEach(({ label, ax, ay, seen }) => {
      const { tag, mark, layer } = label;
      tag.hidden = !seen;
      if (mark) { mark.hidden = !seen; mark.style.left = `${ax}px`; mark.style.top = `${ay}px`; }
      if (!leads.has(layer)) leads.set(layer, "");
      if (!seen) return;
      const spot = findSpot(label, ax, ay, tag.offsetWidth, tag.offsetHeight, W, H, used);
      tag.hidden = !spot;
      if (!spot) return;
      used.push(spot);
      tag.style.left = `${spot.l}px`;
      tag.style.top = `${spot.t}px`;
      if (!mark) return;
      // 이름표가 점에서 멀어졌으면 선으로 이어 줌
      const nx = clamp(ax, spot.l, spot.r);
      const ny = clamp(ay, spot.t, spot.b);
      if (Math.hypot(nx - ax, ny - ay) > 12) leads.set(layer, `${leads.get(layer)}<line x1="${ax}" y1="${ay}" x2="${nx}" y2="${ny}"/>`);
    });
    leads.forEach((lines, layer) => { layer.querySelector(".sky-leads").innerHTML = lines; });
  }

  // ───────── 지도 크게·작게·옮기기 ─────────
  // u = 화면 1px 이 지도 몇 단위인지 (클수록 넓게 보임)
  function limits() {
    const { W, H } = mapSize();
    const full = Math.max(CORE.w / W, CORE.h / H);
    const short = Math.min(W, H);
    return { W, H, short, full, min: MIN_SPAN / short, max: Math.max(full * 1.35, WHOLE / short) };
  }

  function setCamera(cx, cy, unit, view) {
    const lim = limits();
    const u = clamp(unit, lim.min, lim.max);
    const cam = { cx: clamp(cx, 80, 920), cy: clamp(cy, 80, 920), u, span: u * lim.short };
    ui.cam = cam;
    ui.view = view;
    ui.box = { x: cam.cx - lim.W * u / 2, y: cam.cy - lim.H * u / 2, w: lim.W * u, h: lim.H * u };
    ui.root.querySelector(".sky-base").setAttribute("viewBox", `${ui.box.x} ${ui.box.y} ${ui.box.w} ${ui.box.h}`);
    ui.root.querySelectorAll(".sky-view").forEach((b, n) => b.setAttribute("aria-pressed", String(n === view)));
    ui.root.querySelector(".sky-in").disabled = u <= lim.min * 1.001;
    ui.root.querySelector(".sky-out").disabled = u >= lim.max * 0.999;

    const detail = cam.span < DETAIL_SPAN;
    if (!ui.labels || ui.detail !== detail) buildLabels(detail);
    layoutLabels();

    // 보기를 바꿀 때는 비행기가 미끄러지지 않고 바로 옮겨 감
    const layer = ui.root.querySelector(".sky-planes");
    layer.classList.add("jump");
    ui.markers.forEach((el, hex) => { const p = ui.planes.get(hex); place(el, xy(p.lat, p.lon)); });
    void layer.offsetWidth;
    layer.classList.remove("jump");
  }

  function setView(i) {
    if (!i) return setCamera(CORE.x + CORE.w / 2, CORE.y + CORE.h / 2, limits().full, 0);
    const [, lon, lat, span] = VIEWS[i];
    const c = xy(lat, lon);
    return setCamera(c.x, c.y, span / limits().short, i);
  }

  // factor 배 크게. (fx, fy) = 그대로 있어야 할 곳 (지도 안의 0~1 위치)
  function zoom(factor, fx = 0.5, fy = 0.5) {
    const lim = limits();
    const u = clamp(ui.cam.u / factor, lim.min, lim.max);
    if (u === ui.cam.u) return;
    const mx = ui.box.x + fx * ui.box.w;
    const my = ui.box.y + fy * ui.box.h;
    setCamera(mx + (0.5 - fx) * lim.W * u, my + (0.5 - fy) * lim.H * u, u, -1);
  }

  function pan(dx, dy) {
    if (dx || dy) setCamera(ui.cam.cx - dx * ui.cam.u, ui.cam.cy - dy * ui.cam.u, ui.cam.u, -1);
  }

  // 태블릿을 돌리거나 창 크기가 바뀌면 같은 곳이 보이게 다시 맞춤
  function refit() {
    if (ui.view >= 0) setView(ui.view);
    else setCamera(ui.cam.cx, ui.cam.cy, ui.cam.span / limits().short, -1);
    showSelected();
  }

  // 고른 비행기가 정보 카드 밑에 숨으면 카드 옆(세로 화면은 위)으로 보이게 지도를 살짝 옮김
  function showSelected() {
    const p = ui.selected && ui.planes.get(ui.selected);
    const card = ui.root.querySelector(".sky-card");
    if (!p || card.hidden) return;
    const pos = xy(p.lat, p.lon);
    const px = (pos.x - ui.box.x) / ui.cam.u;
    const py = (pos.y - ui.box.y) / ui.cam.u;
    const c = areaOf(card);
    const pad = 36;
    if (px < c.l - pad || px > c.r + pad || py < c.t - pad || py > c.b + pad) return;
    const wide = c.r - c.l > mapSize().W * 0.7; // 아래에 가로로 펼쳐진 카드
    const dx = wide ? 0 : c.l - 60 - px;
    const dy = wide ? c.t - 60 - py : 0;
    setCamera(ui.cam.cx - dx * ui.cam.u, ui.cam.cy - dy * ui.cam.u, ui.cam.u, ui.view);
  }

  function bindGestures(map) {
    const fingers = new Map(); // pointerId → { x, y }
    let start = null;
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    map.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      if (e.isPrimary) { fingers.clear(); ui.dragged = false; }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      start = { x: e.clientX, y: e.clientY };
      if (fingers.size > 1) ui.dragged = true;
      try { map.setPointerCapture(e.pointerId); } catch (err) { /* 이미 떨어진 손가락 */ }
    });
    map.addEventListener("pointermove", (e) => {
      const prev = fingers.get(e.pointerId);
      if (!prev) return;
      const now = { x: e.clientX, y: e.clientY };
      if (fingers.size === 1) {
        if (!ui.dragged && Math.hypot(now.x - start.x, now.y - start.y) < 8) return; // 살짝 떨린 것은 누르기
        ui.dragged = true;
        fingers.set(e.pointerId, now);
        pan(now.x - prev.x, now.y - prev.y);
      } else if (fingers.size === 2) {
        const before = spread();
        fingers.set(e.pointerId, now);
        const after = spread();
        const r = map.getBoundingClientRect();
        if (before.d > 0) zoom(after.d / before.d, (after.x - r.left) / r.width, (after.y - r.top) / r.height);
        pan(after.x - before.x, after.y - before.y);
      }
    });
    const lift = (e) => {
      fingers.delete(e.pointerId);
      const rest = [...fingers.values()][0];
      if (rest) start = { ...rest };
    };
    map.addEventListener("pointerup", lift);
    map.addEventListener("pointercancel", lift);
    map.addEventListener("wheel", (e) => {
      e.preventDefault(); // 화면 전체가 아니라 지도만
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const r = map.getBoundingClientRect();
      zoom(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0018)), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    }, { passive: false });
    // 아이패드: 지도 위 두 손가락이 화면 전체를 키우지 않게
    ["gesturestart", "gesturechange"].forEach((t) => map.addEventListener(t, (e) => e.preventDefault()));
  }

  // ───────── 지나온 길 ─────────
  const traceKey = (p) => `${p.hex}-${p.callsign}`;

  // 지도를 열어 둔 동안 본 위치를 모아 둠
  function remember(list, time) {
    list.forEach((p) => {
      const key = traceKey(p);
      const seen = ui.history.get(key) || [];
      const t = time / 1000;
      if (!seen.length || t > seen[seen.length - 1].t) seen.push({ t, lat: p.lat, lon: p.lon });
      if (seen.length > 2000) seen.shift(); // 3초마다면 약 1시간 40분
      ui.history.set(key, seen);
    });
  }

  async function loadTrace(p) {
    const key = traceKey(p);
    const old = ui.traces.get(key);
    if (old && (old.loading || (old.data && Date.now() - old.at < TRACE_FRESH_MS))) return;
    if (old && old.limited && Date.now() - old.at < 10 * 60000) return;
    const opened = ui;
    const entry = { loading: true, data: old && old.data, at: 0 };
    opened.traces.set(key, entry);
    try {
      const r = await fetch(`api/trace?hex=${encodeURIComponent(p.hex)}&callsign=${encodeURIComponent(p.callsign)}`, { signal: opened.abort.signal });
      if (r.status === 429) { entry.limited = true; entry.at = Date.now(); }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      entry.data = await r.json();
      entry.at = Date.now();
    } catch (e) {
      entry.failed = true;
    }
    entry.loading = false;
    if (ui === opened) { drawTrail(); drawCard(); }
  }

  function drawTrail() {
    const g = ui.root.querySelector(".sky-trail");
    const p = ui.selected && ui.planes.get(ui.selected);
    if (!p) { g.innerHTML = ""; return; }
    const entry = ui.traces.get(traceKey(p));
    const data = entry && entry.data;
    const lines = data ? data.segments.map((s) => s.slice()) : [];

    // 받아 온 길 뒤에, 지도를 열어 둔 동안 본 위치를 이어 붙임
    let last = data && lines.length ? data.end : null;
    (ui.history.get(traceKey(p)) || []).forEach((h) => {
      if (data && h.t <= data.end) return;
      if (last === null || h.t - last > GAP_SEC) lines.push([]);
      lines[lines.length - 1].push([h.lat, h.lon]);
      last = h.t;
    });
    if (!lines.length) { g.innerHTML = ""; return; }

    // 점선: 신호가 끊긴 사이, 그리고 (지도 안에 있는) 출발 공항부터 처음 신호까지
    const guesses = [];
    for (let i = 1; i < lines.length; i++) guesses.push([lines[i - 1][lines[i - 1].length - 1], lines[i][0]]);
    const leg = legOf(p);
    if (leg) {
      const [lat, lon] = lines[0][0];
      const o = xy(leg.from.lat, leg.from.lon);
      if (o.x > -700 && o.x < 1700 && o.y > -700 && o.y < 1700 && km(leg.from, { lat, lon }) > 20) {
        guesses.push([[leg.from.lat, leg.from.lon], [lat, lon]]);
      }
    }
    const d = (line) => line.map(([lat, lon], i) => { const q = xy(lat, lon); return `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`; }).join("");
    const draw = (line, cls) => `<path class="${cls}" d="${d(line)}"/>`;
    const solid = lines.filter((l) => l.length > 1);
    g.setAttribute("style", `--airline:${p.airline.color};--edge:${edgeOf(p.airline)}`);
    g.innerHTML = solid.map((l) => draw(l, "sky-way-edge")).join("") +
      guesses.map((l) => draw(l, "sky-way-edge guess")).join("") +
      solid.map((l) => draw(l, "sky-way")).join("") +
      guesses.map((l) => draw(l, "sky-way guess")).join("");
  }

  function drawPlanes(list) {
    const layer = ui.root.querySelector(".sky-planes");
    ui.planes = new Map(list.map((p) => [p.hex, p]));
    ui.markers.forEach((el, hex) => { if (!ui.planes.has(hex)) { el.remove(); ui.markers.delete(hex); } });
    list.forEach((p) => {
      let el = ui.markers.get(p.hex);
      if (!el) {
        el = document.createElement("button");
        el.type = "button";
        el.className = "sky-plane";
        el.dataset.hex = p.hex;
        el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PLANE_PATH}"/></svg>`;
        ui.markers.set(p.hex, el);
        layer.appendChild(el);
      }
      el.setAttribute("aria-label", `${p.airline.name} ${p.number}`);
      el.style.setProperty("--airline", p.airline.color);
      el.style.setProperty("--size", `${p.size}px`);
      el.style.setProperty("--z", 100 - p.size); // 작은 비행기가 큰 비행기에 가려지지 않게
      el.firstElementChild.style.transform = `rotate(${p.track || 0}deg)`;
      el.classList.toggle("on", p.hex === ui.selected);
      place(el, xy(p.lat, p.lon));
    });
  }

  // 3초마다 시간이 흔들리지 않게, 어림 시간은 1분 동안 그대로 둠
  function timesFor(p, leg) {
    const key = `${traceKey(p)}-${leg.from.icao}-${leg.to.icao}`;
    const old = ui.times.get(key);
    if (old && Date.now() - old.at < 60000) return old.t;
    const t = estimate(leg, p);
    ui.times.set(key, { at: Date.now(), t });
    return t;
  }

  // 내용이 바뀔 때만 다시 그림 (사진이 깜빡이지 않게)
  function showCard(html) {
    if (html === ui.card) return;
    const card = ui.root.querySelector(".sky-card");
    card.innerHTML = ui.card = html;
    card.hidden = !html;
    layoutLabels(); // 이름표가 카드를 피하게
  }

  function drawCard() {
    const p = ui.selected && ui.planes.get(ui.selected);
    if (!p) { showCard(""); return; }
    const known = routes.has(p.callsign);
    const leg = legOf(p);
    const wait = !known && !ui.routeError ? "찾는 중…" : "아직 몰라요";
    const t = leg ? timesFor(p, leg) : null;
    const row = (label, value) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
    showCard(`
      <div class="sky-photo">${photoHtml(p)}</div>
      <h3 style="--airline:${p.airline.color}">${esc(p.airline.name)} <span>${esc(p.number)}</span></h3>
      <dl>
        ${row("비행기 기체", p.typeName)}
        ${row("항공사", p.airline.name)}
        ${row("편명", p.number)}
        ${row("출발지", leg ? airportName(leg.from) : wait)}
        ${row("도착지", leg ? airportName(leg.to) : wait)}
        ${row("출발 시간", t ? koreanTime(t.depart) : wait)}
        ${row("도착 시간", t ? koreanTime(t.arrive) : wait)}
      </dl>`);
  }

  async function select(hex) {
    ui.selected = hex;
    ui.routeError = false;
    ui.markers.forEach((el, h) => el.classList.toggle("on", h === hex));
    const p = ui.planes.get(hex);
    const opened = ui;
    loadTrace(p);
    drawTrail();
    drawCard();
    ui.root.querySelector(".sky-card").scrollTop = 0;
    showSelected();
    try {
      await loadRoute(p.callsign);
    } catch (e) {
      if (ui === opened && ui.selected === hex) ui.routeError = true;
    }
    if (ui === opened && ui.selected === hex) { drawTrail(); drawCard(); showSelected(); }
  }

  function deselect() {
    ui.selected = null;
    ui.markers.forEach((el) => el.classList.remove("on"));
    drawTrail();
    drawCard();
  }

  // 지도를 누른 곳에서 가장 가까운 비행기. 겹쳐 있으면 같은 곳을 다시 누를 때 다음 비행기. 빈 곳이면 선택을 풂
  function tap(e) {
    if (e.detail === 0) { // 키보드로 누름
      const b = e.target.closest(".sky-plane");
      if (b) select(b.dataset.hex);
      return;
    }
    if (ui.dragged) return; // 끌었거나 두 손가락이었음
    const near = [...ui.markers.values()].map((el) => {
      const r = el.getBoundingClientRect();
      return { hex: el.dataset.hex, d: Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY) };
    }).filter((n) => n.d < 30).sort((a, b) => a.d - b.d);
    if (!near.length) { if (ui.selected) deselect(); return; }
    const at = near.findIndex((n) => n.hex === ui.selected);
    select(near[(at + 1) % near.length].hex);
  }

  async function refresh() {
    const opened = ui;
    clearTimeout(ui.timer);
    if (ui.busy || document.hidden) return;
    ui.busy = true;
    const status = ui.root.querySelector(".sky-status");
    const say = (text) => { if (status.textContent !== text) status.textContent = text; };
    const started = Date.now();
    let wait;
    try {
      const r = await fetch("api/flights", { signal: ui.abort.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      if (ui !== opened) return;
      const interval = data.interval || INTERVAL;
      const list = toPlanes(data.flights);
      // 다음에 새로 고칠 때까지 비행기가 미끄러지듯 움직임
      ui.root.querySelector(".sky-planes").style.setProperty("--glide", `${Math.min(interval, INTERVAL)}s`);
      remember(list, data.time);
      drawPlanes(list);
      if (ui.selected && !ui.planes.has(ui.selected)) ui.selected = null; // 착륙했거나 지도를 벗어남
      drawTrail();
      drawCard();
      const from = ui.root.querySelector(".sky-from");
      from.textContent = data.source;
      from.href = data.home;
      say(list.length ? `우리나라 비행기 ${list.length}대가 날고 있어요` : "지금은 보이는 우리나라 비행기가 없어요");
      ui.fails = 0;
      wait = Math.max(500, interval * 1000 - (Date.now() - started));
    } catch (e) {
      if (ui !== opened) return;
      say("비행기 정보를 가져오지 못했어요. 잠시 뒤에 다시 해 볼게요.");
      ui.fails += 1;
      wait = Math.min(30000, 5000 * ui.fails); // 계속 안 되면 천천히 다시
    }
    ui.busy = false;
    ui.timer = setTimeout(refresh, wait);
  }

  function close() {
    if (!ui) return;
    clearTimeout(ui.timer);
    ui.abort.abort();
    document.removeEventListener("visibilitychange", ui.onShow);
    document.removeEventListener("keydown", ui.onKey);
    window.removeEventListener("resize", ui.onSize);
    document.body.style.overflow = "";
    ui.root.remove();
    ui = null;
  }

  // onClose: 닫기를 눌렀을 때 할 일
  function open({ onClose }) {
    close();
    const root = document.createElement("div");
    root.className = "sky-overlay";
    root.innerHTML = template();
    document.body.appendChild(root);
    document.body.style.overflow = "hidden";
    ui = { root, planes: new Map(), markers: new Map(), traces: new Map(), history: new Map(), times: new Map(), selected: null, fails: 0, abort: new AbortController() };
    ui.onSize = () => refit(); // 태블릿을 돌렸을 때
    window.addEventListener("resize", ui.onSize);
    ui.onShow = () => { if (!document.hidden) refresh(); };
    ui.onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("visibilitychange", ui.onShow);
    document.addEventListener("keydown", ui.onKey);
    root.querySelector(".sky-close").addEventListener("click", onClose);
    const map = root.querySelector(".sky-map");
    map.addEventListener("click", tap);
    bindGestures(map);
    root.querySelector(".sky-in").addEventListener("click", () => zoom(STEP));
    root.querySelector(".sky-out").addEventListener("click", () => zoom(1 / STEP));
    root.querySelectorAll(".sky-view").forEach((b) => b.addEventListener("click", () => setView(Number(b.dataset.view))));
    setView(0);
    drawCard();
    const opened = ui;
    if (document.fonts) document.fonts.ready.then(() => { if (ui === opened) layoutLabels(); }); // 글꼴이 온 뒤 다시 재기
    root.querySelector(".sky-close").focus();
    refresh();
  }

  window.SkyMap = { open, close };
})();
