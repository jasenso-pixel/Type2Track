/* ==========================================================
   Type2Track – app logic
   1. Helpers + storage
   2. Food data (built-in, USDA search, Open Food Facts barcodes)
   3. Diabetes helpers (net carbs, carb impact, meal budgets)
   4. Logging + "usuals"
   5. Splash / demo login
   6. Home screen (rings, glucose sparkline, usuals, meals)
   7. Weekly digest (trends + insights)
   8. Sheets: action menu, search, portion, barcode, photo, glucose
   9. Doctor report (print / CSV)
   10. Chat, settings, reminders, sample data
   11. Event wiring
   ========================================================== */
(() => {
  'use strict';

  /* ---------- 1. Helpers + storage ---------- */
  const TAP_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 5.5a4 4 0 0 1 7-2.6" opacity=".55"/><path d="M9 12V6a1.5 1.5 0 0 1 3 0v5"/><path d="M12 10.5a1.5 1.5 0 0 1 3 0v1"/><path d="M15 11a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-.8a6 6 0 0 1-4.6-2.2l-2.4-3a1.6 1.6 0 0 1 2.4-2.1L9 15"/></svg>';
  const CHECK_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const X_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const HEART_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (x) => Math.round((Number(x) || 0) * 10) / 10;
  const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const daysAgo = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const STORE = 't2t_app_v2';
  const DEFAULTS = {
    session: null,  // { name, email } – demo login only
    goals: { carb: 150, fiber: 25, sugar: 36 },
    settings: { theme: 'system', showCal: false, reminders: true, times: { Breakfast: '08:30', Lunch: '12:30', Dinner: '18:30' }, usdaKey: '', aiKey: '', gemKey: '' },
    logs: {},       // { 'YYYY-MM-DD': [entry] }
    glucose: [],    // [{ t, v, ctx }]
    posts: null,
    fired: {},
  };
  let db;
  function load() {
    try { db = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { db = null; }
    db = Object.assign(structuredClone(DEFAULTS), db || {});
    db.settings = Object.assign(structuredClone(DEFAULTS.settings), db.settings);
    db.settings.times = Object.assign(structuredClone(DEFAULTS.settings.times), db.settings.times);
    if (!db.posts) db.posts = seedPosts();
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(db)); }
    catch (e) { toast('Could not save – browser storage is full or blocked.'); }
  }
  function toast(text) {
    const box = $('#toasts'), d = document.createElement('div');
    d.className = 'toast'; d.textContent = text;
    while (box.children.length >= 2) box.firstChild.remove();
    box.append(d);
    setTimeout(() => d.remove(), 2600);
  }
  // Animated number: counts from the previous value to the new one
  const lastNum = {};
  function countTo(el, id, to, fmt = (v) => Math.round(v)) {
    const from = lastNum[id] ?? 0; lastNum[id] = to;
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- 2. Food data ---------- */
  // Built-in quick foods (per serving shown; approximate USDA-based values)
  const BUILTIN = [
    ['Oatmeal + berries', '1 bowl', 42, 8, 9, 230],
    ['Scrambled eggs', '2 eggs', 2, 0, 1, 180],
    ['Veggie omelet', '2 eggs', 5, 1.5, 2, 210],
    ['Whole wheat toast', '1 slice', 12, 2, 2, 80],
    ['Plain Greek yogurt', '1 cup', 8, 0, 7, 150],
    ['Flavored yogurt', '1 cup', 33, 0, 30, 210],
    ['Orange juice', '1 cup', 26, 0.5, 21, 110],
    ['Banana', '1 medium', 27, 3, 14, 105],
    ['Apple', '1 medium', 25, 4, 19, 95],
    ['Berries, mixed', '1 cup', 17, 5, 10, 70],
    ['Brown rice, cooked', '1 cup', 45, 3.5, 1, 215],
    ['White rice, cooked', '1 cup', 45, 0.6, 0, 205],
    ['Cauliflower rice', '1 cup', 5, 2, 2, 25],
    ['Grilled chicken + veggies', '1 plate', 12, 4, 5, 320],
    ['Grilled chicken breast', '4 oz', 0, 0, 0, 185],
    ['Salmon, baked', '4 oz', 0, 0, 0, 235],
    ['Turkey sandwich on wheat', '1 sandwich', 34, 4, 5, 320],
    ['Black bean soup', '1 cup', 32, 12, 3, 220],
    ['Broccoli, steamed', '1 cup', 6, 2.4, 1.5, 30],
    ['Sweet potato, baked', '1 medium', 24, 4, 7, 105],
    ['Spaghetti, cooked', '1 cup', 43, 2.5, 1, 220],
    ['Whole wheat spaghetti', '1 cup', 37, 6, 1, 175],
    ['Almonds', '1 oz', 6, 3.5, 1, 165],
    ['Hummus + carrots', '1 snack', 14, 5, 4, 140],
    ['Apple + peanut butter', '1 snack', 28, 5, 20, 280],
    ['Soda', '12 oz can', 39, 0, 39, 150],
    ['Sparkling water', '12 oz can', 0, 0, 0, 0],
    ['Tortilla chips', '1 oz', 19, 1.5, 0, 140],
    ['Mixed green salad', '2 cups', 6, 2.5, 3, 30],
  ].map(([name, unit, c, f, s, k]) => ({ name, src: 'app', baseAmt: 1, unit, per: { c, f, s, k }, measures: [] }));
  const byName = (n) => BUILTIN.find((f) => f.name === n);

  const SWAPS = [
    [/white rice/i, 'cauliflower rice or brown rice', 'Brown rice has the same carbs but about 6× the fiber; cauliflower rice cuts carbs by ~90%.'],
    [/juice/i, 'whole fruit or berries', 'Whole fruit keeps the fiber, which slows how fast sugar reaches your blood.'],
    [/soda|cola/i, 'sparkling water', 'A can of soda is about 39 g of sugar.'],
    [/flavored yogurt/i, 'plain Greek yogurt + berries', 'Cuts added sugar and adds protein.'],
    [/spaghetti|pasta/i, 'whole wheat pasta or zucchini noodles', 'More fiber per bite, fewer net carbs.'],
    [/chips/i, 'almonds or hummus + carrots', 'More fiber and healthy fat, fewer carbs.'],
    [/white bread|bagel/i, 'whole wheat bread', 'More fiber for similar carbs.'],
  ];

  const usdaKey = () => (db.settings.usdaKey || '').trim() || 'DEMO_KEY';
  function nutrientFrom(list, ids, nameRe) {
    for (const id of ids) {
      const n = list.find((x) => (x.nutrientId ?? x.nutrient?.id) === id);
      if (n && n.value != null) return Number(n.value);
    }
    const m = list.find((x) => nameRe.test(x.nutrientName || x.nutrient?.name || ''));
    return m ? Number(m.value ?? m.amount) || 0 : 0;
  }
  const tidyName = (s) => { s = String(s || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };

  async function searchUSDA(query) {
    const url = 'https://api.nal.usda.gov/fdc/v1/foods/search?api_key=' + encodeURIComponent(usdaKey()) +
      '&query=' + encodeURIComponent(query) + '&pageSize=15&dataType=' + encodeURIComponent('Survey (FNDDS),Foundation,SR Legacy');
    const res = await fetch(url);
    if (res.status === 429) throw new Error('USDA search limit reached. Add your free USDA key in Settings.');
    if (!res.ok) throw new Error('USDA search failed (' + res.status + ').');
    const data = await res.json();
    return (data.foods || []).map((f) => {
      const n = f.foodNutrients || [];
      const measures = (f.foodMeasures || [])
        .filter((m) => m.gramWeight && m.disseminationText && !/quantity not specified/i.test(m.disseminationText))
        .slice(0, 5).map((m) => ({ label: m.disseminationText, g: m.gramWeight }));
      return {
        name: tidyName(f.description), src: 'usda', baseAmt: 100, unit: 'g', measures,
        per: {
          c: nutrientFrom(n, [1005, 1050], /carbohydrate/i),
          f: nutrientFrom(n, [1079], /fiber/i),
          s: nutrientFrom(n, [2000, 1063], /sugars/i),
          k: nutrientFrom(n, [1008, 2047, 2048], /^energy/i),
        },
      };
    });
  }
  async function lookupBarcode(code) {
    const url = 'https://world.openfoodfacts.org/api/v2/product/' + encodeURIComponent(code) +
      '.json?fields=product_name,brands,serving_size,serving_quantity,nutriments';
    const res = await fetch(url);
    if (!res.ok && res.status !== 404) throw new Error('Barcode lookup failed (' + res.status + ').');
    const data = await res.json();
    if (data.status !== 1 || !data.product) return null;
    const p = data.product, nm = p.nutriments || {};
    const name = [p.brands ? String(p.brands).split(',')[0] : '', p.product_name || 'Unnamed product'].filter(Boolean).join(' – ');
    const sq = Number(p.serving_quantity);
    return {
      name, src: 'off', baseAmt: 100, unit: 'g', code,
      per: { c: +nm.carbohydrates_100g || 0, f: +nm.fiber_100g || 0, s: +nm.sugars_100g || 0, k: +nm['energy-kcal_100g'] || 0 },
      measures: sq > 0 ? [{ label: p.serving_size || sq + ' g', g: sq }] : [],
      defaultAmt: sq > 0 ? sq : 100,
    };
  }

  /* ---------- 3. Diabetes helpers ---------- */
  const SPLIT = { Breakfast: 0.25, Lunch: 0.3, Dinner: 0.3, Snacks: 0.15 };
  const mealBudget = (M) => Math.round(db.goals.carb * SPLIT[M]);
  const netCarbs = (v) => Math.max(0, r1(v.c - v.f));
  // Rough guide by net carbs per portion (not a medical glycemic index)
  function impact(v) {
    const n = netCarbs(v);
    return n <= 15 ? { cls: 'low', txt: 'Low carb impact' } : n <= 30 ? { cls: 'med', txt: 'Medium carb impact' } : { cls: 'high', txt: 'High carb impact' };
  }
  const impTag = (v, short) => { const i = impact(v); return `<span class="imp ${i.cls}">${short ? i.txt.replace(' carb impact', '') : i.txt}</span>`; };

  /* ---------- 4. Logging + usuals ---------- */
  const todayLog = () => db.logs[dayKey()] || [];
  const curMeal = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snacks'; };
  const scale = (food, amt) => { const m = amt / food.baseAmt; return { c: r1(food.per.c * m), f: r1(food.per.f * m), s: r1(food.per.s * m), k: Math.round(food.per.k * m) }; };
  const amtLabel = (food, amt) => food.unit === 'g' ? `${r1(amt)} g` : (amt === 1 ? food.unit : `${r1(amt)} × ${food.unit}`);
  const totals = (L) => L.reduce((a, e) => ({ c: a.c + e.c, f: a.f + e.f, s: a.s + e.s, k: a.k + (e.k || 0) }), { c: 0, f: 0, s: 0, k: 0 });
  const foodSnap = (f) => ({ name: f.name, src: f.src, baseAmt: f.baseAmt, unit: f.unit, per: f.per, measures: f.measures || [] });

  function pushEntry(food, meal, amt, key = dayKey(), t = Date.now()) {
    (db.logs[key] = db.logs[key] || []).push({ id: uid(), meal, name: food.name, src: food.src, amt, amtText: amtLabel(food, amt), food: foodSnap(food), ...scale(food, amt), t });
  }
  function addEntry(food, meal, amt) {
    pushEntry(food, meal, amt);
    save(); renderAll();
    const v = scale(food, amt), left = mealBudget(meal) - totals(todayLog().filter((e) => e.meal === meal)).c;
    toast(`${food.name} added to ${meal} · ${v.c} g carbs` + (left >= 0 ? ` · ${Math.round(left)} g left in budget` : ` · ${Math.round(-left)} g over budget`));
    $('#heroRing')?.classList.add('pulse'); setTimeout(() => $('#heroRing')?.classList.remove('pulse'), 700);
  }
  function removeEntry(id) { db.logs[dayKey()] = todayLog().filter((e) => e.id !== id); save(); renderAll(); }

  const DEFAULT_USUAL = { Breakfast: 'Oatmeal + berries', Lunch: 'Turkey sandwich on wheat', Dinner: 'Grilled chicken + veggies', Snacks: 'Almonds' };
  function usualFor(meal) {
    const counts = {};
    Object.values(db.logs).flat().filter((e) => e.meal === meal && e.food).forEach((e) => {
      const k = e.name + '|' + e.amt; (counts[k] = counts[k] || { n: 0, e }).n++;
    });
    const best = Object.values(counts).sort((a, b) => b.n - a.n)[0];
    if (best && best.n >= 2) return { food: best.e.food, amt: best.e.amt, learned: true };
    return { food: byName(DEFAULT_USUAL[meal]), amt: 1, learned: false };
  }
  function recentFoods(limit = 6) {
    const seen = new Set(), out = [];
    Object.keys(db.logs).sort().reverse().forEach((k) => db.logs[k].slice().reverse().forEach((e) => {
      if (out.length < limit && e.food && !seen.has(e.name)) { seen.add(e.name); out.push({ food: e.food, amt: e.amt }); }
    }));
    return out;
  }

  /* ---------- 5. Splash / demo login ---------- */
  function show(id) {
    ['splash', 'login', 'loading'].forEach((s) => { $('#' + s).hidden = s !== id; });
    $('#app').hidden = id !== 'app';
    $('#phone').classList.toggle('dark', id === 'splash' || id === 'loading');
  }
  async function signIn(email) {
    email = (email || '').trim() || 'sarah.mitchell@example.com';
    const raw = email.split('@')[0].split(/[._\-+0-9]/)[0] || 'there';
    const name = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
    show('loading');
    const steps = $$('#steps li'); steps.forEach((s) => s.classList.remove('done'));
    for (const s of steps) { await sleep(520); s.classList.add('done'); }
    await sleep(350);
    db.session = { name, email }; save();
    enterApp();
  }
  function enterApp() {
    show('app'); tab('home', true); renderAll();
  }

  /* ---------- 6. Home ---------- */
  function ring(size, stroke, pct, color, track) {
    const r = (size - stroke) / 2, C = 2 * Math.PI * r;
    return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="ring-t" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${track}" stroke-width="${stroke}"/>
      <circle class="ring-v" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${C * (1 - Math.min(1, pct))}"/></svg>`;
  }
  function animateRings(scope) {
    requestAnimationFrame(() => requestAnimationFrame(() => scope.querySelectorAll('.ring-v').forEach((c) => { c.style.strokeDashoffset = c.dataset.off; })));
  }

  function renderHome() {
    const now = new Date(), h = now.getHours(), name = db.session?.name || 'there';
    $('#greet').textContent = `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, ${name}`;
    $('#date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    $('#avatar').textContent = name.charAt(0).toUpperCase();

    // Hero rings
    const t = totals(todayLog()), G = db.goals, left = G.carb - t.c, over = left < 0;
    $('#heroRing').innerHTML = ring(150, 14, t.c / G.carb, over ? '#ff6b70' : '#ffb25e', 'rgba(255,255,255,.12)') +
      `<div class="ring-c"><b id="hrNum">0</b><small>${over ? 'g over budget' : 'g carbs left'}<br>of ${G.carb} g</small></div>`;
    $('#miniFiber').innerHTML = `<div class="mr">${ring(44, 6, t.f / G.fiber, '#3ee0a1', 'rgba(255,255,255,.12)')}</div><div><b>${r1(t.f)} / ${G.fiber} g</b><small>Fiber</small></div>`;
    $('#miniSugar').innerHTML = `<div class="mr">${ring(44, 6, t.s / G.sugar, t.s > G.sugar ? '#ff6b70' : '#b99bff', 'rgba(255,255,255,.12)')}</div><div><b>${r1(t.s)} / ${G.sugar} g</b><small>Sugar${db.settings.showCal ? ` · ${Math.round(t.k)} kcal` : ''}</small></div>`;
    animateRings($('.hero'));
    countTo($('#hrNum'), 'hr', Math.abs(left));

    // Glucose + sparkline
    const g = db.glucose[db.glucose.length - 1];
    $('#gluVal').innerHTML = g ? `${esc(g.v)}<span>mg/dL</span>` : '–<span>mg/dL</span>';
    $('#gluWhen').textContent = g ? `${g.ctx} · ${new Date(g.t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Tap to add a reading';
    const pts = db.glucose.slice(-8).map((x) => x.v);
    if (pts.length >= 2) {
      const mn = Math.min(...pts) - 8, mx = Math.max(...pts) + 8;
      const xy = pts.map((v, i) => [(i / (pts.length - 1)) * 120, 40 - ((v - mn) / (mx - mn)) * 36 - 2]);
      const d = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      $('#spark').innerHTML = `<defs><linearGradient id="gluFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c4dff" stop-opacity=".45"/><stop offset="1" stop-color="#7c4dff" stop-opacity="0"/></linearGradient></defs>
        <path class="a" d="${d} L120 40 L0 40 Z"/><path class="l" d="${d}"/>`;
    } else $('#spark').innerHTML = '';

    // One-tap usuals, current meal first
    const cm = curMeal(), order = [cm, ...MEALS.filter((M) => M !== cm)];
    $('#usuals').innerHTML = order.map((M) => {
      const u = usualFor(M), v = scale(u.food, u.amt), done = todayLog().some((e) => e.meal === M && e.name === u.food.name);
      return `<div class="uc ${M === cm ? 'now' : ''}"><div class="meal-l"><span>${M.toUpperCase()}</span>${M === cm ? '<span class="nowtag">NOW</span>' : `<span>${u.learned ? 'USUAL' : 'IDEA'}</span>`}</div>
        <h4>${esc(u.food.name)}</h4><div class="mac">${esc(amtLabel(u.food, u.amt))} · ${v.c} g carbs · ${v.f} g fiber</div>
        <div>${impTag(v, true)}</div>
        <button type="button" class="logbtn ${done ? 'done' : ''}" data-usual="${M}">${done ? CHECK_IC + 'Logged · add again' : TAP_IC + 'Log in one tap'}</button></div>`;
    }).join('');

    // Meals with per-meal carb budgets
    $('#meals').innerHTML = MEALS.map((M) => {
      const items = todayLog().filter((e) => e.meal === M), mt = totals(items), b = mealBudget(M);
      return `<div class="meal"><div class="row"><div><h4>${M}</h4><div class="sub">${r1(mt.c)} / ${b} g carb budget${items.length ? ` · ${r1(mt.f)} g fiber` : ''}</div></div>
        <div class="minis"><button type="button" data-open="scan" data-for="${M}" aria-label="Scan barcode for ${M}"><svg viewBox="0 0 24 24"><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M8 8v8M12 8v8M16 8v8"/></svg></button>
        <button type="button" data-open="photo" data-for="${M}" aria-label="Photo log ${M}"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
        <button type="button" class="addbtn" data-add="${M}" aria-label="Search food for ${M}">+</button></div></div>
        <div class="budget"><i class="${mt.c > b ? 'over' : ''}" style="width:${Math.min(100, (mt.c / b) * 100)}%"></i></div>
        ${items.map((e) => `<div class="item"><span>${esc(e.name)} · ${esc(e.amtText)} · <b style="color:var(--ink)">${e.c} g</b></span><button type="button" data-del="${esc(e.id)}">Remove</button></div>`).join('')}</div>`;
    }).join('');

    // Week
    const days = [];
    for (let i = 6; i >= 0; i--) { const d = daysAgo(i), L = db.logs[dayKey(d)] || []; days.push({ d, c: totals(L).c, has: L.length > 0 }); }
    const mx = Math.max(G.carb, ...days.map((x) => x.c)) * 1.1;
    $('#wk').innerHTML = `<div class="goal" style="bottom:${(G.carb / mx) * 100}%"></div>` +
      days.map((x, i) => `<div class="b ${!x.has ? 'none' : x.c > G.carb ? 'over' : ''}" style="height:${Math.max(3, (x.c / mx) * 100)}%;animation-delay:${i * 60}ms" title="${r1(x.c)} g"></div>`).join('');
    $('#wkD').innerHTML = days.map((x, i) => `<span>${i === 6 ? 'Today' : x.d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}</span>`).join('');
    const logged = days.filter((x) => x.has);
    $('#wkNum').textContent = `${logged.filter((x) => x.c <= G.carb).length} of ${logged.length}`;
  }

  /* ---------- 7. Weekly digest ---------- */
  function dayStats(n) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) { const d = daysAgo(i), k = dayKey(d), L = db.logs[k] || []; out.push({ ...totals(L), k, d, L, has: L.length > 0 }); }
    return out;
  }
  const pct = (arr, fn) => { const l = arr.filter((x) => x.has); return l.length ? Math.round((l.filter(fn).length / l.length) * 100) : null; };

  function renderTrends() {
    const G = db.goals, s28 = dayStats(28), any = s28.some((x) => x.has);
    $('#trendEmpty').hidden = any; $('#trendBody').hidden = !any;
    if (!any) return;
    const inCarb = (x) => x.c <= G.carb, inFib = (x) => x.f >= G.fiber;
    const thisWk = s28.slice(21), lastWk = s28.slice(14, 21);
    const kpi = (fn, el, sub, label) => {
      const a = pct(thisWk, fn), b = pct(lastWk, fn);
      if (a == null) $(el).textContent = '–'; else countTo($(el), el, a, (v) => Math.round(v) + '%');
      $(sub).textContent = `${label} this week` + (b == null || a == null ? '' : a === b ? ', same as last week' : `, ${a > b ? 'up' : 'down'} from ${b}%`);
    };
    kpi(inCarb, '#kCarb', '#kCarbSub', 'days in carb goal');
    kpi(inFib, '#kFib', '#kFibSub', 'days fiber goal met');

    const weeks = [0, 1, 2, 3].map((w) => s28.slice(w * 7, w * 7 + 7));
    $('#gw').innerHTML = weeks.map((w, i) => `<div><i class="carb" style="height:${pct(w, inCarb) ?? 0}%;animation-delay:${i * 80}ms"></i><i class="fib" style="height:${pct(w, inFib) ?? 0}%;animation-delay:${i * 80 + 40}ms"></i></div>`).join('');
    $('#gl').innerHTML = weeks.map((w, i) => `<span>${i === 3 ? 'This wk' : 'Wk ' + (i + 1)}<br>${w.filter((x) => x.has).length}/7 logged</span>`).join('');

    const wkEntries = thisWk.flatMap((x) => x.L), wkC = totals(wkEntries).c || 1;
    const byMeal = MEALS.map((M) => [M, totals(wkEntries.filter((e) => e.meal === M)).c]);
    const top = byMeal.slice().sort((a, b) => b[1] - a[1])[0];
    $('#split').innerHTML = byMeal.map(([M, c]) => `<div class="meter"><div class="row"><span>${M}</span><b>${Math.round((c / wkC) * 100)}% · ${Math.round(c)} g</b></div><div class="bar"><i style="width:${(c / wkC) * 100}%"></i></div></div>`).join('') +
      (wkEntries.length ? `<p class="fine">${top[0]} is where most of your carbs came from this week.</p>` : '<p class="fine">Nothing logged in the last 7 days.</p>');

    const foodC = {};
    wkEntries.forEach((e) => { const x = (foodC[e.name] = foodC[e.name] || { c: 0, f: 0, s: 0, n: 0 }); x.c += e.c; x.f += e.f; x.s += e.s; x.n++; });
    const topFoods = Object.entries(foodC).sort((a, b) => b[1].c - a[1].c).slice(0, 4);
    $('#topFoods').innerHTML = topFoods.length ? topFoods.map(([n, v]) => `<div class="row sm" style="padding:5px 0"><span>${esc(n)} <span class="mute">×${v.n}</span> ${impTag({ c: v.c / v.n, f: v.f / v.n }, true)}</span><b>${Math.round(v.c)} g</b></div>`).join('') : '<p class="msg">No foods yet this week.</p>';

    let swapHTML = '<b>Tip:</b> foods with more fiber (beans, whole grains, vegetables, whole fruit) slow how fast carbs raise blood sugar.';
    for (const [n, v] of Object.entries(foodC).sort((a, b) => b[1].c - a[1].c)) {
      const sw = SWAPS.find(([re]) => re.test(n));
      if (sw && v.c / v.n >= 15) { swapHTML = `<b>Swap to try:</b> you had ${esc(n)} ${v.n}× this week (${Math.round(v.c)} g carbs). Try ${esc(sw[1])}. ${esc(sw[2])}`; break; }
    }
    if ((pct(thisWk, inFib) ?? 0) - (pct(lastWk, inFib) ?? 0) >= 10) swapHTML += '<br><br><b>Nice work:</b> you hit your fiber goal on more days than last week.';
    $('#swap').innerHTML = swapHTML;

    const gl = db.glucose.slice(-6).reverse(), n = Math.min(14, db.glucose.length);
    const avg = n ? Math.round(db.glucose.slice(-n).reduce((a, x) => a + x.v, 0) / n) : null;
    $('#gluList').innerHTML = gl.length ? `<p class="sm">Average of last ${n} readings: <b>${avg} mg/dL</b></p>` +
      gl.map((x) => `<div class="row sm" style="padding:3px 0"><span class="mute">${new Date(x.t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · ${esc(x.ctx)}</span><b>${esc(x.v)}</b></div>`).join('')
      : '<p class="msg">No readings yet. Tap the glucose card on Home to add one.</p>';
  }

  /* ---------- 8. Sheets ---------- */
  let pick = curMeal(), scanStop = null, listFoods = [];
  function sheet(html) { $('#sh').innerHTML = html; $('#ov').hidden = false; $('#sh').scrollTop = 0; }
  function closeSheet() { if (scanStop) { scanStop(); scanStop = null; } $('#ov').hidden = true; $('#sh').innerHTML = ''; $('#fab').classList.remove('open'); }
  const head = (t) => `<div class="row"><h3>${t}</h3><button class="x" type="button" data-close aria-label="Close">${X_IC}</button></div>`;
  const seg = (sel) => `<div class="seg" role="group" aria-label="Meal">${MEALS.map((M) => `<button type="button" data-meal="${M}" class="${M === sel ? 'on' : ''}">${M}</button>`).join('')}</div>`;
  const ICON = {
    scan: '<svg viewBox="0 0 24 24"><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M8 8v8M12 8v8M16 8v8"/></svg>',
    photo: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>',
    drop: '<svg viewBox="0 0 24 24"><path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
    bolt: TAP_IC,
  };
  // Method switcher shown at the top of every logging sheet
  const methods = (active) => `<div class="methods">${[['scan', 'Scan'], ['photo', 'Photo'], ['search', 'Search']].map(([k, l]) => `<button type="button" data-open="${k}" class="${k === active ? 'on' : ''}">${ICON[k]}${l}</button>`).join('')}</div>`;
  const srcTag = (src) => ({ usda: '<span class="src usda">USDA</span>', off: '<span class="src off">Open Food Facts</span>', app: '<span class="src app">Built-in</span>', ai: '<span class="src ai">AI estimate</span>' }[src] || '');

  function openActions() {
    $('#fab').classList.add('open');
    const cm = curMeal();
    sheet(head('What do you want to log?') + `<div class="actions">
      <button type="button" class="pri" data-open="scan"><span class="ai-ic">${ICON.scan}</span><b>Scan barcode</b><small>Packaged foods</small></button>
      <button type="button" class="pri2" data-open="photo"><span class="ai-ic">${ICON.photo}</span><b>Snap a photo</b><small>AI finds the carbs</small></button>
      <button type="button" data-open="search"><span class="ai-ic">${ICON.search}</span><b>Search foods</b><small>USDA database</small></button>
      <button type="button" data-open="glucose"><span class="ai-ic">${ICON.drop}</span><b>Glucose reading</b><small>From your meter</small></button>
      <button type="button" class="wide" data-usual="${cm}"><span class="ai-ic">${ICON.bolt}</span><span><b>Log my usual ${cm.toLowerCase()}</b><br><small>${esc(usualFor(cm).food.name)}</small></span></button>
      <button type="button" class="wide" data-open="report"><span class="ai-ic">${ICON.doc}</span><span><b>Doctor report</b><br><small>4 weeks of carbs, fiber and glucose</small></span></button>
    </div>`);
  }

  const foodRow = (food, amt) => {
    const i = listFoods.push({ food, amt }) - 1, v = scale(food, amt);
    return `<button type="button" class="food" data-pickfood="${i}"><div><b>${esc(food.name)}</b><div class="tags">${srcTag(food.src)}${impTag(v, true)}</div>
      <small>${esc(amtLabel(food, amt))} · ${v.c} g carbs · ${v.f} g fiber · ${v.s} g sugar${db.settings.showCal ? ` · ${v.k} kcal` : ''}</small></div><span class="add" aria-hidden="true">+</span></button>`;
  };

  function openSearch(meal) {
    if (meal) pick = meal;
    listFoods = [];
    const recents = recentFoods();
    sheet(head(`Add to ${pick}`) + methods('search') + seg(pick) +
      `<form class="srow" id="sForm"><label class="vh" for="q">Search foods</label><input class="field" id="q" placeholder="e.g. brown rice, apple" autocomplete="off" enterkeyhint="search"><button class="btn primary sm" type="submit">Search</button></form>
      <div id="sRes">${recents.length ? `<p class="lbl sec2">RECENT</p>${recents.map((x) => foodRow(x.food, x.amt)).join('')}` : ''}
      <p class="lbl sec2">QUICK PICKS</p>${BUILTIN.slice(0, 12).map((f) => foodRow(f, 1)).join('')}</div>`);
    const q = $('#q');
    q.addEventListener('input', () => {
      const s = q.value.trim().toLowerCase(); if (!s) return;
      listFoods = [];
      const local = BUILTIN.filter((f) => f.name.toLowerCase().includes(s));
      $('#sRes').innerHTML = `<p class="lbl sec2">BUILT-IN</p>${local.length ? local.map((f) => foodRow(f, 1)).join('') : '<p class="msg">No built-in match.</p>'}<p class="msg">Press Search to look it up in the USDA database.</p>`;
    });
    $('#sForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const s = q.value.trim(); if (!s) return;
      listFoods = [];
      const local = BUILTIN.filter((f) => f.name.toLowerCase().includes(s.toLowerCase()));
      $('#sRes').innerHTML = (local.length ? `<p class="lbl sec2">BUILT-IN</p>${local.map((f) => foodRow(f, 1)).join('')}` : '') + '<p class="lbl sec2">USDA FOODDATA CENTRAL</p><div id="usdaRes"><div class="spin" aria-label="Searching"></div></div>';
      try {
        const foods = await searchUSDA(s);
        if (!$('#usdaRes')) return;
        $('#usdaRes').innerHTML = foods.length ? foods.map((f) => foodRow(f, f.measures[0]?.g || 100)).join('') : '<p class="msg">No USDA results. Try simpler words, or scan the barcode.</p>';
      } catch (err) {
        if ($('#usdaRes')) $('#usdaRes').innerHTML = `<p class="msg">${esc(err.message || 'Could not reach USDA. Check your internet connection.')}</p>`;
      }
    });
  }

  function openPortion(food, amt) {
    sheet(head('Add food') + `<div class="res"><b>${esc(food.name)}</b> ${srcTag(food.src)}
      ${food.src === 'off' ? '<p class="fine">Community database: double-check against the label.</p>' : ''}
      <div class="chips" id="pChips"></div>
      ${food.measures?.length ? `<div class="chips">${food.measures.map((m, i) => `<button type="button" class="chip opt" data-measure="${i}">${esc(m.label)} (${r1(m.g)} g)</button>`).join('')}</div>` : ''}
      <div class="amt"><label for="pAmt">Amount</label><input class="field" id="pAmt" type="number" inputmode="decimal" min="0" step="${food.unit === 'g' ? 5 : 0.25}" value="${r1(amt)}"><span>${esc(food.unit === 'g' ? 'grams' : food.unit)}</span></div>
      <div id="pTip"></div>${seg(pick)}<button class="btn primary cta" type="button" id="pAdd">Add</button></div>`);
    const upd = () => {
      const a = Math.max(0, Number($('#pAmt').value) || 0), v = scale(food, a), i = impact(v);
      const left = mealBudget(pick) - totals(todayLog().filter((e) => e.meal === pick)).c;
      $('#pChips').innerHTML = `<span class="chip c">${v.c} g carbs</span><span class="chip n">${netCarbs(v)} g net carbs</span><span class="chip f">${v.f} g fiber</span><span class="chip s">${v.s} g sugar</span>${db.settings.showCal ? `<span class="chip k">${v.k} kcal</span>` : ''}<span class="imp ${i.cls}" style="align-self:center">${i.txt}</span>`;
      $('#pTip').innerHTML = v.c > left
        ? `<div class="warn">This puts ${pick.toLowerCase()} ${Math.round(v.c - left)} g over its ${mealBudget(pick)} g carb budget. A smaller portion, or pairing it with protein or vegetables, can soften the spike.</div>`
        : i.cls === 'high' ? '<div class="warn">High carb impact. Pairing with protein, fat or fiber slows how fast it raises blood sugar.</div>'
        : `<div class="tip">Fits your ${pick.toLowerCase()} budget: ${Math.round(left - v.c)} g left after this.</div>`;
      $('#pAdd').textContent = `Add ${v.c} g carbs to ${pick}`;
      $('#pAdd').disabled = a <= 0;
    };
    $('#pAmt').addEventListener('input', upd);
    $$('[data-measure]').forEach((b) => b.addEventListener('click', () => { $('#pAmt').value = r1(food.measures[+b.dataset.measure].g); upd(); }));
    $('#pAdd').addEventListener('click', () => { addEntry(food, pick, Number($('#pAmt').value)); closeSheet(); });
    $('#sh').onclick = (e) => { if (e.target.closest('[data-meal]')) setTimeout(upd, 0); };
    upd();
  }

  // Barcode scanning: native BarcodeDetector, or ZXing library as fallback
  function loadScript(src) {
    return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(new Error('Could not load scanner')); document.head.append(s); });
  }
  function openScan(meal) {
    if (meal) pick = meal;
    sheet(head(`Scan for ${pick}`) + methods('scan') + `<div class="cam" id="cam"><video id="vid" playsinline muted></video><div class="frame"></div><div class="beam"></div><div class="cap" id="camCap">Starting camera…</div></div>
      <form class="srow" id="bcForm"><label class="vh" for="bcIn">Barcode number</label><input class="field" id="bcIn" inputmode="numeric" placeholder="Or type the barcode number"><button class="btn primary sm" type="submit">Look up</button></form>
      <p class="fine">No product handy? Try 5449000000996 or 3017620422003.</p><div id="bcRes"></div>`);
    $('#bcForm').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#bcIn').value.replace(/\D/g, ''); if (c) { if (scanStop) { scanStop(); scanStop = null; } handleCode(c); } });
    startCamera();
  }
  async function startCamera() {
    const cap = (t) => { if ($('#camCap')) $('#camCap').textContent = t; };
    if (!navigator.mediaDevices?.getUserMedia) { cap('Camera not available here – type the barcode number below.'); return; }
    let stopped = false, stream = null, reader = null, raf = 0;
    scanStop = () => { stopped = true; cancelAnimationFrame(raf); if (reader) try { reader.reset(); } catch (e) {} if (stream) stream.getTracks().forEach((t) => t.stop()); };
    const found = (code) => { if (stopped) return; scanStop(); scanStop = null; if (navigator.vibrate) navigator.vibrate(60); handleCode(code); };
    try {
      if ('BarcodeDetector' in window) {
        const det = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        const v = $('#vid'); v.srcObject = stream; await v.play();
        cap('Point the camera at the barcode');
        const loop = async () => {
          if (stopped) return;
          try { const codes = await det.detect(v); if (codes.length) return found(codes[0].rawValue); } catch (e) {}
          raf = requestAnimationFrame(() => setTimeout(loop, 150));
        };
        loop();
      } else {
        cap('Loading scanner…');
        if (!window.ZXing) await loadScript('https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js');
        if (stopped) return;
        const hints = new Map();
        hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
        reader = new ZXing.BrowserMultiFormatReader(hints);
        cap('Point the camera at the barcode');
        await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, 'vid', (result) => { if (result) found(result.getText()); });
      }
    } catch (err) {
      cap(err && err.name === 'NotAllowedError' ? 'Camera permission blocked – type the barcode number below.' : 'Could not start the camera – type the barcode number below.');
    }
  }
  async function handleCode(code) {
    if ($('#cam')) $('#cam').innerHTML = `<div class="scanfx"></div><span style="position:relative">Barcode ${esc(code)} found<br><small>Looking it up…</small></span>`;
    $('#bcRes').innerHTML = '';
    try {
      const food = await lookupBarcode(code);
      if (!$('#bcRes')) return;
      if (!food) {
        if ($('#cam')) $('#cam').innerHTML = `<span>Barcode ${esc(code)}</span>`;
        $('#bcRes').innerHTML = `<div class="res"><b>Product not found</b><p class="sm mute">Open Food Facts doesn’t have this barcode yet.</p><button class="btn soft wide" type="button" data-open="search">Search by name instead</button></div>`;
        return;
      }
      openPortion(food, food.defaultAmt);
    } catch (err) {
      if ($('#bcRes')) $('#bcRes').innerHTML = `<p class="warn">${esc(err.message || 'Lookup failed. Check your internet connection.')}</p>`;
    }
  }

  // Photo logging: Claude vision with the user's key; demo estimate otherwise
  let aiItems = [], aiResult = null;
  function openPhoto(meal) {
    if (meal) pick = meal;
    aiItems = [];
    const hasKey = !!(db.settings.aiKey.trim() || db.settings.gemKey.trim());
    sheet(head(`Photo for ${pick}`) + methods('photo') + `<div class="cam" id="pc"><video id="pv" playsinline muted></video><div class="cap" id="pCap">Starting camera…</div></div>
      <button class="btn primary wide shutter" type="button" id="pShot" disabled>${ICON.photo.replace('<svg', '<svg class="ic"')}Take photo</button>
      <div class="btns2"><label class="btn soft">Upload photo<input type="file" accept="image/*" capture="environment" id="pFile" hidden></label>
      <button class="btn soft" type="button" id="pDescBtn">Describe it</button></div>
      <button class="link" type="button" id="pSample" style="width:100%;margin-top:6px">Try a sample plate</button>
      ${hasKey ? '' : '<p class="fine">Add a free Gemini API key in Settings for real photo recognition. Without one you’ll get a demo estimate.</p>'}
      <div id="pDesc" hidden><label class="stack-lbl" for="pText">What did you eat?</label><textarea class="field" id="pText" placeholder="e.g. grilled chicken, about a cup of white rice, side salad"></textarea><button class="btn primary cta" type="button" id="pTextGo">Estimate carbs</button></div>
      <div id="pr"></div>`);

    // Live camera preview with a shutter button (webcam on laptops, back camera on phones)
    let stream = null;
    const stopCam = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } };
    scanStop = stopCam;
    const cap = (t) => { if ($('#pCap')) $('#pCap').textContent = t; };
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { cap('Camera not available here – use Upload photo.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!$('#pv')) { stopCam(); return; }
        const v = $('#pv'); v.srcObject = stream; await v.play();
        cap('Frame your plate, then tap Take photo');
        $('#pShot').disabled = false;
      } catch (err) {
        cap(err && err.name === 'NotAllowedError' ? 'Camera permission blocked – use Upload photo.' : 'Could not start the camera – use Upload photo.');
      }
    })();

    const analyzeShown = async (b64, url) => {
      stopCam(); scanStop = null;
      $('#pc').innerHTML = `<img src="${url}" alt="Your meal photo"><div class="scanfx"></div><div class="cap">Analyzing your plate…</div>`;
      $('#pShot').hidden = true;
      try { await analyze({ image: b64 }); } catch (err) { showAiError(err); }
      $$('#pc .cap, #pc .scanfx').forEach((x) => x.remove());
    };
    $('#pShot').addEventListener('click', () => {
      const v = $('#pv'); if (!v || !v.videoWidth) return;
      const sc = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.75);
      analyzeShown(url.split(',')[1], url);
    });
    $('#pFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { analyzeShown(await shrinkImage(f), URL.createObjectURL(f)); } catch (err) { showAiError(err); }
    });
    $('#pSample').addEventListener('click', async () => {
      stopCam(); scanStop = null; $('#pShot').hidden = true;
      $('#pc').innerHTML = `<svg viewBox="0 0 200 140" width="240" aria-label="Sample plate: chicken, rice and broccoli" role="img"><ellipse cx="100" cy="75" rx="92" ry="62" fill="#e9edf5"/><ellipse cx="100" cy="75" rx="72" ry="47" fill="#fff"/><path d="M48 70q22-28 48-6q-22 28-48 6z" fill="#d9a46a"/><path d="M58 66l26 4M60 74l24-2" stroke="#b57d45" stroke-width="2"/><circle cx="122" cy="56" r="17" fill="#f3eedd"/><circle cx="138" cy="72" r="15" fill="#efe7cf"/><circle cx="111" cy="93" r="10" fill="#3d8b4a"/><circle cx="127" cy="99" r="9" fill="#2f7a3d"/><circle cx="96" cy="99" r="9" fill="#3d8b4a"/></svg><div class="scanfx"></div><div class="cap">Analyzing sample plate…</div>`;
      try { await analyze({ demo: true }); } catch (err) { showAiError(err); }
      $$('#pc .cap, #pc .scanfx').forEach((x) => x.remove());
    });
    $('#pDescBtn').addEventListener('click', () => { $('#pDesc').hidden = false; $('#pText').focus(); });
    $('#pTextGo').addEventListener('click', async () => { const t = $('#pText').value.trim(); if (!t) return; try { await analyze({ text: t }); } catch (err) { showAiError(err); } });
  }
  function shrinkImage(file) {
    return new Promise((ok, bad) => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, 768 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', 0.75).split(',')[1]);
      };
      img.onerror = () => bad(new Error('Could not read that image.'));
      img.src = URL.createObjectURL(file);
    });
  }
  const AI_PROMPT = 'You estimate nutrition for a Type 2 diabetes food log. Identify each separate food or drink. Estimate a realistic portion and the nutrition for THAT portion. Reply with ONLY JSON, no other text: {"items":[{"name":"","portion":"e.g. 1 cup","grams":0,"carbs":0,"fiber":0,"sugar":0,"kcal":0}],"confidence":"low|medium|high","note":"one short sentence on what could make the estimate off"}';
  async function analyze({ image, text, demo }) {
    $('#pr').innerHTML = '<div class="spin" aria-label="Analyzing"></div><p class="fine center" id="aiTime">Analyzing… 0s</p>';
    const t0 = Date.now(), tick = setInterval(() => { const el = $('#aiTime'); if (el) el.textContent = `Analyzing… ${Math.round((Date.now() - t0) / 1000)}s`; else clearInterval(tick); }, 500);
    try { return await analyzeInner({ image, text, demo }); } finally { clearInterval(tick); }
  }
  async function analyzeInner({ image, text, demo }) {
    const key = db.settings.aiKey.trim(), gem = db.settings.gemKey.trim();
    let result;
    if (gem && !demo) {
      result = await askGemini(gem, image, text);
    } else if (!key || demo) {
      await sleep(1400);
      result = { items: [
        { name: 'Grilled chicken', portion: '~4 oz', grams: 113, carbs: 0, fiber: 0, sugar: 0, kcal: 185 },
        { name: 'Brown rice', portion: '~1 cup', grams: 195, carbs: 45, fiber: 3.5, sugar: 1, kcal: 215 },
        { name: 'Broccoli', portion: '~1 cup', grams: 90, carbs: 6, fiber: 2.4, sugar: 1.5, kcal: 30 },
      ], confidence: 'demo', note: demo ? 'Sample plate with demo values.' : 'Demo estimate – add a free Gemini key in Settings to analyze your real photo.' };
    } else {
      const content = image
        ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }, { type: 'text', text: AI_PROMPT }]
        : [{ type: 'text', text: AI_PROMPT + '\n\nMeal description: ' + text }];
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 1024, messages: [{ role: 'user', content }] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error?.message || 'AI request failed (' + res.status + ').');
      const m = (data.content || []).map((c) => c.text || '').join('').match(/\{[\s\S]*\}/);
      if (!m) throw new Error('The AI response could not be read. Try again.');
      result = JSON.parse(m[0]);
    }
    if (!$('#pr')) return;
    aiItems = (result.items || []).map((it) => ({ ...it, mult: 1, on: true }));
    aiResult = result; renderAi();
  }

  // Google Gemini (free tier). Tries the "latest flash" alias, then a fixed model name.
  let gemModel = null; // remembers which model worked so later photos skip the retries
  async function askGemini(key, image, text) {
    const parts = [{ text: AI_PROMPT + (text ? '\n\nMeal description: ' + text : '') }];
    if (image) parts.push({ inline_data: { mime_type: 'image/jpeg', data: image } });
    const models = gemModel ? [gemModel] : ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash'];
    let lastErr;
    for (const model of models) {
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 30000);
      let res, data;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctrl.signal,
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 700 } }),
        });
        data = await res.json().catch(() => ({}));
      } catch (err) {
        clearTimeout(timer);
        throw new Error(err.name === 'AbortError' ? 'Gemini took too long. Try again, or use Describe it.' : 'Could not reach Gemini. Check your internet connection.');
      }
      clearTimeout(timer);
      const msg = data?.error?.message || '';
      if (res.status === 404 || (res.status === 400 && /not found|not supported|unknown name/i.test(msg))) { lastErr = new Error('Gemini model not available: ' + model); continue; }
      if (res.status === 429) throw new Error('Gemini free limit reached for now. Wait a minute and try again.');
      if (!res.ok) throw new Error(msg || 'Gemini request failed (' + res.status + ').');
      gemModel = model;
      const txt = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      const m = txt.match(/\{[\s\S]*\}/);
      if (!m) throw new Error('The AI response could not be read. Try again.');
      return JSON.parse(m[0]);
    }
    throw lastErr;
  }
  function showAiError(err) { if ($('#pr')) $('#pr').innerHTML = `<p class="warn">${esc(err.message || 'Something went wrong.')}</p>`; }
  function renderAi() {
    const on = aiItems.filter((x) => x.on);
    const sum = { c: r1(on.reduce((a, x) => a + (+x.carbs || 0) * x.mult, 0)), f: r1(on.reduce((a, x) => a + (+x.fiber || 0) * x.mult, 0)) };
    const left = mealBudget(pick) - totals(todayLog().filter((e) => e.meal === pick)).c;
    $('#pr').innerHTML = `<div class="res"><b>We found ${aiItems.length} item${aiItems.length === 1 ? '' : 's'}</b>
      <div class="chips"><span class="chip c">${sum.c} g carbs</span><span class="chip n">${netCarbs(sum)} g net</span><span class="chip f">${sum.f} g fiber</span>${impTag(sum)}</div>
      ${aiItems.map((x, i) => `<div class="aiitem"><label style="display:flex;gap:10px;align-items:flex-start"><input type="checkbox" data-aion="${i}" ${x.on ? 'checked' : ''} style="width:20px;height:20px;margin-top:2px;accent-color:var(--blue)">
        <span><b>${esc(x.name)}</b><small class="mute" style="display:block">${esc(x.portion)} · ${r1(x.carbs * x.mult)} g carbs · ${r1(x.fiber * x.mult)} g fiber</small></span></label>
        <div class="mult">${[0.5, 0.75, 1, 1.5, 2].map((m) => `<button type="button" class="chip opt ${x.mult === m ? 'on' : ''}" data-aimult="${i}|${m}">${m === 1 ? 'As shown' : m + '×'}</button>`).join('')}</div></div>`).join('')}
      <div class="warn">${aiResult.confidence === 'demo' ? '' : `Confidence: ${esc(aiResult.confidence || 'unknown')}. `}${esc(aiResult.note || 'Photo estimates can be off, especially portions.')} Check portions before saving.</div>
      ${sum.c > left ? `<div class="warn">This is ${Math.round(sum.c - left)} g over your ${pick.toLowerCase()} budget.</div>` : `<div class="tip">Fits your ${pick.toLowerCase()} budget.</div>`}
      ${seg(pick)}<button class="btn primary cta" type="button" id="aiSave" ${on.length ? '' : 'disabled'}>Save meal · ${sum.c} g carbs</button></div>`;
    $$('[data-aion]').forEach((c) => c.addEventListener('change', () => { aiItems[+c.dataset.aion].on = c.checked; renderAi(); }));
    $$('[data-aimult]').forEach((b) => b.addEventListener('click', () => { const [i, m] = b.dataset.aimult.split('|'); aiItems[+i].mult = +m; renderAi(); }));
    $('#aiSave').addEventListener('click', () => {
      const chosen = aiItems.filter((x) => x.on); if (!chosen.length) return;
      chosen.forEach((x) => pushEntry({ name: x.name, src: 'ai', baseAmt: 1, unit: x.portion || 'portion', per: { c: +x.carbs || 0, f: +x.fiber || 0, s: +x.sugar || 0, k: +x.kcal || 0 }, measures: [] }, pick, x.mult));
      save(); renderAll(); closeSheet();
      toast(`Saved ${chosen.length} item${chosen.length > 1 ? 's' : ''} to ${pick} · ${sum.c} g carbs`);
    });
  }

  function openGlucose() {
    const h = new Date().getHours(), ctxs = ['Before breakfast', 'Before lunch', 'Before dinner', '2 hrs after a meal', 'Bedtime'];
    let ctx = h < 11 ? ctxs[0] : h < 15 ? ctxs[1] : h < 20 ? ctxs[2] : ctxs[4];
    sheet(head('Glucose reading') + `<form id="gForm"><div class="amt"><label for="gVal">Reading</label><input class="field" id="gVal" type="number" inputmode="numeric" min="20" max="600" required><span>mg/dL</span></div>
      <div class="chips">${ctxs.map((c) => `<button type="button" class="chip opt ${c === ctx ? 'on' : ''}" data-ctx="${c}">${c}</button>`).join('')}</div>
      <button class="btn primary cta" type="submit">Save reading</button></form><p class="fine">Enter the number from your meter. Ask your care team about your target range.</p>`);
    $$('[data-ctx]').forEach((b) => b.addEventListener('click', () => { ctx = b.dataset.ctx; $$('[data-ctx]').forEach((x) => x.classList.toggle('on', x === b)); }));
    $('#gForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = Math.round(Number($('#gVal').value)); if (!(v >= 20 && v <= 600)) return;
      db.glucose.push({ t: Date.now(), v, ctx }); save(); renderAll(); closeSheet(); toast(`Saved ${v} mg/dL`);
    });
    setTimeout(() => $('#gVal')?.focus(), 80);
  }

  /* ---------- 9. Doctor report ---------- */
  function openReport() {
    closeSheet();
    const s = dayStats(28), G = db.goals, logged = s.filter((x) => x.has);
    const avg = (fn) => logged.length ? r1(logged.reduce((a, x) => a + fn(x), 0) / logged.length) : '–';
    const gl = db.glucose.filter((g) => g.t >= s[0].d.getTime() - 12 * 3600e3);
    const foodC = {};
    logged.flatMap((x) => x.L).forEach((e) => { foodC[e.name] = (foodC[e.name] || 0) + e.c; });
    const top = Object.entries(foodC).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const byMeal = MEALS.map((M) => [M, logged.length ? Math.round(logged.reduce((a, x) => a + totals(x.L.filter((e) => e.meal === M)).c, 0) / logged.length) : 0]);
    $('#report').innerHTML = `<div class="rbar"><button type="button" class="btn primary sm" id="rPrint">Print / save as PDF</button><button type="button" class="btn soft sm" id="rCsv">Download CSV</button><button type="button" class="btn soft sm" id="rClose">Close</button></div>
      <div class="rhead"><div><div class="brand sm">Type<span class="two">2</span>Track</div><h1>Nutrition &amp; glucose summary</h1>
      <p class="note">${esc(db.session?.name || '')}${db.session?.email ? ' · ' + esc(db.session.email) : ''}</p></div>
      <p class="note">${esc(s[0].d.toLocaleDateString())} – ${esc(s[27].d.toLocaleDateString())}<br>${logged.length} of 28 days logged</p></div>
      <h2>Daily averages (logged days)</h2>
      <div class="rgrid">
        <div class="rbox">Carbs<b>${avg((x) => x.c)} g</b><span class="note">goal ≤ ${G.carb} g · met ${pct(s, (x) => x.c <= G.carb) ?? '–'}% of days</span></div>
        <div class="rbox">Fiber<b>${avg((x) => x.f)} g</b><span class="note">goal ≥ ${G.fiber} g · met ${pct(s, (x) => x.f >= G.fiber) ?? '–'}% of days</span></div>
        <div class="rbox">Sugar<b>${avg((x) => x.s)} g</b><span class="note">goal ≤ ${G.sugar} g</span></div>
        <div class="rbox">Glucose<b>${gl.length ? Math.round(gl.reduce((a, g) => a + g.v, 0) / gl.length) + ' mg/dL' : '–'}</b><span class="note">average of ${gl.length} readings</span></div>
      </div>
      <h2>Average carbs by meal</h2>
      <p>${byMeal.map(([M, c]) => `${M}: <b>${c} g</b>`).join(' · ')}</p>
      <h2>Top carb sources</h2>
      <p>${top.length ? top.map(([n, c]) => `${esc(n)} (${Math.round(c)} g)`).join(' · ') : 'No foods logged.'}</p>
      <h2>Daily log</h2>
      <div class="scroll"><table><thead><tr><th>Date</th><th>Carbs (g)</th><th>Fiber (g)</th><th>Sugar (g)</th><th>Items</th><th>Glucose (mg/dL)</th></tr></thead><tbody>
      ${s.slice().reverse().map((x) => { const g = db.glucose.filter((r) => dayKey(new Date(r.t)) === x.k).map((r) => r.v).join(', ');
        return `<tr><td>${x.d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td>${x.has ? r1(x.c) : '–'}</td><td>${x.has ? r1(x.f) : '–'}</td><td>${x.has ? r1(x.s) : '–'}</td><td>${x.L.length || '–'}</td><td>${esc(g) || '–'}</td></tr>`; }).join('')}
      </tbody></table></div>
      <p class="note" style="margin-top:20px">Food values come from USDA FoodData Central, Open Food Facts, built-in averages and AI photo estimates, and are approximate. This summary supports a conversation with your care team; it is not medical advice.</p>`;
    $('#report').hidden = false; $('#report').scrollTop = 0;
    $('#rPrint').addEventListener('click', () => window.print());
    $('#rClose').addEventListener('click', () => { $('#report').hidden = true; });
    $('#rCsv').addEventListener('click', downloadCSV);
  }
  function downloadCSV() {
    const rows = [['date', 'meal', 'food', 'amount', 'carbs_g', 'net_carbs_g', 'fiber_g', 'sugar_g', 'kcal', 'source']];
    Object.keys(db.logs).sort().forEach((k) => db.logs[k].forEach((e) => rows.push([k, e.meal, e.name, e.amtText, e.c, netCarbs(e), e.f, e.s, e.k || 0, e.src])));
    rows.push([]); rows.push(['glucose_time', 'mg_dL', 'context']);
    db.glucose.forEach((g) => rows.push([new Date(g.t).toLocaleString(), g.v, g.ctx]));
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `type2track-${dayKey()}.csv`;
    document.body.append(a); a.click(); a.remove();
  }

  /* ---------- 10. Chat, settings, reminders, sample data ---------- */
  function seedPosts() {
    const h = 3600e3, now = Date.now();
    return [
      { id: uid(), i: 'RM', c: '#7c4dff', n: 'Rosa, 64', t: 'Swapped white rice for cauliflower rice 3 nights this week. Didn’t miss it!', cheers: 12, mine: false, at: now - 5 * h },
      { id: uid(), i: 'DJ', c: '#18b47b', n: 'Dev', t: 'Easy low-carb lunch I can prep on Sunday? Getting tired of salads.', cheers: 8, mine: false, at: now - 20 * h },
      { id: uid(), i: 'KT', c: '#f28a1e', n: 'Keisha, 41', t: 'One-tap logging my usual breakfast is what finally made me stick with tracking.', cheers: 5, mine: false, at: now - 30 * h },
    ];
  }
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  function renderChat() {
    $('#posts').innerHTML = '<p class="lbl">CARB CIRCLE</p>' + db.posts.map((p) => `<div class="post"><div class="av" style="background:${esc(p.c)}">${esc(p.i)}</div>
      <div><b>${esc(p.n)}</b> ${esc(p.t)}<small><span>${ago(p.at)}</span><button type="button" data-cheer="${esc(p.id)}"><span class="heart ${p.cheered ? 'on' : ''}">${HEART_IC}</span>${p.cheers} cheers</button>${p.mine ? `<button type="button" data-delpost="${esc(p.id)}">Delete</button>` : ''}</small></div></div>`).join('');
  }
  function renderSettings() {
    ['carb', 'fiber', 'sugar'].forEach((k) => { $('#g-' + k).textContent = db.goals[k] + ' g'; });
    $('#remTg').setAttribute('aria-pressed', db.settings.reminders);
    $('#calTg').setAttribute('aria-pressed', db.settings.showCal);
    $$('[data-theme-set]').forEach((b) => b.classList.toggle('on', b.dataset.themeSet === db.settings.theme));
    $$('[data-rem]').forEach((i) => { i.value = db.settings.times[i.dataset.rem]; });
    $('#acctName').textContent = db.session?.name || '';
    $('#acctEmail').textContent = db.session?.email || '';
    $('#avatar2').textContent = (db.session?.name || 'U').charAt(0).toUpperCase();
    if (document.activeElement !== $('#usdaKey')) $('#usdaKey').value = db.settings.usdaKey;
    if (document.activeElement !== $('#aiKey')) $('#aiKey').value = db.settings.aiKey;
    if (document.activeElement !== $('#gemKey')) $('#gemKey').value = db.settings.gemKey;
  }
  function checkReminders() {
    if (!db.settings.reminders || !db.session) return;
    const now = new Date(), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`, k = dayKey();
    for (const M of ['Breakfast', 'Lunch', 'Dinner']) {
      const tag = k + '|' + M;
      if (db.settings.times[M] === hm && !db.fired[tag] && !todayLog().some((e) => e.meal === M)) {
        db.fired[tag] = true; save();
        const msg = `Time to log ${M.toLowerCase()}? One tap logs your usual.`;
        if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('Type2Track', { body: msg }); } catch (e) {} }
        toast(msg);
      }
    }
  }
  function loadSample() {
    // 27 past days; fiber improves over the month so the digest has a story
    const plan = {
      early: { Breakfast: [['Orange juice', 1], ['Flavored yogurt', 1]], Lunch: [['Turkey sandwich on wheat', 1], ['Tortilla chips', 1]], Dinner: [['White rice, cooked', 1.5], ['Grilled chicken breast', 1]], Snacks: [['Soda', 1]] },
      late: { Breakfast: [['Oatmeal + berries', 1]], Lunch: [['Black bean soup', 1], ['Mixed green salad', 1]], Dinner: [['Brown rice, cooked', 1], ['Salmon, baked', 1], ['Broccoli, steamed', 1]], Snacks: [['Almonds', 1]] },
    };
    let added = 0;
    for (let i = 27; i >= 1; i--) {
      const k = dayKey(daysAgo(i));
      if (db.logs[k]?.length || i % 9 === 4) continue;
      const p = i <= 9 ? plan.late : i <= 18 ? (i % 2 ? plan.late : plan.early) : (i % 4 === 0 ? plan.late : plan.early);
      MEALS.forEach((M, mi) => p[M].forEach(([n, a]) => {
        if (M === 'Snacks' && i % 3 === 0) return;
        const d = daysAgo(i); d.setHours([8, 12, 18, 15][mi], 30);
        pushEntry(byName(n), M, a, k, d.getTime());
      }));
      if (i % 2 === 0) { const d = daysAgo(i); d.setHours(7, 45); db.glucose.push({ t: d.getTime(), v: Math.round((p === plan.late ? 116 : 138) + ((i * 7) % 15) - 7), ctx: 'Before breakfast' }); }
      added++;
    }
    db.glucose.sort((a, b) => a.t - b.t);
    save(); renderAll(); toast(`Added sample history for ${added} days`);
  }

  function renderAll() { if (!db.session) return; renderHome(); renderTrends(); renderChat(); renderSettings(); }
  function tab(t, quiet) {
    $$('.screen').forEach((s) => { s.hidden = s.id !== t; });
    $$('nav button[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    const sc = $('#' + t); sc.scrollTop = 0;
    // replay entrance animations
    sc.querySelectorAll('.anim').forEach((el) => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
    if (!quiet) { if (t === 'trends') renderTrends(); if (t === 'home') renderHome(); }
  }

  /* ---------- 11. Event wiring ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-open]');
    if (!b) return;
    const d = b.dataset;
    if (d.go) return show(d.go);
    if (d.themeSet) { db.settings.theme = d.themeSet; save(); applyTheme(); return renderSettings(); }
    if (d.scroll) { const u = $('#usuals'); return u.scrollBy({ left: Number(d.scroll) * 210, behavior: 'smooth' }); }
    if ('demoLogin' in d) return signIn('');
    if (d.tab) return tab(d.tab);
    if (d.open) {
      if (scanStop) { scanStop(); scanStop = null; }
      if (d.for) pick = d.for; else if ($('#ov').hidden) pick = curMeal();
      return ({ search: () => openSearch(), scan: () => openScan(), photo: () => openPhoto(), glucose: openGlucose, report: openReport })[d.open]();
    }
    if (d.usual) { const u = usualFor(d.usual); closeSheet(); return addEntry(u.food, d.usual, u.amt); }
    if (d.add) return openSearch(d.add);
    if (d.del) return removeEntry(d.del);
    if ('close' in d) return closeSheet();
    if (d.meal) {
      pick = d.meal;
      $$('.seg button').forEach((x) => x.classList.toggle('on', x.dataset.meal === pick));
      const h3 = $('#sh h3'); if (h3) h3.textContent = h3.textContent.replace(/(Breakfast|Lunch|Dinner|Snacks)$/, pick);
      if ($('#aiSave')) renderAi();
      return;
    }
    if (d.pickfood) { const x = listFoods[+d.pickfood]; return openPortion(x.food, x.amt); }
    if (d.g) { db.goals[d.g] = Math.max(1, db.goals[d.g] + Number(d.d)); save(); return renderAll(); }
    if (d.cheer) { const p = db.posts.find((x) => x.id === d.cheer); if (p) { p.cheered = !p.cheered; p.cheers += p.cheered ? 1 : -1; save(); renderChat(); } return; }
    if (d.delpost) { db.posts = db.posts.filter((x) => x.id !== d.delpost); save(); return renderChat(); }
  });
  $('#ov').addEventListener('click', (e) => { if (e.target.id === 'ov') closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#report').hidden) $('#report').hidden = true; else closeSheet(); } });

  $('#fab').addEventListener('click', () => { if ($('#ov').hidden) { pick = curMeal(); openActions(); } else closeSheet(); });
  $('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Signing in…';
    signIn($('#lEmail').value).finally(() => { btn.disabled = false; btn.textContent = 'Sign in'; });
  });
  $('#logoutBtn').addEventListener('click', () => { db.session = null; save(); $('#lEmail').value = ''; $('#lPass').value = ''; show('splash'); });
  $('#gluCard').addEventListener('click', openGlucose);
  $('#shareSwap').addEventListener('click', () => {
    const txt = $('#swap').textContent.replace(/^Swap to try:\s*/, '').trim();
    db.posts.unshift({ id: uid(), i: (db.session?.name || 'Me').slice(0, 2).toUpperCase(), c: '#3563ff', n: 'You', t: 'Working on a swap: ' + txt.slice(0, 200), cheers: 0, mine: true, at: Date.now() });
    save(); renderChat(); tab('chat'); toast('Shared to Carb Circle');
  });
  $('#postForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#postIn').value.trim(); if (!v) return;
    db.posts.unshift({ id: uid(), i: (db.session?.name || 'Me').slice(0, 2).toUpperCase(), c: '#3563ff', n: 'You', t: v, cheers: 0, mine: true, at: Date.now() });
    $('#postIn').value = ''; save(); renderChat();
  });
  $('#remTg').addEventListener('click', async () => {
    db.settings.reminders = !db.settings.reminders; save(); renderSettings();
    if (db.settings.reminders && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (e) {} }
  });
  $('#calTg').addEventListener('click', () => { db.settings.showCal = !db.settings.showCal; save(); renderAll(); });
  $$('[data-rem]').forEach((i) => i.addEventListener('change', () => { db.settings.times[i.dataset.rem] = i.value; save(); }));
  $('#usdaKey').addEventListener('change', (e) => { db.settings.usdaKey = e.target.value.trim(); save(); toast('USDA key saved'); });
  $('#aiKey').addEventListener('change', (e) => { db.settings.aiKey = e.target.value.trim(); save(); toast(db.settings.aiKey ? 'API key saved on this device' : 'API key removed'); });
  $('#gemKey').addEventListener('change', (e) => { db.settings.gemKey = e.target.value.trim(); save(); toast(db.settings.gemKey ? 'Gemini key saved on this device' : 'Gemini key removed'); });
  $('#sampleBtn').addEventListener('click', loadSample);
  $('#clearBtn').addEventListener('click', () => {
    const b = $('#clearBtn');
    if (b.dataset.confirm) {
      const keep = db.session; localStorage.removeItem(STORE); load(); db.session = keep; save(); renderAll();
      b.textContent = 'Clear all data'; delete b.dataset.confirm; toast('All data cleared'); return;
    }
    b.dataset.confirm = '1'; b.textContent = 'Tap again to erase everything';
    setTimeout(() => { if (b.dataset.confirm) { delete b.dataset.confirm; b.textContent = 'Clear all data'; } }, 4000);
  });


  /* ---------- Theme ---------- */
  const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    const t = db.settings.theme === 'system' ? (darkMQ && darkMQ.matches ? 'dark' : 'light') : db.settings.theme;
    document.documentElement.dataset.theme = t;
  }
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', () => { if (db.settings.theme === 'system') applyTheme(); });
  $('#themeBtn').addEventListener('click', () => {
    const now = document.documentElement.dataset.theme;
    db.settings.theme = now === 'dark' ? 'light' : 'dark'; save(); applyTheme(); renderSettings();
    toast(db.settings.theme === 'dark' ? 'Dark mode on' : 'Light mode on');
  });

  /* ---------- Desktop scrolling: click-and-drag like a phone, wheel for carousels ---------- */
  function dragScroll(el, axis) {
    let down = false, moved = false, sx = 0, sy = 0, sl = 0, st = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('input, textarea, select, label, .seg')) return;
      down = true; moved = false; sx = e.clientX; sy = e.clientY; sl = el.scrollLeft; st = el.scrollTop;
    });
    window.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { moved = true; el.classList.add('dragging'); el.style.scrollSnapType = 'none'; }
      if (axis === 'x') el.scrollLeft = sl - dx; else el.scrollTop = st - dy;
    });
    window.addEventListener('pointerup', () => {
      if (!down) return; down = false;
      el.classList.remove('dragging'); el.style.scrollSnapType = '';
      if (moved) { // swallow the click that follows a drag
        const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
      }
    });
  }
  $$('.screen').forEach((s) => dragScroll(s, 'y'));
  dragScroll($('#usuals'), 'x');
  dragScroll($('#sh'), 'y');
  $('#usuals').addEventListener('wheel', (e) => {
    const u = e.currentTarget;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && u.scrollWidth > u.clientWidth) {
      const atStart = u.scrollLeft <= 0 && e.deltaY < 0, atEnd = u.scrollLeft + u.clientWidth >= u.scrollWidth - 1 && e.deltaY > 0;
      if (!atStart && !atEnd) { e.preventDefault(); u.scrollLeft += e.deltaY; }
    }
  }, { passive: false });

  function tick() {
    $('#clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '');
    checkReminders();
  }

  load(); save(); applyTheme();
  // Always open on the splash screen (for presenting). Your logged meals stay saved.
  db.session = null; save();
  show('splash');
  tick();
  setInterval(tick, 20000);
  setInterval(() => { if (db.session && !$('#app').hidden) renderHome(); }, 5 * 60000);
})();