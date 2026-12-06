/* =========================================================================
   Nexora — Winter Edition 2026 (V0.13.0)
   Only loaded in the winter look (the server adds it to the page from December 1st
   until Epiphany). Falling snow, a twinkling sky and a string of lights in the
   background; snowflakes that drift by and can be caught (rare glitter stars count
   three times; they are spent in the Winter-Laden); and the Adventskalender with a
   door for every day from December 1st to 24th. Uses helpers from app.js.
   ========================================================================= */

(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
  document.body.classList.toggle('calm', store('spooky') === false);
  const lively = () => !document.hidden && !reducedMotion.matches && !document.body.classList.contains('calm');
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  // Today in Germany, where the doors open at midnight.
  const berlin = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
  const berlinToday = () => {
    const [y, m, d] = berlin.format(Date.now()).split('-').map(Number);
    return { y, m, d };
  };

  /* ---------- the Christmas tree (splash and login) ---------- */

  const TREE_SVG = `<svg viewBox="0 0 120 140" aria-hidden="true">
    <path class="trunk" d="M53 118h14v16H53z"/>
    <path class="fir" d="M60 14 92 58H76l26 34H82l28 32H10l28-32H18l26-34H28z"/>
    <path class="snow" d="M60 14 74 33c-5 3-9 1-14 3-5-2-9 0-14-3zM44 58h32c-4 4-10 2-16 4-6-2-12 0-16-4zM38 92h44c-6 5-14 2-22 4-8-2-16 1-22-4z"/>
    <path class="garland" d="M44 40q18 10 34 2M34 72q28 14 54 0M24 106q38 16 74 0"/>
    ${[[52, 46, 0], [70, 44, 1], [42, 78, 2], [62, 82, 3], [80, 76, 4], [30, 110, 1], [50, 114, 0], [72, 114, 2], [92, 108, 3]]
      .map(([x, y, c], i) => `<circle class="ball c${c}" style="--i:${i}" cx="${x}" cy="${y}" r="4"/>`).join('')}
    <g class="topstar"><path d="M60 0l3.6 7.6 8.4 1-6.2 5.8 1.6 8.2L60 18.6l-7.4 4 1.6-8.2L48 8.6l8.4-1z"/></g>
    <g class="gift" transform="translate(84 116)"><rect width="22" height="18" rx="2"/><path class="ribbon" d="M9 0h4v18H9zM0 7h22v4H0z"/></g>
    <g class="gift g2" transform="translate(14 120)"><rect width="18" height="14" rx="2"/><path class="ribbon" d="M7 0h4v14H7zM0 5h18v4H0z"/></g>
  </svg>`;
  const tree = (cls) => h(`<span class="wt-tree ${cls}">${TREE_SVG}</span>`);
  $('#splash').replaceChildren(tree('wt-splash-tree'));
  $('#wt-hero-tree')?.replaceWith(tree('wt-hero-tree'));

  // Countdown on the login screen: days until Christmas Eve, then the holidays.
  const countdown = $('#wt-countdown');
  if (countdown) {
    const { y, m, d } = berlinToday();
    const dayMs = 864e5;
    const days = Math.round((Date.UTC(y, 11, 24) - Date.UTC(y, m - 1, d)) / dayMs);
    countdown.textContent =
      m === 1 ? t('🎆 Frohes neues Jahr!')
      : m !== 12 ? t('❄️ Bald ist Advent')
      : days > 1 ? t('🎄 Noch {n} Tage bis Heiligabend', { n: days })
      : days === 1 ? t('🎄 Morgen ist Heiligabend!')
      : days === 0 ? t('🌟 Heute ist Heiligabend – frohe Weihnachten!')
      : d <= 26 ? t('🎁 Frohe Weihnachten!')
      : d === 31 ? t('🎆 Guten Rutsch ins neue Jahr!')
      : t('✨ Schöne Feiertage!');
  }

  /* ---------- the sky: stars, a string of lights, falling snow ---------- */

  const stars = $('.wt-stars');
  if (stars) {
    stars.innerHTML = Array.from({ length: coarse ? 40 : 80 }, () => {
      const size = Math.random() < 0.15 ? 3 : Math.random() < 0.5 ? 2 : 1;
      return `<i style="left:${(Math.random() * 100).toFixed(2)}%;top:${(Math.random() * 58).toFixed(2)}%;width:${size}px;height:${size}px;animation-delay:${(-Math.random() * 4).toFixed(2)}s;animation-duration:${(2.5 + Math.random() * 3).toFixed(2)}s"></i>`;
    }).join('');
  }

  // Bulbs along the wire of the string of lights, in four colours that blink in turn.
  const wire = $('.wt-lights .wire');
  if (wire) {
    const length = wire.getTotalLength();
    const count = 32;
    const bulbs = Array.from({ length: count }, (_, i) => {
      const p = wire.getPointAtLength(((i + 0.5) / count) * length);
      return `<g class="bulb c${i % 4}" style="--i:${i % 4}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><rect x="-2.5" y="-1" width="5" height="4" rx="1"/><ellipse cy="9" rx="4.4" ry="6.5"/></g>`;
    }).join('');
    wire.insertAdjacentHTML('afterend', bulbs);
  }

  // Snow on a canvas: three layers (far, middle, near) drifting in a slow wind.
  // Cheap on phones: fewer flakes, at most 1.5 device pixels, and it sleeps when not seen.
  const canvas = $('#wt-snow');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    let flakes = [];
    let width = 0;
    let height = 0;
    let running = false;
    let last = 0;
    let wind = 0;
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      width = innerWidth;
      height = innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(coarse ? 70 : 160, (width * height) / (coarse ? 9000 : 9500)));
      while (flakes.length < target) flakes.push(flake(true));
      flakes.length = target;
    };
    const flake = (anywhere) => {
      const depth = Math.random();
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -10,
        r: 0.6 + depth * 2.6,
        speed: 18 + depth * 46,
        sway: 6 + Math.random() * 16,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + depth * 0.6,
      };
    };
    const frame = (now) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      wind = Math.sin(now / 9000) * 14;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffffff';
      for (const f of flakes) {
        f.phase += dt * 0.9;
        f.y += f.speed * dt;
        f.x += (wind + Math.sin(f.phase) * f.sway) * dt * (0.4 + f.r / 3);
        if (f.y > height + 6) Object.assign(f, flake(false));
        if (f.x > width + 6) f.x = -6;
        else if (f.x < -6) f.x = width + 6;
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    };
    const update = () => {
      const should = lively();
      if (should && !running) {
        running = true;
        last = performance.now();
        requestAnimationFrame(frame);
      } else if (!should && running) {
        running = false;
        ctx.clearRect(0, 0, width, height);
      }
    };
    resize();
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', update);
    reducedMotion.addEventListener?.('change', update);
    new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    update();
  }

  /* ---------- bursts and snow flurries ---------- */

  const SPARKS = ['❄️', '✨', '⭐', '❄️', '🎄', '🎁', '❄️'];

  function burst(x, y, count = 10, star = false) {
    if (reducedMotion.matches) return;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const dist = 50 + Math.random() * 70;
      const el = h(`<span class="wt-spark" aria-hidden="true">${star && i % 2 ? '⭐' : pick(SPARKS)}</span>`);
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      el.style.setProperty('--dy', `${Math.sin(angle) * dist - 30}px`);
      el.style.setProperty('--r', `${Math.round(Math.random() * 360 - 180)}deg`);
      el.addEventListener('animationend', () => el.remove());
      document.body.append(el);
    }
  }

  // A flurry of big flakes and stars over the whole screen, at most every 20 seconds.
  let lastFlurry = 0;
  function flurry() {
    if (!lively() || Date.now() - lastFlurry < 20000) return;
    lastFlurry = Date.now();
    for (let i = 0; i < 30; i++) {
      const el = h(`<span class="wt-spark rain" aria-hidden="true">${pick(['❄️', '❄️', '❄️', '⭐', '✨', '🎁'])}</span>`);
      el.style.left = `${Math.random() * 100}vw`;
      el.style.animationDelay = `${Math.random() * 1.8}s`;
      el.style.animationDuration = `${3 + Math.random() * 2}s`;
      el.style.setProperty('--r', `${Math.round(Math.random() * 540 - 270)}deg`);
      el.addEventListener('animationend', () => el.remove());
      document.body.append(el);
    }
  }

  const FESTIVE = /frohe weihnachten|fröhliche weihnachten|froehliche weihnachten|frohes fest|merry christmas|happy holidays|schneeballschlacht|ho ho ho|❄️\s*❄️\s*❄️/i;
  document.addEventListener('nexora:message', (e) => {
    if (FESTIVE.test(e.detail?.content || '')) flurry();
  });

  /* ---------- catching snowflakes ---------- */

  const FLAKE_SVG = `<svg viewBox="0 0 40 40"><g class="arms"><path d="M20 2v36M4.4 11l31.2 18M4.4 29l31.2-18"/>
    <path d="m15 5 5 4 5-4M15 35l5-4 5 4M5.4 16.6l6.2-1.6-1.4-6.4M34.6 23.4l-6.2 1.6 1.4 6.4M5.4 23.4l6.2 1.6-1.4 6.4M34.6 16.6l-6.2-1.6 1.4-6.4"/></g>
    <circle class="core" cx="20" cy="20" r="3.2"/></svg>`;
  const STAR_SVG = '<svg viewBox="0 0 40 40"><path class="star" d="M20 1l5.6 12.6L39 15l-10 9.4L31.8 38 20 31.2 8.2 38 11 24.4 1 15l13.4-1.4z"/></svg>';
  const STAR_VALUE = 3;
  const isChristmasEve = () => {
    const { m, d } = berlinToday();
    return m === 12 && d === 24;
  };
  const starChance = () => (isChristmasEve() ? 1 / 2 : 1 / 8);
  const MILESTONES = {
    1: t('Deine erste Schneeflocke! ❄️ Fang mehr für den Winter-Laden.'),
    10: t('10 Schneeflocken – du bist jetzt offiziell Flockenfänger:in ⛄'),
    24: t('24 Schneeflocken – eine für jedes Türchen! 🎁'),
    50: t('50 Schneeflocken! Draußen schneit es, drinnen glänzt du ✨'),
    100: t('100 Schneeflocken! Du bist eine Legende des Winters 🌌'),
  };
  const SNOW_RANKS = [
    { at: 1, name: t('Schneeflöckchen') },
    { at: 10, name: t('Flockenfänger:in') },
    { at: 24, name: t('Wintermeister:in') },
    { at: 50, name: t('Frostfürst:in') },
    { at: 100, name: t('Legende des Winters') },
  ];
  const snowRank = (n) => [...SNOW_RANKS].reverse().find((r) => n >= r.at) || null;

  function catchFlake(el) {
    if (el.classList.contains('caught')) return;
    const star = el.classList.contains('star');
    el.style.transform = getComputedStyle(el).transform;
    el.style.animation = 'none';
    el.classList.add('caught');
    setTimeout(() => el.remove(), 600);
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, star ? 14 : 10, star);
    if (!reducedMotion.matches) navigator.vibrate?.(star ? [30, 50, 30, 50, 100] : 30);

    const before = state.me.snowCaught || 0;
    const value = star ? STAR_VALUE : 1;
    const after = before + value;
    const wallet = (state.me.snowflakes || 0) + value;
    state.me.snowCaught = after;
    state.me.snowflakes = wallet;
    const passed = Object.keys(MILESTONES).map(Number).filter((m) => m > before && m <= after).pop();
    toast(passed ? MILESTONES[passed]
      : star ? t('⭐ Ein Glitzerstern! Zählt dreifach – du hast jetzt {n} ❄️.', { n: wallet })
      : t('❄️ Schneeflocke gefangen! Du hast jetzt {n}.', { n: wallet }), 'winter');
    req('winter:flake', { star })
      .then(({ snowflakes, snowCaught }) => {
        state.me.snowflakes = snowflakes;
        state.me.snowCaught = snowCaught;
        state.users.set(state.me.id, state.me);
      })
      .catch(() => {});
  }

  function spawnFlake() {
    const app = $('#app');
    if (!lively() || !state.me || state.winterOver) return;
    if (!app || app.classList.contains('hidden') || $('.wt-catch')) return;
    const star = Math.random() < starChance();
    const label = star ? t('Glitzerstern fangen') : t('Schneeflocke fangen');
    const el = h(`<button type="button" class="wt-catch${star ? ' star' : ''}" title="${esc(t('Fang mich!'))}" aria-label="${esc(label)}">${star ? STAR_SVG : FLAKE_SVG}</button>`);
    el.style.left = `${8 + Math.random() * 74}%`;
    if (Math.random() < 0.5) el.classList.add('left');
    el.addEventListener('click', () => catchFlake(el));
    el.addEventListener('animationend', (e) => {
      if (e.target === el && !el.classList.contains('caught')) el.remove();
    });
    document.body.append(el);
  }

  (function schedule(delay) {
    setTimeout(() => {
      spawnFlake();
      schedule(isChristmasEve() ? 14000 + Math.random() * 18000 : 30000 + Math.random() * 40000);
    }, delay);
  })(15000);

  /* ---------- profile badge & settings card (used by app.js) ---------- */

  window.snowBadge = (user) => {
    const n = user.snowCaught || 0;
    if (!n || user.bot) return '';
    return `<div class="snow-badge">❄️ ${plural(n, 'Schneeflocke gefangen', 'Schneeflocken gefangen')} · ${esc(snowRank(n).name)}</div>`;
  };

  window.winterStats = (user) => {
    const n = user.snowCaught || 0;
    const rank = snowRank(n);
    const next = SNOW_RANKS.find((r) => r.at > n);
    return `<div class="ghost-stats snow"><span class="gs-ico">❄️</span><div class="gs-text">
      <b>${n ? plural(n, 'Schneeflocke gefangen', 'Schneeflocken gefangen') : t('Noch keine Schneeflocke gefangen')}</b>${rank ? ` · ${esc(rank.name)}` : ''}
      <small>${next ? t('Noch {n} bis „{rank}“', { n: next.at - n, rank: next.name }) : t('Höchster Rang erreicht – eiskalt gut!')}</small>
      <small class="gs-wallet">${t('{n} zum Ausgeben', { n: user.snowflakes || 0 })}</small></div>
      <div class="gs-actions"><button type="button" class="btn small" data-act="advent">🎁 ${t('Adventskalender')}</button>
      <button type="button" class="btn small" data-act="shop">🛒 ${t('Winter-Laden')}</button></div></div>`;
  };
  // The settings dialog binds data-act=shop itself; the calendar button is bound here.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.ghost-stats.snow [data-act=advent]');
    if (!btn) return;
    closeAllModals();
    openAdvent();
  });

  const applyUser = (user) => {
    state.me = user;
    state.users.set(user.id, user);
    renderMe();
  };

  /* ---------- Winter-Laden ---------- */

  async function loadSnowBoard(box) {
    box.innerHTML = `<h4>🏆 ${t('Schneeflocken-Bestenliste')}</h4><p class="sub">${t('Lädt…')}</p>`;
    try {
      const { top, rank, final } = await req('winter:leaderboard');
      const medals = ['🥇', '🥈', '🥉'];
      box.innerHTML = `<h4>🏆 ${final ? t('Endstand der Winter Edition 2026') : t('Schneeflocken-Bestenliste')}</h4>${top.length ? `<ol class="board-list">${top.map((e, i) => `
        <li class="${e.user.id === state.me.id ? 'me' : ''}"><span class="board-place">${medals[i] || i + 1}</span>
          ${avatar(e.user, { size: 32 })}<span class="board-name">${esc(e.user.displayName)}<small>@${esc(e.user.username)}</small></span>
          <b class="board-count">❄️ ${numberFmt.format(e.caught)}</b></li>`).join('')}</ol>`
        : `<p class="sub">${t('Noch hat niemand eine Schneeflocke gefangen – sei die erste Person!')}</p>`}
        ${rank && rank > top.length ? `<p class="board-rank">${t('Du bist auf Platz {n}.', { n: rank })}</p>` : ''}`;
    } catch {
      box.innerHTML = `<h4>🏆 ${t('Schneeflocken-Bestenliste')}</h4><p class="sub">${t('Die Bestenliste konnte nicht geladen werden.')}</p>`;
    }
  }

  function openWinterShop() {
    closePopover();
    const { modal } = openModal(`
      <div class="shop-hero"><span class="shop-ico">❄️</span><div><h3>${t('Winter-Laden')}</h3>
        <p class="sub">${t('Winter-Accessoires für deinen Avatar. Du bezahlst mit gefangenen Schneeflocken – die sind dann weg, das Accessoire gehört dir für immer.')}</p></div></div>
      <div class="shop-wallet"></div>
      <div class="shop-grid"></div>
      <div class="shop-board"></div>
      <div class="modal-actions"><button type="button" class="btn" data-act="advent">🎁 ${t('Adventskalender')}</button><span class="spacer"></span><button type="button" class="btn" data-close>${t('Schließen')}</button></div>`, { className: 'shop winter-shop' });
    loadSnowBoard(modal.querySelector('.shop-board'));
    modal.querySelector('[data-act=advent]').onclick = () => { closeAllModals(); openAdvent(); };
    const priceOf = (a) => state.winterShop?.prices?.[a.id]?.price ?? a.price;
    const regularOf = (a) => state.winterShop?.prices?.[a.id]?.regular ?? a.price;
    const sale = Math.round((state.winterShop?.discount || 0) * 100);
    const items = ACCESSORIES.filter((a) => a.tier === 'winter').sort((a, b) => a.price - b.price);
    let confirming = null;

    const render = () => {
      const me = state.me;
      const flakes = me.snowflakes || 0;
      modal.querySelector('.shop-wallet').innerHTML = `<span class="sw-ico">❄️</span><div><b>${plural(flakes, 'Schneeflocke', 'Schneeflocken')}</b><small>${t('zum Ausgeben · fang mehr, wenn sie vorbeischweben, und öffne jeden Tag ein Türchen')}</small></div>
        ${sale >= 100 ? `<span class="shop-sale">${t('🎁 Alles gratis!')}</span>` : sale ? `<span class="shop-sale">${t('❄️ {n} % Rabatt auf alles!', { n: sale })}</span>` : ''}`;
      modal.querySelector('.shop-grid').innerHTML = items.map((a) => {
        const price = priceOf(a);
        const regular = regularOf(a);
        const owned = a.allowed(me);
        const worn = me.accessory === a.id;
        const action = worn ? `<button type="button" class="btn block" disabled>✓ ${t('Trägst du gerade')}</button>`
          : owned ? `<button type="button" class="btn block" data-wear="${a.id}">${t('Anlegen')}</button>`
          : state.winterOver ? `<button type="button" class="btn block" disabled>${t('Nicht mehr erhältlich')}</button>`
          : flakes < price ? `<button type="button" class="btn block" disabled>${t('Noch {n} ❄️', { n: price - flakes })}</button>`
          : !price ? `<button type="button" class="btn primary block" data-buy="${a.id}" data-free>🎁 ${t('Gratis holen')}</button>`
          : confirming === a.id ? `<button type="button" class="btn primary block confirm" data-buy="${a.id}">${t('Wirklich für ❄️ {n} kaufen?', { n: price })}</button>`
          : `<button type="button" class="btn primary block" data-buy="${a.id}">❄️ ${price}</button>`;
        return `<div class="shop-item r${a.r}${owned ? ' owned' : ''}">
          <i class="shop-rarity">${esc(tierLabel(a))}</i>${owned ? `<i class="shop-owned">${t('Gehört dir')}</i>` : ''}
          <div class="shop-preview">${avatar({ ...me, accessory: a.id }, { size: 64 })}</div>
          <b>${esc(a.name)}</b><small>${esc(a.desc)}</small>
          <span class="shop-price">${price < regular ? `<s>❄️ ${regular}</s> ` : ''}${price ? `❄️ ${price}` : t('Gratis')}</span>${action}</div>`;
      }).join('');
    };

    modal.querySelector('.shop-grid').addEventListener('click', async (e) => {
      const buy = e.target.closest('[data-buy]');
      const wear = e.target.closest('[data-wear]');
      if (!buy && !wear) {
        if (confirming) { confirming = null; render(); }
        return;
      }
      if (buy && !('free' in buy.dataset) && confirming !== buy.dataset.buy) {
        confirming = buy.dataset.buy;
        return render();
      }
      const btn = buy || wear;
      btn.disabled = true;
      try {
        if (buy) {
          const item = ACCESSORIES.find((a) => a.id === buy.dataset.buy);
          const { user } = await req('winter:buy', { item: item.id });
          applyUser(user);
          const r = btn.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top, 12);
          toast(t('❄️ Gekauft und angelegt: {name}', { name: item.name }), 'winter');
        } else {
          const { user } = await req('profile:update', { accessory: wear.dataset.wear });
          applyUser(user);
          toast(t('Angelegt'));
        }
      } catch (ex) {
        toast(ex.message, 'error');
      }
      confirming = null;
      render();
    });
    render();
  }

  /* ---------- Adventskalender ---------- */

  // What is behind each door. The reward (snowflakes, accessories) comes from the server.
  const DOORS = [
    null,
    { emoji: '🕯️', title: t('Die erste Kerze'), text: t('Der Advent beginnt! Ab heute öffnest du jeden Tag ein Türchen – bis Heiligabend.') },
    { emoji: '☕', title: t('Heißer Kakao'), text: t('Mit Sahne, Zimt und Marshmallows. Perfekt für lange Abende im Voice-Chat.') },
    { emoji: '🧦', title: t('Kuschelsocken'), text: t('Füße hoch, Socken an, Lieblingshub auf. So geht Winter.') },
    { emoji: '🌌', title: t('Polarlicht'), text: t('Nordlichter entstehen, wenn Teilchen der Sonne auf unsere Lufthülle treffen. Schau mal nach oben – über Nexora tanzt eins!') },
    { emoji: '🍪', title: t('Plätzchenzeit'), text: t('Butterplätzchen, Zimtsterne, Vanillekipferl – welche magst du am liebsten? Erzähl’s in #winter!') },
    { emoji: '🥾', title: t('Nikolaus'), text: t('Stiefel geputzt? Heute liegt eine Zuckerstange für deinen Avatar drin!') },
    { emoji: '❄️', title: t('Jede Flocke ist anders'), text: t('Schneeflocken haben fast immer sechs Arme – aber keine gleicht der anderen. Fang ein paar!') },
    { emoji: '🎶', title: t('Winter-Playlist'), text: t('Zeit für Lieblingslieder. Teil deinen Wintersong mit deiner Crew.') },
    { emoji: '⛸️', title: t('Schlittschuhlaufen'), text: t('Drei Runden auf dem See, dann zurück an den warmen Bildschirm.') },
    { emoji: '🧣', title: t('Schal-Wetter'), text: t('Draußen klirrend kalt? Im Winter-Laden gibt es einen Strickschal für deinen Avatar.') },
    { emoji: '⛄', title: t('Schneemann bauen'), text: t('Drei Kugeln, eine Karotte, zwei Kohlen. Kleiner Schneemann gefällig? Er ist für alle als Accessoire dabei.') },
    { emoji: '🍪', title: t('Lebkuchenmann'), text: t('Frisch aus dem Ofen – und er winkt dir zu! Ab heute begleitet er deinen Avatar.') },
    { emoji: '📚', title: t('Lesezeit'), text: t('Eine Decke, ein Buch, eine Tasse Tee. Manchmal ist offline auch schön.') },
    { emoji: '🎨', title: t('Bastelstunde'), text: t('Sterne falten, Fenster bemalen, Hub-Icon auf 🎄 stellen – ganz schön festlich!') },
    { emoji: '🌲', title: t('Der Baum ist da'), text: t('Tanne oder Fichte? Hauptsache mit Lichterkette – die gibt es übrigens auch im Winter-Laden.') },
    { emoji: '🛷', title: t('Schlittenfahrt'), text: t('Den Hügel hinauf, mit Anlauf hinunter. Wer ist zuerst unten?') },
    { emoji: '🎮', title: t('Spieleabend'), text: t('Heute schon die Crew zum Zocken eingeladen? Der Sprachkanal wartet.') },
    { emoji: '🔮', title: t('Schneekugel'), text: t('Einmal schütteln – und es schneit! Deine eigene Schneekugel schwebt ab jetzt über deinem Avatar.') },
    { emoji: '✉️', title: t('Wunschzettel'), text: t('Was wünschst du dir von Nexora fürs neue Jahr? Schreib es in #feedback.') },
    { emoji: '🫖', title: t('Glühpunsch'), text: t('Orange, Zimt, Nelken – der Duft von Weihnachtsmarkt. Prost!') },
    { emoji: '🌠', title: t('Wintersonnenwende'), text: t('Die längste Nacht des Jahres. Ab morgen werden die Tage wieder länger.') },
    { emoji: '🎁', title: t('Geschenke einpacken'), text: t('Papier, Schleife, Tesafilm – und irgendwo ist immer die Schere verschwunden.') },
    { emoji: '🔔', title: t('Fast geschafft'), text: t('Nur noch einmal schlafen! Morgen wartet das größte Türchen.') },
    { emoji: '🌟', title: t('Frohe Weihnachten!'), text: t('Danke, dass du Teil von Nexora bist. Der goldene Weihnachtsstern gehört jetzt dir – frohe Weihnachten! 🎄') },
  ];
  // The order of the doors on the calendar, like a real one: mixed up, but always the same.
  const ORDER = [13, 5, 21, 1, 9, 17, 24, 3, 18, 11, 7, 22, 15, 2, 19, 6, 14, 10, 23, 4, 16, 12, 20, 8];
  const BIG = new Set([6, 12, 18]);
  const PAPERS = ['red', 'green', 'blue', 'gold', 'plum'];

  // The doors that may be opened now: the server's state, with today's date counted here
  // so a calendar left open past midnight unlocks the new door too.
  function unlockedNow() {
    const a = state.advent;
    if (!a || state.winterOver || Date.now() >= a.end) return 0;
    const { y, m, d } = berlinToday();
    if (y > a.year) return 24;
    return y === a.year && m === 12 ? Math.min(d, 24) : 0;
  }
  const openedSet = () => new Set(state.advent?.opened || []);
  const rewardOf = (day) => state.advent?.rewards?.[day - 1] || { flakes: 0 };
  const itemOf = (day) => {
    const id = rewardOf(day).item;
    return id ? ACCESSORIES.find((a) => a.id === id) : null;
  };

  function doorHtml(day, opened, unlocked, today) {
    const isOpen = opened.has(day);
    const locked = day > unlocked;
    const cls = ['ad-door', `p-${PAPERS[day % PAPERS.length]}`, BIG.has(day) ? 'wide' : '', day === 24 ? 'grand' : '',
      isOpen ? 'open' : '', locked ? 'locked' : '', !isOpen && !locked && day === today ? 'today' : '', !isOpen && !locked && day < today ? 'missed' : ''].filter(Boolean).join(' ');
    const label = locked ? t('Türchen {n} – öffnet am {n}. Dezember', { n: day }) : isOpen ? t('Türchen {n} – schon geöffnet', { n: day }) : t('Türchen {n} öffnen', { n: day });
    return `<button type="button" class="${cls}" data-day="${day}" aria-label="${esc(label)}" title="${esc(label)}">
      <span class="ad-inside"><span class="ad-emoji">${DOORS[day].emoji}</span>${isOpen ? '<span class="ad-check">✓</span>' : ''}</span>
      <span class="ad-leaf"><span class="ad-num">${day}</span>${locked ? '<span class="ad-lock">🔒</span>' : ''}${!isOpen && !locked && day === today ? `<span class="ad-tag">${t('Heute')}</span>` : ''}${!isOpen && !locked && day < today ? `<span class="ad-tag missed">${t('Nachholen')}</span>` : ''}</span>
    </button>`;
  }

  function revealHtml(day, fresh) {
    const door = DOORS[day];
    const reward = rewardOf(day);
    const item = itemOf(day);
    return `<div class="ad-reveal${fresh ? ' fresh' : ''}">
      <div class="ad-reveal-emoji">${door.emoji}</div>
      <div class="ad-reveal-text"><small>${t('Türchen {n}', { n: day })}</small><b>${esc(door.title)}</b><p>${esc(door.text)}</p>
        <div class="ad-rewards"><span class="ad-chip">❄️ +${reward.flakes}</span>${item ? `<span class="ad-chip item">🎁 ${esc(item.name)}</span>` : ''}</div></div>
      ${item ? `<div class="ad-reveal-item">${avatar({ ...state.me, accessory: item.id }, { size: 64 })}<button type="button" class="btn small primary" data-wear="${item.id}"${state.me.accessory === item.id ? ' disabled' : ''}>${state.me.accessory === item.id ? `✓ ${t('Trägst du')}` : t('Anlegen')}</button></div>` : ''}
    </div>`;
  }

  function openAdvent() {
    closePopover();
    if (!state.advent) return toast(t('Der Adventskalender lädt noch – versuch es gleich nochmal.'), 'error');
    const { modal } = openModal(`
      <div class="ad-head">
        <div class="ad-title"><span class="ad-title-ico">🎁</span><div><h3>${t('Nexora Adventskalender')}</h3>
          <p class="sub">${t('Jeden Tag ein Türchen bis Heiligabend. Verpasste Türchen kannst du bis zum 6. Januar nachholen.')}</p></div></div>
        <div class="ad-progress"><div class="ad-bar"><i></i></div><span class="ad-count"></span><span class="ad-wallet"></span></div>
      </div>
      <div class="ad-board"><div class="ad-grid"></div></div>
      <div class="ad-reveal-slot"></div>
      <div class="modal-actions"><button type="button" class="btn" data-act="shop">❄️ ${t('Winter-Laden')}</button><span class="spacer"></span><button type="button" class="btn primary" data-close>${t('Schließen')}</button></div>`, { className: 'advent' });
    modal.querySelector('[data-act=shop]').onclick = () => { closeAllModals(); openWinterShop(); };
    const grid = modal.querySelector('.ad-grid');
    const slot = modal.querySelector('.ad-reveal-slot');
    let busy = false;

    const render = () => {
      const opened = openedSet();
      const unlocked = unlockedNow();
      grid.innerHTML = ORDER.map((day) => doorHtml(day, opened, unlocked, unlocked)).join('');
      modal.querySelector('.ad-bar i').style.width = `${(opened.size / 24) * 100}%`;
      modal.querySelector('.ad-count').textContent = t('{n} von 24 geöffnet', { n: opened.size });
      modal.querySelector('.ad-wallet').textContent = `❄️ ${numberFmt.format(state.me.snowflakes || 0)}`;
    };

    const show = (day, fresh) => {
      slot.innerHTML = revealHtml(day, fresh);
      slot.querySelector('[data-wear]')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const { user } = await req('profile:update', { accessory: btn.dataset.wear });
          applyUser(user);
          toast(t('Angelegt'));
          show(day, false);
        } catch (ex) {
          btn.disabled = false;
          toast(ex.message, 'error');
        }
      });
      if (fresh) slot.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'nearest' });
    };

    grid.addEventListener('click', async (e) => {
      const door = e.target.closest('.ad-door');
      if (!door || busy) return;
      const day = Number(door.dataset.day);
      if (door.classList.contains('locked')) {
        door.classList.remove('shake');
        void door.offsetWidth;
        door.classList.add('shake');
        toast(t('🔒 Türchen {n} öffnet am {n}. Dezember – nicht schummeln! 🎄', { n: day }));
        return;
      }
      if (door.classList.contains('open')) return show(day, false);
      busy = true;
      state.snowPending = true;
      try {
        const res = await req('advent:open', { day });
        state.advent = res.advent;
        applyUser(res.user);
        door.classList.add('opening');
        const r = door.getBoundingClientRect();
        setTimeout(() => {
          burst(r.left + r.width / 2, r.top + r.height / 2, day === 24 ? 18 : 12, day === 24);
          if (day === 24) flurry();
          render();
          show(day, true);
          const item = itemOf(day);
          toast(item ? t('🎁 Türchen {n}: ❄️ +{f} und {item}!', { n: day, f: res.flakes, item: item.name }) : t('🎁 Türchen {n}: ❄️ +{f} Schneeflocken!', { n: day, f: res.flakes }), 'winter');
          renderAdventBar();
          renderRailDot();
        }, reducedMotion.matches ? 0 : 650);
      } catch (ex) {
        toast(ex.message, 'error');
      } finally {
        setTimeout(() => {
          busy = false;
          state.snowPending = false;
        }, 700);
      }
    });

    render();
    // Show today's door, or the newest one already open.
    const opened = openedSet();
    const latest = [...opened].sort((a, b) => b - a)[0];
    if (latest) show(latest, false);
    else slot.innerHTML = `<div class="ad-reveal empty"><div class="ad-reveal-emoji">✨</div><div class="ad-reveal-text"><b>${t('Welches Türchen ist heute dran?')}</b><p>${t('Such die Zahl mit dem Leuchten und tipp sie an.')}</p></div></div>`;
  }

  window.openWinterShop = openWinterShop;
  window.openAdvent = openAdvent;

  /* ---------- rail buttons and the reminder in the chat ---------- */

  const shopBtn = $('#shop-btn');
  if (shopBtn) {
    shopBtn.classList.remove('hidden');
    shopBtn.classList.add('winter');
    shopBtn.title = t('Winter-Laden');
    shopBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2M4 10.5l3.5-.7L6.6 6.4M20 13.5l-3.5.7.9 3.4M4 13.5l3.5.7-.9 3.4M20 10.5l-3.5-.7.9-3.4"/></svg>';
    shopBtn.onclick = openWinterShop;
    const adventBtn = h(`<button class="rail-item action advent" id="advent-btn" title="${esc(t('Adventskalender'))}" aria-label="${esc(t('Adventskalender'))}">
      <svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8C10 4 6 4 6 6.5S9.5 8 12 8zm0 0c2-4 6-4 6-1.5S14.5 8 12 8z"/></svg></button>`);
    adventBtn.onclick = openAdvent;
    shopBtn.before(adventBtn);
  }

  // A dot on the calendar button while today's door is still closed.
  function renderRailDot() {
    const btn = $('#advent-btn');
    if (!btn) return;
    const today = unlockedNow();
    btn.classList.toggle('has-door', Boolean(today) && !openedSet().has(today));
  }

  // A friendly bar above the chat until today's door is open (it can be hidden for the day).
  function renderAdventBar() {
    $('#wt-advent-bar')?.remove();
    const today = unlockedNow();
    if (!state.me || !today || openedSet().has(today)) return;
    const key = `${state.advent.year}-${today}`;
    if (store('dismissedAdventDoor') === key) return;
    const bar = h(`<div class="wt-advent-bar" id="wt-advent-bar" role="status">
      <span class="wt-advent-ico" aria-hidden="true">🎁</span>
      <div class="wt-advent-text"><b>${today === 24 ? t('Heiligabend! Das größte Türchen wartet 🌟') : t('Türchen {n} wartet auf dich!', { n: today })}</b>
        <span>${t('Öffne den Adventskalender für Schneeflocken und Überraschungen.')}</span></div>
      <button type="button" class="btn small primary" data-open>${t('Öffnen')}</button>
      <button class="icon-btn" data-hide title="${esc(t('Ausblenden'))}" aria-label="${esc(t('Ausblenden'))}">${ICONS.x}</button></div>`);
    bar.querySelector('[data-open]').onclick = openAdvent;
    bar.querySelector('[data-hide]').onclick = () => {
      store('dismissedAdventDoor', key);
      bar.remove();
    };
    const announce = $('#announce-bar');
    if (announce) announce.after(bar);
    else $('#chat').prepend(bar);
  }

  document.addEventListener('nexora:ready', () => {
    renderRailDot();
    renderAdventBar();
  });
  // Midnight passes while Nexora is open: the next door unlocks without a reload.
  let lastUnlocked = -1;
  setInterval(() => {
    if (!state.me || !state.advent) return;
    const now = unlockedNow();
    if (now === lastUnlocked) return;
    lastUnlocked = now;
    renderRailDot();
    renderAdventBar();
  }, 60000);
})();
