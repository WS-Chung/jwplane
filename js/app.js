/*
  하늘 친구들 - 화면 그리기와 화면 이동
  주소 뒤 # 로 화면을 나눠요.
    #/                 처음 화면
    #/fighters         전투기 목록,  #/fighters/kf21  전투기 자세히
    #/airliners        여객기 목록,  #/airliners/a380 여객기 자세히
    #/job/pilot/2      직업 (pilot, controller, mechanic) 의 2번째 장
    #/size/3           크기 비교 3번째 비행기
    #/size/vs/f16/b747 골라서 비교하기 (고른 비행기 2대)
*/
(function () {
  "use strict";

  const P = window.PLANES;
  const C = window.COUNTRIES;
  const J = window.JOBS;
  const META = window.IMAGE_META || { canvas: { w: 1600, h: 800 }, planes: {} };

  const app = document.getElementById("app");
  const titleEl = document.getElementById("page-title");

  // 아이에게 익숙한 것과 비교하기 위한 기준값
  const CAR_SPEED = 100;    // 고속도로 자동차 시속 100km
  const SOUND_SPEED = 1225; // 소리 빠르기 시속 약 1,225km
  const BUS_SEATS = 45;     // 버스 한 대 = 45명
  const BUS_LENGTH = 12;    // 버스 한 대 길이 = 12m
  const FLOOR_HEIGHT = 2.8; // 아파트 한 층 높이 = 2.8m
  // 크기 비교 화면 활주로 오른쪽 아래, 아이들 바로 왼쪽에 서 있는 아빠차 (흰색 쏘렌토 하이브리드, 길이 4.8m)
  const CAR = { id: "sorento", name: "아빠차", length: 4.8 };
  // 크기 비교 화면 활주로 위에 나란히 서 있는 아이들 (이 페이지를 보는 아이 이름과 키)
  const KIDS = [
    { name: "정우", height: 1.2, cls: "boy", svg: "" },   // 남자아이 120cm
    { name: "정연", height: 1.1, cls: "girl", svg: "" },  // 여자아이 110cm
  ];
  const MAX_SPEED = Math.max(...Object.values(P).map((p) => p.speed));
  // 처음 화면 직업 카드 순서 (항공 유도원은 조종사와 관제사 사이)
  const JOB_KEYS = ["pilot", "marshaller", "controller", "mechanic"];

  let nav = null;     // 지금 화면의 ◀ ▶ 동작 (키보드·밀기에서 사용)
  let cleanup = null; // 화면을 떠날 때 정리할 일

  // ───────── 작은 도우미 ─────────
  const imgSrc = (id, thumb) => `images/planes/${thumb ? "thumbs/" : ""}${id}.png`;
  const fmt = (n) => n.toLocaleString("ko-KR");
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const flag = (code) => `<img class="flag" src="${C[code].flag}" alt="${C[code].name} 국기">`;
  // 여러 나라가 힘을 모아 만든 비행기는 그 나라 국기를 모두(최대 4개) 나란히
  const flags = (p) => `<span class="flags" data-n="${Math.min(4, p.country.length)}">${p.country.slice(0, 4).map(flag).join("")}</span>`;
  // 메뉴별 테마 색 (처음 화면 순서대로 빨·주·노·초·파·남·보, 색은 css의 --c-…)
  // 노랑·하늘색처럼 밝은 색은 그 위에 쓰는 글씨를 진하게(--c-…-ink), 흰 바탕 위 글씨는 조금 진한 색(--c-…-text)으로
  const theme = (name) => `--accent:var(--c-${name});--accent-ink:var(--c-${name}-ink, #fff);--accent-text:var(--c-${name}-text, var(--c-${name}))`;
  // 낱말 끝 받침에 맞는 조사 붙이기: josa("조종사", "이", "가") → "조종사가", josa("항공 유도원", "이", "가") → "항공 유도원이"
  const josa = (word, withFinal, withoutFinal) => {
    const c = word.charCodeAt(word.length - 1);
    const hasFinal = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
    return word + (hasFinal ? withFinal : withoutFinal);
  };
  const countryName = (p) => p.countryText || p.country.map((c) => C[c].name).join("·");
  const listOf = (kind) => (kind === "fighters" ? window.FIGHTERS : window.AIRLINERS);
  // 목록 카드 이름: 낱말 중간(E195-E2)에서 줄이 바뀌지 않게 낱말마다 묶고,
  // 뒤에 붙는 짧은 말(II, XL, 8)은 앞 낱말에, 앞의 짧은 말(보잉, 코맥)은 뒤 낱말에 붙임
  const cardName = (name) => name.split(" ").reduce((groups, word, i) => {
    const last = groups[groups.length - 1];
    const tail = /^[A-Za-z0-9]{1,2}$/.test(word);
    const head = i === 1 && last.length <= 2;
    if (last && (tail || head)) groups[groups.length - 1] = `${last} ${word}`;
    else groups.push(word);
    return groups;
  }, []).map((g) => `<span class="w">${g}</span>`).join(" ");
  const box = (id) => META.planes[id] || { x: 0, y: 0, w: META.canvas.w, h: META.canvas.h };

  // 1600x800 캔버스 중 기체가 있는 부분만 보이게 잘라서 그리기 (원본 그림은 그대로, 보여주는 크기만 다르게)
  function planeImg(id, { thumb = false, alt = "", width = "", cls = "" } = {}) {
    const b = box(id);
    const cw = META.canvas.w;
    const r = (b.w / b.h).toFixed(4);
    const imgStyle = `width:${(cw / b.w) * 100}%;left:${(-b.x / b.w) * 100}%;top:${(-b.y / b.h) * 100}%`;
    return `<span class="crop ${cls}" style="--r:${r};${width ? `width:${width}` : ""}">` +
      `<img src="${imgSrc(id, thumb)}" alt="${alt}" style="${imgStyle}"></span>`;
  }

  function setTitle(t) {
    titleEl.textContent = t;
    document.title = t === "하늘 친구들" ? "하늘 친구들 ✈️" : `${t} - 하늘 친구들`;
  }

  // ───────── 효과음 (소리 파일 없이 브라우저에서 바로 만들어요) ─────────
  // 누르는 것마다 짧은 "딸깍", 폭죽이 터질 때는 박수 소리.
  // 휴대폰은 화면을 누른 순간에만 소리를 낼 수 있어서, 첫 누름 때 소리 장치를 만들어 깨워 둬요.
  const Sound = {
    ctx: null,
    out: null,
    played: 0, // 자동 검사용: 소리를 몇 번 냈는지
    get() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        // 여러 소리가 겹쳐도 찢어지지 않게 마지막에 압축기
        this.out = this.ctx.createDynamicsCompressor();
        this.out.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    },
    // 딸깍: 스위치를 누를 때처럼 아주 짧은 '톡' 두 번 ("딸" → 0.025초 뒤 조금 작은 "깍"), 음높이 변화 없음
    clickBuf: null,
    click() {
      const ac = this.get();
      if (!ac) return;
      if (!this.clickBuf) {
        const sr = ac.sampleRate;
        const len = Math.floor(sr * 0.05);
        const buf = ac.createBuffer(1, len, sr);
        const d = buf.getChannelData(0);
        // 한 번의 '톡' = 순간적인 잡음(0.6ms) + 아주 짧게 울리는 딱딱한 소리(3~4ms)
        const tick = (at, ring, amp) => {
          const s = Math.floor(at * sr);
          for (let k = 0; s + k < len && k < sr * 0.012; k++) {
            const x = k / sr;
            const noise = (Math.random() * 2 - 1) * Math.exp(-x / 0.0006);
            const body = Math.sin(2 * Math.PI * ring * x) * Math.exp(-x / 0.0035);
            d[s + k] += amp * (0.7 * noise + 0.5 * body);
          }
        };
        tick(0, 2600, 0.9);      // 딸
        tick(0.025, 1700, 0.6);  // 깍
        this.clickBuf = buf;
      }
      const src = ac.createBufferSource();
      src.buffer = this.clickBuf;
      const hp = ac.createBiquadFilter(); // 낮은 웅웅거림은 빼고 또렷하게
      hp.type = "highpass";
      hp.frequency.value = 900;
      const g = ac.createGain();
      g.gain.value = 0.55;
      src.connect(hp).connect(g).connect(this.out);
      src.start();
      this.played++;
    },
    // 박수: 여러 사람이 손뼉 치는 소리를 짧은 잡음 덩어리로 흉내 (약 2.5초, 커졌다가 잦아듦)
    applause(sec = 2.5) {
      const ac = this.get();
      if (!ac) return;
      const sr = ac.sampleRate;
      const len = Math.floor(sr * sec);
      const buf = ac.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let person = 0; person < 14; person++) {
        const perSec = 4 + Math.random() * 2.5;     // 한 사람이 1초에 4~6번 손뼉
        const amp = 0.2 + Math.random() * 0.3;
        for (let t = Math.random() * 0.2; t < sec - 0.05; t += (0.8 + Math.random() * 0.4) / perSec) {
          const start = Math.floor(t * sr);
          const decay = sr * (0.006 + Math.random() * 0.008);
          for (let k = 0; k < decay * 4 && start + k < len; k++) d[start + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / decay);
        }
      }
      for (let k = 0; k < len; k++) {
        const x = k / len;
        d[k] *= Math.min(1, x * 10) * Math.min(1, (1 - x) * 2.5) * 0.3;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      const band = ac.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 1700;
      band.Q.value = 0.6;
      src.connect(band).connect(this.out);
      src.start();
      this.played++;
    },
    // ── 착륙 소리 (크기 비교에서 비행기가 내려와 달려올 때, 애니메이션과 같은 시간표) ──
    // 제트기: "슈우웅" 엔진 소리가 오른쪽에서 다가옴 → 바퀴 "끽!" + "쿵" → 역추진 "우와앙" → 엔진이 잦아들며 멈춤
    // 프로펠러기(prop): "부르릉" 프로펠러 소리 → 바퀴 "끽" + "쿵" → 힘을 빼며 "부르르…" 잦아듦
    // 작은 비행기일수록 높고 가벼운 소리, 큰 비행기일수록 낮고 묵직한 소리
    noiseBuf: null,
    noise(ac) {
      if (!this.noiseBuf) {
        const len = ac.sampleRate * 2;
        this.noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let k = 0; k < len; k++) d[k] = Math.random() * 2 - 1;
      }
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      return src;
    },
    landed: 0,       // 자동 검사용: 착륙 소리를 몇 번 냈는지
    lastLanding: "", // 자동 검사용: 마지막 착륙 소리 종류 (jet / prop)
    landing({ prop = false, length = 40, dur = 3, touch = 0.47, rollEnd = 0.55 } = {}) {
      // 아직 한 번도 누르지 않아 소리 장치가 없으면 조용히 (휴대폰은 누른 뒤에만 소리를 낼 수 있음)
      if (!this.ctx) return null;
      const ac = this.get();
      const t0 = ac.currentTime + 0.02;
      const T = t0 + dur * touch;       // 바퀴가 땅에 닿는 때
      const N = t0 + dur * rollEnd;     // 앞바퀴를 내리는 때
      const end = t0 + dur;             // 가운데에 멈추는 때
      const k = clamp(Math.pow(40 / length, 0.35), 0.75, 1.45); // 작을수록 높은 소리
      const nodes = [];
      const add = (n) => (nodes.push(n), n);

      // 전체 음량(다가오며 커지고, 멈출 때 잦아듦) → 멈춤용 음량 → 좌우(오른쪽에서 가운데로)
      const LOUD = 1.5;
      const master = ac.createGain();
      master.gain.setValueAtTime(0, t0);
      master.gain.linearRampToValueAtTime(LOUD, t0 + 0.6);
      master.gain.setValueAtTime(LOUD, end - 0.7);
      master.gain.exponentialRampToValueAtTime(0.0001, end + 0.4);
      const kill = ac.createGain();
      let last = master.connect(kill);
      if (ac.createStereoPanner) {
        const pan = ac.createStereoPanner();
        pan.pan.setValueAtTime(0.8, t0);
        pan.pan.linearRampToValueAtTime(0.15, T);
        pan.pan.linearRampToValueAtTime(0, end);
        last = last.connect(pan);
      }
      last.connect(this.out);

      const env = (param, points) => points.forEach(([t, v], n) => (n ? param.linearRampToValueAtTime(v, t) : param.setValueAtTime(v, t)));
      const stopAt = end + 0.5;

      if (prop) {
        // 프로펠러: 톱니 모양 소리 두 겹(부르릉) + 바람 소리
        const f0 = 62 * k;
        [[1, 0.13], [2.004, 0.05]].forEach(([mul, vol]) => {
          const osc = add(ac.createOscillator());
          osc.type = "sawtooth";
          env(osc.frequency, [[t0, f0 * mul * 1.08], [T, f0 * mul], [T + 0.5, f0 * mul * 0.78], [end, f0 * mul * 0.62]]);
          const lp = ac.createBiquadFilter();
          lp.type = "lowpass";
          lp.frequency.value = 900;
          const g = ac.createGain();
          env(g.gain, [[t0, vol], [T, vol], [T + 0.5, vol * 0.7], [end, vol * 0.4]]);
          osc.connect(lp).connect(g).connect(master);
          osc.start(t0);
          osc.stop(stopAt);
        });
        const air = add(this.noise(ac));
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1000 * k;
        const g = ac.createGain();
        env(g.gain, [[t0, 0.05], [T, 0.06], [end, 0.015]]);
        air.connect(lp).connect(g).connect(master);
        air.start(t0);
        air.stop(stopAt);
      } else {
        // 제트 엔진 웅웅 소리(잡음을 낮게 거른 것): 다가옴 → 바퀴 닿은 뒤 역추진으로 크게 → 잦아듦
        const roar = add(this.noise(ac));
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        env(lp.frequency, [[t0, 750 * k], [T, 550 * k], [T + 0.35, 1500 * k], [T + 0.9, 1200 * k], [end, 380 * k]]);
        const g = ac.createGain();
        env(g.gain, [[t0, 0.24], [T, 0.2], [T + 0.4, 0.42], [T + 0.9, 0.36], [end, 0.05]]);
        roar.connect(lp).connect(g).connect(master);
        roar.start(t0);
        roar.stop(stopAt);
        // 엔진이 도는 높은 "슈우웅" 소리 두 겹 (살짝 어긋나게 해서 웅웅 맥놀이)
        [1, 1.013].forEach((mul) => {
          const osc = add(ac.createOscillator());
          osc.type = "triangle";
          const f = 2700 * k * mul;
          env(osc.frequency, [[t0, f], [T, f * 0.9], [T + 0.4, f * 1.06], [end, f * 0.62]]);
          const wg = ac.createGain();
          env(wg.gain, [[t0, 0.03], [T, 0.026], [T + 0.4, 0.04], [end, 0.004]]);
          osc.connect(wg).connect(master);
          osc.start(t0);
          osc.stop(stopAt);
        });
      }

      // 바퀴가 땅에 닿을 때: 고무 바퀴 "끽!"(짧은 높은 잡음) + "쿵"(낮은 소리). 앞바퀴는 작게 한 번 더
      const touchdown = (at, amp) => {
        const chirp = add(this.noise(ac));
        const bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1800 * Math.sqrt(k);
        bp.Q.value = 2.5;
        const cg = ac.createGain();
        cg.gain.setValueAtTime(0.0001, at);
        cg.gain.exponentialRampToValueAtTime(0.32 * amp, at + 0.015);
        cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
        chirp.connect(bp).connect(cg).connect(master);
        chirp.start(at);
        chirp.stop(at + 0.2);
        const thump = add(ac.createOscillator());
        thump.type = "sine";
        thump.frequency.setValueAtTime(75, at);
        thump.frequency.exponentialRampToValueAtTime(38, at + 0.18);
        const tg = ac.createGain();
        tg.gain.setValueAtTime(0.0001, at);
        tg.gain.exponentialRampToValueAtTime(0.55 * amp, at + 0.01);
        tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        thump.connect(tg).connect(master);
        thump.start(at);
        thump.stop(at + 0.25);
      };
      touchdown(T, prop ? 0.6 : 1);
      touchdown(N, prop ? 0.3 : 0.45);

      this.played++;
      this.landed++;
      this.lastLanding = prop ? "prop" : "jet";
      // 다음 장으로 넘기면 짧게 잦아들며 멈춤
      return {
        stop() {
          const now = ac.currentTime;
          kill.gain.setTargetAtTime(0, now, 0.04);
          nodes.forEach((n) => { try { n.stop(now + 0.3); } catch { /* 이미 멈춤 */ } });
        },
      };
    },
    init() {
      // 버튼·링크·카드·점·체크 상자를 누를 때마다 딸깍
      // 단, data-quiet 안의 버튼(크기 비교 ◀ ▶·점·처음부터)은 조용히: 바로 착륙 소리가 나서 겹쳐 들리지 않게
      const quiet = (el) => !!el.closest("[data-quiet]");
      document.addEventListener("pointerdown", (e) => {
        if (e.button > 0) return;
        const hit = e.target.closest("button, a, label, input");
        if (hit && !quiet(hit)) this.click();
      }, true);
      // 키보드로 누를 때(Enter·Space)도
      document.addEventListener("keydown", (e) => {
        const hit = (e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("button, a");
        if (hit && !quiet(hit)) this.click();
      }, true);
    },
  };
  // 자동 검사용: 소리를 낸 횟수, 그리고 착륙 소리를 스피커 대신 메모리에 그려서 0.1초마다의 소리 크기를 잼
  window.SkySound = {
    played: () => Sound.played,
    landed: () => Sound.landed,
    lastLanding: () => Sound.lastLanding,
    async measureLanding(opts) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC) return null;
      const sr = 22050;
      const off = new OAC(2, sr * 4, sr);
      const keep = { ctx: Sound.ctx, out: Sound.out, noiseBuf: Sound.noiseBuf, get: Sound.get };
      Object.assign(Sound, { ctx: off, out: off.destination, noiseBuf: null, get: () => off });
      try { Sound.landing(opts); } finally { Object.assign(Sound, keep); }
      const buf = await off.startRendering();
      const [l, r] = [buf.getChannelData(0), buf.getChannelData(1)];
      const step = sr / 10;
      const rms = [], side = [];
      let peak = 0, bad = false;
      for (let s = 0; s + step <= l.length; s += step) {
        let sum = 0, sl = 0, srr = 0;
        for (let k = s; k < s + step; k++) {
          if (!Number.isFinite(l[k]) || !Number.isFinite(r[k])) bad = true;
          sum += (l[k] * l[k] + r[k] * r[k]) / 2; sl += l[k] * l[k]; srr += r[k] * r[k];
          peak = Math.max(peak, Math.abs(l[k]), Math.abs(r[k]));
        }
        rms.push(+Math.sqrt(sum / step).toFixed(4));
        side.push(+(Math.sqrt(srr / step) - Math.sqrt(sl / step)).toFixed(4)); // +면 오른쪽이 더 큼
      }
      return { rms, side, peak: +peak.toFixed(3), bad };
    },
  };

  // ───────── 약속 도장 저장 (브라우저에 보관) ─────────
  const Store = {
    key: "skyfriends.promises.v1",
    get() {
      try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch { return {}; }
    },
    set(v) {
      try { localStorage.setItem(this.key, JSON.stringify(v)); } catch { /* 저장이 안 되는 환경이면 무시 */ }
    },
  };
  const hasBadge = (key, done = Store.get()) => (done[key] || []).length >= J[key].promises.length;

  // 폭죽 + 박수 소리 (고르기 우승, 배지 받기)
  function confetti(n = 36) {
    Sound.applause();
    const items = ["🎉", "✨", "⭐", "🎈", "✈️", "💙"];
    for (let k = 0; k < n; k++) {
      const s = document.createElement("span");
      s.className = "confetti";
      s.textContent = items[k % items.length];
      s.style.left = Math.random() * 100 + "vw";
      s.style.animationDuration = 2.2 + Math.random() * 2 + "s";
      s.style.animationDelay = Math.random() * 0.8 + "s";
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 5200);
    }
  }

  // ───────── 처음 화면 ─────────
  function menuCard(href, themeName, art, title, sub, artClass = "") {
    return `<a class="menu-card" href="${href}" style="${theme(themeName)}">
      <span class="menu-art ${artClass}" aria-hidden="true">${art}</span>
      <span class="menu-title">${title}</span>
      <span class="menu-sub">${sub}</span>
    </a>`;
  }

  function viewHome() {
    setTitle("하늘 친구들");
    const done = Store.get();
    const jobCards = JOB_KEYS.map((k) =>
      menuCard(`#/job/${k}`, k, `<span class="emoji">${J[k].emoji}</span>`, J[k].easy, `${josa(J[k].title, "이", "가")} 하는 일`)
    ).join("");
    app.innerHTML = `
      <section class="home">
        <div class="hero"><h2>하늘 친구들</h2></div>
        <div class="menu-group">
          <h3 class="menu-group-title">✈️ 비행기랑 놀기</h3>
          <nav class="menu-grid" aria-label="비행기 메뉴">
            ${menuCard("#/fighters", "fighter", planeImg("t50b", { thumb: true }), "하늘을 지키는 비행기", "전투기 구경")}
            ${menuCard("#/airliners", "airliner", planeImg("a380", { thumb: true }), "사람을 태우는 비행기", "여객기 구경")}
            ${menuCard("#/size", "size", planeImg("c172", { thumb: true, width: "16%" }) + planeImg("a380", { thumb: true, width: "72%" }), "누가 누가 클까?", "비행기 크기 비교", "size-art")}
            ${menuCard("#/cup", "cup", vsArt("f16", "a380", true), "최고의 비행기 고르기", "누가 더 멋있나?", "vs-art")}
          </nav>
        </div>
        <div class="menu-group">
          <h3 class="menu-group-title">🧑‍✈️ 하늘에서 일하는 사람들을 알아봐요</h3>
          <nav class="menu-grid" aria-label="직업 메뉴">${jobCards}</nav>
        </div>
        <div class="badge-shelf" aria-label="내 배지">
          <h3>🏅 내 배지</h3>
          ${JOB_KEYS.map((k) => `
            <div class="badge ${hasBadge(k, done) ? "earned" : ""}">
              <span class="medal" aria-hidden="true">${J[k].badge.emoji}</span>
              <span>${hasBadge(k, done) ? J[k].badge.name : "아직 없어요"}</span>
            </div>`).join("")}
        </div>
      </section>`;
  }

  // 비행기 두 대가 마주 보는 "VS" 그림 (왼쪽 비행기는 오른쪽을 보도록 뒤집음)
  function vsArt(leftId, rightId, thumb = false) {
    return planeImg(leftId, { thumb, cls: "mirror", width: "42%" }) +
      `<b class="vs-mark" aria-hidden="true">VS</b>` +
      planeImg(rightId, { thumb, width: "42%" });
  }

  // ───────── 비행기 목록 ─────────
  function viewGallery(kind) {
    const fighter = kind === "fighters";
    const title = fighter ? "하늘을 지키는 비행기" : "사람을 태우는 비행기";
    setTitle(title);
    app.innerHTML = `
      <section class="gallery">
        <h2 class="section-title">${fighter ? "🛡️" : "✈️"} ${title} <small>${fighter ? "전투기" : "여객기"}</small></h2>
        <p class="rotate-hint">📱 휴대폰을 옆으로 돌리면 더 크게 보여요</p>
        <div class="card-grid">
          ${listOf(kind).map((id) => `
            <a class="plane-card" href="#/${kind}/${id}" aria-label="${P[id].name}">
              <span class="thumb-box">${planeImg(id, { thumb: true })}</span>
              <span class="name">${flags(P[id])}<span class="nm">${cardName(P[id].name)}</span></span>
            </a>`).join("")}
        </div>
      </section>`;
  }

  // ───────── 비행기 자세히 ─────────
  function peopleFact(p, fighter) {
    if (p.cargo) {
      return { icons: "🧑‍✈️🧑‍✈️📦", big: `조종사 ${p.people}명`, small: "사람 대신 커다란 짐을 실어요" };
    }
    if (fighter || p.people <= 4) {
      const who = fighter ? "조종사" : "";
      return { icons: (fighter ? "🧑‍✈️" : "🧑").repeat(p.people), big: `${who} ${p.people}명`.trim(), small: "" };
    }
    const bus = Math.max(1, Math.round(p.people / BUS_SEATS));
    // 정확한 좌석 수 대신 10명 단위 어림수로 (예: 407 → 410명, 189 → 190명). "약"은 붙이지 않음
    const n = Math.round(p.people / 10) * 10;
    return { icons: "🚌".repeat(Math.min(bus, 10)), big: `${fmt(n)}명`, small: `버스 ${bus}대에 탄 사람만큼` };
  }

  function speedFact(p) {
    const times = Math.max(1, Math.round(p.speed / CAR_SPEED));
    const sonic = p.speed > SOUND_SPEED;
    return {
      big: `자동차보다 ${times}배 빨라요`,
      small: `시속 ${fmt(p.speed)}km`,
      sonic,
    };
  }

  function viewDetail(kind, id) {
    const list = listOf(kind);
    const i = list.indexOf(id);
    if (i < 0) { location.replace(`#/${kind}`); return; }
    const p = P[id];
    const prevId = list[(i - 1 + list.length) % list.length];
    const nextId = list[(i + 1) % list.length];
    setTitle(p.name);

    app.innerHTML = `
      <section class="detail" style="${theme(kind === "fighters" ? "fighter" : "airliner")}">
        <button class="nav-arrow prev" aria-label="앞 비행기">◀</button>
        <article class="detail-card">${detailCardHtml(kind, id)}</article>
        <button class="nav-arrow next" aria-label="다음 비행기">▶</button>
        <div class="detail-counter">
          <div class="dots" role="group" aria-label="몇 번째 비행기인지">
            ${list.map((x, k) => `<button class="dot ${k === i ? "on" : ""}" data-id="${x}" aria-label="${P[x].name}" ${k === i ? 'aria-current="true"' : ""}></button>`).join("")}
          </div>
          <a class="back-link" href="#/${kind}">처음으로</a>
        </div>
      </section>`;

    // 20대 중 설명이 가장 긴 비행기에 맞춰 카드 높이를 고정 (◀ ▶ 버튼이 흔들리지 않게)
    const card = app.querySelector(".detail-card");
    const lock = () => lockHeight(card, `detail/${kind}`, () => list.map((x) => detailCardHtml(kind, x)));
    lock();
    whenFontsReady(lock);
    window.addEventListener("resize", lock);
    cleanup = () => window.removeEventListener("resize", lock);

    // 빠르기 막대가 쭉 늘어나는 효과
    requestAnimationFrame(() => requestAnimationFrame(() => {
      app.querySelectorAll(".bar").forEach((b) => { b.style.width = Math.max(2, +b.dataset.w) + "%"; });
    }));
    // 다음/앞 비행기 사진 미리 불러오기
    [prevId, nextId].forEach((n) => { new Image().src = imgSrc(n); });

    nav = {
      prev: () => location.replace(`#/${kind}/${prevId}`),
      next: () => location.replace(`#/${kind}/${nextId}`),
    };
    app.querySelector(".prev").addEventListener("click", nav.prev);
    app.querySelector(".next").addEventListener("click", nav.next);
    // 점을 누르면 그 비행기로 바로
    app.querySelectorAll(".detail-counter .dot").forEach((d) => d.addEventListener("click", () => location.replace(`#/${kind}/${d.dataset.id}`)));
  }

  // 자세히 보기 카드 안쪽 (사진, 이름, 몇 명·빠르기·나라, 특징)
  function detailCardHtml(kind, id) {
    const p = P[id];
    const people = peopleFact(p, kind === "fighters");
    const speed = speedFact(p);
    const chips = [
      p.airline ? `<span class="chip">✈️ ${p.airline}</span>` : "",
      p.tag ? `<span class="chip hot">⭐ ${p.tag}</span>` : "",
    ].join("");
    return `
          <div class="detail-photo">${planeImg(id, { alt: `${p.name} 사진` })}</div>
          <h2 class="detail-name">${p.name}</h2>
          <p class="detail-nick">${p.nick}</p>
          ${chips ? `<div class="chips">${chips}</div>` : ""}
          <div class="facts">
            <div class="fact">
              <div class="fact-q">👥 몇 명이 타요?</div>
              <div class="fact-icons" aria-hidden="true">${people.icons}</div>
              <div class="fact-big">${people.big}</div>
              ${people.small ? `<div class="fact-small">${people.small}</div>` : ""}
            </div>
            <div class="fact">
              <div class="fact-q">⚡ 얼마나 빨라요?</div>
              <div class="speed-race" aria-hidden="true">
                <span class="who">🚗</span><span class="track"><span class="bar car" data-w="${(CAR_SPEED / MAX_SPEED) * 100}"></span></span>
                <span class="who">✈️</span><span class="track"><span class="bar" data-w="${(p.speed / MAX_SPEED) * 100}"></span></span>
              </div>
              <div class="fact-big">${speed.big}</div>
              <div class="fact-small">${speed.small}</div>
              ${speed.sonic ? `<span class="sonic">💨 소리보다 빨라요!</span>` : ""}
            </div>
            <div class="fact">
              <div class="fact-q">🌏 어느 나라에서 만들었어요?</div>
              <div class="fact-flags ${p.country.length >= 3 ? "many" : ""}">${p.country.slice(0, 4).map(flag).join("")}</div>
              <div class="fact-big">${countryName(p)}</div>
            </div>
          </div>
          <p class="detail-feature">⭐ ${p.feature}</p>`;
  }

  // ───────── 넘기기 화면 카드 높이 고정 ─────────
  // 장마다 글 길이가 달라 카드 높이가 바뀌면 ◀ ▶ 버튼이 위아래로 흔들려요. 그래서 같은 화면의 모든 장을
  // 보이지 않는 곳에 한 번씩 그려 보고, 가장 긴 장의 높이를 카드의 최소 높이로 정해요.
  // (화면 폭·높이·글꼴 준비 상태마다 한 번만 재고 기억해 둠)
  const heightCache = new Map();
  // 창 크기는 그대로인데 칸 폭만 바뀌는 경우(스크롤바가 나중에 생기는 등)에도 다시 재도록 지켜봄
  const lockedEls = new Map(); // 요소 → { key, variants, w }
  const lockWatch = window.ResizeObserver ? new ResizeObserver((entries) => {
    for (const { target: el } of entries) {
      const info = lockedEls.get(el);
      if (!info) continue;
      if (!el.isConnected) { lockWatch.unobserve(el); lockedEls.delete(el); continue; }
      if (el.offsetWidth !== info.w) lockHeight(el, info.key, info.variants);
    }
  }) : null;
  function lockHeight(el, key, variants) {
    for (const old of lockedEls.keys()) {
      if (!old.isConnected) { lockWatch?.unobserve(old); lockedEls.delete(old); }
    }
    if (!el || !el.isConnected) return;
    const w = el.offsetWidth; // 커지는 애니메이션(transform) 영향을 받지 않는 실제 폭
    lockedEls.set(el, { key, variants, w });
    lockWatch?.observe(el);
    const ck = `${key}|${w}|${innerHeight}|${document.fonts ? document.fonts.status : ""}`;
    if (!heightCache.has(ck)) {
      const probe = el.cloneNode(false);
      probe.removeAttribute("id");
      probe.setAttribute("aria-hidden", "true");
      Object.assign(probe.style, { position: "absolute", left: "-10000px", top: "0", width: `${w}px`,
        minHeight: "", visibility: "hidden", pointerEvents: "none", animation: "none" });
      el.parentNode.appendChild(probe);
      let max = 0;
      for (const html of variants()) {
        // 재기만 하는 그림은 내려받지 않게 (크기는 CSS가 정함)
        probe.innerHTML = html.replace(/ src="images\/planes\/[^"]*"/g, "");
        max = Math.max(max, probe.offsetHeight);
      }
      probe.remove();
      heightCache.set(ck, max);
    }
    el.style.minHeight = `${heightCache.get(ck)}px`;
  }
  function whenFontsReady(fn) {
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(fn);
  }

  // ───────── 넘기기 화면 공통 (점, 화살표) ─────────
  function slideNav(count) {
    return `<div class="slide-nav">
      <button class="nav-arrow prev" aria-label="앞 장">◀</button>
      <div class="dots">${Array.from({ length: count }, (_, k) => `<button class="dot" data-k="${k}" aria-label="${k + 1}번째 장"></button>`).join("")}</div>
      <button class="nav-arrow next" aria-label="다음 장">▶</button>
    </div>`;
  }

  function bindSlideNav(root, count, show, getIndex) {
    const prev = root.querySelector(".slide-nav .prev");
    const next = root.querySelector(".slide-nav .next");
    const dots = [...root.querySelectorAll(".dot")];
    prev.addEventListener("click", () => show(getIndex() - 1));
    next.addEventListener("click", () => show(getIndex() + 1));
    dots.forEach((d) => d.addEventListener("click", () => show(+d.dataset.k)));
    return (i) => {
      prev.disabled = i <= 0;
      next.disabled = i >= count - 1;
      dots.forEach((d, k) => d.classList.toggle("on", k === i));
    };
  }

  // ───────── 직업 ─────────
  const jobSlides = (key) => [
    { type: "intro" },
    ...J[key].scenes.map((s, n) => ({ type: "scene", s, n })),
    { type: "promise" }, // 나도 될래요! (학교·시험 같은 어른 이야기 대신 오늘부터 할 수 있는 약속만)
  ];

  function viewJob(key, start) {
    const j = J[key];
    const slides = jobSlides(key);
    let i = clamp(start, 0, slides.length - 1);
    setTitle(`${j.title} · ${j.easy}`);
    app.innerHTML = `<section class="slides" style="${theme(key)}"><div id="slide"></div>${slideNav(slides.length)}</section>`;
    const holder = app.querySelector("#slide");
    const updateNav = bindSlideNav(app, slides.length, (n) => show(n), () => i);

    function render(sl) {
      if (sl.type === "intro") {
        return {
          html: `<div class="slide-kicker">누구예요?</div>
            ${j.photo
              ? `<figure class="job-photo">
                  <img src="${j.photo}" alt="${j.photoCaption}">
                  <span class="job-photo-emoji" aria-hidden="true">${j.emoji}</span>
                  <figcaption>${j.photoCaption}</figcaption>
                </figure>`
              : `<div class="slide-emoji" aria-hidden="true">${j.emoji}</div>`}
            <h2 class="slide-title">${j.title}</h2>
            <p class="slide-sub">${j.easy}</p>
            <p class="slide-text">${j.intro}</p>`,
        };
      }
      if (sl.type === "scene") {
        return {
          html: `<div class="slide-kicker">이럴 때 이런 일을 해요 (${sl.n + 1}/${j.scenes.length})</div>
            <div class="slide-emoji" aria-hidden="true">${sl.s.emoji}</div>
            <h2 class="slide-title">${sl.s.title}</h2>
            <p class="slide-text">${sl.s.text}</p>`,
        };
      }
      const done = Store.get()[key] || [];
      return {
        html: `<div class="slide-kicker">나도 될래요!</div>
          <h2 class="slide-title">${josa(j.title, "이", "가")} 되고 싶다면!</h2>
          <p class="promise-hint">약속할 수 있으면 눌러서 도장을 꾹 찍어요 👆</p>
          <div class="promise-grid">
            ${j.promises.map((pr, n) => `
              <button class="promise ${done.includes(n) ? "done" : ""}" data-n="${n}" aria-pressed="${done.includes(n)}">
                <span class="p-emoji" aria-hidden="true">${pr.emoji}</span>
                <span><span class="p-title">${pr.title}</span>${pr.text}</span>
                <span class="stamp" aria-hidden="true">약속!</span>
              </button>`).join("")}
          </div>`,
      };
    }

    function bindPromises() {
      holder.querySelectorAll(".promise").forEach((btn) => {
        btn.addEventListener("click", () => {
          const n = +btn.dataset.n;
          const all = Store.get();
          const had = hasBadge(key, all);
          const set = new Set(all[key] || []);
          if (set.has(n)) set.delete(n); else set.add(n);
          all[key] = [...set];
          Store.set(all);
          const on = set.has(n);
          btn.classList.toggle("done", on);
          btn.setAttribute("aria-pressed", on);
          if (!had && hasBadge(key, all)) celebrate(key);
        });
      });
    }

    function show(n) {
      i = clamp(n, 0, slides.length - 1);
      const r = render(slides[i]);
      holder.innerHTML = `<div class="slide-card">${r.html}</div>`;
      lock();
      if (slides[i].type === "promise") bindPromises();
      updateNav(i);
      history.replaceState(null, "", `#/job/${key}/${i}`);
    }
    // 이 직업의 모든 장 중 가장 긴 장에 맞춰 카드 높이 고정 (◀ ▶ 버튼이 흔들리지 않게)
    const lock = () => lockHeight(holder.firstElementChild, `job/${key}`, () => slides.map((sl) => render(sl).html));

    nav = { prev: () => show(i - 1), next: () => show(i + 1) };
    show(i);
    whenFontsReady(lock);
    window.addEventListener("resize", lock);
    cleanup = () => window.removeEventListener("resize", lock);
  }

  function celebrate(key) {
    const j = J[key];
    confetti();
    const box = document.createElement("div");
    box.className = "celebrate";
    box.setAttribute("style", theme(key));
    box.innerHTML = `<div class="celebrate-box" role="dialog" aria-label="배지 받기">
      <div class="medal-big" aria-hidden="true">${j.badge.emoji}</div>
      <h2>${josa(j.badge.name, "을", "를")} 받았어요!</h2>
      <p>약속을 모두 지키면 멋진 ${josa(j.title, "이", "가")} 될 수 있어요.</p>
      <button class="big-btn">고마워요!</button>
    </div>`;
    box.querySelector("button").addEventListener("click", () => box.remove());
    document.body.appendChild(box);
    box.querySelector("button").focus();
  }

  // ───────── 누가 누가 클까? (크기 비교) ─────────
  const SIZE_NOTES = {
    c172: "제일 작은 비행기부터 출발! 활주로 위에 서 있는 정우와 정연이도 찾아보세요.",
    atr72: "이제부터는 사람을 태우는 비행기예요!",
    concorde: "길쭉하고 날씬하죠? 그래서 키는 작아요.",
    b747: "엄청 크죠? 그런데 아직 하나 더 남았어요!",
    a380: "짜잔! 세상에서 제일 큰 비행기예요! 747과 길이는 비슷하지만 키가 훨씬 크고, 2층이에요!",
  };

  // 아이 그림 (가로 40 × 세로 100 칸). 정우: 짧은 머리·파란 티셔츠, 정연: 양갈래 머리·분홍 원피스
  KIDS[0].svg = `<svg viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="10.5" y="60" width="8" height="36" rx="4" fill="#3d5a80"/>
      <rect x="21.5" y="60" width="8" height="36" rx="4" fill="#3d5a80"/>
      <ellipse cx="14" cy="97" rx="5.5" ry="3" fill="#2b2b2b"/>
      <ellipse cx="26" cy="97" rx="5.5" ry="3" fill="#2b2b2b"/>
      <path d="M8 34 Q20 24 32 34 L30 63 L10 63 Z" fill="#4f8ef7"/>
      <rect x="3.5" y="34" width="5" height="22" rx="2.5" fill="#ffcf9e" transform="rotate(8 6 34)"/>
      <rect x="31.5" y="34" width="5" height="22" rx="2.5" fill="#ffcf9e" transform="rotate(-8 34 34)"/>
      <circle cx="20" cy="14" r="11" fill="#ffcf9e"/>
      <path d="M8.8 13 Q9 2 20 2 Q31 2 31.2 13 Q27 7.5 20 8.5 Q13 7.5 8.8 13 Z" fill="#3b2a20"/>
      <circle cx="16" cy="15" r="1.4" fill="#2b2b2b"/><circle cx="24" cy="15" r="1.4" fill="#2b2b2b"/>
      <path d="M16.5 19 Q20 21.5 23.5 19" stroke="#c0573e" stroke-width="1.3" fill="none" stroke-linecap="round"/>
    </svg>`;
  KIDS[1].svg = `<svg viewBox="0 0 40 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="13" y="64" width="5" height="32" rx="2.5" fill="#ffcf9e"/>
      <rect x="22" y="64" width="5" height="32" rx="2.5" fill="#ffcf9e"/>
      <ellipse cx="15" cy="97" rx="5" ry="3" fill="#c2185b"/>
      <ellipse cx="25" cy="97" rx="5" ry="3" fill="#c2185b"/>
      <path d="M11 33 Q20 25 29 33 L36 68 L4 68 Z" fill="#ff7eb6"/>
      <rect x="4.5" y="34" width="4.5" height="20" rx="2.2" fill="#ffcf9e" transform="rotate(12 7 34)"/>
      <rect x="31" y="34" width="4.5" height="20" rx="2.2" fill="#ffcf9e" transform="rotate(-12 33 34)"/>
      <circle cx="5.5" cy="17" r="4.5" fill="#3b2a20"/><circle cx="34.5" cy="17" r="4.5" fill="#3b2a20"/>
      <circle cx="20" cy="15" r="11" fill="#ffcf9e"/>
      <path d="M8.8 15 Q8 2.5 20 3 Q32 2.5 31.2 15 Q29 9 24 8 Q21 11 14 10 Q10 11 8.8 15 Z" fill="#3b2a20"/>
      <circle cx="29" cy="6.5" r="3" fill="#ff4f9a"/>
      <circle cx="16" cy="16" r="1.4" fill="#2b2b2b"/><circle cx="24" cy="16" r="1.4" fill="#2b2b2b"/>
      <circle cx="13.5" cy="19.5" r="1.8" fill="#ffa4a4" opacity=".7"/><circle cx="26.5" cy="19.5" r="1.8" fill="#ffa4a4" opacity=".7"/>
      <path d="M17 20 Q20 22.5 23 20" stroke="#c0573e" stroke-width="1.3" fill="none" stroke-linecap="round"/>
    </svg>`;

  // 크기 비교 화면 위쪽: 제목 + "차례대로 보기 / 골라서 비교하기" 바꾸기 버튼 (+ 화면별 도구)
  function sizeTop(mode, extra = "") {
    const tab = (m, href, label) =>
      `<a class="mode-btn" href="${href}" ${mode === m ? 'aria-current="page"' : ""}>${label}</a>`;
    return `
      <div class="size-top">
        <h2 class="section-title">📏 누가 누가 클까? <small>비행기 크기 비교</small></h2>
        <div class="size-tools">
          <nav class="size-modes" aria-label="크기 비교 방법">
            ${tab("order", "#/size/0", "📏 차례대로 보기")}
            ${tab("vs", "#/size/vs", "👆 골라서 비교하기")}
          </nav>
          ${extra}
        </div>
      </div>`;
  }

  // 무대 크기와 비행기 목록으로 축척(1m = ppm px)을 정함. 목록에서 가장 큰 비행기가 무대에 꼭 맞도록
  // reserveM·reservePx: 오른쪽에 아빠차·아이들 자리를 남길 때 (골라서 비교하기)
  function stageScale(stage, ids, { reserveM = 0, reservePx = 0 } = {}) {
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    const groundH = Math.max(30, Math.round(H * 0.09));
    stage.style.setProperty("--ground-h", groundH + "px");
    const groundY = H - Math.round(groundH * 0.55);
    const usableH = groundY - 64; // 위쪽에 안내 문구 자리
    let ppm = Infinity;
    ids.forEach((id) => {
      const b = box(id);
      const L = P[id].length;
      ppm = Math.min(ppm, (W * 0.94 - reservePx) / (L + reserveM), usableH / ((L * b.h * squash(id)) / b.w));
    });
    return { W, groundY, ppm };
  }

  // 크기 비교 그림(차례대로 보기·골라서 비교하기)에서만: 747은 키(세로)만 92%로 눌러서 그림. 길이(가로)는 실제 비율 그대로.
  // 747 사진은 길이에 비해 키가 실제(19.4m)보다 크게 찍혀 있어서, 그대로 그리면 A380(24.1m)과 키가 비슷해 보이기 때문
  const SIZE_VIEW_SQUASH = { b747: 0.92 };
  const squash = (id) => SIZE_VIEW_SQUASH[id] || 1;

  // 차례대로 보기에서만: 마지막 A380을 1.04배로 조금 더 크게 그려서 "제일 크다"를 강조.
  // 축척(ppm)은 그대로 두고 그 비행기만 키움. 무대를 벗어나면 무대에 꼭 찰 만큼만 키움
  const SIZE_ORDER_GROW = { a380: 1.04 };
  function growToFit(id, { W, groundY, ppm }) {
    const want = SIZE_ORDER_GROW[id] || 1;
    if (want === 1) return 1;
    const b = box(id);
    const planeW = P[id].length * ppm;
    const planeH = (planeW * b.h * squash(id)) / b.w;
    const EDGE = 4; // 무대 가장자리와 띄우는 거리(px)
    return Math.max(1, Math.min(want, (W - 2 * EDGE) / planeW, (groundY - EDGE) / planeH));
  }

  // 비행기 그림(1600x800 캔버스)을 실제 길이 비율 크기로 무대 가운데(cx) 땅 위에 놓음. 기체 부분의 왼쪽 끝·폭을 돌려줌
  // grow: 그 비행기만 이만큼 더 크게 (growToFit)
  function placePlane(els, id, { W, groundY, ppm, cx = W / 2 }, grow = 1) {
    const b = box(id);
    const cw = META.canvas.w;
    const ch = META.canvas.h;
    const planeW = P[id].length * ppm * grow; // 화면에서 기체 길이(px), 모든 비행기가 실제 길이 비율 그대로
    const w = (planeW * cw) / b.w;            // 이미지 전체 폭(px)
    const h = ((w * ch) / cw) * squash(id);   // 이미지 전체 높이(px). 747만 세로로 눌림 (그림이 틀에 꽉 차게 늘어나서 같이 눌림)
    const left = cx - ((b.x + b.w / 2) / cw) * w;
    const top = groundY - ((b.y + b.h) / ch) * h;
    // 기울이고 키우는 기준점 = 기체 바닥 가운데 (바퀴가 땅에 닿는 자리)
    const origin = `${((b.x + b.w / 2) / cw) * 100}% ${((b.y + b.h) / ch) * 100}%`;
    els.forEach((el) => {
      el.style.left = left + "px";
      el.style.top = top + "px";
      el.style.width = w + "px";
      el.style.height = h + "px";
      el.style.transformOrigin = origin;
    });
    return { left: left + (b.x / cw) * w, width: planeW };
  }

  // 활주로 오른쪽 아래에 늘 같은 자리: [아빠차] [정우·정연]. 비행기와 같은 축척으로 그림
  function kidsHtml(hidden = false) {
    return `<div class="friends" id="kids" ${hidden ? "hidden" : ""}>
      <div class="dad-car"><span class="car-label">${CAR.name}</span>${planeImg(CAR.id, { thumb: true })}</div>
      <div class="kids">
        <span class="kids-label">${KIDS.map((k) => k.name).join(" · ")}</span>
        ${KIDS.map((k) => `<div class="kid ${k.cls}"><span class="kid-label">${k.name}</span>${k.svg}</div>`).join("")}
      </div>
    </div>`;
  }
  // 아빠차와 아이들이 차지하는 대략의 폭(m). 골라서 비교하기에서 비행기와 겹치지 않게 자리를 남길 때 씀
  const FRIENDS_M = CAR.length + 1.06 + 0.5;
  function sizeKids(el, { groundY, ppm }) {
    const kids = el.querySelector(".kids");
    const tallest = Math.max(...KIDS.map((k) => k.height)) * ppm;
    [...kids.querySelectorAll(".kid svg")].forEach((svg, n) => {
      const h = KIDS[n].height * ppm;
      svg.style.height = h + "px";
      svg.style.width = h * 0.4 + "px";   // 그림 비율(40x100) 그대로
    });
    const gap = Math.max(2, 0.12 * ppm);  // 두 아이 사이 12cm
    kids.style.gap = gap + "px";
    kids.style.height = tallest + "px";
    // 아이 그림이 작아서 이름표 두 개가 겹치면 "정우 · 정연" 하나로
    const tiny = (0.4 * 1.15 * ppm + gap) < 44;
    kids.classList.toggle("tiny", tiny);
    // 아빠차: 실제 길이 4.8m를 같은 축척으로 (그림 틀 폭 = 차 길이)
    const carW = CAR.length * ppm;
    el.querySelector(".dad-car .crop").style.width = carW + "px";
    // 바퀴·발이 활주로에 닿게, 무대 오른쪽 아래에 고정
    el.style.bottom = el.parentElement.clientHeight - groundY + "px";
    // 이름표가 그림보다 넓으면 그만큼 띄워서 무대 밖으로 잘리거나 서로 겹치지 않게
    const over = (label, box) => Math.max(0, (label.offsetWidth - box.offsetWidth) / 2);
    const kidLabel = tiny ? kids.querySelector(".kids-label") : kids.querySelector(".kid-label");
    const kidBox = tiny ? kids : kids.querySelector(".kid");
    const lastLabel = tiny ? kidLabel : kids.lastElementChild.querySelector(".kid-label");
    const lastBox = tiny ? kids : kids.lastElementChild;
    const car = el.querySelector(".dad-car");
    el.style.right = 10 + over(lastLabel, lastBox) + "px";
    el.style.gap = Math.max(0.5 * ppm, over(car.querySelector(".car-label"), car) + over(kidLabel, kidBox) + 8) + "px";
    return el.offsetWidth + parseFloat(el.style.right); // 오른쪽 끝에서부터 차지하는 폭(px)
  }

  // 차례대로 보기 i번째 장의 설명
  function sizeFacts(i) {
    const order = window.SIZE_ORDER;
    const id = order[i];
    const p = P[id];
    const prev = i > 0 ? P[order[i - 1]] : null;
    const buses = p.length < BUS_LENGTH ? "버스보다 짧아요" : `버스 ${Math.round(p.length / BUS_LENGTH)}대 길이`;
    const floors = Math.max(1, Math.round(p.height / FLOOR_HEIGHT));
    let note = SIZE_NOTES[id] || "";
    if (!note && prev) {
      const r = p.length / prev.length;
      note = r >= 1.75 ? `앞 비행기보다 ${Math.round(r)}배쯤 길어요!` : r >= 1.2 ? "앞 비행기보다 훨씬 길어요!" : "앞 비행기보다 조금 더 길어요.";
    }
    return { id, p, prev, buses, floors, note };
  }

  function viewSize(start) {
    const order = window.SIZE_ORDER;
    const last = order.length - 1;
    let i = clamp(start, 0, last);
    let showAll = false;
    setTitle("누가 누가 클까?");

    app.innerHTML = `
      <section class="size" style="${theme("size")}">
        ${sizeTop("order", `<label class="toggle"><input type="checkbox" id="show-all"> 앞 비행기 모두 보기</label>`)}
        <div class="stage" id="stage" role="img" aria-label="비행기를 실제 크기 비율로 겹쳐 그린 그림">
          <div class="ground"></div>
          ${order.map((id) => `
            <div class="plane-layer" data-id="${id}"><img src="${imgSrc(id)}" alt=""></div>
            <div class="plane-layer outline" data-id="${id}"><img src="${imgSrc(id)}" alt=""></div>`).join("")}
          ${kidsHtml()}
        </div>
        <p class="rotate-hint">📱 휴대폰을 옆으로 돌리면 더 크게 보여요</p>
        <div class="size-info" data-quiet>
          <div class="size-text" id="size-text"></div>
          ${slideNav(order.length)}
        </div>
      </section>`;
    const text = app.querySelector("#size-text");
    const lockText = () => lockHeight(text, "size", () => order.map((_, n) => sizeTextHtml(n)));

    const stage = app.querySelector("#stage");
    const layers = [...stage.querySelectorAll(".plane-layer")];
    const kids = stage.querySelector("#kids");
    const pos = {};
    const updateNav = bindSlideNav(app, order.length, (n) => update(n), () => i);

    // 모든 비행기를 같은 축척(1m = 몇 px)으로 배치. 가장 큰 A380이 무대에 꼭 맞도록 축척을 정함
    // 사진이 기울어 있는 비행기(콩코드 반시계 10도, Q400 4도, KF-21 15도, 타이푼 4도, F-16 3도)는 크기 비교에서 돌려서 보여 줌.
    // 돌린 뒤 바퀴가 다시 땅에 닿고 한가운데가 제자리에 오게 옮기는 거리(px, 다 왔을 때 크기 기준)도 함께.
    // 각도는 selection.json의 tilt, 거리는 tools/tilts.py가 그림을 보고 재서 js/image-meta.js에 적어 둔 값(tdx·tdy)
    function restTilt(id) {
      const b = box(id);
      const k = pos[id] ? pos[id].width / b.w : 0; // 캔버스 1px → 화면 px
      return { deg: b.tilt || 0, dx: (b.tdx || 0) * k, dy: (b.tdy || 0) * k };
    }
    let sc = null;
    function layout() {
      sc = stageScale(stage, order);
      order.forEach((id) => {
        const els = layers.filter((el) => el.dataset.id === id);
        pos[id] = placePlane(els, id, sc, growToFit(id, sc));
        // 사진이 기울어 있는 비행기는 정해 둔 각도로 돌려 둠 (착륙이 끝나고 멈춘 모습 = 이 각도, 다음 장의 흐릿한 비행기도)
        const t = restTilt(id);
        els.forEach((el) => (el.style.transform = t.deg ? `translate(${t.dx}px, ${t.dy}px) rotate(${t.deg}deg)` : ""));
      });
      // 아빠차·정우·정연은 오른쪽 아래에 고정 (모든 장이 같은 축척이라 크기도 늘 같음)
      sizeKids(kids, sc);
    }

    // ── 착륙 애니메이션 ──
    // 새 비행기가 오른쪽 위에서 30도 비탈로 내려와 활주로 가운데보다 조금 오른쪽에 바퀴를 대고,
    // 앞바퀴를 내린 뒤 가운데까지 달려와 멈춤. 그동안 작고 흐릿한 그림 → 크고 진한 그림으로 바뀜.
    // 움직임은 기체 바닥 가운데(바퀴 자리)를 기준으로 계산함 (placePlane이 transform-origin을 그 자리로 맞춤)
    // 사진이 기울어 있는 비행기(restTilt)는 처음 나타날 때부터 멈출 때까지 그 각도만큼 더 돌려서 보여 줌
    // 착륙하는 동안 엔진 소리도 같은 시간표로 (Sound.landing). 날아오지 않는 '움직임 줄이기' 설정에서는 소리도 없음
    const LAND_MS = 3000;
    const TOUCH = 0.47;              // 바퀴가 땅에 닿는 때 (전체 시간 중 비율)
    const NOSE = 0.55;               // 앞바퀴를 내리는 때
    const reduceMotion = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    let landing = [];                // 지금 움직이는 애니메이션
    let engine = null;               // 지금 나는 착륙 소리
    let landingToken = 0;
    function stopLanding(finish) {
      landing.forEach((a) => (finish ? a.finish() : a.cancel()));
      landing = [];
      if (engine) { engine.stop(); engine = null; }
    }
    function land(el, id) {
      const token = ++landingToken;
      stopLanding(false);
      if (reduceMotion || !el || !el.animate) return;
      const W = stage.clientWidth;
      const planeW = pos[id].width;  // 다 왔을 때 기체 길이(px)
      const t = restTilt(id);        // 사진이 기울어 있는 비행기는 처음부터 끝까지 이만큼 더 돌림 (보통 0)
      const s0 = 0.28, sT = 0.72;    // 처음 크기, 땅에 닿을 때 크기 (마지막은 1)
      // 땅에 닿는 자리: 가운데보다 조금 오른쪽 (큰 비행기도 꼬리가 무대 밖으로 덜 나가게)
      const dxT = clamp(Math.min(W * 0.14, W / 2 - 6 - (sT * planeW) / 2), W * 0.05, W * 0.14);
      const dxS = W * 0.56;          // 출발: 무대 오른쪽 끝 조금 바깥
      const a0 = (dxS - dxT) * Math.tan(Math.PI / 6); // 30도 비탈의 출발 높이
      // 기울인 비행기를 땅에 맞추는 거리는 그림 크기에 맞춰 함께 작아짐
      const tf = (x, y, deg, s) => `translate(${x + t.dx * s}px, ${y + t.dy * s}px) rotate(${deg + t.deg}deg) scale(${s})`;
      // f = 남은 높이 비율(1 → 0). 30도 직선 위를 내려오면서 기체 기울기도 -30도 → 0도로 차츰 펴짐
      const air = (f, opacity) => {
        const s = sT + (s0 - sT) * f;
        return { transform: tf(dxT + (dxS - dxT) * f, -a0 * f, -30 * f, s), opacity };
      };
      const ground = (x, deg, s, opacity) => ({ transform: tf(x, 0, deg, s), opacity });
      const roll = Math.min(dxT * 0.35, (dxS - dxT) * 0.12); // 앞바퀴를 내리는 동안 굴러가는 거리
      const move = el.animate([
        { offset: 0, ...air(1, 0.12) },
        { offset: 0.40, ...air(0.12, 0.75) },
        { offset: TOUCH, ...ground(dxT, 2, sT, 0.85) },              // 뒷바퀴부터 쿵 (코는 살짝 들고)
        { offset: NOSE, ...ground(dxT - roll, 0, sT + 0.03, 0.92), easing: "cubic-bezier(.2,.6,.35,1)" }, // 앞바퀴 내림
        { offset: 1, ...ground(0, 0, 1, 1) },                        // 가운데까지 달려와 멈춤
      ], { duration: LAND_MS, easing: "linear" });
      // 흐림은 그림에만 따로 (움직임은 화면 합성으로 부드럽게)
      const blur = el.firstElementChild.animate(
        [{ filter: "blur(3px)" }, { offset: TOUCH, filter: "blur(0px)" }, { filter: "blur(0px)" }],
        { duration: LAND_MS });
      move.id = "landing";
      blur.id = "landing-blur";
      landing = [move, blur];
      engine = Sound.landing({ prop: !!P[id].prop, length: P[id].length, dur: LAND_MS / 1000, touch: TOUCH, rollEnd: NOSE });
      move.finished.then(() => {
        if (token === landingToken) { landing = []; engine = null; } // 소리는 스스로 잦아들며 끝남
      }).catch(() => { /* 다음 장으로 넘겨서 멈춘 경우 */ });
    }

    let firstShow = true;
    function update(n) {
      const changed = firstShow || clamp(n, 0, last) !== i;
      firstShow = false;
      i = clamp(n, 0, last);
      layers.forEach((el) => {
        const k = order.indexOf(el.dataset.id);
        const outline = el.classList.contains("outline");
        el.classList.remove("current", "ghost", "show", "old", "old-show");
        if (k === i && !outline) el.classList.add("current");
        else if (k === i - 1) el.classList.add(outline ? "show" : "ghost");
        else if (k < i - 1 && showAll) el.classList.add(outline ? "old-show" : "old");
      });

      text.innerHTML = sizeTextHtml(i);
      const again = app.querySelector("#again");
      if (again) again.addEventListener("click", () => update(0));

      // 새 비행기 착륙 (+ 엔진 소리). 마지막 A380도 폭죽·박수 없이 착륙만
      if (changed) land(layers.find((el) => el.classList.contains("current")), order[i]);

      updateNav(i);
      history.replaceState(null, "", `#/size/${i}`);
    }

    app.querySelector("#show-all").addEventListener("change", (e) => { showAll = e.target.checked; update(i); });
    // 화면 크기가 바뀌면 착륙은 바로 끝내고 새 크기로 다시 배치
    const onResize = () => { stopLanding(true); layout(); lockText(); };
    window.addEventListener("resize", onResize);
    cleanup = () => { window.removeEventListener("resize", onResize); landingToken++; stopLanding(false); };

    // quiet: 넘길 때 딸깍 없이 착륙 소리만 (◀ ▶·점·처음부터 버튼은 위 .size-info의 data-quiet, 밀기·← → 키는 이 값)
    nav = { prev: () => update(i - 1), next: () => update(i + 1), quiet: true };
    layout();
    update(i);
    lockText();
    whenFontsReady(lockText);
  }

  // 차례대로 보기 아래 설명 칸 (이름·길이·높이·한마디·흐릿한 비행기)
  function sizeTextHtml(i) {
    const order = window.SIZE_ORDER;
    const last = order.length - 1;
    const { p, prev, buses, floors, note } = sizeFacts(i);
    return `
      <div class="size-name">${flags(p)} ${p.name} ${p.airline ? `<span class="chip">✈️ ${p.airline}</span>` : ""} <span class="count">${i + 1} / ${order.length}</span></div>
      <div class="size-facts"><span class="chip">📏 길이 ${p.length}m · 🚌 ${buses}</span><span class="chip">🏢 높이 ${p.height}m · 아파트 ${floors}층</span></div>
      <div class="size-note">${note}${i === last ? ` <button class="big-btn" id="again" style="font-size:18px;padding:8px 18px">🔁 처음부터</button>` : ""}</div>
      <div class="size-ghost-name">${prev ? `흐릿하게 보이는 비행기: ${prev.name}` : ""}</div>`;
  }

  // ───────── 골라서 비교하기 (아이가 고른 비행기 2대만 겹쳐서 크기 비교) ─────────
  // 두 비행기 모두 투명도 75%(불투명도 0.25)로 겹쳐 그리고, 1번은 주황·2번은 파랑 테두리로 구별해요.
  const VS_SLOTS = [{ color: "#ff8a00", mark: "🟠" }, { color: "#2f80ed", mark: "🔵" }];
  const comparable = (id) => !!(P[id] && P[id].length && META.planes[id]);

  function viewCompare(first, second) {
    setTitle("누가 누가 클까?");
    const sel = [first, second].map((id) => (comparable(id) ? id : null));
    if (sel[0] && sel[0] === sel[1]) sel[1] = null;
    let active = null; // 다음에 고를 칸 (null이면 비어 있는 칸, 다 찼으면 2번)
    // 고르기 목록: 종류별 제목 없이 한 줄로 쭉 (작은 프로펠러 비행기 → 전투기 → 여객기 순서)
    const extras = window.SIZE_ORDER.filter((id) => !window.FIGHTERS.includes(id) && !window.AIRLINERS.includes(id));
    const pickIds = [...extras, ...window.FIGHTERS, ...window.AIRLINERS].filter(comparable);

    app.innerHTML = `
      <section class="size compare" style="${theme("size")}">
        ${sizeTop("vs")}
        <div class="stage" id="stage" role="img" aria-label="고른 비행기 두 대를 실제 크기 비율로 겹쳐 그린 그림">
          <div class="ground"></div>
          ${VS_SLOTS.map((s, k) => `
            <div class="plane-layer vs-layer" data-slot="${k}"><img alt=""></div>
            <div class="plane-layer vs-outline" data-slot="${k}"><img alt="" style="filter:url(#vs-outline-${k})"></div>`).join("")}
          ${kidsHtml(true)}
          <div class="stage-msg" id="stage-msg"></div>
        </div>
        <p class="rotate-hint">📱 휴대폰을 옆으로 돌리면 더 크게 보여요</p>
        <div class="size-info vs-info">
          <div>
            <div class="vs-slots">
              ${VS_SLOTS.map((s, k) => `${k ? '<span class="vs-mark" aria-hidden="true">VS</span>' : ""}
                <button class="vs-slot" data-slot="${k}" style="--slot:${s.color}"></button>`).join("")}
            </div>
            <div class="size-note" id="vs-note"></div>
          </div>
          <button class="small-btn vs-reset" id="vs-reset">🔁 다시 고르기</button>
        </div>
        <div class="vs-picker">
          <h3 class="vs-picker-title" id="vs-picker-title"></h3>
          <p class="vs-picker-hint" id="vs-picker-hint" hidden>다른 쪽을 바꾸고 싶으면 위의 1번이나 2번 칸을 눌러요</p>
          <div class="pick-grid">
            ${pickIds.map((id) => `
              <button class="pick-plane" data-id="${id}" aria-label="${P[id].name}">
                ${planeImg(id, { thumb: true })}<span>${P[id].name}</span><b class="pick-num" aria-hidden="true"></b>
              </button>`).join("")}
          </div>
        </div>
      </section>`;

    const stage = app.querySelector("#stage");
    const kids = stage.querySelector("#kids");
    const slotLayers = (k) => [...stage.querySelectorAll(`.plane-layer[data-slot="${k}"]`)];

    // 다음에 채울 칸: 직접 누른 칸 → 비어 있는 1번 → 그 밖에는 2번 (첫 번째로 고른 비행기와 계속 비교해 보기 좋게)
    const nextSlot = () => (active !== null ? active : sel[0] ? 1 : 0);

    function layout() {
      const ids = sel.filter(Boolean);
      kids.hidden = !ids.length;
      stage.classList.toggle("both", ids.length === 2);
      sel.forEach((id, k) => slotLayers(k).forEach((el) => el.classList.toggle("on", !!id)));
      if (!ids.length) return;
      // 오른쪽 아래 아빠차·정우·정연 자리를 남기고, 비행기는 남은 자리 가운데에 (작은 비행기끼리 볼 때 차가 커져도 겹치지 않게)
      const sc0 = stageScale(stage, ids, { reserveM: FRIENDS_M, reservePx: 70 });
      const friendsW = sizeKids(kids, sc0);
      const sc = { ...sc0, cx: Math.max(sc0.W * 0.25, (sc0.W - friendsW) / 2) };
      // 긴 비행기를 뒤에, 짧은 비행기를 앞에
      const longFirst = ids.slice().sort((x, y) => P[y].length - P[x].length);
      sel.forEach((id, k) => {
        const els = slotLayers(k);
        if (!id) return;
        els.forEach((el) => {
          const img = el.querySelector("img");
          if (img.getAttribute("src") !== imgSrc(id)) img.src = imgSrc(id);
          el.style.zIndex = (el.classList.contains("vs-outline") ? 4 : 2) + longFirst.indexOf(id);
        });
        placePlane(els, id, sc);
      });
    }

    // 두 비행기를 비교하는 한 줄 설명
    function compareText(ia, ib) {
      const [a, b] = [P[ia], P[ib]];
      const [long, short] = a.length >= b.length ? [a, b] : [b, a];
      const r = long.length / short.length;
      const lenText = r < 1.05 ? "두 비행기 길이가 거의 똑같아요!"
        : `더 긴 비행기는 ${long.name}! ${short.name}보다 ${r >= 1.75 ? `${Math.round(r)}배쯤` : r >= 1.2 ? "훨씬" : "조금"} 길어요.`;
      const [tall, low] = a.height >= b.height ? [a, b] : [b, a];
      const hText = tall.height / low.height < 1.05 ? "키는 거의 같아요."
        : tall === long && r >= 1.05 ? "키도 더 커요." : `키가 더 큰 비행기는 ${tall.name}!`;
      return `${lenText} ${hText}`;
    }

    function render() {
      sel.forEach((id, k) => {
        const btn = app.querySelector(`.vs-slot[data-slot="${k}"]`);
        const s = VS_SLOTS[k];
        btn.classList.toggle("active", nextSlot() === k);
        btn.classList.toggle("empty", !id);
        btn.innerHTML = id
          ? `<span class="slot-num">${s.mark} ${k + 1}번</span>${planeImg(id, { thumb: true })}<span class="slot-name">${P[id].name}</span>`
          : `<span class="slot-num">${s.mark} ${k + 1}번</span><span class="slot-name">골라요 👇</span>`;
        btn.setAttribute("aria-label", `${k + 1}번 비행기${id ? `: ${P[id].name}` : ""}. 눌러서 바꾸기`);
      });
      app.querySelectorAll(".pick-plane").forEach((b) => {
        const k = sel.indexOf(b.dataset.id);
        b.classList.toggle("picked", k >= 0);
        b.setAttribute("aria-pressed", k >= 0);
        b.style.setProperty("--slot", k >= 0 ? VS_SLOTS[k].color : "transparent");
        b.querySelector(".pick-num").textContent = k >= 0 ? k + 1 : "";
      });
      const k = nextSlot();
      const title = app.querySelector("#vs-picker-title");
      title.style.setProperty("--slot", VS_SLOTS[k].color);
      title.textContent = sel[k] && sel[1 - k]
        ? `${VS_SLOTS[k].mark} ${k + 1}번 비행기를 바꿔 볼까요?`
        : `${VS_SLOTS[k].mark} ${k + 1}번 비행기를 골라요`;
      app.querySelector("#vs-picker-hint").hidden = !(sel[0] && sel[1]);

      const [a, b] = sel.map((id) => id && P[id]);
      const msg = app.querySelector("#stage-msg");
      msg.textContent = !a && !b ? "비교하고 싶은 비행기 2대를 골라요 👇" : a && b ? "" : "하나 더 골라요 👇";
      msg.hidden = !msg.textContent;
      msg.classList.toggle("top", !!(a || b)); // 비행기가 있으면 가리지 않게 위쪽으로
      // 길이·높이 숫자는 따로 적지 않고, 두 비행기를 비교하는 한 줄 설명만
      const note = a && b ? compareText(sel[0], sel[1]) : "";
      app.querySelector("#vs-note").textContent = note;
      app.querySelector("#vs-reset").hidden = !a && !b;
      layout();

      history.replaceState(null, "", `#/size/vs${sel[0] || sel[1] ? `/${sel[0] || "-"}` : ""}${sel[1] ? `/${sel[1]}` : ""}`);
    }

    app.querySelectorAll(".pick-plane").forEach((btn) => btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const k = nextSlot();
      if (sel[1 - k] === id) return; // 다른 칸에 이미 있는 비행기는 그대로
      sel[k] = id;
      active = null;
      render();
      // 두 대가 다 골라지면 비교 무대가 보이도록 위로
      if (sel[0] && sel[1]) stage.scrollIntoView({ behavior: "smooth", block: "center" });
    }));
    app.querySelectorAll(".vs-slot").forEach((btn) => btn.addEventListener("click", () => {
      active = +btn.dataset.slot;
      render();
      app.querySelector(".vs-picker").scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    app.querySelector("#vs-reset").addEventListener("click", () => {
      sel[0] = sel[1] = null;
      active = null;
      render();
    });

    const onResize = () => layout();
    window.addEventListener("resize", onResize);
    cleanup = () => window.removeEventListener("resize", onResize);
    render();
  }

  // ───────── 최고의 비행기 고르기 (이상형 월드컵) ─────────
  // 전투기·여객기 48대를 섞어 무작위로 32대를 뽑고, 두 대씩 겨뤄서 고른 비행기만 다음 판으로 올라가요. (32강 → 결승, 31번 고르기)
  const CUP_SIZE = 32;
  // "지난번에 뽑은 최고의 비행기"는 보여 주지 않기로 해서 저장도 하지 않음. 예전에 저장해 둔 기록은 지움
  try { localStorage.removeItem("skyfriends.cup.v1"); } catch { /* 저장소를 못 쓰는 환경이면 무시 */ }
  const kindOf = (id) => (window.FIGHTERS.includes(id) ? "fighters" : "airliners");
  const CUP_STAGE = { first: "첫 대결", next: "다음 대결", last: "🏆 결승" };

  function shuffle(list) {
    const a = list.slice();
    for (let k = a.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  }

  function viewCup() {
    setTitle("최고의 비행기 고르기");
    const pool = [...window.FIGHTERS, ...window.AIRLINERS];
    let st = null;       // 진행 상태 { entrants, winners, m, played, total, semis, finalPair }
    let history = [];    // "다시 고를래요"를 위한 이전 상태들
    let busy = false;    // 고른 뒤 다음 대결로 넘어가는 동안 두 번 눌림 방지
    let timer = null;
    cleanup = () => clearTimeout(timer);

    function startScreen() {
      nav = null;
      app.innerHTML = `
        <section class="slides cup-start" style="${theme("cup")}">
          <div class="slide-card">
            <div class="slide-kicker">최고의 비행기 고르기</div>
            <div class="vs-art big" aria-hidden="true">${vsArt("kf21", "b747")}</div>
            <h2 class="slide-title">누가 더 멋있나?</h2>
            <p class="slide-text">두 비행기 중에서 더 멋진 비행기를 골라요.<br>끝까지 남은 비행기가 최고의 비행기!</p>
            <div class="cup-sizes">
              <button class="cup-size" id="cup-start"><span>▶️ 시작하기</span></button>
            </div>
          </div>
        </section>`;
      app.querySelector("#cup-start").addEventListener("click", start);
    }

    function start() {
      const n = CUP_SIZE;
      st = { entrants: shuffle(pool).slice(0, n), winners: [], m: 0, played: 0, total: n - 1, semis: [], finalPair: null };
      history = [];
      match();
    }

    function card(id, side) {
      const p = P[id];
      return `<button class="cup-card ${side === 0 ? "left" : "right"}" data-side="${side}" aria-label="${p.name} 고르기">
        <span class="cup-photo">${planeImg(id, { alt: "" })}</span>
        <span class="cup-name">${flags(p)} ${p.name}</span>
        <span class="cup-kind">${window.FIGHTERS.includes(id) ? "🛡️ 하늘을 지키는 비행기" : "✈️ 사람을 태우는 비행기"}</span>
        <span class="pick-badge" aria-hidden="true">멋져요! 👍</span>
      </button>`;
    }

    function match() {
      const size = st.entrants.length;
      const a = st.entrants[st.m * 2];
      const b = st.entrants[st.m * 2 + 1];
      // 아이에게 "32강·16강"은 어려워서 첫 대결 → 다음 대결 → … → 결승 으로만 알려줘요
      const stage = size === 2 ? "last" : st.played === 0 ? "first" : "next";
      app.innerHTML = `
        <section class="cup" style="${theme("cup")}">
          <div class="cup-head">
            <span class="cup-round new ${stage}">${CUP_STAGE[stage]}</span>
          </div>
          <h2 class="cup-q">어떤 비행기가 더 멋있어요?</h2>
          <div class="cup-arena">
            ${card(a, 0)}
            <div class="vs" aria-hidden="true">VS</div>
            ${card(b, 1)}
          </div>
          <div class="cup-tools">
            <button class="small-btn" id="cup-undo" ${history.length ? "" : "disabled"}>↩️ 다시 고를래요</button>
            <button class="small-btn" id="cup-quit">⏹️ 그만할래요</button>
          </div>
          <div class="cup-progress" aria-label="${st.played}번 골랐어요, 모두 ${st.total}번"><span style="width:${(st.played / st.total) * 100}%"></span></div>
        </section>`;
      app.querySelectorAll(".cup-card").forEach((c) => c.addEventListener("click", () => pick(+c.dataset.side)));
      app.querySelector("#cup-undo").addEventListener("click", undo);
      app.querySelector("#cup-quit").addEventListener("click", startScreen);
      // 다음 대결 사진 미리 불러오기
      st.entrants.slice(st.m * 2 + 2, st.m * 2 + 4).forEach((id) => { new Image().src = imgSrc(id); });
      nav = { prev: () => pick(0), next: () => pick(1), noSwipe: true }; // ← → 키로도 고르기
    }

    function pick(side) {
      if (busy || !st) return;
      busy = true;
      history.push(JSON.parse(JSON.stringify(st)));
      const size = st.entrants.length;
      const winner = st.entrants[st.m * 2 + side];
      const loser = st.entrants[st.m * 2 + 1 - side];
      if (size === 4) st.semis = st.entrants.slice();
      if (size === 2) st.finalPair = { winner, loser };
      st.winners.push(winner);
      st.m += 1;
      st.played += 1;
      const cards = app.querySelectorAll(".cup-card");
      cards[side].classList.add("picked");
      cards[1 - side].classList.add("lost");
      timer = setTimeout(() => {
        busy = false;
        if (st.m * 2 >= st.entrants.length) { // 이번 판이 끝나면 이긴 비행기들로 다음 판
          st.entrants = st.winners;
          st.winners = [];
          st.m = 0;
        }
        if (st.entrants.length === 1) finalScreen();
        else match();
      }, 750);
    }

    function undo() {
      if (busy || !history.length) return;
      st = history.pop();
      match();
    }

    function finalScreen() {
      nav = null;
      const champ = st.entrants[0];
      const p = P[champ];
      const runner = st.finalPair ? P[st.finalPair.loser] : null;
      app.innerHTML = `
        <section class="slides cup-final" style="${theme("cup")}">
          <div class="slide-card">
            <div class="trophy" aria-hidden="true">🏆</div>
            <div class="slide-kicker">내가 고른 최고의 비행기</div>
            <div class="champion">${planeImg(champ, { alt: `${p.name} 사진` })}</div>
            <h2 class="slide-title">${flags(p)} ${p.name}</h2>
            ${runner ? `<p class="slide-sub">결승에서 만난 ${runner.name}도 멋졌지만, 내 마음속 1등은 이 비행기!</p>` : ""}
            ${st.semis.length ? `
              <div class="cup-semis" aria-label="마지막까지 남은 비행기 4대">
                ${st.semis.map((id) => `<span class="mini-plane ${id === champ ? "gold" : ""}">${id === champ ? `<span class="crown" aria-label="1등">👑</span>` : ""}${planeImg(id, { thumb: true })}<span>${P[id].name}</span></span>`).join("")}
              </div>` : ""}
            <div class="cup-actions">
              <a class="big-btn" href="#/${kindOf(champ)}/${champ}">🔍 자세히 보기</a>
              <button class="big-btn alt" id="cup-again">🔁 다시 하기</button>
            </div>
          </div>
        </section>`;
      app.querySelector("#cup-again").addEventListener("click", startScreen);
      confetti(40);
    }

    startScreen();
  }

  // ───────── 화면 이동 ─────────
  function route() {
    nav = null;
    if (cleanup) { cleanup(); cleanup = null; }
    document.querySelectorAll(".celebrate").forEach((el) => el.remove());

    const [a, b, c, d] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if ((a === "fighters" || a === "airliners") && b) viewDetail(a, b);
    else if (a === "fighters" || a === "airliners") viewGallery(a);
    else if (a === "job" && J[b]) viewJob(b, parseInt(c, 10) || 0);
    else if (a === "size" && b === "vs") viewCompare(c, d);
    else if (a === "size") viewSize(parseInt(b, 10) || 0);
    else if (a === "cup") viewCup();
    else viewHome();

    window.scrollTo(0, 0);
    app.focus({ preventScroll: true });
  }

  // 손가락으로 옆으로 밀면 ◀ ▶
  let sx = 0;
  let sy = 0;
  app.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  app.addEventListener("touchend", (e) => {
    if (!nav || nav.noSwipe) return; // 고르기 화면에서는 밀기로 잘못 고르지 않게 막음
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (!nav.quiet) Sound.click(); (dx < 0 ? nav.next : nav.prev)(); }
  }, { passive: true });

  // 키보드 ← → 로도 넘기기
  document.addEventListener("keydown", (e) => {
    if (!nav || e.altKey || e.ctrlKey || e.metaKey || document.querySelector(".sky-overlay")) return;
    // nav.quiet: 넘기면 바로 착륙 소리가 나는 화면(크기 비교)은 딸깍 없이
    if (e.key === "ArrowRight") { e.preventDefault(); if (!nav.quiet) Sound.click(); nav.next(); }
    if (e.key === "ArrowLeft") { e.preventDefault(); if (!nav.quiet) Sound.click(); nav.prev(); }
  });

  // 오른쪽 위 "하늘 지도": 보던 화면은 그대로 두고 지도 팝업(sky.js)을 위에 띄움
  // 태블릿의 '뒤로'를 누르면 팝업만 닫히도록 방문 기록을 한 칸 넣어 둠
  document.getElementById("sky-btn").addEventListener("click", () => {
    history.pushState({ sky: true }, "");
    window.SkyMap.open({ planeImg, onClose: () => { window.SkyMap.close(); history.back(); } });
  });
  window.addEventListener("popstate", () => window.SkyMap.close());

  Sound.init();
  window.addEventListener("hashchange", route);
  route();
})();
