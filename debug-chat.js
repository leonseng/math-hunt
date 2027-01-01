/* Debug chat — a temporary developer aid.
   OFF unless enabled: open the game with ?chat=1 once (persisted), or call DebugChat.enable().
   Turn it off from the panel's "Hide" button or with ?chat=0.
   It talks to debug-bridge.py on port 8098 of the same host, which answers via a one-shot
   `hermes -p research-assistant -z ...` run (the same assistant that maintains this repo).
   To remove the feature entirely: delete this file and the <script src="debug-chat.js"> tag. */
(() => {
  'use strict';

  const KEY = 'msprint.debugChat';
  const params = new URLSearchParams(location.search);
  if (params.get('chat') === '1') localStorage.setItem(KEY, '1');
  if (params.get('chat') === '0') localStorage.removeItem(KEY);

  const BRIDGE = `${location.protocol}//${location.hostname}:8098/api/chat`;
  const errs = [];
  window.addEventListener('error', (e) => errs.push(String(e.message || e)));
  window.addEventListener('unhandledrejection', (e) => errs.push('unhandled: ' + String(e.reason)));

  const enabled = () => localStorage.getItem(KEY) === '1';

  /* ---------- state collection ---------- */
  const text = (id) => (document.getElementById(id)?.textContent || '').trim();
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  };

  function collectState() {
    const active = [...document.querySelectorAll('.screen')].find((s) => s.classList.contains('active'));
    return {
      screen: active ? active.id : null,
      hud: {
        score: text('hud-score'), streak: text('hud-streak'),
        hearts: document.querySelectorAll('#hud-hearts svg:not(.off)').length,
      },
      question: text('problem'), typed: text('answer-text'), feedback: text('feedback'),
      toGo: text('bats-left'),
      results: { stars: document.getElementById('stars')?.getAttribute('aria-label'), score: text('final-score'), zapped: text('res-zapped'), accuracy: text('res-accuracy') },
      settings: {
        max: localStorage.getItem('msprint.max'), gems: localStorage.getItem('msprint.gems'),
        sound: localStorage.getItem('msprint.sound'), equipped: localStorage.getItem('msprint.equipped'),
        ops: localStorage.getItem('msprint.ops'), keypad: localStorage.getItem('msprint.keypad'),
        questions: localStorage.getItem('msprint.questions'),
      },
      viewport: { w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1 },
      layout: { panel: rect('#game'), hud: rect('.hud'), stage: rect('.stage'), logRow: rect('.log-row'), progress: rect('.progress-track'), keypad: rect('.keypad'), keypadFirstRow: rect('.keypad .key') },
      errors: errs.slice(-5),
    };
  }

  function snapshot() {
    try { return document.getElementById('scene')?.toDataURL('image/png') || null; } catch { return null; }
  }

  /* ---------- UI ---------- */
  const CSS = `
  #dbg-fab { position: fixed; right: 8px; top: 46%; transform: translateY(-50%); z-index: 60;
    width: 38px; height: 38px; border-radius: 50%; border: 0; cursor: pointer; color: #fff;
    background: #6d4bff; box-shadow: 0 6px 18px rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; opacity: .88; }
  #dbg-fab svg { width: 19px; height: 19px; fill: currentColor; }
  #dbg-panel { position: fixed; right: 10px; bottom: 70px; z-index: 61; width: min(360px, calc(100vw - 20px));
    max-height: min(70vh, 520px); display: flex; flex-direction: column; background: #17103d; color: #fff;
    border: 1px solid rgba(255,255,255,.16); border-radius: 16px; box-shadow: 0 18px 50px rgba(0,0,0,.55);
    font-family: system-ui, sans-serif; font-size: 14px; overflow: hidden; }
  #dbg-panel[hidden] { display: none; }
  .dbg-head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: rgba(255,255,255,.06); }
  .dbg-head strong { flex: 1; font-size: 13px; letter-spacing: .02em; }
  .dbg-head button { border: 0; border-radius: 8px; padding: 4px 9px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; background: rgba(255,255,255,.14); color: #fff; }
  .dbg-list { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; min-height: 90px; }
  .dbg-msg { max-width: 88%; padding: 7px 10px; border-radius: 12px; white-space: pre-wrap; word-break: break-word; line-height: 1.35; }
  .dbg-msg.me { align-self: flex-end; background: #6d4bff; }
  .dbg-msg.bot { align-self: flex-start; background: rgba(255,255,255,.12); }
  .dbg-msg.sys { align-self: center; background: transparent; color: #ffb4b4; font-size: 12px; }
  .dbg-form { display: flex; gap: 6px; padding: 8px; border-top: 1px solid rgba(255,255,255,.1); }
  .dbg-form textarea { flex: 1; resize: none; border-radius: 10px; border: 1px solid rgba(255,255,255,.2); background: rgba(0,0,0,.25); color: #fff; font: inherit; font-size: 14px; padding: 7px 9px; }
  .dbg-form button { border: 0; border-radius: 10px; padding: 0 14px; font: inherit; font-weight: 800; background: #22c55e; color: #04250f; cursor: pointer; }
  .dbg-form button:disabled { opacity: .5; }
  .dbg-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 0 10px 8px; font-size: 11px; color: #c9c2ee; }
  .dbg-foot label { display: inline-flex; align-items: center; gap: 5px; }
  .dbg-status { opacity: .85; }
  `;

  let ui = null;

  function build() {
    const style = document.createElement('style');
    style.id = 'dbg-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    const fab = document.createElement('button');
    fab.id = 'dbg-fab';
    fab.type = 'button';
    fab.title = 'Debug chat';
    fab.setAttribute('aria-label', 'Open debug chat');
    fab.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4V7a2 2 0 0 1 2-2z"/></svg>';

    const panel = document.createElement('div');
    panel.id = 'dbg-panel';
    panel.hidden = true;
    panel.innerHTML = `
      <div class="dbg-head">
        <strong>Debug chat</strong>
        <button type="button" id="dbg-hide" title="Turn the debug chat off">Hide</button>
        <button type="button" id="dbg-close" aria-label="Close">✕</button>
      </div>
      <div class="dbg-list" id="dbg-list"></div>
      <form class="dbg-form" id="dbg-form">
        <textarea id="dbg-input" rows="2" placeholder="What is wrong / what should change?"></textarea>
        <button type="submit" id="dbg-send">Send</button>
      </form>
      <div class="dbg-foot">
        <label><input type="checkbox" id="dbg-shot" checked> attach game screen</label>
        <span class="dbg-status" id="dbg-status"></span>
      </div>`;
    document.body.appendChild(fab);
    document.body.appendChild(panel);

    const list = panel.querySelector('#dbg-list');
    const input = panel.querySelector('#dbg-input');
    const sendBtn = panel.querySelector('#dbg-send');
    const status = panel.querySelector('#dbg-status');
    const shotBox = panel.querySelector('#dbg-shot');
    const history = [];

    const add = (who, msg) => {
      const d = document.createElement('div');
      d.className = 'dbg-msg ' + who;
      d.textContent = msg;
      list.appendChild(d);
      list.scrollTop = list.scrollHeight;
      history.push({ role: who === 'me' ? 'user' : who === 'bot' ? 'assistant' : 'system', text: msg });
      if (history.length > 12) history.shift();
    };

    fab.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) { input.focus(); list.scrollTop = list.scrollHeight; }
    });
    panel.querySelector('#dbg-close').addEventListener('click', () => { panel.hidden = true; });
    panel.querySelector('#dbg-hide').addEventListener('click', () => {
      localStorage.removeItem(KEY);
      teardown();
    });

    panel.querySelector('#dbg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = input.value.trim();
      if (!msg) return;
      input.value = '';
      add('me', msg);
      sendBtn.disabled = true;
      status.textContent = 'sending…';
      const transcript = history.slice(0, -1).slice(-6).map((m) => `${m.role}: ${m.text}`).join('\n');
      const payload = {
        text: msg,
        transcript,
        image: shotBox.checked ? snapshot() : null,
        state: collectState(),
        when: new Date().toISOString(),
      };
      try {
        const res = await fetch(BRIDGE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        add('bot', data.reply || '(empty reply)');
        status.textContent = data.took ? `${data.took.toFixed(1)}s` : 'done';
      } catch (err) {
        add('sys', 'Bridge unreachable: ' + (err && err.message ? err.message : err) + ' — is debug-bridge.py running on this machine?');
        status.textContent = 'error';
      } finally {
        sendBtn.disabled = false;
      }
    });

    add('sys', 'Debug chat on. This is you (research-assistant) on the other end — send bugs, questions or screenshots.');
    ui = { fab, panel };
  }

  function teardown() {
    document.getElementById('dbg-style')?.remove();
    document.getElementById('dbg-fab')?.remove();
    document.getElementById('dbg-panel')?.remove();
    ui = null;
  }

  window.DebugChat = {
    enable() { localStorage.setItem(KEY, '1'); if (!ui) build(); },
    disable() { teardown(); localStorage.removeItem(KEY); },
  };

  if (enabled()) build();
})();
