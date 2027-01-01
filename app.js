(function () {
  const C = window.DESI;
  const TZ = 'Europe/London';
  const IV = C.imageVersion ? '?v=' + C.imageVersion : '';
  const $ = (id) => document.getElementById(id);
  const money = (n) => '£' + n.toFixed(2);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DOWFULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const launchAt = () => (C.launch && C.launch.on && C.launch.at ? Date.parse(C.launch.at) || 0 : 0);
  const prelaunch = () => launchAt() > Date.now();
  const launchMsg = () => 'Coming soon. Ordering opens ' + ((C.launch && C.launch.label) || 'soon') + '.';
  // Pre-orders: while the launch date is still ahead, ordering can be open for the launch weekend (launch.preorder: true).
  // Slots then start at the launch time, and the page still shows the countdown.
  const preorderOn = () => prelaunch() && !!(C.launch && C.launch.preorder);
  const addLabel = () => (preorderOn() ? 'Pre-order' : 'Add');
  const isClosed = () => (prelaunch() && !preorderOn()) || !!(C.closed && C.closed.on);
  const closedMsg = () => (prelaunch() && !preorderOn() ? launchMsg() : (C.closed && C.closed.message) || 'We are closed right now.');

  /* ---------- UK time ---------- */
  function londonNow(at) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at || new Date());
    const g = (t) => +parts.find((p) => p.type === t).value;
    return { y: g('year'), m: g('month'), d: g('day'), mins: g('hour') * 60 + g('minute') };
  }
  const toMins = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
  const fmtTime = (mins) => { const h = Math.floor(mins / 60), m = mins % 60; const ap = h >= 12 ? 'pm' : 'am'; return ((h + 11) % 12 + 1) + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + ap; };
  // Dates the kitchen is shut (config.js: closedDates, "YYYY-MM-DD"). Those days are not offered for ordering and
  // today shows "closed today". They expire by themselves: a past date has no effect.
  const dateKey = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const isClosedDate = (y, m, d) => (C.closedDates || []).includes(dateKey(y, m, d));
  // Opening hours for one date: the normal weekly hours, or a one-off extra day from config.js (extraOpenDates).
  // Closed dates are handled separately (isClosedDate).
  const hoursOn = (y, m, d, dow) => (C.extraOpenDates && C.extraOpenDates[dateKey(y, m, d)]) || C.hours[dow];
  // A short notice for a holiday period (config.js: holidayNotice), shown until its last date has passed.
  const holidayText = () => { const n = londonNow(), hn = C.holidayNotice; return hn && hn.text && dateKey(n.y, n.m, n.d) <= hn.until ? hn.text : ''; };
  const closedToday = () => { const n = londonNow(); return isClosedDate(n.y, n.m, n.d); };
  // Special pricing window (config.js: specialPricing). Applied once at load by changing the prices in C, so the menu, basket and
  // order message all agree. The order database applies the same window and prices itself, and both end on `until` without anyone
  // switching anything back. While it applies only the listed days can be ordered and the listed sides are removed.
  const spActive = () => { const sp = C.specialPricing; if (!sp) return false; const t = Date.now(); return t >= Date.parse(sp.from) && t <= Date.parse(sp.until); };
  // One-day menu changes (config.js: dayOverrides, matched on the UK date). Applied at load, so they end at midnight by themselves.
  // The order database holds the same rules in site_settings special_pricing (no_delivery, no_meals, hide, hide_patties).
  const dayOvr = (() => { const n = londonNow(), k = dateKey(n.y, n.m, n.d); return (C.dayOverrides || []).find((o) => o.date === k) || null; })();
  if (dayOvr) {
    if (dayOvr.hideBurgers) C.burgers = C.burgers.filter((b) => !dayOvr.hideBurgers.includes(b.id));
    if (dayOvr.hideSides) C.sides = C.sides.filter((x) => !dayOvr.hideSides.includes(x.id));
    if (dayOvr.hidePatties) C.patties = C.patties.filter((p) => !dayOvr.hidePatties.includes(p.id));
  }
  if (spActive()) {
    const sp = C.specialPricing, m = sp.multiplier || 1, r2 = (n) => Math.round(n * m * 100) / 100;
    Object.keys(C.tiers).forEach((k) => { C.tiers[k].burger = r2(C.tiers[k].burger); C.tiers[k].meal = r2(C.tiers[k].meal); });
    C.sides = C.sides.filter((x) => !(sp.hide || []).includes(x.id));
    C.sides.forEach((x) => { x.price = r2(x.price); });
  }
  // Holiday hours: a prominent card in the hero, a clearer hero hours line, and the four day cards in the This weekend block.
  function showPriceNote() {
    const n = $('price-note'); if (!n) return;
    const txt = [spActive() && C.specialPricing.note, dayOvr && dayOvr.note].filter(Boolean).join(' '); n.hidden = !txt; n.textContent = txt;
  }
  function renderHoliday() {
    const hn = C.holidayNotice, active = !!holidayText() && hn && hn.days && hn.days.length;
    const box = $('xmas'), hh = $('hero-hours'), days = document.querySelector('#hours .days'), head = document.querySelector('#hours .block-head h2');
    if (!active) { if (box) box.hidden = true; return; }
    const chip = (d) => '<div class="xd ' + (d.open ? 'is-open' : 'is-closed') + '"><b>' + esc(d.label) + '</b><span>' + (d.open ? 'Open ' + fmtTime(toMins(d.open[0])) + ' to ' + fmtTime(toMins(d.open[1])) : 'Closed') + '</span></div>';
    if (box) {
      box.innerHTML = '<p class="xt">' + esc(hn.title || 'Holiday hours') + '</p><div class="xg">' + hn.days.map(chip).join('') + '</div>' +
        '<a class="pill solid" href="#menu">Pre-order for ' + esc(hn.days.filter((d) => d.open).map((d) => d.label.split(' ')[0]).join(' or ')) + '</a>';
      box.hidden = false;
    }
    const open = hn.days.filter((d) => d.open);
    if (hh && open.length) hh.textContent = open.map((d) => d.label.replace(/ \w+$/, '')).join(' & ') + ', ' + fmtTime(toMins(open[0].open[0])) + ' to ' + fmtTime(toMins(open[0].open[1])) + ' · Leicester';
    if (head) head.textContent = hn.title || 'This weekend';
    if (days) days.innerHTML = hn.days.map((d) => '<div class="day ' + (d.open ? 'is-open' : 'is-closed') + '"><b>' + esc(d.label.split(' ')[0]) + ' ' + esc(d.label.split(' ')[1]) + '</b><span>' + (d.open ? fmtTime(toMins(d.open[0])) + ' to ' + fmtTime(toMins(d.open[1])) : 'Closed') + '</span><small>' + (d.open ? 'Last orders ' + fmtTime(toMins(C.lastOrderTime)) : 'Back soon') + '</small></div>').join('');
  }
  function showClosedToday() {
    const hn = $('hours-note'), ht = holidayText();
    if (hn) { hn.textContent = ht; hn.hidden = !ht; }
    if (isClosed()) return;
    const a = $('announce'); if (!a) return;
    if (closedToday()) { a.textContent = C.closedDateMessage || 'The kitchen is closed today. You can still pre-order for another day.'; a.hidden = false; }
    else if (ht) { a.textContent = ht; a.hidden = false; }
  }
  const clock = (mins) => String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');

  function openDays(count) {
    // Before launch (pre-orders) the first day offered is the launch day, from the launch time.
    const pre = preorderOn();
    const now = pre ? londonNow(new Date(launchAt())) : londonNow();
    const out = [];
    for (let off = 0; off < 14 && out.length < count; off++) {
      const dt = new Date(Date.UTC(now.y, now.m - 1, now.d + off));
      const dow = dt.getUTCDay();
      const h = hoursOn(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), dow);
      if (!h) continue;
      if (isClosedDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())) continue;
      if (spActive() && C.specialPricing.days && !C.specialPricing.days.includes(dateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()))) continue;
      if (!pre && off === 0 && now.mins + C.minLeadMinutes > toMins(C.lastOrderTime)) continue;
      out.push({ off, dow, date: dt, open: toMins(h[0]), close: toMins(h[1]), today: !pre && off === 0, launchDay: pre && off === 0, launchMins: now.mins });
    }
    return out;
  }
  const dayLabel = (d) => (d.today ? 'Today' : DOW[d.dow]) + ' ' + d.date.getUTCDate() + ' ' + MON[d.date.getUTCMonth()];
  function slotsFor(d) {
    const now = londonNow();
    const last = toMins(C.lastOrderTime);
    const res = [];
    for (let t = d.open; t <= last; t += C.slotMinutes) {
      if (d.today && t < now.mins + C.minLeadMinutes) continue;
      if (d.launchDay && t < d.launchMins) continue;
      res.push(t);
    }
    return res;
  }

  function renderStatus() {
    const el = $('status');
    if (prelaunch() && !preorderOn()) { el.className = 'status closed'; el.textContent = 'Coming soon'; return; }
    if (isClosed()) { el.className = 'status closed'; el.textContent = closedMsg(); return; }
    const now = londonNow();
    if (isClosedDate(now.y, now.m, now.d)) {
      el.className = 'status closed';
      for (let off = 1; off < 15; off++) {
        const dt = new Date(Date.UTC(now.y, now.m - 1, now.d + off)), d = dt.getUTCDay();
        const hh = hoursOn(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), d);
        if (hh && !isClosedDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())) { el.textContent = 'Closed today · opens ' + DOWFULL[d] + ' at ' + fmtTime(toMins(hh[0])) + ' · pre-order now'; return; }
      }
      el.textContent = 'Closed today'; return;
    }
    const dow = new Date(Date.UTC(now.y, now.m - 1, now.d)).getUTCDay();
    const h = hoursOn(now.y, now.m, now.d, dow);
    el.className = 'status';
    if (h && now.mins >= toMins(h[0]) && now.mins < toMins(h[1])) {
      el.classList.add('open');
      el.textContent = 'Open now · last orders ' + fmtTime(toMins(C.lastOrderTime));
      return;
    }
    el.classList.add('closed');
    if (h && now.mins < toMins(h[0])) { el.textContent = 'Opens today at ' + fmtTime(toMins(h[0])) + ' · pre-order now'; return; }
    for (let off = 1; off < 15; off++) {
      const dt = new Date(Date.UTC(now.y, now.m - 1, now.d + off)), d = dt.getUTCDay();
      const hh = hoursOn(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), d);
      if (hh && !isClosedDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())) { el.textContent = 'Opens ' + DOWFULL[d] + ' at ' + fmtTime(toMins(hh[0])) + ' · pre-order now'; return; }
    }
  }

  /* ---------- cart ---------- */
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem('desismash-cart') || '[]'); } catch (e) { cart = []; }
  // A basket saved under different prices is emptied once, so no line keeps an old price.
  try { const mode = (spActive() ? 'x' + (C.specialPricing.multiplier || 1) : 'x1') + (dayOvr ? '|' + dayOvr.date : ''); if ((localStorage.getItem('desismash-pricing') || 'x1') !== mode) { cart = []; localStorage.setItem('desismash-pricing', mode); localStorage.setItem('desismash-cart', '[]'); } } catch (e) { /* storage unavailable */ }
  const save = () => { try { localStorage.setItem('desismash-cart', JSON.stringify(cart)); } catch (e) { /* storage unavailable */ } };
  const subtotal = () => cart.reduce((s, l) => s + l.unit * l.qty, 0);
  const count = () => cart.reduce((s, l) => s + l.qty, 0);
  // Big orders need a chat first (stops joke orders and protects slots). Limits live in config.js: maxItems, maxTotal.
  const limitMsg = () => {
    const mi = +C.maxItems || 0, mt = +C.maxTotal || 0;
    if ((mi && count() > mi) || (mt && subtotal() > mt)) return 'Orders over ' + (mi ? mi + ' items' : '') + (mi && mt ? ' or ' : '') + (mt ? '£' + mt : '') + ' need a quick chat first. Message us on WhatsApp (' + (C.phoneDisplay || '') + ') and we will sort it.';
    return '';
  };
  const mode = () => document.querySelector('input[name=mode]:checked').value;
  const D = { kitchen: null, info: null };
  const normPc = (s) => s.toUpperCase().replace(/\s+/g, '');
  const prettyPc = (n) => n.slice(0, -3) + ' ' + n.slice(-3);
  const delivery = () => (mode() === 'Delivery' && D.info && D.info.ok && D.info.pc === normPc($('f-post').value) ? D.info.fee : 0);

  function addLine(line) {
    const ex = cart.find((l) => l.key === line.key);
    if (ex) ex.qty += line.qty; else cart.push(line);
    save(); renderCart(); toast('Added: ' + line.name);
  }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  const THUMB_SVG = {
    fries: '<path d="M8 12l2-6M14 12l1-8M20 12l3-7M26 12l1-5"/><path d="M6 14h24l-3 18H9z"/>',
    can: '<rect x="10" y="6" width="16" height="26" rx="3"/><path d="M10 12h16M10 26h16"/>',
    dip: '<path d="M8 16h20l-2 14H10z"/><path d="M7 16h22"/><path d="M12 10c2-3 10-3 12 0"/>',
    jar: '<rect x="9" y="12" width="18" height="20" rx="3"/><rect x="11" y="6" width="14" height="6" rx="1.5"/><path d="M13 20h10M13 25h10"/>',
    bag: '<path d="M7 12h22l-2 20H9z"/><path d="M13 12a5 5 0 0 1 10 0"/>'
  };
  function lineThumb(l) {
    const k = String(l.key || '').split('|');
    if (k[0] === 'b' && k[1]) return { src: 'images/' + k[1] + '.jpg' + IV };
    if (k[0] === 's' && k[1]) return { src: 'images/side-' + k[1] + '.jpg' + IV };
    let kind = 'bag';
    if (k[0] === 's') kind = k[1] === 'can' ? 'can' : k[1] === 'dip' ? 'dip' : 'fries';
    if (k[0] === 'p') kind = k[1] === 'spice' ? 'jar' : 'bag';
    return { svg: '<svg viewBox="0 0 36 38" width="34" height="36" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + THUMB_SVG[kind] + '</svg>' };
  }
  function renderCart() {
    const n = count();
    $('cart-count').textContent = n;
    $('cartbar-count').textContent = n + (n === 1 ? ' item' : ' items');
    $('cartbar-total').textContent = money(subtotal());
    $('cartbar').hidden = n === 0;
    { const lm = limitMsg(), fe = $('f-error'); if (lm) { fe.textContent = lm; fe.hidden = false; } else if (/^Orders over/.test(fe.textContent)) fe.hidden = true; }
    const confirming = !$('confirm').hidden;
    $('cart-empty').hidden = n > 0 || confirming;
    $('checkout').hidden = n === 0 || confirming;
    const ul = $('cart-lines');
    ul.innerHTML = '';
    cart.forEach((l, i) => {
      const li = document.createElement('li');
      const thumb = lineThumb(l);
      li.className = 'has-img';
      li.innerHTML = '<span class="lt">' + (thumb.src ? '<img alt="" decoding="async" src="' + esc(thumb.src) + '">' : thumb.svg) + '</span><span class="n"></span><span class="lp"></span><span class="d"></span>' +
        '<div class="ctl"><div class="qty"><button type="button" data-a="m" aria-label="Fewer">−</button><output></output><button type="button" data-a="p" aria-label="More">+</button></div><button class="link" type="button" data-a="r">Remove</button></div>';
      li.querySelector('.n').textContent = l.name;
      li.querySelector('.d').textContent = l.detail || '';
      li.querySelector('.lp').textContent = money(l.unit * l.qty);
      li.querySelector('output').textContent = l.qty;
      li.addEventListener('click', (e) => {
        const a = e.target.dataset && e.target.dataset.a;
        if (!a) return;
        if (a === 'p') l.qty++;
        if (a === 'm') l.qty--;
        if (a === 'r') l.qty = 0;
        if (l.qty <= 0) cart.splice(i, 1);
        save(); renderCart();
      });
      ul.appendChild(li);
    });
    const sub = subtotal(), del = delivery();
    $('t-sub').textContent = money(sub);
    const isDel = mode() === 'Delivery';
    const checked = isDel && D.info && D.info.ok && D.info.pc === normPc($('f-post').value);
    $('t-del-row').hidden = !isDel;
    $('t-del').textContent = checked ? (del === 0 ? 'Free' : money(del)) : 'Enter postcode';
    $('t-total').textContent = money(sub + del);
  }

  /* ---------- item dialog ---------- */
  const dlg = $('item-dialog');
  let cur = null, qty = 1;

  function radios(name, items, checkedIdx) {
    return items.map((it, i) =>
      '<label><input type="radio" name="' + name + '" value="' + i + '"' + (i === checkedIdx ? ' checked' : '') + '>' +
      '<span class="t"><b>' + esc(it.label) + '</b>' + (it.note ? '<small>' + esc(it.note) + '</small>' : '') + '</span>' +
      (it.price != null ? '<span class="p">' + esc(it.price) + '</span>' : '') + '</label>').join('');
  }
  const selectHtml = (id, label, arr) =>
    '<fieldset class="opt"><legend>' + label + '</legend><select id="' + id + '">' + arr.map((s) => '<option>' + esc(s) + '</option>').join('') + '</select></fieldset>';
  const val = (name) => document.querySelector('input[name=' + name + ']:checked');

  function unitPrice() {
    if (!cur) return 0;
    if (cur.type === 'burger') {
      const t = C.tiers[cur.b.tier];
      return val('meal') && val('meal').value === '1' ? t.meal : t.burger;
    }
    return cur.s.price;
  }
  function refreshPrice() {
    if (cur && cur.type === 'burger') $('meal-extra') && ($('meal-extra').hidden = !(val('meal') && val('meal').value === '1'));
    $('item-price').textContent = money(unitPrice() * qty);
    $('q-val').textContent = qty;
  }

  function setItemImg(src, alt) {
    const im = $('item-img');
    im.hidden = !src;
    if (src) { im.src = src; im.alt = alt; }
  }
  function openBurger(id) {
    if (isClosed()) { toast(closedMsg()); return; }
    const b = C.burgers.find((x) => x.id === id);
    if (!b || isOff(id)) return;
    cur = { type: 'burger', b }; qty = 1;
    const t = C.tiers[b.tier];
    $('item-title').textContent = b.name;
    $('item-desc').textContent = b.desc;
    setItemImg('images/' + b.id + '.jpg' + IV, b.name);
    let html = '';
    if (!b.veg) html += '<fieldset class="opt"><legend>Patty</legend><p class="fine patty-hint">The photo shows a beef patty. Choose beef or chicken below.</p>' + radios('patty', C.patties.map((p) => ({ label: p.label, note: p.note })), 1) + '</fieldset>';
    else html += '<p class="note-box patty-note">This burger has tawa-seared paneer instead of a meat patty. The photo is the paneer burger.</p>';
    html += '<fieldset class="opt"' + (dayOvr && dayOvr.noMeals ? ' hidden' : '') + '><legend>Make it a meal?</legend>' + radios('meal', [
      { label: 'Burger only', price: money(t.burger) },
      { label: 'Meal deal', note: 'Burger, seasoned fries and a can', price: money(t.meal) }
    ], dayOvr && dayOvr.noMeals ? 0 : 1) + '</fieldset>';
    html += '<div id="meal-extra">' + selectHtml('o-fries', 'Fries seasoning', C.fries) + selectHtml('o-can', 'Can', C.cans) + '</div>';
    const hasS = b.sauces && b.sauces.length, hasR = b.remove && b.remove.length;
    if (hasS || hasR || (C.customise && C.customise.noteMax)) {
      html += '<details class="custom" id="custom-box"><summary><span class="cbtn">Customise</span><span class="ccount" id="custom-count"></span></summary><div class="custom-body">';
      if (hasS) {
        html += '<fieldset class="opt"><legend>Sauces</legend><div class="rm-grid">' +
          '<label class="rm all"><input type="checkbox" id="o-nosauce"><span>No sauce at all</span></label>' +
          b.sauces.map((r, i) => '<label class="rm"><input type="checkbox" name="rs" value="' + i + '"><span>No ' + esc(r) + '</span></label>').join('') + '</div></fieldset>';
      }
      if (hasR) {
        html += '<fieldset class="opt"><legend>Toppings and cheese</legend><div class="rm-grid">' +
          b.remove.map((r, i) => '<label class="rm"><input type="checkbox" name="rm" value="' + i + '"><span>No ' + esc(r.toLowerCase()) + '</span></label>').join('') + '</div></fieldset>';
      }
      if (C.customise && C.customise.noteMax) html += '<label class="note-l">Anything else? <input id="o-note" maxlength="' + C.customise.noteMax + '" placeholder="e.g. well done, cut in half"></label>';
      html += '<p class="fine">Leaving something off does not make a burger allergen-free. Everything is cooked on shared equipment. Tell us about allergies in the note.</p>';
      html += '</div></details>';
    }
    $('item-options').innerHTML = html;
    $('item-options').onchange = (ev) => {
      if (ev.target && ev.target.id === 'o-nosauce') document.querySelectorAll('input[name=rs]').forEach((x) => { x.checked = ev.target.checked; });
      else if (ev.target && ev.target.name === 'rs' && !ev.target.checked && $('o-nosauce')) $('o-nosauce').checked = false;
      refreshPrice(); updateCustomCount();
    };
    $('item-options').oninput = updateCustomCount;
    refreshPrice();
    dlg.showModal();
  }
  function customMods() {
    const b = cur && cur.b;
    const out = [];
    if (!b) return out;
    const all = $('o-nosauce') && $('o-nosauce').checked;
    if (all) out.push('No sauce');
    else document.querySelectorAll('input[name=rs]:checked').forEach((x) => out.push('No ' + b.sauces[+x.value]));
    document.querySelectorAll('input[name=rm]:checked').forEach((x) => out.push('No ' + String(b.remove[+x.value]).toLowerCase()));
    const n = $('o-note') && $('o-note').value.trim();
    if (n) out.push('Note: ' + n);
    return out;
  }
  function updateCustomCount() {
    const el = $('custom-count');
    if (!el) return;
    const n = customMods().length;
    el.textContent = n ? n + ' change' + (n > 1 ? 's' : '') : '';
  }

  function openSide(id) {
    if (isClosed()) { toast(closedMsg()); return; }
    const s = C.sides.find((x) => x.id === id);
    if (!s || isOff(id)) return;
    cur = { type: 'side', s }; qty = 1;
    $('item-title').textContent = s.name;
    $('item-desc').textContent = s.desc;
    setItemImg('images/side-' + s.id + '.jpg' + IV, s.name);
    $('item-options').innerHTML = s.choose ? selectHtml('o-choice', s.choose === 'fries' ? 'Seasoning' : s.choose === 'sauces' ? 'Sauce' : 'Drink', C[s.choose]) : '';
    $('item-options').onchange = null;
    refreshPrice();
    dlg.showModal();
  }

  $('q-plus').onclick = () => { qty = Math.min(qty + 1, 20); refreshPrice(); };
  $('q-minus').onclick = () => { qty = Math.max(qty - 1, 1); refreshPrice(); };
  $('item-add').onclick = () => {
    if (!cur) return;
    let line;
    if (cur.type === 'burger') {
      const meal = val('meal').value === '1';
      const patty = cur.b.veg ? null : C.patties[+val('patty').value].label;
      const parts = [];
      if (patty) parts.push(patty);
      if (meal) parts.push('Meal deal: ' + $('o-fries').value + ' fries, ' + $('o-can').value);
      else parts.push('Burger only');
      const mods = customMods();
      if (mods.length) parts.push(mods.join(', '));
      line = { key: ['b', cur.b.id, patty, meal, meal ? $('o-fries').value : '', meal ? $('o-can').value : '', mods.join('+')].join('|'), name: cur.b.name, detail: parts.join(' · '), unit: unitPrice(), qty, img: 'images/' + cur.b.id + '.jpg', id: cur.b.id, kind: 'burger', meal, patty, mods };
    } else {
      const choice = $('o-choice') ? $('o-choice').value : '';
      line = { key: ['s', cur.s.id, choice].join('|'), name: cur.s.name, detail: choice, unit: cur.s.price, qty, id: cur.s.id, kind: 'side' };
    }
    dlg.close();
    addLine(line);
  };
  [dlg, $('cart-dialog'), $('info-dialog')].forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

  /* ---------- menu render ---------- */
  const FLAME = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M13 2c.6 3.6 4.5 5.4 4.5 10.4A5.5 5.5 0 0 1 12 18a5.5 5.5 0 0 1-5.5-5.6c0-2.2 1.2-3.7 2.4-4.8.1 1.8.9 2.8 2 3C10.1 7.3 11.3 4.6 13 2z" fill="currentColor"/></svg>';
  const HEAT = [['Mild', 'No chilli heat'], ['Warm', 'A gentle kick of spice'], ['Medium', 'Proper chilli heat'], ['Hot', 'Our hottest, with naga chilli']];
  const heatHtml = (n) => { n = n || 0; return '<span class="heat h' + n + '" title="Heat: ' + HEAT[n][0] + ' (' + n + ' of 3)"><span class="fl">' + [1, 2, 3].map((i) => '<i class="' + (i <= n ? 'on' : '') + '">' + FLAME + '</i>').join('') + '</span>' + HEAT[n][0] + '</span>'; };
  const shortName = (nm) => nm.replace(/^The /, '');
  function renderHeatGuide() {
    const el = $('heat-guide'); if (!el) return;
    el.innerHTML = '<div class="hg-head"><b>Heat guide</b><a href="/guides/spicy-smash-burgers-heat-guide/">How hot is hot?</a></div><div class="hg-grid">' +
      HEAT.map((h, n) => '<div class="hg h' + n + '">' + heatHtml(n) + '<span class="hg-d">' + h[1] + '</span><span class="hg-b">' + C.burgers.filter((b) => (b.heat || 0) === n).map((b) => esc(shortName(b.name))).join(', ') + '</span></div>').join('') + '</div>';
  }
  const INFO = window.DESI_INFO || null;
  function openInfo(id) {
    const b = C.burgers.find((x) => x.id === id), d = INFO && INFO.burgers[id]; if (!b || !d) return;
    $('info-title').textContent = b.name;
    const rows = Object.keys(d.nutrition);
    const labels = INFO.labels;
    let html = '<h4>Estimated nutrition, burger only</h4><table class="nt"><thead><tr><th>' + (b.veg ? '' : 'Patty') + '</th><th>Calories</th><th>Protein</th></tr></thead><tbody>' +
      rows.map((p) => '<tr><td>' + esc(b.veg ? 'As served' : p) + '</td><td>' + esc(d.nutrition[p].kcal) + ' kcal</td><td>' + esc(d.nutrition[p].protein) + ' g</td></tr>').join('') + '</tbody></table>' +
      '<p class="fine">Estimates from typical ingredients and our recipe weights, not lab tested, so real values vary. Fries add about 540 kcal and 7 g protein, a can 0 to 139 kcal.</p>' +
      '<h4>Allergens</h4><p class="al">' + d.allergens.map((k) => '<span class="alc">' + esc(labels[k]) + '</span>').join('') + '</p>' +
      (!b.veg && d.patty_extra && d.patty_extra['Chicken Desi'] ? '<p class="fine">The Chicken Desi patty also contains milk (butter).</p>' : '') +
      '<p class="fine">Cooked on shared equipment, so we cannot guarantee any item is free from an allergen. Tell us about any allergy when you order. <a href="/allergens/">Full allergen and nutrition chart</a></p>';
    $('info-body').innerHTML = html;
    $('info-dialog').showModal();
  }
  let filter = 'all';
  const FILTERS = [['all', 'All'], ['1', 'Classics'], ['2', 'Gourmet'], ['3', 'Heavyweight'], ['veg', 'Vegetarian']];

  function isOff(id) { return C.soldOut.includes(id) || (C.comingSoon || []).includes(id); }
  function isSoon(id) { return (C.comingSoon || []).includes(id) && !C.soldOut.includes(id); }
  function renderChips() {
    $('chips').innerHTML = FILTERS.map(([k, l]) => '<button class="chip" role="tab" data-f="' + k + '" aria-selected="' + (filter === k) + '">' + l + '</button>').join('');
  }
  function burgerCard(b) {
    const t = C.tiers[b.tier], soon = isSoon(b.id), sold = isOff(b.id);
    return '<article class="card' + (sold ? ' sold' : '') + (soon ? ' soon' : '') + '">' +
      '<div class="shot">' + (soon ? '<span class="soon-badge">Coming soon</span>' : '') + ((C.recommended || []).includes(b.id) ? '<span class="rec">★ Chef Hass recommends</span>' : '') + (INFO && INFO.burgers[b.id] ? '<button type="button" class="info-btn" data-info="' + b.id + '" aria-label="Calorie and protein estimates and allergens for ' + esc(b.name) + '" title="Estimates and allergens">i</button>' : '') + '<img src="images/' + b.id + '.jpg' + IV + '" alt="' + esc(b.name) + '" width="560" height="420" loading="lazy" decoding="async"></div>' +
      '<h3>' + esc(b.name) + '</h3>' +
      '<div class="meta"><span class="tag">' + t.name + '</span>' + (b.veg ? '<span class="tag veg">Vegetarian</span>' : '') + heatHtml(b.heat) + '</div>' +
      '<p>' + esc(b.desc) + '</p>' +
      '<div class="foot"><span class="price">' + money(t.burger) + (dayOvr && dayOvr.noMeals ? '' : '<small>meal ' + money(t.meal) + '</small>') + '</span>' +
      '<button class="btn primary" data-burger="' + b.id + '"' + (sold ? ' disabled' : '') + '>' + (soon ? 'Coming soon' : sold ? 'Sold out' : prelaunch() && !preorderOn() ? 'Coming soon' : isClosed() ? 'Closed' : addLabel()) + '</button></div></article>';
  }
  function renderBurgers() {
    const list = C.burgers.filter((b) => filter === 'all' || (filter === 'veg' ? b.veg : String(b.tier) === filter));
    // Burgers on sale first; "coming soon" burgers are tucked into a closed group under the menu so they do not crowd it.
    const live = list.filter((b) => !isSoon(b.id)), soon = list.filter((b) => isSoon(b.id));
    $('burger-grid').innerHTML = live.map(burgerCard).join('');
    const sw = $('soon-wrap');
    if (sw) {
      sw.hidden = !soon.length;
      $('soon-sum').textContent = 'Coming soon: ' + soon.length + ' more burger' + (soon.length === 1 ? '' : 's');
      $('soon-grid').innerHTML = soon.map(burgerCard).join('');
    }
  }
  function renderSides() {
    $('side-grid').innerHTML = C.sides.map((s) => {
      const sold = isOff(s.id);
      return '<article class="card' + (sold ? ' sold' : '') + '">' +
        '<div class="shot"><img src="images/side-' + esc(s.id) + '.jpg' + IV + '" alt="' + esc(s.name) + '" width="560" height="373" loading="lazy" decoding="async"></div>' +
        '<h3>' + esc(s.name) + '</h3><p>' + esc(s.desc) + '</p>' +
        '<div class="foot"><span class="price">' + money(s.price) + '</span><button class="btn" data-side="' + s.id + '"' + (sold ? ' disabled' : '') + '>' + (sold ? 'Sold out' : addLabel()) + '</button></div></article>';
    }).join('');
  }
  $('chips').addEventListener('click', (e) => { const f = e.target.dataset.f; if (f) { filter = f; renderChips(); renderBurgers(); } });
  document.addEventListener('click', (e) => {
    const inf = e.target.closest('[data-info]'); if (inf) { openInfo(inf.dataset.info); return; }
    const b = e.target.closest('[data-burger]'); if (b) openBurger(b.dataset.burger);
    const s = e.target.closest('[data-side]'); if (s) openSide(s.dataset.side);
  });

  function renderSpecial() {
    const b = C.burgers.find((x) => x.id === C.special);
    if (!b || isOff(b.id)) return;
    const el = $('special');
    el.hidden = false;
    el.innerHTML = '<div class="inner"><div><span class="eyebrow">This week\'s special</span><h3>' + esc(b.name) + '</h3><p>' + esc(b.desc) + '</p></div><button class="btn primary" data-burger="' + b.id + '">' + (prelaunch() && !preorderOn() ? 'Coming soon' : preorderOn() ? 'Pre-order it' : 'Order it') + '</button></div>';
  }

  function linkRow(el, items) {
    el.innerHTML = items.map(([name, sub, url]) => url
      ? '<a class="app live" href="' + esc(url) + '" target="_blank" rel="noopener"><b>' + name + '</b><span>' + sub + '</span></a>'
      : '<div class="app soon"><b>' + name + '</b><span>Coming soon</span></div>').join('');
  }

  /* ---------- delivery fee by distance ---------- */
  const bandMax = () => C.deliveryBands[C.deliveryBands.length - 1].maxMiles;
  const feeFor = (miles) => { for (const b of C.deliveryBands) if (miles <= b.maxMiles) return b.fee; return null; };
  const feeTxt = (f) => (f === 0 ? 'Free' : money(f));
  function haversine(a, b) {
    const R = 3958.8, rad = (x) => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  async function getJSON(u) { const r = await fetch(u); return { status: r.status, json: await r.json() }; }
  async function kitchenCoords() {
    if (D.kitchen) return D.kitchen;
    let res = null;
    if (C.kitchenPostcode) res = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(normPc(C.kitchenPostcode)));
    if (!res || res.status !== 200) res = await getJSON('https://api.postcodes.io/outcodes/' + encodeURIComponent(C.kitchenOutcode));
    if (res.status !== 200) throw new Error('kitchen');
    D.kitchen = { lat: res.json.result.latitude, lng: res.json.result.longitude };
    return D.kitchen;
  }
  async function checkDelivery(raw) {
    const pc = normPc(raw);
    if (!/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(pc)) return { ok: false, msg: 'Enter a full UK postcode, for example LE3 1AA.' };
    let res;
    try { res = await getJSON('https://api.postcodes.io/postcodes/' + encodeURIComponent(pc)); } catch (e) { return { ok: false, msg: 'Could not check the distance right now. Message us on WhatsApp for a quote.' }; }
    if (res.status === 404) return { ok: false, msg: 'We could not find that postcode. Check it and try again.' };
    if (res.status !== 200) return { ok: false, msg: 'Could not check the distance right now. Message us on WhatsApp for a quote.' };
    let k;
    try { k = await kitchenCoords(); } catch (e) { return { ok: false, msg: 'Could not check the distance right now. Message us on WhatsApp for a quote.' }; }
    const miles = haversine(k, { lat: res.json.result.latitude, lng: res.json.result.longitude }) * C.roadFactor;
    const fee = feeFor(miles);
    if (fee === null) return { ok: false, pc, miles, msg: prettyPc(pc) + ' is about ' + miles.toFixed(1) + ' miles away. We deliver up to ' + bandMax() + (bandMax() === 1 ? ' mile' : ' miles') + ' for now. Collection is free.' };
    return { ok: true, pc, miles, fee, msg: prettyPc(pc) + ': about ' + miles.toFixed(1) + ' miles. Delivery ' + (fee === 0 ? 'is free.' : fee ? money(fee) + '.' : '') };
  }
  async function runCheck(input, out, btn) {
    out.textContent = 'Checking…'; out.classList.remove('bad');
    btn.disabled = true;
    const r = await checkDelivery(input.value);
    btn.disabled = false;
    D.info = r.ok ? r : null;
    out.textContent = r.msg;
    out.classList.toggle('bad', !r.ok);
    if (r.ok) { $('f-post').value = $('c-post').value = prettyPc(r.pc); }
    renderCart();
    return r;
  }
  $('c-check').onclick = () => runCheck($('c-post'), $('c-result'), $('c-check'));
  $('check-fee').onclick = () => runCheck($('f-post'), $('fee-result'), $('check-fee'));
  $('c-post').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('c-check').click(); } });
  $('f-post').addEventListener('input', () => { if (D.info && D.info.pc !== normPc($('f-post').value)) { $('fee-result').textContent = ''; renderCart(); } });
  $('bands').innerHTML = C.deliveryBands.map((b, i) => {
    const from = i === 0 ? 'Under' : (C.deliveryBands[i - 1].maxMiles + ' to');
    const label = i === 0 ? 'Under ' + b.maxMiles + (b.maxMiles === 1 ? ' mile' : ' miles') : C.deliveryBands[i - 1].maxMiles + ' to ' + b.maxMiles + ' miles';
    return '<div class="band"><span>' + label + '</span><b>' + feeTxt(b.fee) + '</b></div>';
  }).join('') + '<div class="band"><span>Collection</span><b>Free</b></div>';

  /* ---------- checkout ---------- */
  // Slots you have marked full in config.js (fullSlots: ["2026-12-04 18:30"]). The cap itself is shown to customers as slotCap.
  const slotKey = (d, t) => d.date.toISOString().slice(0, 10) + ' ' + clock(t);
  const isFull = (d, t) => (C.fullSlots || []).includes(slotKey(d, t));
  function fillDays() {
    const days = openDays(3);
    $('f-day').innerHTML = days.map((d, i) => '<option value="' + i + '">' + dayLabel(d) + (slotsFor(d).length && slotsFor(d).every((t) => isFull(d, t)) ? ' (full)' : '') + '</option>').join('');
    // start on the first day that still has a free slot
    const firstFree = days.findIndex((d) => slotsFor(d).some((t) => !isFull(d, t)));
    if (firstFree > 0) $('f-day').value = String(firstFree);
    fillSlots();
    const n = $('slot-note');
    if (n) { n.textContent = C.slotCap ? 'Each 30-minute slot takes up to ' + C.slotCap + ' orders. Full slots cannot be chosen.' : ''; n.hidden = !C.slotCap; }
  }
  function fillSlots() {
    const days = openDays(3);
    const d = days[+$('f-day').value] || days[0];
    const s = d ? slotsFor(d) : [];
    $('f-slot').innerHTML = s.length ? s.map((t) => '<option value="' + t + '"' + (d && isFull(d, t) ? ' disabled' : '') + '>' + fmtTime(t) + (d && isFull(d, t) ? ' (full)' : '') + '</option>').join('') : '<option value="">No slots left</option>';
    const free = d ? s.find((t) => !isFull(d, t)) : null;
    if (s.length) $('f-slot').value = free == null ? '' : String(free);
  }
  $('f-day').onchange = fillSlots;
  document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', () => {
    $('addr').hidden = mode() !== 'Delivery';
    $('del-note').textContent = C.deliveryArea;
    renderCart();
  }));

  function buildMessage() {
    const days = openDays(3);
    const d = days[+$('f-day').value] || days[0];
    const t = +$('f-slot').value;
    const lines = cart.map((l) => '• ' + l.qty + 'x ' + l.name + (l.detail ? ' (' + l.detail + ')' : '') + ' - ' + money(l.unit * l.qty));
    const sub = subtotal(), del = delivery();
    const isDel = mode() === 'Delivery';
    const rule = '━━━━━━━━━━━━━━';
    const out = ['🍔 *NEW DESISMASH ORDER*', rule,
      '👤 *' + $('f-name').value.trim() + '*',
      '📞 ' + $('f-phone').value.trim(),
      '⏰ *' + (isDel ? 'DELIVER' : 'COLLECT') + ': ' + (d ? dayLabel(d) : '') + ' at ' + fmtTime(t) + '*',
      '💷 *TOTAL: ' + money(sub + del) + '* (pay on ' + (isDel ? 'delivery' : 'collection') + ')',
      '🔔 *NEEDS CONFIRMING* (customer replies YES to book)'];
    if (isDel) out.push('📍 ' + $('f-addr').value.trim() + ', ' + $('f-post').value.trim());
    out.push(rule, '*ITEMS*', ...lines);
    if (isDel) out.push('', 'Subtotal: ' + money(sub));
    if (isDel && D.info) out.push('Delivery (' + D.info.miles.toFixed(1) + ' mi): ' + (del ? money(del) : 'Free'));
    const note = $('f-note').value.trim();
    if (note) out.push(rule, '⚠️ *NOTES / ALLERGIES:* ' + note);
    out.push(rule);
    if ($('f-email').value.trim()) out.push('Email: ' + $('f-email').value.trim());
    out.push('Offers OK: ' + ($('f-mkt').checked ? 'yes' : 'no'));
    return out.join('\n');
  }
  function validate() {
    const err = (m) => { const e = $('f-error'); e.textContent = m; e.hidden = false; return false; };
    $('f-error').hidden = true;
    if (!cart.length) return err('Your basket is empty.');
    if (limitMsg()) return err(limitMsg());
    if (!$('f-slot').value) return err('No pickup slots are left for that day. Choose another day.');
    { const dd = openDays(3); const d0 = dd[+$('f-day').value] || dd[0]; if (d0 && isFull(d0, +$('f-slot').value)) return err('That slot is full. Please choose another time.'); }
    if ($('f-name').value.trim().length < 2) return err('Enter your name.');
    if ($('f-phone').value.replace(/\D/g, '').length < 10) return err('Enter a mobile number we can reach you on.');
    if (mode() === 'Delivery') {
      if ($('f-addr').value.trim().length < 5 || $('f-post').value.trim().length < 5) return err('Enter your delivery address and postcode.');
      if (!D.info || D.info.pc !== normPc($('f-post').value)) return err('Press "Check delivery fee" so we can confirm your postcode is in our area.');
    }
    return true;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      ta.remove(); return ok;
    }
  }
  /* ---------- save the order to the private kitchen database ---------- */
  function lineForDb(l) {
    const k = String(l.key || '').split('|');
    const id = l.id || k[1];
    const out = { id, qty: l.qty };
    if (k[0] === 'b') {
      out.meal = l.meal != null ? !!l.meal : k[3] === 'true';
      out.patty = l.patty != null ? l.patty : (k[2] || null);
      out.mods = Array.isArray(l.mods) ? l.mods : [];
      out.detail = l.detail || '';
    } else { out.detail = l.detail || ''; }
    return out;
  }
  async function saveOrder() {
    const O = C.orders;
    if (!O || !O.url || !O.key) return { skipped: true };
    const days = openDays(3);
    const d = days[+$('f-day').value] || days[0];
    const t = +$('f-slot').value;
    const del = mode() === 'Delivery';
    const body = { p: {
      name: $('f-name').value.trim(), phone: $('f-phone').value.trim(), email: $('f-email').value.trim(),
      marketing: $('f-mkt').checked, mode: mode(),
      slot_local: d.date.toISOString().slice(0, 10) + 'T' + clock(t),
      address: del ? $('f-addr').value.trim() : '', postcode: del ? $('f-post').value.trim() : '',
      delivery_fee: del && D.info ? D.info.fee : 0, delivery_miles: del && D.info ? +D.info.miles.toFixed(2) : null,
      notes: $('f-note').value.trim(), source: 'website', items: cart.map(lineForDb)
    } };
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(O.url + '/rest/v1/rpc/place_order', {
        method: 'POST', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', apikey: O.key, Authorization: 'Bearer ' + O.key },
        body: JSON.stringify(body)
      });
      clearTimeout(timer);
      const j = await r.json();
      if (!r.ok) return { ok: false, error: j.message || 'Order not saved' };
      return { ok: true, number: j.number };
    } catch (e) { return { ok: false, error: 'offline' }; }
  }

  $('order-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isClosed()) { toast(closedMsg()); return; }
    if (!validate()) return;
    const msg = buildMessage();
    const snap = orderSnapshot();
    const saving = saveOrder();
    const waUrl = C.whatsapp ? 'https://wa.me/' + C.whatsapp.replace(/\D/g, '') + '?text=' + encodeURIComponent(msg) : '';
    if ($('f-mkt').checked && /.+@.+\..+/.test($('f-email').value)) sendLead({ name: $('f-name').value.trim(), email: $('f-email').value.trim(), phone: $('f-phone').value.trim(), marketing: true, source: 'order' });
    if (waUrl) {
      const a = document.createElement('a');
      a.href = waUrl; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    } else {
      await copyText(msg);
    }
    showConfirmation(snap, msg, waUrl, null);
    rememberOrder(snap, msg, waUrl, null);
    sendReceivedEmail(snap);
    // The order is now on screen as received; the basket is cleared so it cannot be sent twice by accident.
    cart = []; save(); renderCart();
    $('order-form').reset();
    const r = await saving;
    showConfirmation(snap, msg, waUrl, r);
    rememberOrder(snap, msg, waUrl, r);
  });

  /* ---------- "order received" email, sent through the Worker in worker/ ---------- */
  function sendReceivedEmail(s) {
    if (!C.emailEndpoint || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.email)) return;
    fetch(C.emailEndpoint, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: s.name, email: s.email, mode: s.mode, when: s.when, address: s.address, lines: s.lines, total: s.total })
    }).catch(() => { /* the on-screen confirmation and WhatsApp still work */ });
  }

  /* ---------- show the confirmation again when the customer comes back from WhatsApp ---------- */
  const LAST_KEY = 'desismash-last-order';
  function rememberOrder(snap, msg, waUrl, r) {
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ snap, msg, waUrl, r: r ? { ok: !!r.ok, skipped: !!r.skipped, number: r.number } : null, at: Date.now() })); } catch (e) { /* storage unavailable */ }
  }
  function forgetOrder() { try { localStorage.removeItem(LAST_KEY); } catch (e) { /* storage unavailable */ } }
  function showLastOrder() {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch (e) { o = null; }
    if (!o || !o.snap || Date.now() - o.at > 6 * 3600 * 1000) { if (o) forgetOrder(); return; }
    const dlg = $('cart-dialog');
    if (dlg.open) return;
    showConfirmation(o.snap, o.msg, o.waUrl, o.r);
    dlg.showModal();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') showLastOrder(); });
  window.addEventListener('pageshow', showLastOrder);
  $('cart-dialog').addEventListener('close', () => { if (!$('confirm').hidden) forgetOrder(); });
  showLastOrder();

  /* ---------- on-screen order confirmation ---------- */
  function orderSnapshot() {
    const days = openDays(3);
    const d = days[+$('f-day').value] || days[0];
    const del = delivery();
    return {
      name: $('f-name').value.trim(), phone: $('f-phone').value.trim(), email: $('f-email').value.trim(),
      mode: mode(), when: (d ? dayLabel(d) : '') + ' at ' + fmtTime(+$('f-slot').value),
      address: mode() === 'Delivery' ? $('f-addr').value.trim() + ', ' + $('f-post').value.trim() : '',
      lines: cart.map((l) => ({ name: l.qty + 'x ' + l.name + (l.detail ? ' (' + l.detail + ')' : ''), price: l.unit * l.qty })),
      delivery: del, total: subtotal() + del
    };
  }
  function showConfirmation(s, msg, waUrl, r) {
    const saved = r && r.ok;
    const failed = r && !r.ok && !r.skipped;
    $('cart-title').textContent = 'Order received';
    $('cart-empty').hidden = true; $('checkout').hidden = true; $('cart-lines').hidden = true;
    $('cf-title').textContent = 'Thanks ' + s.name.split(' ')[0] + ', we have your order';
    const st = $('cf-status');
    if (!waUrl) st.textContent = 'Your order text is copied. Paste it to Chef Hass on WhatsApp to finish.';
    else if (saved) st.textContent = 'Order #' + r.number + ' received. Chef Hass will message you on WhatsApp: reply YES to book it. If you have not pressed send in WhatsApp yet, do that now so he sees it.';
    else if (failed) st.textContent = 'We could not save your order online. Please make sure the WhatsApp message is sent, otherwise we will not see it.';
    else st.textContent = 'Order received. Chef Hass will message you on WhatsApp: reply YES to book it. If you have not pressed send in WhatsApp yet, do that now so he sees it.';
    const rows = [['Name', s.name], ['Mobile', s.phone]];
    if (s.email) rows.push(['Email', s.email]);
    rows.push([s.mode, s.when]);
    if (s.address) rows.push(['Address', s.address]);
    $('cf-details').innerHTML = rows.map((x) => '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>').join('');
    $('cf-lines').innerHTML = s.lines.map((l) => '<li><span>' + esc(l.name) + '</span><span>' + money(l.price) + '</span></li>').join('') +
      (s.mode === 'Delivery' ? '<li><span>Delivery</span><span>' + (s.delivery ? money(s.delivery) : 'Free') + '</span></li>' : '');
    $('cf-total').textContent = money(s.total);
    $('cf-pay').textContent = (C.emailEndpoint && s.email ? 'A confirmation email is on its way to ' + s.email + '. ' : '') + 'You pay on ' + (s.mode === 'Delivery' ? 'delivery' : 'collection') + '. Your order is only booked once Chef Hass messages you and you reply YES.';
    const wa = $('cf-wa');
    if (waUrl) { wa.href = waUrl; wa.hidden = false; } else wa.hidden = true;
    $('cf-copy').onclick = async () => toast((await copyText(msg)) ? 'Order copied' : 'Could not copy');
    $('confirm').hidden = false;
    if (!r) $('confirm').focus();
  }
  function resetCartView() {
    $('confirm').hidden = true;
    $('cart-title').textContent = 'Your basket';
    $('cart-lines').hidden = false;
    renderCart();
  }
  $('cf-done').onclick = () => { $('cart-dialog').close(); };
  $('copy-order').onclick = async () => { if (isClosed()) { toast(closedMsg()); return; } if (validate()) toast((await copyText(buildMessage())) ? 'Order copied' : 'Could not copy'); };
  $('clear-cart').onclick = () => { cart = []; save(); renderCart(); };

  $('open-cart').onclick = $('cartbar-btn').onclick = () => { loadSettings(); fillDays(); resetCartView(); $('cart-dialog').showModal(); };
  $('cart-close').onclick = () => $('cart-dialog').close();

  $('share-site').onclick = async () => {
    const data = { title: C.brand, text: C.tagline + ' in ' + C.city + '. Fri, Sat & Sun.', url: location.href };
    if (navigator.share) { try { await navigator.share(data); return; } catch (e) { /* cancelled */ } }
    toast((await copyText(location.href)) ? 'Link copied' : 'Copy the address bar link');
  };

  /* ---------- email capture and shop ---------- */
  const CONSENT_V = 'v1: name+email used to send recipe; marketing only if box ticked';
  async function sendLead(l) {
    const L = C.leads || {};
    if (!L.endpoint) { console.warn('DesiSmash: leads.endpoint is empty, so this sign-up was not saved anywhere.'); return { ok: true, saved: false }; }
    const rec = Object.assign({}, L.extra, { name: l.name, email: l.email, phone: l.phone || '', marketing_consent: l.marketing ? 'yes' : 'no', source: l.source, consent_wording: CONSENT_V, submitted_at: new Date().toISOString(), page: location.href });
    try {
      const r = await fetch(L.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(rec) });
      return { ok: r.ok, saved: r.ok };
    } catch (e) { return { ok: false }; }
  }
  const leadErr = (m) => { const e = $('l-error'); e.textContent = m; e.hidden = !m; };
  $('l-priv').href = (C.leads && C.leads.privacyUrl) || 'privacy.html';
  $('l-dl').href = (C.leads && C.leads.freePdf) || $('l-dl').href;
  try { if (localStorage.getItem('desismash-lead')) { $('l-name').value = ''; } } catch (e) { /* storage unavailable */ }
  $('lead-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    leadErr('');
    if ($('l-hp').value) { $('lead-form').hidden = true; $('lead-done').hidden = false; return; }
    const name = $('l-name').value.trim(), email = $('l-email').value.trim();
    if (name.length < 2) return leadErr('Enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return leadErr('Enter a valid email address.');
    const btn = $('l-send'); btn.disabled = true; btn.textContent = 'Sending…';
    const r = await sendLead({ name, email, marketing: $('l-mkt').checked, source: 'free-recipe' });
    btn.disabled = false; btn.textContent = 'Send me the free recipe';
    if (!r.ok) return leadErr('Something went wrong. Check your connection and try again.');
    try { localStorage.setItem('desismash-lead', '1'); } catch (x) { /* storage unavailable */ }
    $('lead-form').hidden = true; $('lead-done').hidden = false;
    $('l-note').textContent = $('l-mkt').checked ? 'You are on the weekend specials list. Unsubscribe any time.' : 'Enjoy. You will not get marketing emails from us.';
  });
  function renderShop() {
    $('shop').innerHTML = (C.shop || []).map((p) => {
      let act;
      if (p.type === 'order') act = '<button class="btn primary" data-shop="' + p.id + '">Add to my order</button>';
      else if (p.url) act = '<a class="btn primary" href="' + esc(p.url) + '" target="_blank" rel="noopener">Buy now</a>';
      else act = '<span class="btn" aria-disabled="true">Coming soon</span>';
      return '<article class="card"><span class="tag">' + esc(p.size) + '</span><h3>' + esc(p.name) + '</h3><p>' + esc(p.desc) + '</p>' +
        '<div class="foot"><span class="price">' + money(p.price) + '</span>' + act + '</div></article>';
    }).join('');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-shop]'); if (!b) return;
    const p = C.shop.find((x) => x.id === b.dataset.shop);
    if (isClosed()) { toast(closedMsg()); return; }
    addLine({ key: 'p|' + p.id, name: p.name, detail: p.size + ' · with your weekend order', unit: p.price, qty: 1, id: p.id, kind: 'product' });
  });
  renderShop();

  /* ---------- favourites row and mobile menu ---------- */
  const ICONS = {
    burger: '<path d="M5 24c0-6 6-10 14-10s14 4 14 10z"/><path d="M4 28h30"/><path d="M6 32h26c0 3-3 5-6 5H12c-3 0-6-2-6-5z"/><circle cx="14" cy="19" r=".8"/><circle cx="19" cy="17.5" r=".8"/><circle cx="24" cy="19" r=".8"/>',
    flame: '<path d="M19 4c1 6 8 9 8 17a8 8 0 0 1-16 0c0-4 2-6 4-8 0 3 1 4 2 4 0-5-1-8 2-13z"/>',
    leaf: '<path d="M8 30C8 15 16 8 31 8c0 15-7 23-20 23"/><path d="M8 30L22 16"/>',
    stack: '<path d="M5 14c0-5 6-8 14-8s14 3 14 8z"/><path d="M5 19h28"/><path d="M5 24h28"/><path d="M5 29h28"/><path d="M7 34h24c0 2-3 3-5 3H12c-2 0-5-1-5-3z"/>',
    onion: '<ellipse cx="19" cy="22" rx="11" ry="12"/><path d="M19 10c-4 4-4 20 0 24"/><path d="M19 10c4 4 4 20 0 24"/><path d="M19 10V4"/>'
  };
  function renderStories() {
    const el = $('stories');
    const list = (C.favourites || []).map((f) => ({ f, b: C.burgers.find((x) => x.id === f.id) })).filter((x) => x.b && !isOff(x.b.id));
    if (!list.length) { el.parentElement.hidden = true; return; }
    el.innerHTML = list.map(({ f, b }) =>
      '<button class="st" role="listitem" type="button" data-burger="' + esc(b.id) + '" aria-label="' + esc(b.name) + ', ' + money(C.tiers[b.tier].burger) + '">' +
      '<span class="ring"><span class="face"><img src="images/' + esc(b.id) + '.jpg" alt="" width="560" height="420" loading="lazy" decoding="async"></span></span>' +
      '<span class="st-name">' + esc(b.name.replace(/^The /, '')) + '</span>' +
      '<span class="st-price">' + money(C.tiers[b.tier].burger) + '</span></button>').join('');
  }
  const menuBtn = $('menu-btn'), mainNav = $('main-nav');
  function setMenu(open) {
    mainNav.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.classList.toggle('on', open);
  }
  menuBtn.addEventListener('click', () => setMenu(!mainNav.classList.contains('open')));
  mainNav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.top')) setMenu(false); });

  /* ---------- hero photo follows this week's special ---------- */
  function renderHeroImg() {
    const b = C.burgers.find((x) => x.id === C.special);
    const im = $('hero-img');
    if (b && !isOff(b.id)) { im.src = 'images/' + b.id + '-banner.jpg' + IV; im.alt = b.name + ' smash burger, ' + b.desc.replace(/\.$/, '').toLowerCase(); }
  }

  /* ---------- collection only mode (config.js: delivery.on = false) ---------- */
  const collectionOnly = () => !!(C.delivery && C.delivery.on === false);
  // [collection-only wording, wording when we offer delivery]. The page HTML already holds the collection-only wording.
  const COPY = {
    'hero-lead': ['Chef-led smash burgers in Leicester and Glenfield with 25 years of spice work behind every patty. Pick Original or Desi, beef or chicken, then collect from our Leicester kitchen.', 'Chef-led smash burgers in Leicester and Glenfield with 25 years of spice work behind every patty. Pick Original or Desi, beef or chicken, then collect or get it delivered.'],
    'delivery-h': ['Delivery coming soon', 'Free delivery within 1 mile'],
    'delivery-p': ['We are collection only for now. Delivery through the delivery apps is coming soon.', 'For now we deliver free within 1 mile of our Leicester kitchen. Enter your postcode to check you are in range. Anywhere else, please collect.'],
    'how-p': ['Collect from our Leicester kitchen. Pre-order for any open slot this weekend.', 'Collect from our Leicester kitchen or have it delivered. Pre-order for any open slot this weekend.'],
    'how-pay': ['Your order lands in our WhatsApp. We message you to confirm: reply YES and it is booked. Pay when you collect.', 'Your order lands in our WhatsApp. We message you to confirm: reply YES and it is booked. Pay on collection or delivery.'],
    'faq-pay': ['You pay when you collect. Your order is booked once Chef Hass messages you on WhatsApp and you reply YES.', 'You pay on collection or delivery. Your order is booked once Chef Hass messages you on WhatsApp and you reply YES.'],
    'send-note': ['You pay when you collect. Your order is booked once Chef Hass messages you on WhatsApp and you reply YES.', 'You pay on collection or delivery. Your order is booked once Chef Hass messages you on WhatsApp and you reply YES.'],
    'faq-where': ['DesiSmash cooks chef-made smash burgers every Friday, Saturday and Sunday from 5 pm. Pre-order on this website and collect for free from our Leicester kitchen. Delivery through the delivery apps is coming soon.', 'DesiSmash cooks chef-made smash burgers every Friday, Saturday and Sunday from 5 pm. Pre-order on this website, then collect for free or choose free delivery within 1 mile of our Leicester kitchen. Enter your postcode in the delivery calculator to check you are in range.']
  };
  const VAL_DEL = ['<b>Delivery coming soon</b><span>Collection only for now. Delivery through the delivery apps is coming soon.</span>', '<b>Delivery near you</b><span>We deliver free within 1 mile of our kitchen for now. Enter your postcode in the <a href="#how">delivery calculator</a> to check you are in range.</span>'];
  function applyCopy(on) {
    const i = on ? 1 : 0;
    Object.keys(COPY).forEach((id) => { const el = $(id); if (el) el.textContent = COPY[id][i]; });
    const vd = $('val-del'); if (vd) vd.innerHTML = VAL_DEL[i];
    const badge = $('coll-badge'); if (badge) badge.hidden = on;
    document.querySelectorAll('.del-only').forEach((el) => { el.hidden = !on; });
    const choice = document.querySelector('fieldset.seg'); if (choice) choice.hidden = !on;
  }

  /* ---------- delivery on/off (config.js switch, or the kitchen screen when the config allows delivery) ---------- */
  function applyDelivery(on) {
    C.deliveryOn = on;
    applyCopy(on);
    const radio = document.querySelector('input[name=mode][value=Delivery]');
    const seg = radio && radio.closest('label');
    if (seg) seg.hidden = !on;
    document.querySelectorAll('.del-off').forEach((el) => { el.hidden = on; });
    const calc = document.querySelector('.calc');
    if (calc) calc.hidden = !on;
    if (!on) {
      const col = document.querySelector('input[name=mode][value=Collection]');
      if (col && !col.checked) { col.checked = true; col.dispatchEvent(new Event('change', { bubbles: true })); }
      $('addr').hidden = true;
      const fixed = collectionOnly();
      $('faq-del').textContent = fixed ? 'Not yet. We are collection only for now, and collection is always free. Delivery through the delivery apps is coming soon.' : 'We are not delivering right now. Collection only, and it is always free.';
      $('area').textContent = fixed ? 'Collection only for now. Collection is always free, and delivery apps are coming soon.' : 'Delivery is switched off right now. Collection is free.';
      if (!isClosed() && !preorderOn()) { $('announce').textContent = fixed ? ((C.delivery && C.delivery.note) || 'Collection only for now.') : 'Collection only right now. Delivery is switched off.'; $('announce').hidden = false; }
    } else {
      $('faq-del').textContent = C.deliveryArea;
      $('area').textContent = 'Delivery: ' + C.deliveryArea;
      if (!isClosed() && !preorderOn()) { if (C.announcement) { $('announce').textContent = C.announcement; $('announce').hidden = false; } else { $('announce').hidden = true; } }
    }
    showClosedToday();
    renderCart();
  }
  async function loadSettings() {
    if (collectionOnly() || (dayOvr && dayOvr.collectionOnly)) return;   // the config switch wins over the database setting
    const O = C.orders;
    if (!O || !O.url || !O.key) return;
    try {
      const r = await fetch(O.url + '/rest/v1/rpc/public_settings', {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', apikey: O.key, Authorization: 'Bearer ' + O.key }, body: '{}'
      });
      if (!r.ok) return;
      const s = await r.json();
      const on = s.delivery_enabled !== false;
      if (on !== (C.deliveryOn !== false)) applyDelivery(on);
    } catch (e) { /* keep the last known state */ }
  }

  /* ---------- coming-soon countdown ---------- */
  function startLaunch() {
    const box = $('launch');
    if (!box) return;
    box.hidden = false;
    const label = (C.launch && C.launch.label) || '';
    $('launch-date').textContent = label;
    $('launch-time').textContent = label;
    $('launch-time').setAttribute('datetime', C.launch.at);
    if (preorderOn()) {
      const k = box.querySelector('.launch-kicker'); if (k) k.textContent = 'Pre-orders open';
      const n = box.querySelector('.launch-note'); if (n) n.innerHTML = 'Book your launch-weekend slot now. We open <time id="launch-time"></time>.';
      $('launch-time').textContent = label; $('launch-time').setAttribute('datetime', C.launch.at);
      const po = $('hero-order'); if (po) { po.textContent = 'Pre-order now'; po.setAttribute('href', '#menu'); }
    }
    if (!preorderOn()) document.querySelectorAll('a.nav-order, .top-actions a.pill.order').forEach((a) => { a.textContent = 'See menu'; });
    const first = $('hero-order');
    if (first && !preorderOn()) {
      first.textContent = 'Join the drop list';
      if (C.whatsapp) { first.href = 'https://wa.me/' + C.whatsapp.replace(/\D/g, '') + '?text=' + encodeURIComponent('Hi Chef Hass, add me to the DesiSmash drop list'); first.target = '_blank'; first.rel = 'noopener'; }
    }
    const pad = (n) => String(n).padStart(2, '0');
    function tick() {
      const ms = launchAt() - Date.now();
      if (ms <= 0) { location.reload(); return; }
      const s = Math.floor(ms / 1000);
      $('cd-d').textContent = Math.floor(s / 86400);
      $('cd-h').textContent = pad(Math.floor((s % 86400) / 3600));
      $('cd-m').textContent = pad(Math.floor((s % 3600) / 60));
      $('cd-s').textContent = pad(s % 60);
    }
    tick(); setInterval(tick, 1000);
  }

  /* ---------- boot ---------- */
  $('allergen').textContent = C.allergenNote;
  $('faq-all').textContent = C.allergenNote;
  $('faq-del').textContent = C.deliveryArea;
  $('area').textContent = 'Delivery: ' + C.deliveryArea;
  if (preorderOn()) {
    const ia = $('item-add'); if (ia && ia.firstChild) ia.firstChild.textContent = 'Pre-order · ';
    const cg = document.querySelector('#cartbar-btn .go'); if (cg) cg.textContent = 'View pre-order';
    const sb = $('send'); if (sb) sb.textContent = 'Send pre-order on WhatsApp';
  }
  if (preorderOn()) { $('announce').textContent = C.announcement || ('Pre-orders open. We open ' + ((C.launch && C.launch.label) || 'soon') + '.'); $('announce').hidden = false; startLaunch(); }
  else if (prelaunch()) { $('announce').textContent = launchMsg() + (C.announcement ? ' ' + C.announcement : ''); $('announce').hidden = false; document.body.classList.add('is-closed', 'is-prelaunch'); startLaunch(); }
  else if (isClosed()) { $('announce').textContent = closedMsg(); $('announce').hidden = false; document.body.classList.add('is-closed'); }
  else if (C.announcement) { $('announce').textContent = C.announcement; $('announce').hidden = false; }
  showPriceNote();
  renderHoliday();
  showClosedToday();
  $('join').href = C.whatsapp ? 'https://wa.me/' + C.whatsapp.replace(/\D/g, '') + '?text=' + encodeURIComponent('Hi Chef Hass, add me to the DesiSmash drop list') : '#';
  if (!C.whatsapp) $('join').setAttribute('aria-disabled', 'true');
  renderStatus(); setInterval(renderStatus, 60000);
  renderHeatGuide(); renderChips(); renderBurgers(); renderSides(); renderSpecial(); renderStories(); renderHeroImg();
  linkRow($('apps-row'), [['Uber Eats', 'Order on Uber Eats', C.apps.uberEats], ['Deliveroo', 'Order on Deliveroo', C.apps.deliveroo], ['Just Eat', 'Order on Just Eat', C.apps.justEat]]);
  linkRow($('social-row'), [['Instagram', 'Follow for weekly drops', C.social.instagram], ['TikTok', 'Watch the smash', C.social.tiktok], ['Facebook', 'Join the page', C.social.facebook]]);
  fillDays(); renderCart();
  if (collectionOnly()) applyDelivery(false);
  else if (dayOvr && dayOvr.collectionOnly) {
    // Delivery is off for today only: the same screen state as the kitchen's delivery switch, with wording for one day.
    applyDelivery(false);
    const put = (id, t) => { const el = $(id); if (el) el.textContent = t; };
    put('delivery-h', 'Collection only today'); put('delivery-p', dayOvr.deliveryNote || 'We are not delivering today. Collection is always free.'); put('coll-badge', 'Collection only today');
  } else applyCopy(true);   // the page HTML holds the collection-only wording
  loadSettings();
  setInterval(loadSettings, 120000);
})();
