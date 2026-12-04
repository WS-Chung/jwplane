/*
  지금 우리 하늘: 대한민국 부근을 날고 있는 우리나라 항공사 비행기를 지도 팝업으로 보여 줘요.
  - 위치·기종: /api/flights (서버 함수)
  - 출발지·도착지: Virtual Radar Server 공개 노선 자료 (CC0). 실제 오늘 노선과 다를 수 있어요.
  - 출발·도착 시간: 거리와 빠르기로 계산한 어림값 (공식 시간표가 아니에요)
*/
(function () {
  "use strict";

  const INFO = window.SKY_INFO;
  const MAP = window.SKY_MAP;
  const REFRESH_MS = 30000;
  // 노선 자료는 번호 앞의 0을 빼고 저장돼 있음 (KAL018 → KAL18)
  const ROUTE_URL = (callsign) => {
    const cs = callsign.replace(/^([A-Z]{3})0+(?=\d)/, "$1");
    return `https://vrs-standing-data.adsb.lol/routes/${cs.slice(0, 2)}/${cs}.json`;
  };

  // 지도 보기: [이름, 중심 경도, 중심 위도, 한 변의 길이(지도 단위 0~1000)]
  const VIEWS = [
    ["전체", 127.8, 36.0, 1000],
    ["서울 근처", 126.9, 37.3, 270],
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
    ["대한민국", 36.45, 128.0, "land"], ["북한", 39.35, 126.5, "land"], ["중국", 39.6, 123.4, "land"],
    ["일본", 34.35, 132.3, "land"], ["서해", 36.2, 124.1, "sea"], ["동해", 38.6, 130.2, "sea"],
    ["남해", 34.0, 128.3, "sea"], ["울릉도", 37.74, 130.87, "isle"], ["독도", 37.45, 131.87, "isle"],
  ];
  // 위(북쪽)를 보는 비행기 모양
  const PLANE_PATH = "M12 1.5c.9 0 1.5 1.1 1.5 2.6V9l8.5 5v2.2l-8.5-2.7v4.8l2.4 1.8v1.7L12 20.7l-3.9 1.1v-1.7l2.4-1.8v-4.8L2 16.2V14l8.5-5V4.1c0-1.5.6-2.6 1.5-2.6z";

  const routes = new Map(); // 호출부호 → 노선 (없으면 null)
  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(["ko"], { type: "region" }); } catch (e) { /* 아주 오래된 기기 */ }

  let ui = null; // 팝업이 열려 있을 때만 값이 있음

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const xy = (lat, lon) => ({ x: (lon - MAP.w) * MAP.k * MAP.scale, y: (MAP.n - lat) * MAP.scale });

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
    return `${day}${a.hour < 12 ? "오전" : "오후"} ${h}시${a.minute ? ` ${a.minute}분` : ""}쯤`;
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
        number: airline.code + m[2],
        typeName: type ? type[0] : f.type || "아직 몰라요",
        photo: type ? type[1] : null,
      };
    }).filter(Boolean);
  }

  // ───────── 화면 ─────────
  function template() {
    const paths = Object.entries(MAP.paths).map(([k, d]) => `<path class="sky-land ${k}" d="${d}"/>`).join("");
    return `
      <div class="sky-popup" role="dialog" aria-modal="true" aria-labelledby="sky-title">
        <div class="sky-head">
          <div>
            <h2 id="sky-title">🗺️ 지금 우리 하늘</h2>
            <p class="sky-status" aria-live="polite">비행기를 찾고 있어요…</p>
          </div>
          <button type="button" class="sky-close">✕ 닫기</button>
        </div>
        <div class="sky-body">
          <div class="sky-left">
            <div class="sky-views" role="group" aria-label="지도 크게 보기">
              ${VIEWS.map((v, i) => `<button type="button" class="sky-view" data-view="${i}">${v[0]}</button>`).join("")}
            </div>
            <div class="sky-mapbox">
              <div class="sky-map">
                <svg viewBox="0 0 1000 1000" aria-hidden="true">${paths}</svg>
                <div class="sky-labels" aria-hidden="true"></div>
                <div class="sky-planes"></div>
              </div>
            </div>
          </div>
          <div class="sky-side">
            <div class="sky-card" aria-live="polite"></div>
            <ul class="sky-legend" aria-label="항공사별 비행기 수"></ul>
          </div>
        </div>
        <p class="sky-source">비행기 위치: <a class="sky-from" href="https://adsb.fi" target="_blank" rel="noopener">adsb.fi</a>
          · 노선: <a href="https://github.com/vradarserver/standing-data" target="_blank" rel="noopener">Virtual Radar Server 공개 자료</a>
          · 지도: Natural Earth</p>
      </div>`;
  }

  function place(el, pos) {
    const v = ui.box;
    el.style.left = `${(pos.x - v.x) / v.size * 100}%`;
    el.style.top = `${(pos.y - v.y) / v.size * 100}%`;
  }

  function setView(i) {
    const [, lon, lat, size] = VIEWS[i];
    const c = xy(lat, lon);
    const lim = (n) => Math.max(0, Math.min(1000 - size, n - size / 2));
    ui.view = i;
    ui.box = { x: lim(c.x), y: lim(c.y), size };
    ui.root.querySelector("svg").setAttribute("viewBox", `${ui.box.x} ${ui.box.y} ${size} ${size}`);
    ui.root.querySelectorAll(".sky-view").forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));

    const labels = ui.root.querySelector(".sky-labels");
    labels.innerHTML = "";
    const add = (cls, html, la, lo) => {
      const s = document.createElement("span");
      s.className = cls;
      s.innerHTML = html;
      place(s, xy(la, lo));
      labels.appendChild(s);
    };
    PLACES.forEach(([t, la, lo, kind]) => add(`sky-place ${kind}`, t, la, lo));
    AIRPORTS.filter((a) => i > 0 || a[3]).forEach(([t, la, lo, , left]) => add(`sky-airport${left ? " left" : ""}`, `<b>${t}</b>`, la, lo));

    // 보기를 바꿀 때는 비행기가 미끄러지지 않고 바로 옮겨 감
    const layer = ui.root.querySelector(".sky-planes");
    layer.classList.add("jump");
    ui.markers.forEach((el, hex) => { const p = ui.planes.get(hex); place(el, xy(p.lat, p.lon)); });
    void layer.offsetWidth;
    layer.classList.remove("jump");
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
      el.firstElementChild.style.transform = `rotate(${p.track || 0}deg)`;
      el.classList.toggle("on", p.hex === ui.selected);
      place(el, xy(p.lat, p.lon));
    });

    const count = {};
    list.forEach((p) => { (count[p.airline.name] ||= { n: 0, color: p.airline.color }).n++; });
    ui.root.querySelector(".sky-legend").innerHTML = Object.entries(count).sort((a, b) => b[1].n - a[1].n)
      .map(([name, c]) => `<li><i style="background:${c.color}"></i>${esc(name)} <b>${c.n}대</b></li>`).join("");
  }

  function drawCard() {
    const card = ui.root.querySelector(".sky-card");
    const p = ui.selected && ui.planes.get(ui.selected);
    if (!p) {
      card.innerHTML = `<p class="sky-hint"><span aria-hidden="true">👆</span>${ui.selected
        ? "그 비행기는 지도에서 사라졌어요.<br>다른 비행기를 눌러 보세요!"
        : "지도에서 비행기를<br>눌러 보세요!"}</p>`;
      return;
    }
    const known = routes.has(p.callsign);
    const list = routes.get(p.callsign);
    const leg = list ? matchLeg(list, p) : null;
    const wait = !known && !ui.routeError ? "찾는 중…" : "아직 몰라요";
    const t = leg ? estimate(leg, p) : null;
    const row = (label, value, note = "") => `<div><dt>${label}${note}</dt><dd>${esc(value)}</dd></div>`;
    const about = ' <small>(어림)</small>';
    card.innerHTML = `
      <div class="sky-photo">${p.photo
        ? `${ui.planeImg(p.photo, { thumb: true, alt: `${p.typeName} 사진` })}<small>같은 종류 비행기 사진 (색깔은 다를 수 있어요)</small>`
        : '<span class="sky-noph" aria-hidden="true">✈️</span>'}</div>
      <h3 style="--airline:${p.airline.color}">${esc(p.airline.name)} <span>${esc(p.number)}</span></h3>
      <dl>
        ${row("비행기 기체", p.typeName)}
        ${row("항공사", p.airline.name)}
        ${row("편명", p.number)}
        ${row("출발지", leg ? airportName(leg.from) : wait)}
        ${row("도착지", leg ? airportName(leg.to) : wait)}
        ${row("출발 시간", t ? koreanTime(t.depart) : wait, about)}
        ${row("도착 시간", t ? koreanTime(t.arrive) : wait, about)}
      </dl>
      ${t ? '<p class="sky-note">시간은 거리와 빠르기로 계산한 한국 시간 어림값이에요.</p>' : ""}`;
  }

  async function select(hex) {
    ui.selected = hex;
    ui.routeError = false;
    ui.markers.forEach((el, h) => el.classList.toggle("on", h === hex));
    drawCard();
    ui.root.querySelector(".sky-side").scrollTop = 0;
    const p = ui.planes.get(hex);
    const opened = ui;
    try {
      await loadRoute(p.callsign);
    } catch (e) {
      if (ui === opened && ui.selected === hex) ui.routeError = true;
    }
    if (ui === opened && ui.selected === hex) drawCard();
  }

  // 지도를 누른 곳에서 가장 가까운 비행기. 겹쳐 있으면 같은 곳을 다시 누를 때 다음 비행기
  function tap(e) {
    if (e.detail === 0) { // 키보드로 누름
      const b = e.target.closest(".sky-plane");
      if (b) select(b.dataset.hex);
      return;
    }
    const near = [...ui.markers.values()].map((el) => {
      const r = el.getBoundingClientRect();
      return { hex: el.dataset.hex, d: Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY) };
    }).filter((n) => n.d < 30).sort((a, b) => a.d - b.d);
    if (!near.length) return;
    const at = near.findIndex((n) => n.hex === ui.selected);
    select(near[(at + 1) % near.length].hex);
  }

  async function refresh() {
    const opened = ui;
    clearTimeout(ui.timer);
    if (ui.busy || document.hidden) return;
    ui.busy = true;
    const status = ui.root.querySelector(".sky-status");
    try {
      const r = await fetch("api/flights", { signal: ui.abort.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      if (ui !== opened) return;
      const list = toPlanes(data.flights);
      drawPlanes(list);
      drawCard();
      const from = ui.root.querySelector(".sky-from");
      from.textContent = data.source;
      from.href = data.home;
      const clock = new Date(data.time).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" });
      status.textContent = list.length
        ? `우리나라 비행기 ${list.length}대가 날고 있어요 · ${clock} 기준`
        : `지금은 보이는 우리나라 비행기가 없어요 · ${clock} 기준`;
    } catch (e) {
      if (ui !== opened) return;
      status.textContent = "비행기 정보를 가져오지 못했어요. 잠시 뒤에 다시 해 볼게요.";
    }
    ui.busy = false;
    ui.timer = setTimeout(refresh, REFRESH_MS);
  }

  function close() {
    if (!ui) return;
    clearTimeout(ui.timer);
    ui.abort.abort();
    document.removeEventListener("visibilitychange", ui.onShow);
    document.removeEventListener("keydown", ui.onKey);
    document.body.style.overflow = "";
    ui.root.remove();
    ui = null;
  }

  // planeImg: app.js의 비행기 사진 그리기, onClose: 닫기를 눌렀을 때 할 일
  function open({ planeImg, onClose }) {
    close();
    const root = document.createElement("div");
    root.className = "sky-overlay";
    root.innerHTML = template();
    document.body.appendChild(root);
    document.body.style.overflow = "hidden";
    ui = { root, planeImg, planes: new Map(), markers: new Map(), selected: null, abort: new AbortController() };
    ui.onShow = () => { if (!document.hidden) refresh(); };
    ui.onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("visibilitychange", ui.onShow);
    document.addEventListener("keydown", ui.onKey);
    root.querySelector(".sky-close").addEventListener("click", onClose);
    root.querySelector(".sky-map").addEventListener("click", tap);
    root.querySelectorAll(".sky-view").forEach((b) => b.addEventListener("click", () => setView(Number(b.dataset.view))));
    setView(0);
    drawCard();
    root.querySelector(".sky-close").focus();
    refresh();
  }

  window.SkyMap = { open, close };
})();
