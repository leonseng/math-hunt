/* Maths Sprint — an arcade for + − × ÷.
   No dependencies. Canvas scene + DOM controls; state is in memory, a few keys in localStorage. */
(() => {
  'use strict';

  const Q_DEFAULT = 12, Q_MIN = 4, Q_MAX = 50;   // questions per round (configurable on the start card)
  const MIN_MAX = 2, MAX_MAX = 50;
  const MAX_HEARTS = 3;
  const ANSWER_LINGER_MS = 1000;    // how long the checked answer stays in the hero's bubble
  const KEYS = {
    best: 'msprint.best.', sound: 'msprint.sound', lastMax: 'msprint.max',
    wallet: 'msprint.gems', owned: 'msprint.owned', equipped: 'msprint.equipped',
    ops: 'msprint.ops', keypad: 'msprint.keypad', questions: 'msprint.questions',
  };
  const ALL_OPS = ['+', '−', '×', '÷'];

  const $ = (id) => document.getElementById(id);
  const screens = { setup: $('setup'), shop: $('shop'), game: $('game'), results: $('results') };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;

  /* ---------- storage ---------- */
  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  // which kinds of questions are on (persisted); × alone is the original game
  let ops = (store.get(KEYS.ops, ['×']) || ['×']).filter((o) => ALL_OPS.includes(o));
  if (!ops.length) ops = ['×'];

  let roundSize = clampQ(store.get(KEYS.questions, Q_DEFAULT));
  function clampQ(n) {
    n = Math.round(Number(n) || Q_DEFAULT);
    return clamp(n, Q_MIN, Q_MAX);
  }
  const opsKey = () => ALL_OPS.filter((o) => ops.includes(o)).join('');
  const bestKey = (max) => KEYS.best + opsKey() + ':' + max + ':' + roundSize;
  function bestFor(max) {
    let v = store.get(bestKey(max), null);
    if (v == null && roundSize === Q_DEFAULT) {
      v = store.get(KEYS.best + opsKey() + ':' + max, null);           // record from before the length was chosen
      if (v == null && opsKey() === '×') v = store.get(KEYS.best + max, null);   // …and before ops existed
    }
    return v || { score: 0, at: 0 };
  }
  const saveBest = (max, score) => store.set(bestKey(max), { score, at: Date.now() });

  /* ---------- sound (WebAudio, no assets) ---------- */
  let audio = null;
  let muted = store.get(KEYS.sound, false) === true;
  const audioCtx = () => (audio ??= new (window.AudioContext || window.webkitAudioContext)());
  function tone(freq, start, dur, type = 'sine', gain = 0.07) {
    if (muted) return;
    try {
      const ctx = audioCtx();
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = type; osc.frequency.value = freq;
      g.gain.setValueAtTime(0, ctx.currentTime + start);
      g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(ctx.currentTime + start); osc.stop(ctx.currentTime + start + dur + 0.02);
    } catch {}
  }
  const sfx = {
    tap: () => tone(520, 0, 0.05, 'triangle', 0.03),
    shoot: () => { tone(880, 0, 0.06, 'square', 0.025); tone(1320, 0.045, 0.07, 'sine', 0.05); },
    pop: () => { tone(1040, 0, 0.05); tone(1560, 0.04, 0.09); },
    good: () => { tone(660, 0, 0.09); tone(990, 0.07, 0.12); },
    bad: () => tone(180, 0, 0.18, 'sawtooth', 0.05),
    hurt: () => { tone(160, 0, 0.22, 'sawtooth', 0.06); tone(110, 0.12, 0.25, 'sawtooth', 0.05); },
    combo: () => { tone(784, 0, 0.09); tone(988, 0.08, 0.09); tone(1319, 0.16, 0.16); },
    finish: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22)); },
  };
  const muteBtn = $('mute');
  const SPEAKER = (off) => `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z"/>
    ${off ? '' : '<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'}
    ${off ? '<path d="M15.5 9.5l4.5 5M20 9.5l-4.5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' : ''}
  </svg>`;
  function paintMute() {
    muteBtn.innerHTML = SPEAKER(muted);
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
  }
  muteBtn.addEventListener('click', () => { muted = !muted; store.set(KEYS.sound, muted); paintMute(); });
  paintMute();

  /* ---------- gem shop: five categories, each item drawn on a tiny preview canvas ---------- */
  const CATS = [
    { id: 'character', label: 'Hero', items: [
      { id: 'luna', name: 'Luna', cost: 0 },
      { id: 'cleo', name: 'Cleo', cost: 10 },
      { id: 'fenn', name: 'Fenn', cost: 14 },
      { id: 'mochi', name: 'Mochi', cost: 18 },
      { id: 'soleil', name: 'Soleil', cost: 26 },
    ] },
    { id: 'accessory', label: 'Hats', items: [
      { id: 'none', name: 'No hat', cost: 0 },
      { id: 'bow', name: 'Bow', cost: 6 },
      { id: 'daisy', name: 'Daisy', cost: 8 },
      { id: 'hat', name: 'Wizard hat', cost: 12 },
      { id: 'halo', name: 'Halo', cost: 16 },
      { id: 'crown', name: 'Crown', cost: 24 },
    ] },
    { id: 'beam', label: 'Beam', items: [
      { id: 'star', name: 'Star', cost: 0 },
      { id: 'heart', name: 'Heart', cost: 8 },
      { id: 'meteor', name: 'Meteor', cost: 12 },
      { id: 'sparkle', name: 'Sparkle', cost: 14 },
      { id: 'rainbow', name: 'Rainbow', cost: 18 },
      { id: 'bolt', name: 'Lightning', cost: 22 },
    ] },
    { id: 'enemy', label: 'Foes', items: [
      { id: 'bat', name: 'Bat', cost: 0 },
      { id: 'ghost', name: 'Ghost', cost: 10 },
      { id: 'owl', name: 'Owl', cost: 14 },
      { id: 'imp', name: 'Imp', cost: 20 },
    ] },
    { id: 'background', label: 'Sky', items: [
      { id: 'night', name: 'Night', cost: 0 },
      { id: 'sunset', name: 'Sunset', cost: 8 },
      { id: 'meadow', name: 'Meadow', cost: 10 },
      { id: 'space', name: 'Space', cost: 12 },
      { id: 'aurora', name: 'Aurora', cost: 16 },
    ] },
  ];
  const freeOf = (catId) => CATS.find((c) => c.id === catId).items.find((i) => i.cost === 0).id;

  let wallet = Math.max(0, Number(store.get(KEYS.wallet, 0)) || 0);
  let owned, equipped;
  {
    const savedOwned = store.get(KEYS.owned, null);
    const savedEq = store.get(KEYS.equipped, null);
    owned = {};
    equipped = {};
    CATS.forEach((c) => { owned[c.id] = [freeOf(c.id)]; equipped[c.id] = freeOf(c.id); });
    if (Array.isArray(savedOwned)) {
      // legacy single-list wardrobe (bow / hat / crown) → accessories
      const legacy = savedOwned.filter((x) => ['bow', 'hat', 'crown'].includes(x));
      owned.accessory = ['none', ...legacy];
      if (typeof savedEq === 'string' && owned.accessory.includes(savedEq)) equipped.accessory = savedEq;
    } else {
      for (const c of CATS) {
        if (savedOwned && Array.isArray(savedOwned[c.id])) owned[c.id] = [...new Set([freeOf(c.id), ...savedOwned[c.id]])];
        if (savedEq && typeof savedEq[c.id] === 'string' && owned[c.id].includes(savedEq[c.id])) equipped[c.id] = savedEq[c.id];
      }
    }
  }

  const shopEl = $('shop-grid'), tabsEl = $('shop-tabs');
  const shopMsg = $('shop-msg');
  let shopTab = 'character';

  function renderShop() {
    $('wallet-count').textContent = String(wallet);
    $('shop-wallet').textContent = String(wallet);
    tabsEl.innerHTML = CATS.map((c) =>
      `<button class="shop-tab" data-tab="${c.id}" role="tab" aria-selected="${c.id === shopTab}">${c.label}</button>`).join('');
    const cat = CATS.find((c) => c.id === shopTab);
    shopEl.innerHTML = cat.items.map((it) => {
      const has = owned[cat.id].includes(it.id);
      const on = equipped[cat.id] === it.id;
      const label = has ? (on ? 'On' : 'Wear') : `${it.cost} gems`;
      const cls = ['shop-item', on ? 'equipped' : '', has ? '' : 'locked'].filter(Boolean).join(' ');
      return `<button class="${cls}" data-item="${it.id}" aria-pressed="${on}"
        aria-label="${it.name}${has ? (on ? ', selected' : ', owned') : `, costs ${it.cost} gems`}">
        <canvas class="si-prev" width="104" height="104" aria-hidden="true"></canvas>
        <span class="si-name">${it.name}</span><span class="si-cost">${label}</span></button>`;
    }).join('');
    shopEl.querySelectorAll('.si-prev').forEach((cv) => {
      paintPreview(cv, cat.id, cv.parentElement.dataset.item);
    });
  }

  shopEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.shop-item');
    if (!btn) return;
    const cat = CATS.find((c) => c.id === shopTab);
    const it = cat.items.find((x) => x.id === btn.dataset.item);
    const has = owned[cat.id].includes(it.id);
    shopMsg.textContent = '';
    if (!has) {
      if (wallet < it.cost) {
        shopMsg.textContent = `${it.cost - wallet} more gems for ${it.name}`;
        btn.animate?.([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], 220);
        sfx.bad();
        return;
      }
      wallet -= it.cost;
      owned[cat.id].push(it.id);
      store.set(KEYS.owned, owned);
      store.set(KEYS.wallet, wallet);
    }
    equipped[cat.id] = (equipped[cat.id] === it.id && it.id !== freeOf(cat.id)) ? freeOf(cat.id) : it.id;
    store.set(KEYS.equipped, equipped);
    sfx.good();
    renderShop();
  });
  tabsEl.addEventListener('click', (e) => {
    const tab = e.target.closest('.shop-tab');
    if (!tab) return;
    shopTab = tab.dataset.tab;
    shopMsg.textContent = '';
    sfx.tap();
    renderShop();
  });

  /* ---------- setup screen: biggest number ---------- */
  const maxInput = $('max-input');
  let max = clampMax(store.get(KEYS.lastMax, 10));

  function clampMax(n) {
    n = Math.round(Number(n) || 10);
    return clamp(n, MIN_MAX, MAX_MAX);
  }
  function setMax(n, { fromInput = false } = {}) {
    max = clampMax(n);
    if (!fromInput) maxInput.value = String(max);
    store.set(KEYS.lastMax, max);
  }
  $('max-minus').addEventListener('click', () => { sfx.tap(); setMax(max - 1); });
  $('max-plus').addEventListener('click', () => { sfx.tap(); setMax(max + 1); });
  maxInput.addEventListener('input', () => setMax(maxInput.value, { fromInput: true }));
  const normaliseMax = () => { maxInput.value = String(clampMax(maxInput.value)); setMax(maxInput.value); };
  maxInput.addEventListener('blur', normaliseMax);
  maxInput.addEventListener('change', normaliseMax);
  setMax(max);

  /* ---------- how many questions in a round ---------- */
  const qInput = $('q-input');
  function setQuestions(n, { fromInput = false } = {}) {
    roundSize = clampQ(n);
    if (!fromInput) qInput.value = String(roundSize);
    store.set(KEYS.questions, roundSize);
  }
  $('q-minus').addEventListener('click', () => { sfx.tap(); setQuestions(roundSize - 1); });
  $('q-plus').addEventListener('click', () => { sfx.tap(); setQuestions(roundSize + 1); });
  qInput.addEventListener('input', () => setQuestions(qInput.value, { fromInput: true }));
  const normaliseQ = () => { qInput.value = String(clampQ(qInput.value)); setQuestions(qInput.value); };
  qInput.addEventListener('blur', normaliseQ);
  qInput.addEventListener('change', normaliseQ);
  qInput.value = String(roundSize);

  const opBtns = [...document.querySelectorAll('.op')];
  function paintOps() {
    opBtns.forEach((b) => b.setAttribute('aria-pressed', String(ops.includes(b.dataset.op))));
    store.set(KEYS.ops, ops);
    setMax(max);                      // the best line depends on the combination
  }
  opBtns.forEach((b) => b.addEventListener('click', () => {
    const op = b.dataset.op;
    const on = ops.includes(op);
    if (on && ops.length === 1) {     // always keep at least one kind on
      b.animate?.([{ transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], 180);
      return;
    }
    ops = on ? ops.filter((o) => o !== op) : [...ops, op];
    sfx.tap();
    paintOps();
  }));
  paintOps();

  /* ---------- questions ---------- */
  // trivial facts (×1, +1, −1, ÷1, zero) are left out: they score points without practising recall
  function questionPool(op, limit) {
    const out = [];
    const lo = Math.min(2, limit);
    if (op === '+') {
      for (let a = lo; a <= limit; a++) for (let b = a; b <= limit; b++) {
        const [x, y] = Math.random() < 0.5 ? [a, b] : [b, a];
        out.push({ op, a: x, b: y, text: `${x} + ${y}`, answer: x + y });
      }
    } else if (op === '−') {
      for (let a = Math.max(3, lo); a <= limit; a++) for (let b = lo; b < a; b++) {
        out.push({ op, a, b, text: `${a} − ${b}`, answer: a - b });
      }
      if (!out.length) out.push({ op, a: 2, b: 1, text: '2 − 1', answer: 1 });
    } else if (op === '÷') {
      // every printed number stays within the limit: dividend 4..limit, exact division, answer >= 2
      for (let n = 4; n <= limit; n++) {
        for (let d = 2; d * 2 <= n; d++) {
          if (n % d === 0) out.push({ op, a: n, b: d, text: `${n} ÷ ${d}`, answer: n / d });
        }
      }
      if (!out.length) out.push({ op, a: 4, b: 2, text: '4 ÷ 2', answer: 2 });
    } else {
      for (let a = lo; a <= limit; a++) for (let b = a; b <= limit; b++) {
        const [x, y] = Math.random() < 0.5 ? [a, b] : [b, a];
        out.push({ op: '×', a: x, b: y, text: `${x} × ${y}`, answer: x * y });
      }
    }
    return out;
  }
  function splitCounts(total, parts) {
    const base = Math.floor(total / parts), rem = total % parts;
    return Array.from({ length: parts }, (_, i) => base + (i < rem ? 1 : 0));
  }
  function makeQuestions(limit, count) {
    const counts = splitCounts(count, ops.length);
    const out = [];
    ops.forEach((op, i) => {
      const pool = questionPool(op, limit);
      let need = counts[i];
      while (need > 0) {
        for (const q of shuffle(pool.slice())) {
          if (need <= 0) break;
          out.push(q); need -= 1;
        }
      }
    });
    return shuffle(out);
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /* ---------- elements ---------- */
  const el = {
    problem: $('problem'), answerText: $('answer-text'),
    feedback: $('feedback'), progress: $('progress-fill'),
    score: $('hud-score'), streak: $('hud-streak'), hearts: $('hud-hearts'),
    batsLeft: $('bats-left'), stage: $('stage'),
  };
  const heartSVG = (off) => `<svg viewBox="0 0 24 24" class="${off ? 'off' : ''}"><path d="M12 21s-7.5-4.7-9.6-9.3C.8 8 3 4.5 6.6 4.5c2 0 3.6 1.1 4.5 2.6.9-1.5 2.5-2.6 4.5-2.6C19.2 4.5 21.4 8 19.8 11.7 17.7 16.3 12 21 12 21z"/></svg>`;

  /* ---------- canvas ---------- */
  const canvas = $('scene'), ctx = canvas.getContext('2d');
  let W = 320, H = 260, DPR = 1;

  function resize() {
    const r = el.stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (G) {
      // scale up on a big stage (a wider window lets the characters grow past the phone size)
      const kWide = Math.max(1, W / 420);
      G.heroK = clamp(Math.min(H / 430, kWide), 0.46, 2.4);
      G.enemyK = clamp(Math.min(H / 430, kWide), 0.52, 2.4);
      // the stage can change height mid-round (keypad toggled): re-anchor falling creatures to
      // the new floor, otherwise they keep their old target below the stage
      for (const e of G.enemies) {
        if (!e.alive || e.resolved || e.popped) continue;
        e.ty = targetY() - e.tyOff;
        e.y = lerp(e.y0, e.ty, e.p);
      }
    }
  }
  window.addEventListener('resize', () => { resize(); });

  /* static star field, normalised so it survives resizes */
  const SKY = Array.from({ length: 70 }, () => ({
    x: Math.random(), y: Math.random() * 0.85, r: Math.random() * 1.4 + 0.5,
    ph: Math.random() * 6.28, sp: 0.6 + Math.random() * 1.2,
  }));

  /* ---------- game state ---------- */
  let G = null;

  function newRound() {
    G = {
      queue: makeQuestions(max, roundSize), total: roundSize, done: 0, seq: 0,
      score: 0, streak: 0, bestStreak: 0, firstTry: 0, slips: 0, times: [], wrong: {},
      hearts: MAX_HEARTS, popped: 0,
      typed: '', targetId: 0, shownTarget: 0,
      goodText: '', goodUntil: 0,
      enemies: [], projectiles: [], particles: [], floaters: [], drops: [], lastLevel: 1,
      raf: 0, running: false, epoch: 0, lastT: 0, pausedAt: 0,
      firedAt: -9999, hurtAt: -9999, blinkAt: 0, blinkUntil: 0,
      heroK: 1, enemyK: 1,
    };
  }

  function heroPos() {
    const k = G.heroK;
    return { x: W / 2, y: H - 16, top: H - 16 - 112 * k, k };
  }
  function targetY() {
    const b = heroPos();
    return clamp(b.top - 30 * G.enemyK, 34, H - 40);
  }

  function updateHud() {
    el.score.textContent = String(G.score);
    el.streak.textContent = String(G.streak);
    el.hearts.innerHTML = Array.from({ length: MAX_HEARTS }, (_, i) => heartSVG(i >= G.hearts)).join('');
    el.hearts.setAttribute('aria-label', `${G.hearts} hearts left`);
    el.progress.style.width = `${(G.done / G.total) * 100}%`;
    el.batsLeft.textContent = `${Math.max(0, G.total - G.done)} to go`;
  }

  function startRound() {
    newRound();
    show('game');
    resize();
    updateHud();
    el.feedback.textContent = ''; el.feedback.className = 'feedback';
    el.answerText.textContent = '';
    G.running = true;
    fillSlots();
    G.lastT = 0;
    G.raf = requestAnimationFrame(frame);
  }

  // how many creatures share the sky: earned by a run of right answers, never by mistakes
  function level() {
    if (G.streak >= 7) return 3;
    if (G.streak >= 3) return 2;
    return 1;
  }
  const liveEnemies = () => G.enemies.filter((e) => e.alive);
  function targetEnemy() {
    // the one closest to the hero owns the big prompt
    let best = null;
    for (const e of G.enemies) if (e.alive && (!best || e.y > best.y)) best = e;
    return best;
  }
  // three lanes so simultaneous bubbles never sit on top of each other
  function pickX() {
    const lanes = [0.22, 0.5, 0.78];
    const live = liveEnemies();
    const free = lanes.filter((f) => live.every((e) => Math.abs(e.x0 - W * f) > W * 0.16));
    const pool = free.length ? free : lanes;
    const f = pool[Math.floor(Math.random() * pool.length)];
    return W * f + (Math.random() - 0.5) * Math.min(14, W * 0.03);
  }
  function spawnEnemy() {
    if (!G.queue.length) return;
    const q = G.queue.shift();
    const n = level();
    const base = Math.max(5000, 8800 - G.streak * 300);    // longer streak = faster, but calmer after a slip
    const dur = Math.round(base * (1 + 0.22 * (n - 1)));   // more of them = more time for each
    const rise = Math.max(1, G.enemyK);          // room for the bubble above the creature at spawn
    const x0 = pickX(), tyOff = Math.random() * 14 * rise;
    G.enemies.push({
      id: ++G.seq, q, op: q.op,
      a: q.a, b: q.b, text: q.text, answer: q.answer,
      x0, x: x0, y0: 96 * rise, y: 96 * rise, ty: targetY() - tyOff, tyOff, p: 0,
      // if the tab is hidden the loop is paused; treat this one as starting at the pause moment
      t0: (document.hidden && G.pausedAt) ? G.pausedAt : performance.now(), dur,
      alive: true, hadWrong: false, retreating: false, gone: false, retreatAt: 0, retreatP: 0,
      popped: false, resolved: false, impactAt: 0, hidden: false, escaped: false,
      phase: Math.random() * 6.28,
    });
  }
  // an extra creature that is no longer allowed flies back up (question returns to the front)
  function retreat(e, ts) {
    if (e.retreating) return;
    e.alive = false;
    e.retreating = true;
    e.retreatAt = ts;
    e.y0 = e.y;
    G.queue.unshift(e.q);
  }
  function trimSwarm(ts) {
    const lv = level();
    if (lv < G.lastLevel) G.lastLevel = lv;   // so the "two at once" line can come back when earned again
    const live = liveEnemies();
    if (live.length <= lv) return;
    // keep the ones closest to the hero (those own the prompt), sent the rest away
    live.slice().sort((a, b) => b.y - a.y).slice(lv).forEach((e) => retreat(e, ts));
  }
  function fillSlots() {
    if (!G || !G.running) return;
    const lv = level();
    if (lv > G.lastLevel) {
      G.lastLevel = lv;
      el.feedback.textContent = lv === 2 ? 'Two at once — stay sharp!' : 'Three at once!';
      el.feedback.className = 'feedback combo';
      sfx.combo();
    }
    while (G.queue.length && liveEnemies().length < lv) spawnEnemy();
    if (!G.queue.length && liveEnemies().length === 0
        && G.enemies.every((e) => e.resolved || e.escaped || e.retreating)) {
      after(120, () => { if (G && G.running) endRound(); });
    }
  }
  // the big prompt follows whichever live enemy is lowest on screen
  function syncTarget() {
    const t = targetEnemy();
    const id = t ? t.id : 0;
    G.targetId = id;
    if (id === G.shownTarget) return;
    G.shownTarget = id;
    G.typed = '';
    el.answerText.textContent = '';
    if (t) el.problem.textContent = t.text;
  }

  function after(ms, fn) {
    const epoch = G ? G.epoch : -1;
    setTimeout(() => { if (G && G.epoch === epoch) fn(); }, ms);
  }

  function factOf(e) {
    if (e.op === '×' || e.op === '+') return `${Math.min(e.a, e.b)} ${e.op} ${Math.max(e.a, e.b)}`;
    return e.text;
  }

  /* ---------- input ---------- */
  function pressKey(payload) {
    if (!G || !G.running || liveEnemies().length === 0) return;
    if (payload === 'del') { sfx.tap(); G.typed = G.typed.slice(0, -1); el.answerText.textContent = G.typed; return; }
    if (payload === 'ok') return submit();
    if (/^[0-9]$/.test(payload)) {
      if (G.typed.length >= 4) return;
      sfx.tap();
      G.typed += payload;
      el.answerText.textContent = G.typed;
      // only the highlighted (gold-rimmed) creature takes an answer: auto-submit when this is its number
      const t = targetEnemy();
      if (t && t.answer === Number(G.typed)) submit();
    }
  }

  function submit() {
    if (!G || G.typed === '') return;
    const live = liveEnemies();
    if (!live.length) return;
    const n = Number(G.typed);
    const tgt = targetEnemy();
    if (tgt && tgt.answer === n) return correct(tgt);
    // a number that would answer a different creature is refused, not counted as a slip
    if (live.some((e) => e !== tgt && e.answer === n)) {
      G.typed = '';
      el.answerText.textContent = '';
      el.feedback.textContent = 'That is the other one — answer the gold bubble first';
      el.feedback.className = 'feedback combo';
      sfx.tap();
      return;
    }
    const e = tgt || live[0];
    const fact = factOf(e);
    G.wrong[fact] = (G.wrong[fact] || 0) + 1;
    G.slips += 1;
    if (tgt) tgt.hadWrong = true;
    G.streak = 0;
    G.goodUntil = 0;              // no lingering answer: the bubble empties so she starts fresh
    G.typed = '';
    el.answerText.textContent = '';
    el.streak.textContent = '0';
    el.feedback.textContent = Math.random() < 0.5 ? 'Not quite — try again' : 'Oops! Have another go';
    el.feedback.className = 'feedback bad';
    sfx.bad();
  }

  /* ---------- scoring ---------- */
  function correct(bat) {
    const now = performance.now();
    const secs = (now - bat.t0) / 1000;
    const first = !bat.hadWrong;
    bat.alive = false;

    let pts;
    if (!first) pts = 1;
    else if (secs < 2) pts = 10;
    else if (secs < 3.5) pts = 8;
    else if (secs < 5) pts = 6;
    else pts = 4;

    if (first) {
      G.firstTry += 1;
      G.streak += 1;
      G.bestStreak = Math.max(G.bestStreak, G.streak);
      G.times.push(secs);
    }
    const combo = G.streak >= 10 ? 2 : G.streak >= 5 ? 1.5 : 1;
    const gained = Math.round(pts * combo);
    G.score += gained;
    G.done += 1;
    G.popped += 1;
    G.firedAt = now;
    G.goodText = G.typed;
    G.goodUntil = now + ANSWER_LINGER_MS;
    G.typed = '';
    el.answerText.textContent = '';

    // beam from the wand to the enemy
    const hero = heroPos();
    G.projectiles.push({
      x0: hero.x + 40 * hero.k, y0: hero.y - 58 * hero.k,
      x1: bat.x, y1: bat.y, t0: now, dur: 130,
    });
    bat.popped = true;
    bat.impactAt = now + 130;

    el.feedback.className = 'feedback' + (combo > 1 ? ' combo' : ' good');
    el.feedback.textContent = `+${gained}${combo > 1 ? `  ×${combo} combo!` : ''}${first && secs < 2 ? '  fast!' : ''}`;
    G.floaters.push({ x: clamp(bat.x + 34, 40, W - 40), y: bat.y + 4, text: `+${gained}`, life: 900, max: 900, color: combo > 1 ? '#ffd166' : '#a7f3d0' });

    if (combo > 1) sfx.combo(); else if (first) sfx.pop(); else sfx.good();
    sfx.shoot();
    updateHud();
  }

  function escape(bat) {
    const now = performance.now();
    const fact = factOf(bat);
    G.wrong[fact] = (G.wrong[fact] || 0) + 1;
    G.slips += 1;
    bat.alive = false; bat.escaped = true; bat.hidden = true; bat.resolved = true;
    G.done += 1;
    G.hearts -= 1; G.streak = 0;
    G.hurtAt = now;
    el.feedback.textContent = G.hearts > 0 ? 'It got away — watch out!' : 'Oh no, that was the last heart!';
    el.feedback.className = 'feedback bad';
    sfx.hurt();
    updateHud();
    if (G.hearts <= 0) { after(800, endRound); return; }
    after(600, fillSlots);
  }

  /* ---------- main loop ---------- */
  // Background tabs stop requestAnimationFrame; pause the clock so enemies don't ambush on return.
  function pauseLoop() {
    if (!G || !G.running || G.pausedAt) return;
    G.pausedAt = performance.now();
    cancelAnimationFrame(G.raf);
  }
  function resumeLoop() {
    if (!G || !G.running || !G.pausedAt) return;
    const d = performance.now() - G.pausedAt;
    G.pausedAt = 0;
    const shift = (o) => {
      if (!o) return;
      if (o.t0 !== undefined) o.t0 += d;
      if (o.impactAt) o.impactAt += d;
      if (o.retreatAt) o.retreatAt += d;
    };
    G.enemies.forEach(shift);
    G.projectiles.forEach(shift);
    G.floaters.forEach(shift);
    G.firedAt += d; G.hurtAt += d; G.blinkAt += d; G.blinkUntil += d;
    G.lastT = 0;
    G.raf = requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseLoop(); else resumeLoop();
  });

  function frame(ts) {
    if (!G || !G.running || G.pausedAt) return;
    G.raf = requestAnimationFrame(frame);
    const dt = clamp((ts - (G.lastT || ts)) / 16.667, 0.2, 2.5);
    G.lastT = ts;
    update(ts, dt);
    render(ts);
  }

  function update(ts, dt) {
    for (const e of G.enemies) {
      if (e.retreating) {
        const p = clamp((ts - e.retreatAt) / 480, 0, 1);
        e.retreatP = p;
        e.y = e.y0 - 170 * p;
        if (p >= 1) e.gone = true;
      } else if (e.alive) {
        const p = clamp((ts - e.t0) / e.dur, 0, 1);
        e.p = p;
        e.y = lerp(e.y0, e.ty, p);
        const wig = Math.sin(p * 5 + e.phase) * Math.min(12, W * 0.035);
        e.x = clamp(e.x0 + wig, 44, W - 44);
        if (p >= 1) escape(e);
      } else if (e.popped && !e.resolved && ts >= e.impactAt) {
        e.resolved = true; e.hidden = true;
        burst(e.x, e.y);
        G.drops.push({ x: e.x, y: e.y, vy: 0.6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.08, life: 1600, max: 1600 });
        after(380, fillSlots);
      }
    }
    trimSwarm(ts);
    G.enemies = G.enemies.filter((e) => (e.retreating && !e.gone) || e.alive || (e.popped && !e.resolved));
    syncTarget();

    G.projectiles = G.projectiles.filter((pr) => ts - pr.t0 < pr.dur);
    for (const p of G.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.14 * dt; p.life -= 16.667 * dt;
    }
    G.particles = G.particles.filter((p) => p.life > 0);
    for (const f of G.floaters) { f.y -= 0.55 * dt; f.life -= 16.667 * dt; }
    G.floaters = G.floaters.filter((f) => f.life > 0);
    for (const d of G.drops) { d.y += d.vy * dt; d.vy += 0.01 * dt; d.rot += d.vr * dt; d.life -= 16.667 * dt; }
    G.drops = G.drops.filter((d) => d.life > 0);

    if (ts > G.blinkAt && ts > G.blinkUntil) { G.blinkUntil = ts + 130; G.blinkAt = ts + 2200 + Math.random() * 2200; }
  }

  function burst(x, y) {
    const spark = (BEAMS[equipped.beam] || BEAMS.star).spark;
    const palette = [spark, '#ffd166', '#ff7eb6', '#7dd3fc', '#c4b5fd'];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n + Math.random() * 0.5;
      const sp = 1.6 + Math.random() * 2.6;
      G.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6,
        life: 380 + Math.random() * 260, max: 640,
        size: 2 + Math.random() * 3,
        color: palette[(Math.random() * palette.length) | 0],
      });
    }
  }

  /* ---------- drawing helpers ---------- */
  function starPath(c, x, y, r, rot = 0) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r * 0.45 : r;
      const a = rot + (Math.PI / 5) * i - Math.PI / 2;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.closePath();
  }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function drawStar(c, x, y, r, rot) {
    starPath(c, x, y, r, rot);
    c.fillStyle = '#ffd166'; c.fill();
    c.lineWidth = Math.max(1, r * 0.12); c.strokeStyle = 'rgba(255,255,255,.7)'; c.stroke();
  }
  function glowDot(c, x, y, r, rgb) {
    const gl = c.createRadialGradient(x, y, 0, x, y, r);
    gl.addColorStop(0, `rgba(${rgb},.9)`); gl.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = gl; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  function cloud(c, x, y, r, col) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r * 0.7, 0, TAU);
    c.arc(x + r * 0.75, y - r * 0.25, r * 0.85, 0, TAU);
    c.arc(x + r * 1.6, y, r * 0.65, 0, TAU);
    c.arc(x + r * 0.8, y + r * 0.35, r * 0.7, 0, TAU);
    c.fill();
  }

  /* ---------- backgrounds (skies) ---------- */
  function drawBackground(c, id, w, h, ts) {
    const g = c.createLinearGradient(0, 0, 0, h);
    if (id === 'sunset') {
      g.addColorStop(0, '#3b1f6e'); g.addColorStop(0.42, '#b84a72');
      g.addColorStop(0.74, '#ff8a5c'); g.addColorStop(1, '#ffc46b');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      const sx = w * 0.26, sy = h * 0.7, sr = Math.min(w, h) * 0.13;
      glowDot(c, sx, sy, sr * 2.8, '255,236,150');
      c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.fill();
      cloud(c, w * 0.12, h * 0.3, Math.min(w, h) * 0.07, 'rgba(255,210,190,.32)');
      cloud(c, w * 0.58, h * 0.2, Math.min(w, h) * 0.055, 'rgba(255,190,170,.28)');
      c.fillStyle = '#3a1444';
      c.beginPath(); c.moveTo(0, h);
      c.quadraticCurveTo(w * 0.25, h - h * 0.16, w * 0.55, h - h * 0.08);
      c.quadraticCurveTo(w * 0.8, h - h * 0.02, w, h - h * 0.12);
      c.lineTo(w, h); c.closePath(); c.fill();
      c.fillStyle = '#4d1b57';
      c.beginPath(); c.moveTo(0, h);
      c.quadraticCurveTo(w * 0.35, h - h * 0.07, w * 0.7, h - h * 0.04);
      c.quadraticCurveTo(w * 0.88, h - h * 0.015, w, h - h * 0.05);
      c.lineTo(w, h); c.closePath(); c.fill();
      return;
    }
    if (id === 'meadow') {
      g.addColorStop(0, '#4aa9f2'); g.addColorStop(0.6, '#a8dcff'); g.addColorStop(1, '#e6f6ff');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      const sx = w * 0.82, sy = h * 0.15, sr = Math.min(w, h) * 0.09;
      glowDot(c, sx, sy, sr * 2.8, '255,245,180');
      c.fillStyle = '#fff6bd'; c.beginPath(); c.arc(sx, sy, sr, 0, TAU); c.fill();
      cloud(c, w * 0.08, h * 0.24, Math.min(w, h) * 0.08, 'rgba(255,255,255,.9)');
      cloud(c, w * 0.5, h * 0.14, Math.min(w, h) * 0.06, 'rgba(255,255,255,.8)');
      c.fillStyle = '#7ecf6a';
      c.beginPath(); c.moveTo(0, h);
      c.quadraticCurveTo(w * 0.25, h - h * 0.2, w * 0.55, h - h * 0.1);
      c.quadraticCurveTo(w * 0.8, h - h * 0.03, w, h - h * 0.15);
      c.lineTo(w, h); c.closePath(); c.fill();
      c.fillStyle = '#4fae5c';
      c.beginPath(); c.moveTo(0, h);
      c.quadraticCurveTo(w * 0.35, h - h * 0.09, w * 0.7, h - h * 0.05);
      c.quadraticCurveTo(w * 0.88, h - h * 0.02, w, h - h * 0.06);
      c.lineTo(w, h); c.closePath(); c.fill();
      return;
    }
    if (id === 'space') {
      g.addColorStop(0, '#03020d'); g.addColorStop(0.6, '#120a34'); g.addColorStop(1, '#1d1048');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      glowDot(c, w * 0.2, h * 0.55, Math.min(w, h) * 0.5, '255,110,220');
      glowDot(c, w * 0.85, h * 0.7, Math.min(w, h) * 0.45, '90,150,255');
      for (const s of SKY) {
        c.globalAlpha = 0.45 + 0.55 * Math.sin(ts / 600 * s.sp + s.ph) ** 2;
        c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x * w, s.y * h, s.r * 0.9, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
      // ringed planet
      const px = w * 0.78, py = h * 0.22, pr = Math.min(w, h) * 0.085;
      c.fillStyle = '#a78bfa'; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
      c.fillStyle = '#c4b5fd'; c.beginPath(); c.arc(px - pr * 0.3, py - pr * 0.25, pr * 0.45, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,220,180,.75)'; c.lineWidth = Math.max(1.4, pr * 0.16);
      c.beginPath(); c.ellipse(px, py, pr * 1.9, pr * 0.55, -0.35, 0, TAU); c.stroke();
      // rocky horizon
      c.fillStyle = '#150d38';
      c.beginPath(); c.moveTo(0, h);
      c.quadraticCurveTo(w * 0.25, h - h * 0.13, w * 0.5, h - h * 0.07);
      c.quadraticCurveTo(w * 0.78, h - h * 0.02, w, h - h * 0.1);
      c.lineTo(w, h); c.closePath(); c.fill();
      return;
    }
    if (id === 'aurora') {
      g.addColorStop(0, '#04101f'); g.addColorStop(0.6, '#0a2338'); g.addColorStop(1, '#0d3045');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      for (const s of SKY) {
        if (s.y > 0.6) continue;
        c.globalAlpha = 0.5 + 0.5 * Math.sin(ts / 800 * s.sp + s.ph);
        c.fillStyle = '#e8f6ff'; c.beginPath(); c.arc(s.x * w, s.y * h, s.r * 0.8, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
      // curtains: vertical rays whose tops follow a slow wave, fading downward
      const ribbons = [
        ['110,255,200', 0.30, 0.09, 1.7, 0.0006],
        ['150,170,255', 0.38, 0.07, 2.3, -0.0004],
        ['220,150,255', 0.20, 0.11, 1.1, 0.0008],
      ];
      const strip = Math.max(3, w / 48);
      for (const [col, base, amp, freq, spd] of ribbons) {
        const band = h * 0.34;
        for (let x = -strip; x < w; x += strip) {
          const u = (x + strip / 2) / w;
          const yTop = h * base
            + Math.sin(u * freq * 6 + ts * spd * 6) * h * amp
            + Math.sin(u * freq * 13 + ts * spd * 12) * h * 0.02;
          const fold = 0.5 + 0.5 * Math.sin(u * freq * 21 + ts * spd * 9);
          const grd = c.createLinearGradient(0, yTop, 0, yTop + band);
          grd.addColorStop(0, `rgba(${col},0)`);
          grd.addColorStop(0.16, `rgba(${col},${(0.36 * fold).toFixed(3)})`);
          grd.addColorStop(0.55, `rgba(${col},${(0.13 * fold).toFixed(3)})`);
          grd.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = grd;
          c.fillRect(x, yTop, strip + 1, band);
        }
      }
      c.fillStyle = '#0a1a2c';
      c.beginPath(); c.moveTo(0, h);
      c.quadraticCurveTo(w * 0.28, h - h * 0.14, w * 0.55, h - h * 0.08);
      c.quadraticCurveTo(w * 0.8, h - h * 0.03, w, h - h * 0.1);
      c.lineTo(w, h); c.closePath(); c.fill();
      return;
    }
    // default: moonlit night
    g.addColorStop(0, '#070420'); g.addColorStop(0.55, '#171046'); g.addColorStop(1, '#2c1c66');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (const s of SKY) {
      const tw = 0.55 + 0.45 * Math.sin(ts / 700 * s.sp + s.ph);
      c.globalAlpha = tw; c.fillStyle = '#fff8e1';
      c.beginPath(); c.arc(s.x * w, s.y * h, s.r, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    const mx = w * 0.84, my = h * 0.16, mr = Math.max(12, Math.min(w, h) * 0.09);
    glowDot(c, mx, my, mr * 2.4, '255,240,190');
    c.fillStyle = '#fff1b8'; c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fill();
    c.fillStyle = '#171046'; c.beginPath(); c.arc(mx - mr * 0.42, my - mr * 0.22, mr * 0.88, 0, TAU); c.fill();
    c.fillStyle = '#120b34';
    c.beginPath(); c.moveTo(0, h);
    c.quadraticCurveTo(w * 0.22, h - h * 0.11, w * 0.5, h - h * 0.055);
    c.quadraticCurveTo(w * 0.78, h - h * 0.005, w, h - h * 0.075);
    c.lineTo(w, h); c.closePath(); c.fill();
    c.fillStyle = '#1a1145';
    c.beginPath(); c.moveTo(0, h);
    c.quadraticCurveTo(w * 0.3, h - h * 0.045, w * 0.62, h - h * 0.022);
    c.quadraticCurveTo(w * 0.85, h - h * 0.005, w, h - h * 0.034);
    c.lineTo(w, h); c.closePath(); c.fill();
  }

  /* ---------- enemies ---------- */
  function drawEnemy(c, id, o) {
    const flap = o.flap ?? 0;
    if (id === 'ghost') {
      c.fillStyle = 'rgba(238,244,255,.94)';
      c.beginPath();
      c.arc(0, -4, 17, Math.PI, 0);
      c.lineTo(17, 8);
      c.quadraticCurveTo(13, 15, 8, 9);
      c.quadraticCurveTo(4, 16, 0, 9);
      c.quadraticCurveTo(-4, 16, -8, 9);
      c.quadraticCurveTo(-13, 15, -17, 8);
      c.closePath(); c.fill();
      c.fillStyle = 'rgba(238,244,255,.9)';
      c.beginPath(); c.arc(-19, 1, 4.5, 0, TAU); c.fill();
      c.beginPath(); c.arc(19, 1, 4.5, 0, TAU); c.fill();
      c.fillStyle = '#241653';
      c.beginPath(); c.ellipse(-6, -5, 2.6, 3.6, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(6, -5, 2.6, 3.6, 0, 0, TAU); c.fill();
      c.beginPath(); c.arc(0, 3, 3.2, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,150,190,.45)';
      c.beginPath(); c.arc(-11, 1, 3, 0, TAU); c.fill();
      c.beginPath(); c.arc(11, 1, 3, 0, TAU); c.fill();
      return;
    }
    if (id === 'owl') {
      c.fillStyle = '#a1633b';
      for (const d of [-1, 1]) {
        c.save(); c.scale(d, 1); c.translate(18, 0); c.rotate(-0.2 - flap * 0.4);
        c.beginPath(); c.ellipse(8, 0, 12, 20, 0, 0, TAU); c.fill();
        c.restore();
      }
      c.fillStyle = '#c78a55';
      c.beginPath(); c.ellipse(0, 0, 21, 23, 0, 0, TAU); c.fill();
      c.fillStyle = '#f0d4ae';
      c.beginPath(); c.ellipse(0, 7, 13, 15, 0, 0, TAU); c.fill();
      // ear tufts
      c.fillStyle = '#a1633b';
      c.beginPath(); c.moveTo(-20, -16); c.lineTo(-13, -27); c.lineTo(-7, -18); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(20, -16); c.lineTo(13, -27); c.lineTo(7, -18); c.closePath(); c.fill();
      // eyes
      c.fillStyle = '#fff'; c.beginPath(); c.arc(-8, -5, 8, 0, TAU); c.fill();
      c.beginPath(); c.arc(8, -5, 8, 0, TAU); c.fill();
      c.fillStyle = '#2a1b5e'; c.beginPath(); c.arc(-8, -5, 3.4, 0, TAU); c.fill();
      c.beginPath(); c.arc(8, -5, 3.4, 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(-9, -6, 1.1, 0, TAU); c.fill();
      c.beginPath(); c.arc(7, -6, 1.1, 0, TAU); c.fill();
      // beak
      c.fillStyle = '#f59e0b';
      c.beginPath(); c.moveTo(-4, 1); c.lineTo(4, 1); c.lineTo(0, 8); c.closePath(); c.fill();
      return;
    }
    if (id === 'imp') {
      c.fillStyle = '#9b6bff';
      for (const d of [-1, 1]) {
        c.save(); c.scale(d, 1);
        c.beginPath(); c.moveTo(10, -6);
        c.quadraticCurveTo(28, -18 - flap * 10, 30, 2);
        c.quadraticCurveTo(20, 4, 12, 8);
        c.closePath(); c.fill();
        c.restore();
      }
      c.strokeStyle = '#7c3aed'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(6, 12); c.quadraticCurveTo(16, 22, 22, 14); c.stroke();
      c.fillStyle = '#7c3aed';
      c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill();
      // horns
      c.fillStyle = '#ffd166';
      c.beginPath(); c.moveTo(-10, -10); c.lineTo(-7, -22); c.lineTo(-2, -12); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(10, -10); c.lineTo(7, -22); c.lineTo(2, -12); c.closePath(); c.fill();
      // face
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(-5.5, -2, 3.2, 0, TAU); c.fill();
      c.beginPath(); c.arc(5.5, -2, 3.2, 0, TAU); c.fill();
      c.fillStyle = '#2a1b5e';
      c.beginPath(); c.arc(-5, -1.5, 1.7, 0, TAU); c.fill();
      c.beginPath(); c.arc(5, -1.5, 1.7, 0, TAU); c.fill();
      c.strokeStyle = '#2a1b5e'; c.lineWidth = 1.8; c.lineCap = 'round';
      c.beginPath(); c.arc(0, 3, 5, 0.15, Math.PI - 0.15); c.stroke();
      return;
    }
    // bat
    c.fillStyle = '#8168ee';
    for (const dir of [-1, 1]) {
      c.save(); c.scale(dir, 1);
      c.beginPath();
      c.moveTo(9, -4);
      c.quadraticCurveTo(30, -20 - flap * 14, 52, -2 - flap * 10);
      c.quadraticCurveTo(34, 2 - flap * 3, 30, 12);
      c.quadraticCurveTo(20, 6, 10, 12);
      c.closePath(); c.fill();
      c.restore();
    }
    c.fillStyle = '#5640bd';
    c.strokeStyle = '#c9b8ff'; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(0, 0, 13, 16, 0, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-11, -10); c.lineTo(-7, -24); c.lineTo(-2, -12); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(11, -10); c.lineTo(7, -24); c.lineTo(2, -12); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#ffd166';
    c.beginPath(); c.arc(-4.5, -2, 2.1, 0, TAU); c.fill();
    c.beginPath(); c.arc(4.5, -2, 2.1, 0, TAU); c.fill();
    c.fillStyle = '#fff';
    c.beginPath(); c.moveTo(-4, 6); c.lineTo(-2, 11); c.lineTo(0, 6); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(1, 6); c.lineTo(3, 11); c.lineTo(5, 6); c.closePath(); c.fill();
  }

  function drawEnemyOnScene(b, ts, isTarget, withBubble = true) {
    if (b.hidden) return;
    const k = G.enemyK;
    const flap = Math.sin(ts / 130 + b.phase);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(k, k);
    ctx.shadowColor = 'rgba(196,178,255,.95)'; ctx.shadowBlur = 22;
    drawEnemy(ctx, equipped.enemy, { flap });
    ctx.restore();

    if (!withBubble) return;
    // question bubble above it
    const text = b.text;
    const zoom = isTarget ? 1.16 : 1;
    const bh = Math.round(30 * Math.max(0.85, k) * zoom);
    ctx.font = `800 ${Math.round(17 * Math.max(0.85, k) * zoom)}px ui-rounded, system-ui, sans-serif`;
    const tw = ctx.measureText(text).width + 22;
    const bx = clamp(b.x - tw / 2, 4, W - tw - 4);
    const by = b.y - 30 * k - bh - 6;
    ctx.fillStyle = isTarget ? 'rgba(255,255,255,.99)' : 'rgba(240,236,255,.86)';
    roundRect(ctx, bx, by, tw, bh, bh / 2); ctx.fill();
    if (isTarget) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.beginPath();
    ctx.moveTo(b.x - 6, by + bh - 1); ctx.lineTo(b.x, by + bh + 8); ctx.lineTo(b.x + 6, by + bh - 1); ctx.fill();
    ctx.fillStyle = '#241653'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + tw / 2, by + bh / 2 + 1);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }

  /* ---------- heroes ---------- */
  const CHARS = {
    luna:   { ear: 'long',  body: '#fdfbff', inner: '#ffc2d8', nose: '#ff7eb6', cheek: 'rgba(255,150,190,.55)', eye: '#2a1b5e' },
    cleo:   { ear: 'cat',   body: '#f8d9a8', inner: '#ffb3c7', nose: '#e06b8b', cheek: 'rgba(255,140,170,.5)', eye: '#3b2a1e', mark: '#e9a44c' },
    fenn:   { ear: 'fox',   body: '#ff9d4d', inner: '#fff1e0', nose: '#3b2a1e', cheek: 'rgba(255,120,90,.35)', eye: '#3b2a1e', muzzle: '#fff6ec' },
    mochi:  { ear: 'round', body: '#ffffff', inner: '#3b3350', nose: '#3b3350', cheek: 'rgba(255,150,190,.5)', eye: '#2a1b5e', mark: '#3b3350' },
    soleil: { ear: 'small', body: '#fdf6ff', inner: '#ffc2e2', nose: '#f09ac4', cheek: 'rgba(255,150,210,.55)', eye: '#2a1b5e', mane: ['#ff7eb6', '#c084fc', '#7dd3fc', '#fde68a'], horn: '#ffd166' },
  };

  function drawCharacter(c, id, o = {}) {
    const C = CHARS[id] || CHARS.luna;
    const blink = !!o.blink;

    // tails behind the body
    if (id === 'cleo') {
      c.strokeStyle = C.body; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(22, -16); c.quadraticCurveTo(52, -18, 46, -46); c.stroke();
      c.strokeStyle = C.mark; c.lineWidth = 3;
      c.beginPath(); c.moveTo(40, -27); c.lineTo(46, -32); c.stroke();
    } else if (id === 'fenn') {
      c.save(); c.translate(30, -22); c.rotate(0.5);
      c.fillStyle = C.body;
      c.beginPath(); c.ellipse(0, 0, 15, 25, 0, 0, TAU); c.fill();
      c.fillStyle = '#fff6ec';
      c.beginPath(); c.ellipse(0, -19, 11, 11, 0, 0, TAU); c.fill();
      c.restore();
    } else if (id === 'soleil') {
      c.strokeStyle = C.mane[0]; c.lineWidth = 8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(18, -30); c.quadraticCurveTo(46, -22, 40, -54); c.stroke();
      c.strokeStyle = C.mane[2]; c.lineWidth = 5;
      c.beginPath(); c.moveTo(22, -26); c.quadraticCurveTo(42, -18, 46, -44); c.stroke();
    }

    // ears
    if (C.ear === 'long') {
      for (const [ex, rot] of [[-14, -0.16], [14, 0.16]]) {
        c.save(); c.translate(ex, -74); c.rotate(rot);
        c.fillStyle = C.body;
        c.beginPath(); c.ellipse(0, -20, 8, 23, 0, 0, TAU); c.fill();
        c.fillStyle = C.inner;
        c.beginPath(); c.ellipse(0, -20, 4, 15, 0, 0, TAU); c.fill();
        c.restore();
      }
    } else if (C.ear === 'cat' || C.ear === 'fox' || C.ear === 'small') {
      const tall = C.ear === 'fox' ? 92 : C.ear === 'cat' ? 88 : 84;
      for (const d of [-1, 1]) {
        c.fillStyle = C.body;
        c.beginPath();
        c.moveTo(d * 7, -58); c.lineTo(d * 20, -tall); c.lineTo(d * 29, -58);
        c.closePath(); c.fill();
        c.fillStyle = C.inner;
        c.beginPath();
        c.moveTo(d * 13, -62); c.lineTo(d * 20, -tall + 10); c.lineTo(d * 24, -62);
        c.closePath(); c.fill();
      }
    } else if (C.ear === 'round') {
      for (const d of [-1, 1]) {
        c.fillStyle = C.mark;
        c.beginPath(); c.arc(d * 21, -68, 12, 0, TAU); c.fill();
      }
    }

    // body
    c.fillStyle = C.body;
    c.beginPath(); c.ellipse(0, -38, 29, 33, 0, 0, TAU); c.fill();

    // markings
    if (id === 'cleo') {
      c.strokeStyle = C.mark; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-6, -66); c.lineTo(6, -66); c.stroke();
      c.beginPath(); c.moveTo(-8, -61); c.lineTo(8, -61); c.stroke();
    } else if (id === 'fenn') {
      c.fillStyle = C.muzzle;
      c.beginPath(); c.ellipse(0, -33, 18, 15, 0, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(-28, -40); c.lineTo(-17, -34); c.lineTo(-28, -27); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(28, -40); c.lineTo(17, -34); c.lineTo(28, -27); c.closePath(); c.fill();
    } else if (id === 'mochi') {
      c.fillStyle = C.mark;
      c.beginPath(); c.ellipse(-25, -30, 9, 13, 0.35, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(25, -30, 9, 13, -0.35, 0, TAU); c.fill();
    } else if (id === 'soleil') {
      for (let i = 0; i < 4; i++) {
        c.fillStyle = C.mane[i];
        c.beginPath();
        c.ellipse(-16 + i * 9, -70 - (i % 2) * 4, 6, 13, -0.5 + i * 0.3, 0, TAU);
        c.fill();
      }
      // horn
      c.fillStyle = C.horn;
      c.beginPath(); c.moveTo(-7, -72); c.lineTo(0, -106); c.lineTo(7, -72); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(190,140,20,.65)'; c.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        c.beginPath(); c.moveTo(-4 + i * 0.3, -80 - i * 8); c.lineTo(4 - i * 0.3, -84 - i * 8); c.stroke();
      }
    }

    // paws
    c.fillStyle = id === 'mochi' ? C.mark : C.body;
    c.beginPath(); c.ellipse(-18, -8, 9, 7, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(18, -8, 9, 7, 0, 0, TAU); c.fill();

    // face
    if (id === 'mochi') {
      c.fillStyle = C.mark;
      c.beginPath(); c.ellipse(-11, -45, 8.5, 10, 0.2, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(11, -45, 8.5, 10, -0.2, 0, TAU); c.fill();
      if (blink) {
        c.strokeStyle = '#fff'; c.lineWidth = 2; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-13, -45); c.lineTo(-7, -45); c.moveTo(7, -45); c.lineTo(13, -45); c.stroke();
      } else {
        c.fillStyle = '#fff';
        c.beginPath(); c.arc(-10, -45, 3.2, 0, TAU); c.fill();
        c.beginPath(); c.arc(10, -45, 3.2, 0, TAU); c.fill();
        c.fillStyle = '#2a1b5e';
        c.beginPath(); c.arc(-9.4, -45, 1.7, 0, TAU); c.fill();
        c.beginPath(); c.arc(10.6, -45, 1.7, 0, TAU); c.fill();
      }
    } else if (blink) {
      c.strokeStyle = C.eye; c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-13, -44); c.lineTo(-7, -44); c.moveTo(7, -44); c.lineTo(13, -44); c.stroke();
    } else {
      c.fillStyle = C.eye;
      c.beginPath(); c.arc(-10, -44, 3.1, 0, TAU); c.fill();
      c.beginPath(); c.arc(10, -44, 3.1, 0, TAU); c.fill();
      if (id === 'cleo') {
        c.fillStyle = '#fff';
        c.beginPath(); c.ellipse(-10, -44, 1.2, 2.4, 0, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(10, -44, 1.2, 2.4, 0, 0, TAU); c.fill();
      }
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(-9, -45, 1, 0, TAU); c.fill();
      c.beginPath(); c.arc(11, -45, 1, 0, TAU); c.fill();
    }

    // cheeks, nose, mouth
    c.fillStyle = C.cheek;
    c.beginPath(); c.arc(-18, -36, 4.2, 0, TAU); c.fill();
    c.beginPath(); c.arc(18, -36, 4.2, 0, TAU); c.fill();
    c.fillStyle = C.nose;
    c.beginPath(); c.moveTo(-3.5, -37); c.lineTo(3.5, -37); c.lineTo(0, -33); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(60,40,80,.5)'; c.lineWidth = 1.4; c.lineCap = 'round';
    c.beginPath(); c.arc(0, -32, 4.2, 0.25, Math.PI - 0.25); c.stroke();

    // whiskers
    if (id === 'cleo' || id === 'fenn') {
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.1;
      for (const d of [-1, 1]) {
        c.beginPath(); c.moveTo(d * 12, -34); c.lineTo(d * 26, -37); c.stroke();
        c.beginPath(); c.moveTo(d * 12, -31); c.lineTo(d * 26, -30); c.stroke();
      }
    }
  }

  function drawAccessory(c, id) {
    if (!id || id === 'none') return;
    if (id === 'hat') {
      c.fillStyle = '#6d4bff';
      c.beginPath(); c.moveTo(-24, -68); c.lineTo(0, -118); c.lineTo(24, -68); c.closePath(); c.fill();
      c.fillStyle = '#4c2ed6';
      c.beginPath(); c.ellipse(0, -68, 32, 8, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffd166'; starPath(c, 0, -82, 7, 0); c.fill();
    } else if (id === 'crown') {
      c.fillStyle = '#ffc531'; c.strokeStyle = '#e0a800'; c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(-22, -68); c.lineTo(-26, -94); c.lineTo(-12, -82);
      c.lineTo(0, -100); c.lineTo(12, -82); c.lineTo(26, -94); c.lineTo(22, -68);
      c.closePath(); c.fill(); c.stroke();
    } else if (id === 'bow') {
      c.fillStyle = '#ff7eb6';
      c.beginPath(); c.moveTo(16, -70); c.lineTo(34, -80); c.lineTo(34, -60); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(16, -70); c.lineTo(-2, -80); c.lineTo(-2, -60); c.closePath(); c.fill();
      c.fillStyle = '#e2428d';
      c.beginPath(); c.arc(16, -70, 4, 0, TAU); c.fill();
    } else if (id === 'daisy') {
      for (const [fx, fy, r] of [[-16, -70, 7], [0, -75, 8], [16, -70, 7]]) {
        c.fillStyle = '#fff';
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          c.beginPath(); c.ellipse(fx + Math.cos(a) * r * 0.72, fy + Math.sin(a) * r * 0.72, r * 0.46, r * 0.46, 0, 0, TAU); c.fill();
        }
        c.fillStyle = '#ffd166';
        c.beginPath(); c.arc(fx, fy, r * 0.42, 0, TAU); c.fill();
      }
    } else if (id === 'halo') {
      c.save();
      c.strokeStyle = '#ffe066'; c.lineWidth = 4;
      c.shadowColor = 'rgba(255,224,102,.9)'; c.shadowBlur = 12;
      c.beginPath(); c.ellipse(0, -98, 19, 5.5, 0, 0, TAU); c.stroke();
      c.restore();
    }
  }

  function drawHero(ts) {
    if (!G) return;
    const { x, y, k } = heroPos();
    const blink = ts <= G.blinkUntil;
    const firing = ts - G.firedAt < 170;
    const hurt = ts - G.hurtAt < 340;
    const bob = Math.sin(ts / 480) * 2.2;

    ctx.save();
    ctx.translate(x + (hurt ? Math.sin(ts / 18) * 3 : 0), y + bob);
    ctx.scale(k, k);

    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(0, 2, 30, 6, 0, 0, TAU); ctx.fill();

    drawCharacter(ctx, equipped.character, { blink });
    drawAccessory(ctx, equipped.accessory);

    // wand
    ctx.save();
    ctx.translate(26, -34);
    ctx.rotate(firing ? -0.35 : -0.12);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, -30); ctx.stroke();
    const glowR = firing ? 14 : 8;
    glowDot(ctx, 28, -32, glowR, '255,235,150');
    drawStar(ctx, 28, -32, firing ? 9 : 7, ts / 600);
    ctx.restore();

    ctx.restore();
  }

  // what the player has typed, spoken by the hero
  function drawSpeech(ts) {
    let text = G.typed, mood = 'typing';
    if (!text && G.goodUntil && ts < G.goodUntil && G.goodText) { text = G.goodText; mood = 'good'; }
    if (!text) return;
    const good = mood === 'good';
    const { x, y, k } = heroPos();
    const fs = Math.round(clamp(30 * k, 17, 34));
    ctx.font = `800 ${fs}px ui-rounded, system-ui, sans-serif`;
    const bh = Math.round(fs * 1.65);
    const bw = Math.max(bh, Math.ceil(ctx.measureText(text).width) + Math.round(fs * 0.95));
    // tall stage: bubble above the hero's head. Short stage: beside her (no room above).
    const side = k < 0.62;
    const bx = side
      ? clamp(x + 42 * k + 14, 6, W - bw - 6)
      : clamp(x - bw / 2, 6, W - bw - 6);
    const by = side
      ? clamp(y - 74 * k - bh / 2, 6, H - bh - 6)
      : Math.max(4, y - 122 * k - bh);
    const edge = good ? '#22c55e' : '#7c5cff';

    // tail, then the bubble body over its base
    ctx.beginPath();
    if (side) {
      ctx.moveTo(bx + 2, by + bh * 0.3); ctx.lineTo(bx - 13, by + bh * 0.55); ctx.lineTo(bx + 2, by + bh * 0.8);
    } else {
      ctx.moveTo(x - 8, by + bh - 2); ctx.lineTo(x, by + bh + 12); ctx.lineTo(x + 9, by + bh - 2);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.97)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = edge; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.97)';
    roundRect(ctx, bx, by, bw, bh, bh / 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = edge; ctx.stroke();

    ctx.fillStyle = good ? '#146c37' : '#241653';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 1);
    if (mood === 'typing' && Math.floor(ts / 520) % 2 === 0) {
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = '#7c5cff';
      ctx.fillRect(bx + bw / 2 + tw / 2 + fs * 0.18, by + bh * 0.27, Math.max(2, fs * 0.11), bh * 0.46);
    }
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }

  /* ---------- beams ---------- */
  const BEAMS = {
    star:    { trail: ['rgba(255,235,150,0)', 'rgba(255,235,150,.85)'], spark: '#ffd166' },
    heart:   { trail: ['rgba(255,120,170,0)', 'rgba(255,120,170,.85)'], spark: '#ff7eb6' },
    meteor:  { trail: ['rgba(255,140,60,0)', 'rgba(255,140,60,.9)'],   spark: '#ffb066' },
    sparkle: { trail: ['rgba(255,255,255,0)', 'rgba(255,255,255,.9)'],  spark: '#fff3c4' },
    rainbow: { trail: ['rgba(255,200,90,0)', 'rgba(255,200,90,.85)'],  spark: '#ffd166' },
    bolt:    { trail: ['rgba(125,249,255,0)', 'rgba(125,249,255,.9)'],  spark: '#7df9ff' },
  };

  function drawBeam(c, id, ts, s = 1) {
    c.save();
    c.scale(s, s);
    if (id === 'heart') {
      c.fillStyle = '#ff6fa5'; c.strokeStyle = '#fff'; c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(0, 8);
      c.bezierCurveTo(-13, -1, -9, -10, 0, -4);
      c.bezierCurveTo(9, -10, 13, -1, 0, 8);
      c.closePath(); c.fill(); c.stroke();
    } else if (id === 'meteor') {
      const g = c.createLinearGradient(-28, 0, 0, 0);
      g.addColorStop(0, 'rgba(255,120,40,0)'); g.addColorStop(1, 'rgba(255,200,90,.95)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(-28, 0); c.lineTo(-2, -7); c.lineTo(-2, 7); c.closePath(); c.fill();
      c.fillStyle = '#6b4a3a';
      c.beginPath(); c.arc(0, 0, 6.5, 0, TAU); c.fill();
      c.strokeStyle = '#ffdf9a'; c.lineWidth = 1.6; c.stroke();
    } else if (id === 'sparkle') {
      c.fillStyle = '#fffbe6';
      starPath(c, 0, 0, 11, ts / 200); c.fill();
      c.globalAlpha = 0.8; starPath(c, 7, -5, 4.5, 0.6); c.fill(); c.globalAlpha = 1;
    } else if (id === 'rainbow') {
      ['#ff7eb6', '#ffd166', '#7df9ff'].forEach((col, i) => {
        c.strokeStyle = col; c.lineWidth = 3; c.globalAlpha = 0.9; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-18 - i * 2, (i - 1) * 5); c.lineTo(-2, (i - 1) * 2.2); c.stroke();
      });
      c.globalAlpha = 1; drawStar(c, 1, 0, 8, ts / 120);
    } else if (id === 'bolt') {
      c.strokeStyle = '#e6feff'; c.lineWidth = 3.6; c.lineJoin = 'round'; c.lineCap = 'round';
      c.shadowColor = '#7df9ff'; c.shadowBlur = 12;
      c.beginPath();
      c.moveTo(-24, 0); c.lineTo(-14, -6); c.lineTo(-8, 5); c.lineTo(0, -1);
      c.stroke();
      c.shadowBlur = 0;
    } else {
      drawStar(c, 0, 0, 9, ts / 90);
    }
    c.restore();
  }

  /* ---------- shop previews ---------- */
  function paintPreview(cv, cat, id) {
    const c = cv.getContext('2d');
    const S = cv.width;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, S, S);
    c.setTransform(S / 52, 0, 0, S / 52, 0, 0);

    if (cat === 'background') {
      drawBackground(c, id, 52, 52, 0);
      return;
    }
    if (cat === 'character') {
      c.save(); c.translate(26, 49); c.scale(0.36, 0.36);
      drawCharacter(c, id, { blink: false });
      drawAccessory(c, equipped.accessory);
      c.restore();
      return;
    }
    if (cat === 'accessory') {
      c.fillStyle = '#efe9ff';
      c.beginPath(); c.arc(26, 30, 14, 0, TAU); c.fill();
      c.save(); c.translate(26, 48); c.scale(0.32, 0.32);
      drawAccessory(c, id);
      c.restore();
      return;
    }
    if (cat === 'beam') {
      c.save(); c.translate(26, 26); drawBeam(c, id, 0, 1); c.restore();
      return;
    }
    if (cat === 'enemy') {
      c.save(); c.translate(26, 30); c.scale(0.85, 0.85);
      drawEnemy(c, id, { flap: 0.6 });
      c.restore();
    }
  }

  /* ---------- scene render ---------- */
  function render(ts) {
    ctx.clearRect(0, 0, W, H);
    drawBackground(ctx, equipped.background, W, H, ts);

    for (const d of G.drops) {
      ctx.globalAlpha = clamp(d.life / d.max, 0, 1);
      drawStar(ctx, d.x, d.y, 6, d.rot);
    }
    ctx.globalAlpha = 1;

    for (const e of G.enemies) {
      if (e.retreating) {
        ctx.globalAlpha = 1 - (e.retreatP || 0) * 0.8;
        drawEnemyOnScene(e, ts, false, false);
        ctx.globalAlpha = 1;
      } else {
        drawEnemyOnScene(e, ts, e.id === G.targetId, true);
      }
    }

    const beam = equipped.beam, bt = BEAMS[beam] || BEAMS.star;
    for (const pr of G.projectiles) {
      const t = clamp((ts - pr.t0) / pr.dur, 0, 1);
      const e = 1 - Math.pow(1 - t, 2.2);
      const px = lerp(pr.x0, pr.x1, e), py = lerp(pr.y0, pr.y1, e);
      const grad = ctx.createLinearGradient(pr.x0, pr.y0, px, py);
      grad.addColorStop(0, bt.trail[0]); grad.addColorStop(1, bt.trail[1]);
      ctx.strokeStyle = grad; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pr.x0, pr.y0); ctx.lineTo(px, py); ctx.stroke();
      const ang = Math.atan2(pr.y1 - pr.y0, pr.x1 - pr.x0);
      ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
      drawBeam(ctx, beam, ts, 1);
      ctx.restore();
    }

    drawHero(ts);
    drawSpeech(ts);

    for (const p of G.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (const f of G.floaters) {
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
      ctx.font = '800 18px ui-rounded, system-ui, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,7,36,.75)';
      ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'start';
  }

  /* ---------- finish ---------- */
  function endRound() {
    if (!G || !G.running) return;
    G.running = false;
    G.epoch++;
    cancelAnimationFrame(G.raf);
    el.progress.style.width = '100%';

    const avg = G.times.length ? G.times.reduce((x, y) => x + y, 0) / G.times.length : 0;
    const slips = G.slips;                              // wrong submissions + creatures that got through
    let stars = 1;
    if (slips <= 1 && avg <= 4) stars = 3;              // at most one slip, under 4 s average
    else if (slips <= Math.floor(G.total / 4)) stars = 2;

    const prev = bestFor(max);
    const isBest = G.score > prev.score;
    if (isBest) saveBest(max, G.score);

    const earned = G.popped + (stars === 3 ? 2 : 0);
    wallet += earned;
    store.set(KEYS.wallet, wallet);

    const star = (on) => `<svg viewBox="0 0 24 24" class="${on ? '' : 'off'}" aria-hidden="true">
      <path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9z"/></svg>`;
    $('stars').innerHTML = Array.from({ length: 3 }, (_, i) => star(i < stars)).join('');
    $('stars').setAttribute('aria-label', `${stars} of 3 stars`);
    $('final-score').textContent = String(G.score);
    $('new-best').hidden = !isBest || prev.score === 0;
    $('res-zapped').textContent = `${G.popped}/${G.total}`;
    $('res-slips').textContent = String(slips);
    $('res-avg').textContent = `${avg.toFixed(1)}s`;
    $('res-stars-earned').textContent = `+${earned}`;

    const tricky = Object.keys(G.wrong);
    const box = $('tricky');
    $('tricky-title').hidden = !tricky.length;        // no heading when there is nothing to practise
    box.innerHTML = tricky.length
      ? tricky.slice(0, 6).map((f) => `<span class="chip">${f}</span>`).join('')
      : '<span class="chip clear">All clear — no slips!</span>';

    show('results');
    sfx.finish();
    renderShop();
    if (stars === 3 || (isBest && prev.score > 0)) confetti();
  }

  /* ---------- confetti ---------- */
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('confetti'), cx = c.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ['#ffb703', '#7c5cff', '#22c55e', '#ef4444', '#38bdf8', '#ff7eb6'];
    const bits = Array.from({ length: 110 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * Math.min(360, innerWidth * 0.6),
      y: innerHeight * 0.22, vx: (Math.random() - 0.5) * 11, vy: -Math.random() * 12 - 3,
      size: 5 + Math.random() * 6, color: colors[(Math.random() * colors.length) | 0],
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
    }));
    const start = performance.now();
    (function frame2(now) {
      const t = now - start;
      cx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of bits) {
        p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
        cx.fillStyle = p.color; cx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        cx.restore();
      }
      if (t < 1500) requestAnimationFrame(frame2); else cx.clearRect(0, 0, innerWidth, innerHeight);
    })(start);
  }

  /* ---------- wiring ---------- */
  function show(name) {
    Object.entries(screens).forEach(([k, s]) => s.classList.toggle('active', k === name));
    window.scrollTo(0, 0);
  }

  function quit() {
    if (G) { G.running = false; G.epoch++; cancelAnimationFrame(G.raf); }
    G = null;
    show('setup');
    setMax(max);
    renderShop();
  }

  document.querySelectorAll('.key').forEach((btn) => {
    btn.addEventListener('click', () => pressKey(btn.dataset.key));
  });

  /* ---------- on-screen keypad: toggle button + keyboard detection ----------
     Until the player touches the pad button, this is behavioural (the web has no "keyboard attached?" API):
     - a device with no touch input at all (a laptop / desktop) starts in keyboard mode;
     - on a touch device the keypad is shown, but the first hardware key press hides it
       (covers a tablet with a keyboard case);
     - a finger on the glass (touchstart) brings the keypad back.
     Once the button has been used, that stored choice wins (persists between games, nothing auto-switches). */
  const padBtn = $('pad-toggle');
  let keypadShown = null;
  function setKeypad(show) {
    if (show === keypadShown) return;
    keypadShown = show;
    screens.game.classList.toggle('no-keypad', !show);
    padBtn.setAttribute('aria-pressed', String(show));
    padBtn.setAttribute('aria-label', show ? 'Hide the number pad' : 'Show the number pad');
    padBtn.title = padBtn.getAttribute('aria-label');
    if (screens.game.classList.contains('active')) requestAnimationFrame(resize);
  }
  const padPref = store.get(KEYS.keypad, null);             // true/false once the button was used
  const touchFirst = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;
  setKeypad(padPref === null ? touchFirst : !!padPref);

  padBtn.addEventListener('click', () => {
    const next = !keypadShown;
    store.set(KEYS.keypad, next);
    setKeypad(next);
    sfx.tap();
  });

  document.addEventListener('keydown', (e) => {
    if (store.get(KEYS.keypad, null) !== null) return;       // an explicit choice is respected
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;       // typing a number in the limit box
    if (/^[0-9]$/.test(e.key) || e.key === 'Enter' || e.key === 'Backspace') setKeypad(false);
  }, true);
  window.addEventListener('touchstart', (e) => {
    if (store.get(KEYS.keypad, null) !== null) return;
    if (e.target && e.target.closest && e.target.closest('#pad-toggle')) return;
    setKeypad(true);
  }, { passive: true, capture: true });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;
    if (screens.shop.classList.contains('active')) {
      if (key === 'Escape') { e.preventDefault(); $('shop-back').click(); }
      return;
    }
    if (screens.setup.classList.contains('active')) {
      if (key === 'Enter' && document.activeElement !== maxInput && document.activeElement !== qInput) { e.preventDefault(); $('start').click(); }
      return;
    }
    if (screens.results.classList.contains('active')) {
      if (key === 'Enter') { e.preventDefault(); $('again').click(); }
      return;
    }
    if (/^[0-9]$/.test(key)) { e.preventDefault(); pressKey(key); }
    else if (key === 'Backspace') { e.preventDefault(); pressKey('del'); }
    else if (key === 'Enter') { e.preventDefault(); pressKey('ok'); }
    else if (key === 'Escape') { e.preventDefault(); quit(); }
  });

  $('start').addEventListener('click', () => {
    const v = clampMax(maxInput.value); maxInput.value = String(v); setMax(v);
    const qv = clampQ(qInput.value); qInput.value = String(qv); setQuestions(qv);
    try { audioCtx()?.resume?.(); } catch {}
    startRound();
  });
  $('open-shop').addEventListener('click', () => { sfx.tap(); renderShop(); show('shop'); });
  $('shop-back').addEventListener('click', () => { sfx.tap(); show('setup'); renderShop(); });
  $('quit').addEventListener('click', quit);
  $('again').addEventListener('click', startRound);
  $('change').addEventListener('click', quit);

  // resize the scene when the viewport changes while playing
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));


  renderShop();

  // read-only accessor for tests / the debug chat; nothing in the game reads it
  window.__msGame = () => G;
})();
