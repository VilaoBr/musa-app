/* Musa — companheira virtual com IA.
 * Roda dentro de um WebView transparente (overlay sobre outros apps ou tela do app).
 * Desenho em canvas 2D, física simples, humores, roupas por clima/hora, hobbies e interações.
 */
(() => {
  'use strict';

  // ---------------- utilidades ----------------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const chance = p => Math.random() < p;
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const now = () => performance.now() / 1000;

  // ---------------- ambiente nativo ----------------
  const params = new URLSearchParams(location.search);
  const MODE = params.get('mode') === 'app' ? 'app' : 'overlay';
  const Native = window.MusaNative || null;

  let screen = { w: 360, h: 760, dpr: window.devicePixelRatio || 2 };
  if (Native && Native.getScreen) {
    try { Object.assign(screen, JSON.parse(Native.getScreen())); } catch (e) { /* ignora */ }
  }

  function emit(type, data) {
    const payload = JSON.stringify(Object.assign({ type, t: Date.now() }, data || {}));
    try {
      if (Native && Native.event) Native.event(payload);
      else if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(payload);
    } catch (e) { /* ignora */ }
  }

  // ---------------- persistência ----------------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('musa:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('musa:' + k, JSON.stringify(v)); } catch (e) { /* ignora */ } },
  };

  // ---------------- estado ----------------
  const S = {
    style: store.get('style', 'fiel'),          // fiel | chibi
    size: store.get('size', 0.42),               // altura da Musa / altura da tela
    mood: 'neutra',
    affection: store.get('affection', 60),       // 0..100
    energy: store.get('energy', 80),             // 0..100
    listening: false,
    listeningText: '',
    speaking: false,
    speechUntil: 0,
    outfitForced: null,
    outfitForcedUntil: 0,
    outfit: 'padrao',
    temp: null,
    isDay: null,
    night: null,
    weather: null,
    hidden: false,
    dizzyUntil: 0,
    annoyedUntil: 0,
    hobby: null,
    act: 'idle',
    actUntil: 0,
    facing: 1,
    // posição do pé (dp, coordenadas de tela)
    fx: 0, fy: 0,
    vx: 0, vy: 0,
    grounded: true,
    rot: 0,
    dragRot: 0,
    squash: 1,
    bandPhase: 0,
    bandAmp: 0.6,
    expressionOverride: null,
    expressionUntil: 0,
    blinkUntil: 0,
    nextBlink: now() + rand(2, 5),
    target: null,
    lastInteract: now(),
    lastEmit: 0,
  };
  if (S.style !== 'chibi') S.style = 'fiel';

  // ---------------- canvas ----------------
  const canvas = document.getElementById('musa');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stage');
  const bubbleEl = document.getElementById('bubble');
  let W = 1, H = 1, DPR = screen.dpr || 2;

  function resize() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, r.width || window.innerWidth);
    H = Math.max(1, r.height || window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 2, 3);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    if (MODE === 'app' && !window.__musaInit) initPosition();
  }
  window.addEventListener('resize', resize);

  // ---------------- sprites ----------------
  const IMG = {};
  function loadImg(name, src) {
    return new Promise(res => {
      const im = new Image();
      im.onload = () => { IMG[name] = im; res(im); };
      im.onerror = () => res(null);
      im.src = src;
    });
  }
  const OUTFITS = ['padrao', 'pijama', 'calor', 'frio', 'casual'];
  const EXPRESSIONS = ['feliz', 'sonolenta', 'animada', 'triste', 'tonta', 'carinho', 'pisca', 'bravinha', 'apaixonada'];
  const TALK_EXPRESSIONS = ['fala_a', 'fala_b'];

  async function loadStyle(style) {
    const jobs = OUTFITS.map(o => loadImg(`o_${o}`, `img/${style === 'chibi' ? 'chibi-' : ''}${o}.webp`));
    const exps = [...EXPRESSIONS, ...TALK_EXPRESSIONS].map(e => loadImg(`e_${e}`, `img/expr-${e}.webp`));
    jobs.push(loadImg('pose_escutando', `img/${style === 'chibi' ? 'chibi-' : ''}pose-escutando.webp`));
    await Promise.all(jobs);
    Promise.all(exps); // expressões carregam quando existirem
  }

  function spriteFor(outfit) {
    return IMG['o_' + outfit] || IMG.o_padrao || null;
  }

  function poseSpriteFor(outfit) {
    if (S.listening && IMG.pose_escutando) return IMG.pose_escutando;
    return spriteFor(outfit);
  }

  // caixa da cabeça (para troca de expressão), em coordenadas do sprite padrão
  let HEAD = null;
  fetch('img/sprite.json').then(r => r.json()).then(j => { HEAD = j; }).catch(() => { HEAD = { w: 530, h: 1528, head: [95, 95, 445, 305] }; });

  // ---------------- fala ----------------
  let bubbleTimer = 0;
  function say(text, ms = 2600) {
    if (!text) return;
    bubbleEl.textContent = text;
    bubbleEl.classList.remove('hidden');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.add('hidden'), ms);
    emit('speak', { text });
  }

  const LINES = {
    tap: ['Oi, vida 💜', 'Hum? Fala comigo!', 'Que foi, lindo?', 'Tô aqui ♡', 'Quer brincar?', 'Sorri pra mim!'],
    tapAnnoyed: ['Hmpf!', 'Não fala comigo agora.', 'Tô chateada 😤', 'Me deixou cair…'],
    tapSleepy: ['zzz… hum?', 'Deixa eu dormir…', 'Tô com sono 😴'],
    pet: ['Aaah~ que gostoso 💜', 'Mais carinho!', 'Purrr… ♡', 'Assim, assim~', 'Você é bom nisso 😌', 'Não para!'],
    petAnnoyed: ['Não! Tô brava.', 'Sai 😤', 'Agora não.'],
    drop: ['Ai! 😵', 'Cai do céu!', 'Você me derrubou!', 'Que susto!', 'Minha bunda dói 😣'],
    squeeze: ['Aii, aperta não!', 'Tá me esmagando!', 'Solta! Solta!'],
    wake: ['Já acordei! 💜', 'Bom dia… ou boa noite?', 'Hum… tô de pé.'],
    dance: ['Dança comigo! 🎶', 'Essa é minha favorita ♪', 'Olha os passos!'],
    hot: ['Ai que calor… 🥵', 'Preciso de um ventilador', 'Quem tá abanando?'],
    cold: ['Ai que frio… ❄', 'Me cobre?', 'Tô congelando 🧣'],
    hungry: ['Tô com fome…', 'Café primeiro?', 'Me dá um lanche?'],
    night: ['Tá tarde, hein…', 'Boa noite 💜', 'Vamos de pijama?'],
    morning: ['Bom dia! ☀', 'Acordei animada!', 'Café! Café!'],
    hobbyMusic: ['Ouvindo música 🎧', 'Essa faixa é minha ♪'],
    hobbyDraw: ['Desenhando você ✏️', 'Olha o que eu fiz!'],
    hobbyRead: ['Lendo meu livro 📖', 'Espera, capítulo bom!'],
    hobbySelfie: ['Sorria! 📸', 'Selfie com você?'],
    hobbyCoffee: ['Cafézinho ☕', 'Ninguém fala comigo antes do café…'],
    hobbyGame: ['Jogo rapidinho 🎮', 'Última fase, prometo!'],
    stretch: ['Aii… alongando~', 'Tô toda enferrujada'],
    yawn: ['*bocejo* 😪', 'Hummm… sono'],
    refuse: ['Hmpf!', 'De costas pra você!'],
  };

  // ---------------- humores e roupas ----------------
  function hour() { return new Date().getHours() + new Date().getMinutes() / 60; }
  function isNightNow() { const h = hour(); return h >= 21 || h < 6; }

  function computeMood() {
    const t = now();
    if (t < S.annoyedUntil) return 'bravinha';
    if (t < S.dizzyUntil) return 'tonta';
    if (S.temp != null && S.temp >= 30) return 'comCalor';
    if (S.temp != null && S.temp <= 15) return 'comFrio';
    if (S.act === 'sleep') return 'dormindo';
    if (S.energy < 30 || (isNightNow() && S.energy < 60)) return 'sonolenta';
    if (S.affection > 85 && chance(0.5)) return 'apaixonada';
    if (S.affection < 30) return 'triste';
    if (S.affection > 70 && S.energy > 65) return 'carinhosa';
    if (S.energy > 70) return chance(0.5) ? 'animada' : 'feliz';
    if (S.energy < 50) return 'preguicosa';
    return 'neutra';
  }

  function autoOutfit() {
    if (S.outfitForced && now() < S.outfitForcedUntil) return S.outfitForced;
    if (S.act === 'sleep' || isNightNow()) return 'pijama';
    if (S.temp != null && S.temp >= 29) return 'calor';
    if (S.temp != null && S.temp <= 15) return 'frio';
    const h = hour();
    if (h >= 7 && h < 18) return 'casual';
    return 'padrao';
  }

  function moodExpression() {
    if (S.expressionOverride && now() < S.expressionUntil) return S.expressionOverride;
    if (S.listening) return S.listeningText ? 'animada' : 'feliz';
    if (S.speaking && now() < S.speechUntil) {
      const frame = Math.floor(now() * 7) % 2;
      return frame === 0 ? 'fala_a' : 'fala_b';
    }
    if (now() < S.blinkUntil) return 'pisca';
    if (now() < S.dizzyUntil) return 'tonta';
    if (now() < S.annoyedUntil) return 'bravinha';
    if (S.act === 'pet') return 'carinho';
    switch (S.mood) {
      case 'dormindo': return 'sonolenta';
      case 'sonolenta': return 'sonolenta';
      case 'animada': return 'animada';
      case 'apaixonada': case 'carinhosa': return 'apaixonada';
      case 'triste': return 'triste';
      case 'comCalor': case 'comFrio': return 'triste';
      default: return null;
    }
  }

  // ---------------- posição e janela ----------------
  let groundY = 0;
  let charH = 150;

  function initPosition() {
    window.__musaInit = true;
    charH = MODE === 'app' ? H * 0.86 : Math.round(screen.h * S.size);
    groundY = MODE === 'app' ? H - 6 : screen.h - 6;
    S.fx = MODE === 'app' ? W / 2 : screen.w / 2;
    S.fy = groundY;
    S.grounded = true;
  }

  let lastWinX = null, lastWinY = null;
  function syncWindow() {
    if (MODE !== 'overlay' || !Native || !Native.moveTo) return;
    const ar = spriteAr();
    const winW = H * ar * 1.45;
    const x = Math.round(S.fx - winW / 2);
    const y = Math.round(S.fy - H + 6);
    if (x !== lastWinX || y !== lastWinY) {
      lastWinX = x; lastWinY = y;
      try { Native.moveTo(x, y); } catch (e) { /* ignora */ }
    }
  }

  function spriteAr() {
    const im = spriteFor(S.outfit);
    return im ? im.width / im.height : 0.38;
  }

  function charWidth() { return charH * spriteAr(); }

  function ground() { return groundY; }

  // ---------------- atos (comportamentos) ----------------
  function setAct(name, dur) {
    S.act = name;
    S.actUntil = now() + (dur || rand(2, 4));
  }

  function chooseAct() {
    if (now() < S.dizzyUntil) { setAct('idle', 1); return; }
    const m = S.mood;
    const w = {
      walk: 30, look: 8, stretch: 5, yawn: 4, sit: 6, hobby: 8,
      dance: m === 'animada' ? 30 : m === 'feliz' ? 10 : 2,
      sleep: m === 'sonolenta' ? 50 : m === 'dormindo' ? 90 : 1,
      fan: m === 'comCalor' ? 35 : 0,
      shiver: m === 'comFrio' ? 35 : 0,
      refuse: m === 'bravinha' ? 40 : 0,
      sit2: m === 'preguicosa' ? 30 : 0,
      hop: m === 'animada' ? 12 : 2,
      love: m === 'apaixonada' || m === 'carinhosa' ? 15 : 0,
      walkToCenter: m === 'carinhosa' ? 10 : 0,
    };
    let total = 0;
    for (const k in w) total += w[k];
    let r = Math.random() * total;
    let act = 'walk';
    for (const k in w) { r -= w[k]; if (r <= 0) { act = k; break; } }
    startAct(act);
  }

  function startAct(act) {
    S.hobby = null;
    switch (act) {
      case 'walk': {
        const maxX = MODE === 'app' ? W - 20 : screen.w - 20;
        S.target = clamp(S.fx + rand(-260, 260), 20, maxX);
        if (Math.abs(S.target - S.fx) < 30) S.target = S.fx + (chance(0.5) ? 1 : -1) * rand(80, 200);
        S.target = clamp(S.target, 20, maxX);
        setAct('walk', rand(2.5, 6));
        break;
      }
      case 'walkToCenter': {
        const cx = MODE === 'app' ? W / 2 : screen.w / 2;
        S.target = cx + rand(-30, 30);
        setAct('walk', 6);
        break;
      }
      case 'dance': setAct('dance', rand(3, 6)); if (chance(0.5)) say(pick(LINES.dance)); break;
      case 'sleep': setAct('sleep', rand(20, 60)); if (chance(0.4)) say(pick(LINES.night)); break;
      case 'sit': case 'sit2': setAct('sit', rand(4, 9)); break;
      case 'stretch': setAct('stretch', 2); if (chance(0.5)) say(pick(LINES.stretch)); break;
      case 'yawn': setAct('yawn', 2); if (chance(0.6)) say(pick(LINES.yawn)); break;
      case 'hop': setAct('hop', rand(1.2, 2.2)); break;
      case 'look': setAct('look', rand(1.5, 3)); S.facing = chance(0.5) ? 1 : -1; break;
      case 'fan': setAct('fan', rand(3, 6)); if (chance(0.5)) say(pick(LINES.hot)); break;
      case 'shiver': setAct('shiver', rand(3, 6)); if (chance(0.5)) say(pick(LINES.cold)); break;
      case 'refuse': setAct('refuse', rand(2, 4)); S.facing = -1; if (chance(0.4)) say(pick(LINES.refuse)); break;
      case 'love': setAct('love', rand(2, 4)); burst('heart', 6); break;
      case 'hobby': {
        const hb = pick(HOBBIES);
        S.hobby = hb;
        setAct('hobby', rand(5, 10));
        if (chance(0.6)) say(pick(LINES[hb.lineKey] || ['…']));
        emit('hobby', { id: hb.id, name: hb.name });
        break;
      }
      default: setAct('idle', rand(1.5, 3));
    }
  }

  const HOBBIES = [
    { id: 'musica', name: 'ouvir música', prop: '♪', lineKey: 'hobbyMusic', color: '#b388ff' },
    { id: 'desenho', name: 'desenhar', prop: '✏️', lineKey: 'hobbyDraw', color: '#ffd166' },
    { id: 'leitura', name: 'ler', prop: '📖', lineKey: 'hobbyRead', color: '#8ecae6' },
    { id: 'selfie', name: 'tirar selfie', prop: '📸', lineKey: 'hobbySelfie', color: '#ffffff' },
    { id: 'cafe', name: 'tomar café', prop: '☕', lineKey: 'hobbyCafe', color: '#c9a27a' },
    { id: 'jogos', name: 'jogar', prop: '🎮', lineKey: 'hobbyGame', color: '#7651D6' },
  ];

  // ---------------- partículas ----------------
  const parts = [];
  function burst(kind, n = 1, ox = 0, oy = 0) {
    for (let i = 0; i < n; i++) {
      const p = { kind, life: rand(0.8, 1.6), age: 0, x: ox + rand(-14, 14), y: oy + rand(-6, 6) };
      if (kind === 'heart') { p.vx = rand(-18, 18); p.vy = rand(-55, -35); p.ch = pick(['💜', '💗', '♡']); p.size = rand(11, 16); }
      else if (kind === 'zzz') { p.vx = rand(8, 16); p.vy = rand(-26, -18); p.ch = 'z'; p.size = rand(10, 16); }
      else if (kind === 'sweat') { p.vx = rand(-8, 8); p.vy = rand(18, 30); p.ch = '💧'; p.size = rand(9, 13); }
      else if (kind === 'snow') { p.vx = rand(-12, 12); p.vy = rand(14, 26); p.ch = '❄'; p.size = rand(8, 13); }
      else if (kind === 'star') { p.vx = rand(-30, 30); p.vy = rand(-30, 10); p.ch = '⭐'; p.size = rand(9, 13); }
      else if (kind === 'note') { p.vx = rand(-16, 16); p.vy = rand(-40, -24); p.ch = pick(['♪', '♫']); p.size = rand(11, 16); }
      else if (kind === 'spark') { p.vx = rand(-26, 26); p.vy = rand(-30, -10); p.ch = pick(['✨', '✦']); p.size = rand(8, 13); }
      else if (kind === 'angry') { p.vx = rand(-14, 14); p.vy = rand(-30, -18); p.ch = '💢'; p.size = rand(12, 16); }
      else if (kind === 'flash') { p.vx = 0; p.vy = 0; p.ch = '✦'; p.size = rand(14, 20); }
      parts.push(p);
    }
  }

  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age > p.life) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'snow') p.x += Math.sin(p.age * 4) * 12 * dt;
    }
  }

  // ---------------- física e interação ----------------
  const input = {
    down: false, id: null,
    x0: 0, y0: 0, lx: 0, ly: 0, lastT: 0,
    vx: 0, vy: 0,
    t0: 0,
    moved: false,
    dragging: false,
    petting: false,
    reversals: [],
    petPath: 0,
    petEmitAt: 0,
    squeezeT: null,
    dropped: false,
    lastTapAt: 0,
  };

  function hitTest(x, y) {
    const cw = charWidth();
    const left = S.fx - cw / 2 - 10;
    const right = S.fx + cw / 2 + 10;
    const top = S.fy - charH - 10;
    return x >= left && x <= right && y >= top && y <= S.fy + 6;
  }

  function onDown(e) {
    const x = e.clientX, y = e.clientY;
    if (!hitTest(x, y)) return;
    e.preventDefault();
    const t = now();
    Object.assign(input, {
      down: true, id: e.pointerId, x0: x, y0: y, lx: x, ly: y, lastT: t, vx: 0, vy: 0,
      t0: t, moved: false, dragging: false, petting: false, reversals: [], petPath: 0, dropped: false,
    });
    S.lastInteract = t;
    clearSqueeze();
    input.squeezeT = setTimeout(() => { if (input.down && !input.moved) startSqueeze(); }, 600);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
  }

  function onMove(e) {
    if (!input.down || e.pointerId !== input.id) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY, t = now();
    const dt = Math.max(0.008, t - input.lastT);
    const dx = x - input.lx, dy = y - input.ly;
    const vx = dx / dt, vy = dy / dt;
    input.vx = lerp(input.vx, vx, 0.5);
    input.vy = lerp(input.vy, vy, 0.5);
    input.lx = x; input.ly = y; input.lastT = t;
    input.petPath += Math.hypot(dx, dy);

    if (Math.hypot(x - input.x0, y - input.y0) > 9) input.moved = true;

    // detector de carinho: vai e volta com toques curtos
    if (!input.petting && input.petPath > 34 && Math.abs(vx) > 40) {
      input.reversals.push(t);
      input.reversals = input.reversals.filter(r => t - r < 1.2);
      const signs = [];
      for (let i = 1; i < input.reversals.length; i++) signs.push(0);
      // conta inversões de direção pelas amostras
      if (!input.lastSign || (Math.sign(dx) !== 0 && Math.sign(dx) !== input.lastSign)) input.flips = (input.flips || 0) + 1;
      if (Math.sign(dx) !== 0) input.lastSign = Math.sign(dx);
      if ((input.flips || 0) >= 3) { startPetting(); }
    }
    if (input.petting) return;

    if (input.moved && !input.dragging) {
      clearSqueeze();
      input.dragging = true;
      if (S.act !== 'dragged') setAct('dragged', 999);
    }
    if (input.dragging) {
      const boundW = MODE === 'app' ? W : screen.w;
      S.fx = clamp(S.fx + dx, 14, boundW - 14);
      S.fy = clamp(S.fy + dy, charH * 0.5, ground() + 2);
      S.dragRot = clamp(S.dragRot + dx * 0.25, -22, 22);
      S.vx = vx; S.vy = vy;
      S.grounded = false;
    }
  }

  function onUp(e) {
    if (!input.down || (e && e.pointerId !== input.id)) return;
    clearSqueeze();
    const t = now();
    const wasDragging = input.dragging;
    const wasPetting = input.petting;
    const wasSqueezing = S.act === 'squeezing';
    const dur = t - input.t0;
    Object.assign(input, { down: false, dragging: false, petting: false, flips: 0, lastSign: 0 });

    if (wasSqueezing) { setAct('idle', 0.5); return; }
    if (wasPetting) { endPetting(); return; }
    if (wasDragging) {
      // arremesso / queda
      setAct('fall', 99);
      S.grounded = false;
      S.vy = Math.max(input.vy, 0) + 120;
      S.vx = input.vx;
      emit('drop', { vx: Math.round(S.vx), vy: Math.round(S.vy) });
      return;
    }
    if (dur < 0.35) onTap();
  }

  function onCancel() {
    if (!input.down) return;
    clearSqueeze();
    Object.assign(input, { down: false, dragging: false, petting: false });
    if (S.act === 'squeezing' || S.act === 'dragged') setAct('idle', 0.3);
  }

  function onTap() {
    const t = now();
    const isDouble = t - input.lastTapAt < 0.32;
    input.lastTapAt = isDouble ? 0 : t;
    if (isDouble) {
      emit('doubletap');
      if (Native && Native.openChat) { try { Native.openChat(); } catch (e) { /* ignora */ } }
      say('Bora conversar? 💬');
      return;
    }
    emit('tap');
    S.affection = clamp(S.affection + 1, 0, 100);
    if (now() < S.annoyedUntil) { say(pick(LINES.tapAnnoyed)); burst('angry', 2); return; }
    if (S.act === 'sleep') { say(pick(LINES.tapSleepy)); setAct('yawn', 1.4); return; }
    if (S.mood === 'sonolenta') { say(pick(LINES.tapSleepy)); return; }
    // pulinho + olha pro dedo
    startHop(0.45);
    if (chance(0.7)) say(pick(LINES.tap));
    burst('heart', 2);
    if (S.mood === 'comCalor') { say(pick(LINES.hot)); return; }
    if (S.mood === 'comFrio') { say(pick(LINES.cold)); }
  }

  function startHop(dur) {
    if (S.act === 'listen') return;
    S.hopUntil = now() + dur;
    S.hopV = -260;
    S.grounded = false;
  }

  function startSqueeze() {
    setAct('squeezing', 99);
    S.affection = clamp(S.affection - 0.5, 0, 100);
    S.expressionOverride = chance(0.5) ? 'triste' : 'bravinha';
    S.expressionUntil = now() + 1.5;
    burst('sweat', 1, 0, -charH * 0.9);
    if (chance(0.6)) say(pick(LINES.squeeze), 1500);
    // se segurar forte demais: escorrega das mãos e cai
    input.squeezeDropT = setTimeout(() => {
      if (!input.down || input.moved || S.act !== 'squeezing') return;
      droppedByUser();
    }, 750);
  }

  function clearSqueeze() {
    if (input.squeezeT) { clearTimeout(input.squeezeT); input.squeezeT = null; }
    if (input.squeezeDropT) { clearTimeout(input.squeezeDropT); input.squeezeDropT = null; }
  }

  function droppedByUser() {
    clearSqueeze();
    Object.assign(input, { down: false, dragging: false, petting: false });
    setAct('fall', 99);
    S.grounded = false;
    S.vy = 260;
    S.vx = rand(-120, 120);
    S.affection = clamp(S.affection - 3, 0, 100);
    S.annoyedUntil = now() + rand(8, 15);
    say(pick(LINES.squeeze), 1800);
    emit('hardpress', {});
  }

  function startPetting() {
    if (now() < S.annoyedUntil) { input.petting = true; say(pick(LINES.petAnnoyed), 1600); return; }
    input.petting = true;
    setAct('pet', 999);
    S.petEmitAt = 0;
    if (chance(0.6)) say(pick(LINES.pet));
  }

  function endPetting() {
    setAct('idle', 1);
    emit('pet', { affection: Math.round(S.affection) });
  }

  canvas.addEventListener('pointerdown', onDown, { passive: false });
  canvas.addEventListener('pointermove', onMove, { passive: false });
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  window.addEventListener('pointerup', onUp);

  // ---------------- lógica por quadro ----------------
  let lastT = now();
  let moodTimer = 0, saveTimer = 0, fxTimer = 0;

  function step(dt) {
    const t = now();
    S.bandPhase += dt * (2.2 + (S.act === 'dance' ? 6 : 0));
    S.mood = computeMood();
    const newOutfit = autoOutfit();
    if (newOutfit !== S.outfit && !(S.act === 'fall')) S.outfit = newOutfit;

    // piscar
    if (t > S.nextBlink && IMG.e_pisca) {
      S.blinkUntil = t + 0.12;
      S.nextBlink = t + rand(2.4, 6);
    }

    // física de queda / pulo
    if (!S.grounded) {
      S.vy += 2300 * dt;
      S.fy += S.vy * dt;
      S.fx += S.vx * dt;
      S.rot += S.vx * dt * 0.06 + S.vy * dt * 0.02;
      const boundW = MODE === 'app' ? W : screen.w;
      if (S.fx < 14) { S.fx = 14; S.vx = Math.abs(S.vx) * 0.5; }
      if (S.fx > boundW - 14) { S.fx = boundW - 14; S.vx = -Math.abs(S.vx) * 0.5; }
      if (S.fy >= ground()) {
        S.fy = ground();
        const impact = S.vy;
        if (Math.abs(impact) > 220) {
          S.vy = -impact * 0.36;
          S.vx *= 0.62;
          S.squash = 0.72;
          if (Math.abs(impact) > 900 && S.act !== 'hop') onHardLanding();
        } else {
          S.grounded = true;
          S.vy = 0; S.vx = 0;
          S.squash = 0.8;
          if (S.act === 'fall' || S.act === 'hop') {
            S.rot = 0;
            setAct('idle', rand(1, 2));
          }
        }
      }
    } else {
      S.rot = lerp(S.rot, 0, Math.min(1, dt * 6));
    }

    // ações
    if (S.act === 'walk') {
      if (S.grounded) {
        const dir = Math.sign(S.target - S.fx) || 1;
        S.facing = dir;
        S.fx += dir * 42 * dt * (MODE === 'app' ? 1 : 1.2);
        if (Math.abs(S.target - S.fx) < 4 || t > S.actUntil) setAct('idle', rand(0.8, 2.5));
      }
    } else if (S.act === 'hop' && S.grounded) {
      setAct('idle', 0.8);
    } else if (S.act === 'pet') {
      if (t - S.petEmitAt > 0.9) {
        S.petEmitAt = t;
        burst('heart', 1, 0, -charH * 0.75);
        emit('pet', { affection: Math.round(S.affection) });
      }
    } else if (S.act === 'sleep') {
      if (t - S.lastEmit > 1.2) { S.lastEmit = t; burst('zzz', 1, charWidth() * 0.25, -charH * 0.55); }
      if (chance(dt * 0.05)) burst('heart', 1, 0, -charH * 0.7); // sonha com você
    } else if (S.act === 'fan') {
      if (chance(dt * 3)) burst('sweat', 1, charWidth() * 0.2, -charH * 0.75);
    } else if (S.act === 'shiver') {
      if (chance(dt * 3)) burst('snow', 1, rand(-20, 20), -charH * 0.9);
    } else if (S.act === 'dance') {
      if (chance(dt * 2.2)) burst('note', 1, charWidth() * 0.3, -charH * 0.6);
    } else if (S.act === 'hobby' && S.hobby) {
      if (S.hobby.id === 'selfie' && t - S.lastEmit > 2) { S.lastEmit = t; burst('flash', 6, 0, -charH * 0.7); }
      if (S.hobby.id === 'musica' && chance(dt * 1.4)) burst('note', 1, charWidth() * 0.25, -charH * 0.6);
      if (S.hobby.id === 'cafe' && chance(dt * 1.2)) burst('spark', 1, charWidth() * 0.15, -charH * 0.62);
    } else if (S.act === 'love') {
      if (chance(dt * 4)) burst('heart', 1, rand(-10, 10), -charH * 0.8);
    } else if (S.act === 'refuse') {
      if (chance(dt * 0.6)) burst('angry', 1, charWidth() * 0.2, -charH * 0.85);
    } else if (S.act === 'idle' || S.act === 'look' || S.act === 'sit' || S.act === 'stretch' || S.act === 'yawn' || S.act === 'listen') {
      if (S.act !== 'listen' && t > S.actUntil) { setAct('idle', rand(1.2, 3.2)); S.pendingChoose = true; }
      if (S.pendingChoose && S.act === 'idle' && t > S.actUntil) { S.pendingChoose = false; chooseAct(); }
    }
    if (t > S.actUntil && S.act !== 'listen' && S.act !== 'dragged' && S.act !== 'fall' && S.act !== 'pet' && S.act !== 'squeezing' && S.act !== 'idle') {
      setAct('idle', rand(1, 2.5));
      S.pendingChoose = true;
    }
    if (S.pendingChoose && S.act === 'idle' && t > S.actUntil) { S.pendingChoose = false; chooseAct(); }

    // relaxamento
    S.squash = lerp(S.squash, 1, Math.min(1, dt * 6));
    S.dragRot = lerp(S.dragRot, 0, Math.min(1, dt * 3));

    // energia, carinho e humor ao longo do tempo
    moodTimer += dt;
    if (moodTimer > 15) {
      moodTimer = 0;
      const sleeping = S.act === 'sleep';
      const dE = sleeping ? 1.6 : S.act === 'dance' ? -0.6 : isNightNow() ? -0.35 : -0.15;
      S.energy = clamp(S.energy + dE, 0, 100);
      if (S.affection > 40) S.affection = clamp(S.affection - 0.1, 0, 100);
      emit('mood', { mood: S.mood, affection: Math.round(S.affection), energy: Math.round(S.energy), outfit: S.outfit, act: S.act });
    }
    saveTimer += dt;
    if (saveTimer > 10) { saveTimer = 0; store.set('affection', S.affection); store.set('energy', S.energy); }

    updateParts(dt);
    if (MODE === 'overlay') { fxTimer += dt; if (fxTimer > 0.016) { fxTimer = 0; syncWindow(); } }
  }

  function onHardLanding() {
    S.dizzyUntil = now() + 2.6;
    S.affection = clamp(S.affection - 1, 0, 100);
    burst('star', 5, 0, -charH * 0.85);
    say(pick(LINES.drop), 2000);
    emit('fall', {});
  }

  // ---------------- desenho ----------------
  function bandOffset(i, n) {
    // topo (cabelo/laço) balança mais; base fica firme
    const k = Math.pow(1 - i / n, 1.6);
    const speed = S.act === 'dance' ? 1.6 : S.act === 'walk' ? 1.25 : 1;
    return Math.sin(S.bandPhase * speed + i * 0.35) * S.bandAmp * k * 2.2;
  }

  function drawSprite(img, cx, feetY, h, rot, squash, flip, bandAmp) {
    const ar = img.width / img.height;
    const w = h * ar;
    ctx.save();
    ctx.translate(cx, feetY);
    ctx.rotate(rot);
    ctx.scale(flip, 1);
    const sy = squash, sx = 1 + (1 - squash) * 0.6;
    ctx.scale(sx, sy);
    const n = 16;
    const bandH = img.height / n;
    for (let i = 0; i < n; i++) {
      const off = bandAmp ? bandOffset(i, n) : 0;
      // leve respiração
      const y0 = -h + (i * h) / n;
      ctx.drawImage(img, 0, i * bandH, img.width, bandH + 1,
        -w / 2 + off, y0, w, h / n + 1);
    }
    ctx.restore();
    return { w, h };
  }

  function drawShadow(cx, feetY, h, airborne) {
    const k = airborne ? 0.6 : 1;
    ctx.save();
    ctx.globalAlpha = 0.32 * k;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, feetY + 2, charWidth() * 0.34 * k, 6 * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawEffects(cx, feetY, h) {
    for (const p of parts) {
      const a = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = `${p.size * (p.kind === 'flash' ? 1.6 : 1)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = p.kind === 'flash' ? 'rgba(255,255,255,0.9)' : '#fff';
      const px = cx + p.x;
      const py = feetY - h + 40 + p.y + (p.kind === 'zzz' ? -p.age * 30 : 0);
      ctx.fillText(p.ch, px, py);
      ctx.restore();
    }
  }

  function drawHobbyProp(cx, feetY, h) {
    if (!S.hobby) return;
    const t = now();
    const bob = Math.sin(t * 3) * 3;
    ctx.save();
    ctx.font = '22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = 0.95;
    ctx.fillText(S.hobby.prop, cx + charWidth() * 0.45, feetY - h * 0.52 + bob);
    ctx.restore();
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (S.hidden) return;
    const img = poseSpriteFor(S.outfit);
    if (!img) return;

    let rot = S.rot * (Math.PI / 180) + (S.dragRot * Math.PI) / 180;
    let feetY = S.fy;
    let h = charH;
    let squash = S.squash;
    let amp = 0.6;

    // posturas
    const t = now();
    switch (S.act) {
      case 'walk': feetY -= Math.abs(Math.sin(t * 9)) * 3.5; break;
      case 'dance': {
        rot += Math.sin(t * 6.2) * 0.09;
        feetY -= Math.abs(Math.sin(t * 6.2)) * 7;
        break;
      }
      case 'hop': feetY -= 0; break;
      case 'sleep': {
        rot = -1.35; feetY += 4; squash = 1;
        h = charH * 0.98;
        break;
      }
      case 'sit': case 'sit2': {
        squash = 0.86;
        break;
      }
      case 'stretch': {
        const k = Math.sin(Math.min(1, (S.actUntil - t) / 2) * Math.PI);
        squash = 1 + 0.04 * k;
        break;
      }
      case 'yawn': {
        feetY -= Math.abs(Math.sin((S.actUntil - t) * 4)) * 1.5;
        break;
      }
      case 'squeezing': squash = 0.82; break;
      case 'dragged': rot += Math.sin(t * 3.4) * 0.08; feetY += 2; break;
      case 'shiver': S.fx += Math.sin(t * 55) * 0.8; break;
      case 'fan': rot += Math.sin(t * 5) * 0.04; break;
      case 'listen': rot += Math.sin(t * 2.2) * 0.035; squash = 1 + Math.sin(t * 2.2) * 0.012; break;
      case 'refuse': break;
    }
    if (S.act === 'sleep') { S.fx = clamp(S.fx, 40, (MODE === 'app' ? W : screen.w) - 40); }

    drawShadow(S.fx, ground(), h, !S.grounded);
    drawSprite(img, S.fx, feetY, h, rot, squash, S.facing < 0 ? -1 : 1, true);

    // expressão facial (troca só a região do rosto)
    const ex = moodExpression();
    const exImg = ex ? IMG['e_' + ex] : null;
    if (exImg && HEAD) {
      const [hx, hy, hw, hh] = HEAD.head;
      const ar = img.width / img.height;
      const w = h * ar;
      const sx = w / img.width;
      ctx.save();
      ctx.translate(S.fx, feetY);
      ctx.rotate(rot);
      ctx.scale(S.facing < 0 ? -1 : 1, 1);
      ctx.scale(1 + (1 - squash) * 0.6, squash);
      const off = bandOffset(4, 16);
      ctx.drawImage(exImg, hx, hy, hw, hh, -w / 2 + hx * sx + off, -h + hy * sx, hw * sx, hh * sx);
      ctx.restore();
    }

    drawHobbyProp(S.fx, feetY, h);
    drawEffects(S.fx, feetY, h);
  }

  function loop() {
    const t = now();
    let dt = t - lastT;
    lastT = t;
    if (dt > 0.1) dt = 0.1;
    step(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ---------------- API para o app / comandos ----------------
  window.MusaApp = {
    receive(payload) {
      let p = payload;
      if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { return; } }
      if (!p || !p.type) return;
      if (p.type === 'command') return command(p.action, p);
      if (p.type === 'env') return applyEnv(p);
      if (p.type === 'chat') return onChat(p);
      if (p.type === 'listening') {
        S.listening = !!p.active;
        S.listeningText = p.text || '';
        if (S.listening) { setAct('listen', 999); if (S.listeningText) say(S.listeningText, 1200); }
        else if (S.act === 'listen') setAct('idle', 1);
        emit('listening', { active: S.listening });
        return;
      }
      if (p.type === 'speaking') {
        S.speaking = !!p.active;
        if (p.active) S.speechUntil = now() + 999;
        else S.speechUntil = 0;
        emit('speaking', { active: S.speaking });
        return;
      }
      if (p.type === 'config') return applyConfig(p);
      if (p.type === 'close') { if (Native && Native.close) Native.close(); return; }
    },
    state() {
      return JSON.stringify({ mood: S.mood, affection: S.affection, energy: S.energy, outfit: S.outfit, act: S.act, listening: S.listening, speaking: S.speaking });
    },
  };

  function applyConfig(p) {
    if (p.style && (p.style === 'fiel' || p.style === 'chibi') && p.style !== S.style) {
      S.style = p.style; store.set('style', p.style); loadStyle(S.style);
    }
    if (typeof p.size === 'number') { S.size = clamp(p.size, 0.22, 0.7); store.set('size', S.size); initPosition(); }
  }

  function applyEnv(p) {
    if (typeof p.temp === 'number') S.temp = p.temp;
    if (typeof p.night === 'boolean') S.night = p.night;
    if (p.weather) S.weather = p.weather;
    if (typeof p.screenW === 'number') { screen.w = p.screenW; screen.h = p.screenH || screen.h; if (MODE === 'overlay') { charH = Math.round(screen.h * S.size); S.fx = clamp(S.fx, 20, screen.w - 20); } }
    emit('env', { mood: S.mood, outfit: autoOutfit() });
  }

  function onChat(p) {
    if (p.reply) {
      S.speaking = true;
      S.speechUntil = now() + clamp(p.reply.length * 70, 2200, 7000) / 1000;
      say(p.reply, clamp(p.reply.length * 70, 2200, 7000));
    }
    const kind = (p.kind || '').toLowerCase();
    if (kind === 'feliz' || kind === 'animada') { S.affection = clamp(S.affection + 1, 0, 100); startHop(0.5); burst('spark', 4); }
    else if (kind === 'triste') { S.expressionOverride = 'triste'; S.expressionUntil = now() + 3; }
    else if (kind === 'carinho') { startHop(0.4); burst('heart', 4); }
  }

  function command(action, p) {
    const a = (action || '').toLowerCase();
    const map = {
      'dança': 'dance', dance: 'dance', dancar: 'dance',
      dorme: 'sleep', dormir: 'sleep', sleep: 'sleep', 'boa noite': 'sleep',
      acorda: 'wake', acordar: 'wake', wake: 'wake', 'bom dia': 'wake',
      vem: 'come', come: 'come', 'vem cá': 'come', 'vem ca': 'come',
      vai: 'go', go: 'go', anda: 'walk', walk: 'walk', passeia: 'walk',
      para: 'stop', stop: 'stop', fica: 'stop', 'fica quieta': 'stop',
      senta: 'sit', sit: 'sit',
      pula: 'hop', jump: 'hop', hop: 'hop',
      gira: 'spin', spin: 'spin',
      abraço: 'hug', abraco: 'hug', hug: 'hug',
      sorri: 'happy', smile: 'happy', feliz: 'happy',
      chora: 'sad', sad: 'sad', triste: 'sad',
      'tira roupa': 'outfit', 'troca de roupa': 'outfit', outfit: 'outfit',
      pijama: 'outfit:pijama', 'fica de pijama': 'outfit:pijama',
      calor: 'outfit:calor', 'roupa de calor': 'outfit:calor',
      frio: 'outfit:frio', 'roupa de frio': 'outfit:frio',
      padrao: 'outfit:padrao', 'roupa padrão': 'outfit:padrao',
      casual: 'outfit:casual',
      some: 'hide', esconde: 'hide', hide: 'hide', tchau: 'hide',
      aparece: 'show', aparece: 'show', show: 'show', oi: 'show',
    };
    if (a.startsWith('diz ') || a.startsWith('fala ') || a === 'say') { say(p.text || a.replace(/^(diz|fala)\s+/, '')); return; }
    if (a.startsWith('hobby')) { startAct('hobby'); return; }
    if (a.startsWith('outfit:') || map[a] === 'outfit' || map[a] && map[a].startsWith('outfit:')) {
      const o = (a.split(':')[1] || p.outfit || '').toLowerCase();
      if (OUTFITS.includes(o)) { S.outfitForced = o; S.outfitForcedUntil = now() + 600; S.outfit = o; emit('outfit', { outfit: o }); say('Roupa nova! 👗'); }
      else { startAct('hobby'); }
      return;
    }
    const cmd = map[a];
    switch (cmd) {
      case 'dance': setAct('dance', 6); burst('note', 3); say(pick(LINES.dance)); break;
      case 'sleep': S.energy = clamp(S.energy + 5, 0, 100); setAct('sleep', 60); say('Boa noite 💜'); break;
      case 'wake': setAct('yawn', 1.2); say(pick(LINES.wake)); burst('spark', 3); break;
      case 'come': {
        const cx = MODE === 'app' ? W / 2 : screen.w / 2;
        S.target = cx + rand(-20, 20); setAct('walk', 8);
        say('Já vou! 💜');
        break;
      }
      case 'go': S.target = clamp(S.fx + (chance(0.5) ? 1 : -1) * rand(180, 320), 20, (MODE === 'app' ? W : screen.w) - 20); setAct('walk', 8); break;
      case 'walk': startAct('walk'); break;
      case 'stop': S.target = S.fx; setAct('idle', 5); say('Tá bom, fico aqui.'); break;
      case 'sit': setAct('sit', 6); break;
      case 'hop': startHop(0.5); burst('spark', 2); break;
      case 'spin': setAct('dance', 2.5); burst('note', 2); break;
      case 'hug': startHop(0.5); burst('heart', 8); say('Abraço! 🤗💜'); break;
      case 'happy': S.expressionOverride = 'feliz'; S.expressionUntil = now() + 4; startHop(0.5); burst('spark', 4); break;
      case 'sad': S.expressionOverride = 'triste'; S.expressionUntil = now() + 5; setAct('idle', 5); break;
      case 'hide': S.hidden = true; emit('hidden', {}); break;
      case 'show': S.hidden = false; say('Voltei! 💜'); emit('shown', {}); break;
      default: break;
    }
  }

  // ---------------- iniciar ----------------
  resize();
  if (!window.__musaInit) initPosition();
  loadStyle(S.style).then(() => {
    syncWindow();
    const greet = () => {
      const h = hour();
      if (S.act === 'sleep') return;
      say(h < 5 || h >= 22 ? pick(LINES.night) : h < 11 ? pick(LINES.morning) : pick(LINES.tap), 3200);
    };
    setTimeout(greet, 900);
    emit('ready', { style: S.style });
    requestAnimationFrame(loop);
  });
})();
