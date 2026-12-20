(function () {
  const C = window.DESI || {};
  const O = C.orders || {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '£' + Number(n || 0).toFixed(2);
  const TZ = 'Europe/London';
  const fmtT = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d));
  const fmtD = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d));
  const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d));
  const mins = (ms) => Math.round(ms / 60000);
  const toast = (m) => { const t = $('toastk'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200); };

  if (!window.supabase || !O.url || !O.key) { $('login-msg').textContent = 'Database settings are missing.'; $('login-msg').hidden = false; return; }
  const sb = window.supabase.createClient(O.url, O.key, { auth: { persistSession: true, autoRefreshToken: true } });

  const ALLERGY_RE = /allerg|nut|peanut|gluten|coeliac|celiac|dairy|lactose|sesame|egg|mustard|shellfish|fish|soy|intoleran/i;
  let role = null, deliveryOn = true, confirmT = null, mf = 'all', staffRows = [];
  const PERM = {
    owner:   { tabs: ['kitchen', 'orders', 'customers', 'mail', 'cash', 'team'], totals: true, pay: true, delivery: true, customers: true },
    manager: { tabs: ['kitchen', 'orders', 'customers', 'mail', 'cash'], totals: true, pay: true, delivery: true, customers: true },
    counter: { tabs: ['kitchen'], totals: true, pay: true, delivery: false, customers: false },
    kitchen: { tabs: ['kitchen'], totals: false, pay: false, delivery: false, customers: false },
    driver:  { tabs: ['kitchen'], totals: false, pay: true, delivery: false, customers: false }
  };
  const can = (k) => PERM[role]?.[k] ?? (k === 'tabs' ? [] : false);
  const ROLE_LABEL = { owner: 'Owner', manager: 'Manager', counter: 'Counter', kitchen: 'Kitchen', driver: 'Driver' };
  let orders = [], customers = [], tab = 'kitchen', ofilter = 'all', mktOnly = false, lastNew = -1, soundOn = false, channel = null, reloadT = null;

  /* ---------- auth: fail closed until Supabase verifies the user and staff role ---------- */
  let wake = null, refreshT = null, activeUser = null, accessCheck = null, epoch = 0;
  let blocked = false, loginBusy = false;
  const logoutKey = 'desismash-kitchen-locked';
  try { blocked = localStorage.getItem(logoutKey) === '1'; } catch (_) {}
  function setBlocked(value) {
    blocked = value;
    try { if (value) localStorage.setItem(logoutKey, '1'); else localStorage.removeItem(logoutKey); } catch (_) {}
  }
  const recoveryKey = 'desismash-kitchen-password-recovery';
  let recoveryMode = /(?:^|[&#])type=recovery(?:&|$)/.test(location.hash);
  try { recoveryMode ||= sessionStorage.getItem(recoveryKey) === '1'; } catch (_) {}
  const setRecovery = value => {
    recoveryMode = value;
    try { if (value) sessionStorage.setItem(recoveryKey, '1'); else sessionStorage.removeItem(recoveryKey); } catch (_) {}
  };
  function keepAwake() {
    try {
      if (navigator.wakeLock && role && !$('app').hidden && !wake) {
        const version = epoch;
        navigator.wakeLock.request('screen').then(l => {
          if (version !== epoch || !role) return l.release();
          wake = l; l.addEventListener('release', () => { if (wake === l) wake = null; });
        }).catch(() => {});
      }
    } catch (_) {}
  }
  function clearProtectedState() {
    epoch++; role = null; activeUser = null; accessCheck = null;
    $('app').hidden = true;
    clearInterval(refreshT); refreshT = null;
    clearTimeout(reloadT); reloadT = null;
    clearTimeout(confirmT); confirmT = null;
    if (channel) { sb.removeChannel(channel); channel = null; }
    if (wake) { wake.release().catch(() => {}); wake = null; }
    $('drawer').hidden = true; $('drawer').replaceChildren();
    if (editor.open) editor.close(); editor.replaceChildren();
    orders = []; customers = []; staffRows = []; costs = null; rates = null;
    cuSaved = null; cuTyped = { float: '', counted: '', terminal: '', notes: '' }; cuDay = dayKey(Date.now());
    lastNew = -1; overview = null; dirty = false; editMail(null);
    for (const k of ['history','metrics','info','segment']) m(k).replaceChildren();
    for (const id of ['running','o-table','c-table','cash','team','l-todo','l-cook','l-ready','cooklist','kinfo','s-todo','s-cook','s-ready']) $(id).replaceChildren();
    $('c-table')._list = [];
    for (const id of ['n-todo','n-cook','n-ready']) $(id).textContent = '0';
    for (const id of ['o-q','c-q']) $(id).value = '';
    clearTimeout(toast.t); $('toastk').hidden = true; $('toastk').replaceChildren();
    finances.replaceChildren(); $('role').textContent = ''; $('live').classList.remove('on');
    $('live-t').textContent = 'Connecting';
    tab = 'kitchen'; document.querySelectorAll('.tab').forEach(t => {
      t.hidden = true; t.setAttribute('aria-selected', String(t.dataset.tab === 'kitchen'));
    });
    for (const name of ['kitchen','orders','customers','mail','cash','team']) $('v-'+name).hidden = name !== 'kitchen';
  }
  function showLogin(msg = '') {
    clearProtectedState();
    $('login').hidden = false; $('login-form').hidden = false; $('reset-form').hidden = true;
    $('login-msg').textContent = msg; $('login-msg').hidden = !msg;
  }
  function checkAccess() {
    if (blocked || recoveryMode) return Promise.resolve(false);
    if (accessCheck) return accessCheck;
    const version = epoch;
    const request = (async () => {
      try {
        // getUser validates the user's access token with Supabase Auth; do not trust local session metadata.
        const { data, error } = await sb.auth.getUser();
        if (version !== epoch || blocked || recoveryMode) return false;
        if (error || !data?.user) {
          showLogin(role ? 'Your session could not be verified. Please sign in again.' : '');
          return false;
        }
        // The RPC uses the current verified account, live session and authoritative staff allowlist.
        const result = await sb.rpc('staff_role');
        if (version !== epoch || blocked || recoveryMode) return false;
        if (result.error) {
          showLogin('Could not verify kitchen access. Please sign in again.');
          return false;
        }
        const nextRole = result.data;
        if (typeof nextRole !== 'string' || !Object.hasOwn(PERM, nextRole)) {
          showLogin('This account does not have kitchen access. Ask the owner to add your email.');
          return false;
        }
        if (role !== nextRole || activeUser !== data.user.id) {
          // Erase all previous user's or higher-privilege data before showing the permitted views.
          clearProtectedState();
          role = nextRole; activeUser = data.user.id;
          applyRole();
        }
        $('login').hidden = true; $('app').hidden = false;
        $('login-msg').hidden = true;
        return true;
      } catch (_) {
        if (version === epoch) showLogin('Could not verify kitchen access. Please sign in again.');
        return false;
      }
    })();
    accessCheck = request;
    request.finally(() => { if (accessCheck === request) accessCheck = null; });
    return request;
  }
  async function enter() {
    if (!await checkAccess()) return;
    await loadAll(true);
    if (!role || blocked || recoveryMode) return;
    subscribe(); tick(); keepAwake();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && role) enter();
  });
  // A restored back/forward-cache document must not show an old user's board.
  window.addEventListener('pagehide', e => { if (e.persisted) $('app').hidden = true; });
  window.addEventListener('pageshow', e => { if (e.persisted && !blocked && !recoveryMode) { clearProtectedState(); enter(); } });
  window.addEventListener('storage', e => { if (e.key === logoutKey && e.newValue === '1') { blocked = true; showLogin(); } });
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (loginBusy) return;
    loginBusy = true; const wasBlocked = blocked; blocked = false; setRecovery(false);
    $('signin').disabled = true; $('login-msg').hidden = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('password').value });
      if (error) { if (wasBlocked) setBlocked(true); showLogin('Could not sign in. Check your email and password.'); return; }
      setBlocked(false); $('password').value = '';
      await enter();
    } catch (_) { if (wasBlocked) setBlocked(true); showLogin('Could not sign in. Please try again.'); }
    finally { loginBusy = false; $('signin').disabled = false; }
  });
  $('signup').addEventListener('click', async () => {
    if (loginBusy || !$('login-form').reportValidity()) return;
    loginBusy = true;
    try {
      const { error } = await sb.auth.signUp({ email: $('email').value.trim(), password: $('password').value,
        options: { emailRedirectTo: location.origin + '/kitchen/' } });
      $('login-msg').textContent = error ? 'Could not create an account. Ask the owner for help.' : 'Check your email to confirm your account. Kitchen access requires owner approval.';
    } catch (_) { $('login-msg').textContent = 'Could not create an account. Please try again.'; }
    finally { loginBusy = false; $('login-msg').hidden = false; $('password').value = ''; }
  });
  $('forgot').addEventListener('click', async () => {
    const em = $('email').value.trim(), msg = $('login-msg');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) { msg.textContent = 'Type your email above first, then press Forgot password again.'; msg.hidden = false; return; }
    $('forgot').disabled = true;
    try {
      await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + '/kitchen/' });
      msg.textContent = 'If that email has an account, a reset link is on its way. Open it on this device, then choose a new password.';
    } catch (_) { msg.textContent = 'Could not request a password reset. Please try again.'; }
    finally { msg.hidden = false; $('forgot').disabled = false; }
  });
  function showReset() {
    setRecovery(true); clearProtectedState(); $('login-form').hidden = true;
    $('login').hidden = false; $('reset-form').hidden = false;
  }
  async function signOut(message) {
    setBlocked(true); setRecovery(false);
    showLogin(message || '');
    $('password').value = '';
    $('new-password').value = $('new-password2').value = '';
    try {
      const { error } = await sb.auth.signOut({ scope: 'local' });
      if (error) throw error;
      if (message) showLogin(message);
    } catch (_) {
      showLogin('Signed out of the kitchen screen, but the server could not end the session. Retry sign-in and sign out again before leaving this device.');
    }
  }
  $('reset-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!recoveryMode) return;
    const a = $('new-password').value, b = $('new-password2').value, msg = $('reset-msg');
    msg.hidden = false;
    if (a !== b) { msg.textContent = 'The two passwords do not match.'; return; }
    if (a.length < 10) { msg.textContent = 'Use at least 10 characters.'; return; }
    $('reset-save').disabled = true;
    try {
      const { error } = await sb.auth.updateUser({ password: a });
      if (error) { msg.textContent = 'Could not reset the password. Request a new reset link and try again.'; return; }
      history.replaceState(null, '', location.pathname);
      await signOut('Password updated. Sign in with your new password.');
    } catch (_) { msg.textContent = 'Could not reset the password. Please try again.'; }
    finally { $('reset-save').disabled = false; }
  });
  $('reset-back').addEventListener('click', () => { history.replaceState(null, '', location.pathname); signOut(); });
  $('signout').addEventListener('click', () => signOut());
  
  function applyRole() {
    document.querySelectorAll('.tab').forEach((t) => { t.hidden = !can('tabs').includes(t.dataset.tab); });
    $('deliv').hidden = !can('delivery');
    $('role').textContent = ROLE_LABEL[role] || role;
  }

  /* ---------- data ---------- */
  // Quantities and prep times must be plain numbers, so one malformed order can never break the board or put markup on screen.
  function clean(list) {
    (list || []).forEach((o) => (o.order_items || []).forEach((i) => { i.qty = Math.max(0, parseInt(i.qty, 10) || 0); i.patties = Math.max(0, Number(i.patties) || 0); i.prep_minutes = Math.max(0, Number(i.prep_minutes) || 0); }));
    return list;
  }
  async function loadAll(verified = false) {
    if (!verified && !await checkAccess()) return;
    if (!role || blocked || recoveryMode) return;
    subscribe();
    const version = epoch;
    if (role === 'kitchen' || role === 'driver' || role === 'counter') {
      const r = await sb.rpc('kitchen_tickets');
      if (version !== epoch || !role) return;
      if (r.error) { toast('Could not load tickets: ' + r.error.message); return; }
      orders = (r.data || []).map((t) => ({
        id: t.id, number: t.number, mode: t.mode, slot_at: t.slot_at, status: t.status, created_at: t.created_at, ready_at: t.ready_at,
        delivery_miles: t.delivery_miles, notes: t.notes, address: t.address, postcode: t.postcode,
        customers: { name: t.name || t.first_name, phone: t.phone }, order_items: t.items || [],
        total: t.total, delivery_fee: t.delivery_fee || 0, payment_method: t.payment_method || 'pay_on_receipt'
      }));
      clean(orders);
      customers = [];
      const nc = orders.filter((x) => x.status === 'new').length;
      if (lastNew >= 0 && nc > lastNew && soundOn) beep();
      lastNew = nc;
      render();
      return;
    }
    if (can('delivery')) {
      sb.from('site_settings').select('key,value').eq('key', 'delivery_enabled').then((r) => {
        if (version === epoch && can('delivery') && r && r.data && r.data[0]) { deliveryOn = r.data[0].value !== false; paintDelivery(); }
      });
    }
    const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 60).toISOString();
    const [o, c, ledger, pricing] = await Promise.all([
      sb.from('orders').select('*, customers(name,phone,email,marketing_consent), order_items(*)').gte('created_at', since).order('slot_at', { ascending: true }).limit(1000),
      can('customers') ? sb.from('customer_summary').select('*').order('last_order_at', { ascending: false, nullsFirst: false }).limit(2000) : Promise.resolve({ data: [] }),
      sb.from('kitchen_costs').select('order_id,pennies,orders!inner(created_at)').gte('orders.created_at',since).limit(1000),
      sb.from('kitchen_estimate_rates').select('pennies').eq('version',1).single()
    ]);
    if (version !== epoch || !can('customers')) return;
    if (o.error) {
      toast('Could not load orders: ' + o.error.message);
      finances.replaceChildren();
      $('running').textContent = 'Order refresh failed. Totals unavailable.';
      $('cash').textContent = 'Order refresh failed. Please reload.';
      costs = null;
      return;
    }
    rates = pricing.data?.pennies ?? null;
    costs = ledger.error ? null : new Map(ledger.data.map(x => [String(x.order_id),x.pennies]));
    orders = clean(o.data || []);
    customers = c.data || [];
    const newCount = orders.filter((x) => x.status === 'new').length;
    if (lastNew >= 0 && newCount > lastNew && soundOn) beep();
    lastNew = newCount;
    render();
  }
  function paintDelivery() {
    const b = $('deliv');
    b.textContent = 'Delivery: ' + (deliveryOn ? 'ON' : 'OFF');
    b.classList.toggle('g', deliveryOn);
    b.classList.toggle('r', !deliveryOn);
    b.setAttribute('aria-pressed', String(deliveryOn));
  }
  $('deliv').addEventListener('click', async () => {
    if (!can('delivery')) return;
    const b = $('deliv');
    if (!confirmT) {
      b.textContent = deliveryOn ? 'Tap again: switch delivery OFF' : 'Tap again: switch delivery ON';
      confirmT = setTimeout(() => { confirmT = null; paintDelivery(); }, 4000);
      return;
    }
    clearTimeout(confirmT); confirmT = null;
    const next = !deliveryOn;
    const { error } = await sb.from('site_settings').update({ value: next }).eq('key', 'delivery_enabled');
    if (error) { toast('Could not change delivery: ' + error.message); paintDelivery(); return; }
    deliveryOn = next; paintDelivery();
    toast(next ? 'Delivery is ON. The website now offers delivery.' : 'Delivery is OFF. The website is collection only.');
  });
  function subscribe() {
    if (!role || channel) return;
    const version = epoch;
    channel = sb.channel('kitchen')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kitchen_pings' }, queueReload)
      .subscribe((s) => { if (version !== epoch) return; $('live').classList.toggle('on', s === 'SUBSCRIBED'); $('live-t').textContent = s === 'SUBSCRIBED' ? 'Live' : 'Reconnecting'; });
    refreshT = setInterval(() => loadAll(), 30000);
  }
  function queueReload() { if (!role) return; clearTimeout(reloadT); reloadT = setTimeout(() => loadAll(), 250); }
  async function setStatus(id, status, silent, pay) {
    if (!role) return;
    const version = epoch;
    const o = orders.find((x) => x.id === id);
    const prev = o && o.status;
    const { error } = await sb.rpc('set_order_status', { p_id: id, p_status: status, p_payment: pay || null });
    if (version !== epoch || !role) return;
    if (error) { toast('Could not update: ' + error.message); return; }
    if (o) { o.status = status; if (pay) o.payment_method = pay; }
    render();
    if (!silent && prev && prev !== status) undoToast('#' + (o ? o.number : '') + ' → ' + status, () => setStatus(id, prev, true));
    loadAll();
  }
  function undoToast(msg, fn) {
    const t = $('toastk');
    t.textContent = msg + ' ';
    const b = document.createElement('button');
    b.className = 'undo'; b.textContent = 'Undo';
    b.onclick = () => { t.hidden = true; fn(); };
    t.appendChild(b); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 8000);
  }

  /* ---------- the smart queue ---------- */
  function estimate(o) {
    const items = o.order_items || [];
    let sum = 0, longest = 0;
    items.forEach((i) => { const m = Number(i.prep_minutes || 0) * i.qty; sum += m; longest = Math.max(longest, Number(i.prep_minutes || 0)); });
    const cook = 1.5 + Math.max(longest, 0.65 * sum);
    const buffer = o.mode === 'Delivery' ? 6 + 4 * Number(o.delivery_miles || 1) : 2;
    return { cook: Math.ceil(cook), buffer: Math.ceil(buffer) };
  }
  function plan(o, now) {
    const e = estimate(o);
    const slot = new Date(o.slot_at).getTime();
    const startBy = slot - (e.cook + e.buffer) * 60000;
    const slack = mins(startBy - now);
    let cls = 'ok', label = 'Start in ' + slack + ' min';
    if (slack <= 0) { cls = 'late'; label = slack === 0 ? 'START NOW' : 'LATE: start now (' + Math.abs(slack) + ' min behind)'; }
    else if (slack <= 5) { cls = 'soon'; label = 'Start in ' + slack + ' min'; }
    const why = 'Due ' + fmtT(slot) + ' · ~' + e.cook + ' min to cook' + (o.mode === 'Delivery' ? ' + ' + e.buffer + ' min delivery (' + Number(o.delivery_miles || 0).toFixed(1) + ' mi)' : ' + ' + e.buffer + ' min pack') + ' · start by ' + fmtT(startBy);
    return { cls, label, why, startBy, slack, slot };
  }

  /* ---------- render ---------- */
  function itemsHtml(o) {
    return '<div class="items">' + (o.order_items || []).map((i) => {
      const mods = (i.mods || []).filter(Boolean);
      const meal = i.meal ? '+ fries &amp; can' : '';
      const detail = [i.patty, meal].filter(Boolean).join(' · ');
      return '<div class="it"><span class="q">' + esc(i.qty) + '×</span><span class="n">' + esc(i.name) + '</span>' +
        (detail ? '<span class="d">' + (i.patty ? esc(i.patty) : '') + (i.patty && i.meal ? ' · ' : '') + meal + '</span>' : '') +
        (mods.filter((m) => !/^note:/i.test(m)).length ? '<span class="m">' + esc(mods.filter((m) => !/^note:/i.test(m)).join(' · ')) + '</span>' : '') +
        mods.filter((m) => /^note:/i.test(m)).map((m) => '<span class="m nt' + (ALLERGY_RE.test(m) ? ' allergy' : '') + '">⚠ ' + esc(m) + '</span>').join('') + '</div>';
    }).join('') + '</div>';
  }
  function ticket(o, now, opts) {
    const p = plan(o, now);
    const cust = o.customers || {};
    const cls = opts.kind === 'todo' ? p.cls : opts.kind;
    const due = opts.kind === 'ready'
      ? '<b>' + fmtT(o.slot_at) + '</b><span>' + (mins(now - new Date(o.ready_at || o.slot_at).getTime()) <= 0 ? 'just ready' : 'waiting ' + mins(now - new Date(o.ready_at || o.slot_at).getTime()) + ' min') + '</span>'
      : '<b>' + fmtT(o.slot_at) + '</b><span>' + esc(opts.kind === 'cook' ? (p.slack <= 0 ? 'due in ' + Math.max(0, mins(p.slot - now)) + ' min' : 'due in ' + Math.max(0, mins(p.slot - now)) + ' min') : p.label) + '</span>';
    let act = '';
    if (o.status === 'new') act = '<button class="btn p" data-a="cooking" data-id="' + esc(o.id) + '">Accept &amp; start cooking</button><button class="btn" data-a="accepted" data-id="' + esc(o.id) + '">Accept only</button>' + (role === 'kitchen' ? '' : '<button class="btn r sm" data-a="cancelled" data-id="' + esc(o.id) + '">Cancel</button>');
    else if (o.status === 'accepted') act = '<button class="btn p" data-a="cooking" data-id="' + esc(o.id) + '">Start cooking</button>' + (role === 'kitchen' ? '' : '<button class="btn r sm" data-a="cancelled" data-id="' + esc(o.id) + '">Cancel</button>');
    else if (o.status === 'cooking') act = '<button class="btn g" data-a="ready" data-id="' + esc(o.id) + '">Ready</button>';
    else if (o.status === 'ready' && role === 'kitchen') act = '<div class="empty" style="padding:6px">Ready. Waiting for handover.</div>';
    else if (o.status === 'ready') act = '<div class="btns2"><button class="btn b" data-a="done" data-pay="card" data-id="' + esc(o.id) + '">Paid card · ' + (o.mode === 'Delivery' ? 'delivered' : 'handed over') + '</button><button class="btn g" data-a="done" data-pay="cash" data-id="' + esc(o.id) + '">Paid cash · ' + (o.mode === 'Delivery' ? 'delivered' : 'handed over') + '</button></div><button class="btn sm" data-a="done" data-id="' + esc(o.id) + '">Handed over, record payment later</button>';
    const allergy = ALLERGY_RE.test(o.notes || '') || (o.order_items || []).some((i) => (i.mods || []).some((m) => ALLERGY_RE.test(m)));
    const hasNote = !!(o.notes || (o.order_items || []).some((i) => (i.mods || []).some((m) => /^note:/i.test(m))));
    const age = mins(now - new Date(o.created_at).getTime());
    return '<article class="tk ' + cls + (opts.next ? ' next' : '') + (o.status === 'new' ? ' isnew' : '') + (allergy ? ' hasallergy' : hasNote ? ' hasnote' : '') + '">' +
      (o.status === 'new' ? '<div class="newbar"><span>New order</span><span>' + (age <= 0 ? 'just now' : age + ' min ago') + '</span></div>' : '') +
      '<div class="tk-h"><span class="num">#' + esc(o.number) + '</span><div class="grow"><div class="who">' + esc(cust.name || 'Customer') + '</div><div class="sub">' + esc(cust.phone || '') + '</div></div>' +
      '<div class="due">' + due + '</div></div>' +
      '<div><span class="mode ' + (o.mode === 'Delivery' ? 'd' : 'c') + '">' + esc(o.mode) + '</span> ' + (opts.next ? '<span class="nextbadge">Cook next</span>' : '') + ' <span class="sub">' + fmtD(o.slot_at) + (can('totals') ? ' · ' + (o.payment_method === 'pay_on_receipt' ? 'pay on ' + (o.mode === 'Delivery' ? 'delivery' : 'collection') : 'paid ' + esc(o.payment_method)) : '') + '</span></div>' +
      (can('totals') ? '<div class="valrow"><span class="val">' + money(o.total) + '</span><span class="vsub">' + (Number(o.delivery_fee) > 0 ? 'incl. ' + money(o.delivery_fee) + ' delivery' : (o.mode === 'Delivery' ? 'free delivery' : 'collection')) + '</span></div>' : '') +
      (opts.kind === 'todo' ? '<div class="why">' + esc(p.why) + '</div>' : '') +
      itemsHtml(o) +
      (o.notes ? '<div class="note' + (ALLERGY_RE.test(o.notes) ? ' allergy' : '') + '"><span class="tag">' + (ALLERGY_RE.test(o.notes) ? 'Allergy' : 'Note') + '</span><span>' + esc(o.notes) + '</span></div>' : '') +
      (o.mode === 'Delivery' && o.address ? '<div class="addr">📍 ' + esc(o.address) + (o.postcode ? ', ' + esc(o.postcode) : '') + '</div>' : '') +
      '<div class="acts">' + act + '</div></article>';
  }
  const finances = document.createElement('div');
  $('v-kitchen').querySelector('.board').before(finances);
  function renderKitchen() {
    if (!role) return;
    finances.innerHTML = can('customers')
      ? '<small>All orders created in the last 60 days</small>' + summary(orders) : '';
    const now = Date.now();
    const today = dayKey(now);
    const keep = (o) => mf === 'all' || o.mode === mf;
    const todo = orders.filter(keep).filter((o) => o.status === 'new' || o.status === 'accepted')
      .map((o) => ({ o, p: plan(o, now) })).sort((a, b) => a.p.startBy - b.p.startBy || (b.o.mode === 'Delivery') - (a.o.mode === 'Delivery'));
    const cook = orders.filter(keep).filter((o) => o.status === 'cooking').sort((a, b) => new Date(a.slot_at) - new Date(b.slot_at));
    const ready = orders.filter(keep).filter((o) => o.status === 'ready').sort((a, b) => new Date(a.slot_at) - new Date(b.slot_at));
    const nNew = orders.filter((o) => o.status === 'new').length;
    const nNote = todo.concat(cook.map((o) => ({ o }))).filter((x) => x.o && x.o.notes).length;
    document.title = (nNew ? '(' + nNew + ') ' : '') + 'DesiSmash Kitchen';
    $('kinfo').textContent = (nNew ? nNew + ' new · ' : '') + (nNote ? nNote + ' with notes · ' : '') + 'sorted by when to start cooking';
    const tot = (a) => money(a.reduce((s, x) => s + Number((x.o || x).total || 0), 0));
    if (!can('totals')) { $('s-todo').textContent = ''; $('s-cook').textContent = ''; $('s-ready').textContent = ''; }
    else {
    $('s-todo').textContent = todo.length ? tot(todo) : '';
    $('s-cook').textContent = cook.length ? tot(cook) : '';
    $('s-ready').textContent = ready.length ? tot(ready) : '';
    }
    $('n-todo').textContent = todo.length; $('n-cook').textContent = cook.length; $('n-ready').textContent = ready.length;
    $('l-todo').innerHTML = todo.length ? todo.map((x, i) => ticket(x.o, now, { kind: 'todo', next: i === 0 })).join('') : '<div class="empty">No orders waiting. Nice.</div>';
    $('l-cook').innerHTML = cook.length ? cook.map((o) => ticket(o, now, { kind: 'cook' })).join('') : '<div class="empty">Nothing on the grill.</div>';
    $('l-ready').innerHTML = ready.length ? ready.map((o) => ticket(o, now, { kind: 'ready' })).join('') : '<div class="empty">Nothing waiting for pickup.</div>';
    // cook list
    const need = {}; let paneer = 0, fries = 0, cans = 0, dips = 0;
    todo.map((x) => x.o).concat(cook).forEach((o) => (o.order_items || []).forEach((i) => {
      if (i.patties > 0) { const k = i.patty || 'Patty'; need[k] = (need[k] || 0) + i.patties * i.qty; }
      if (i.menu_item_id === 'paneer') paneer += i.qty;
      if (i.meal) { fries += i.qty; cans += i.qty; }
      if (['fries', 'naga-f', 'loaded'].includes(i.menu_item_id)) fries += i.qty;
      if (i.menu_item_id === 'can') cans += i.qty;
      if (i.menu_item_id === 'dip') dips += i.qty;
    }));
    const rows = Object.keys(need).sort().map((k) => '<div><span>' + esc(k) + ' patties</span><b>' + need[k] + '</b></div>');
    if (paneer) rows.push('<div><span>Paneer slabs</span><b>' + paneer + '</b></div>');
    if (fries) rows.push('<div><span>Fries portions</span><b>' + fries + '</b></div>');
    if (cans) rows.push('<div><span>Cans</span><b>' + cans + '</b></div>');
    if (dips) rows.push('<div><span>Dip pots</span><b>' + dips + '</b></div>');
    $('cooklist').innerHTML = rows.length ? rows.join('') : '<div class="empty">Nothing to cook.</div>';
  }
  // Sales follow Cash up: completed tickets, grouped by London service date.
  let costs = null, rates = null;
  function estimateGoods(o) {
    if (!rates || !o.order_items?.length) return null;
    let total = 0;
    for (const i of o.order_items) {
      const id = i.menu_item_id;
      let price = rates.unit[id] ?? (rates.base[i.patty] + rates.premium[id]);
      if (i.meal) price += rates.meal;
      for (const mod of i.mods || []) {
        const key = mod.trim().toLowerCase();
        if (key.startsWith('extra ')) price += rates.extra[key];
      }
      if (!Number.isInteger(price) || !(i.qty > 0)) return null;
      total += price * i.qty;
    }
    return total;
  }
  const costFor = o => costs ? costs.get(String(o.id)) ?? estimateGoods(o) : null;
  const activeOrder = o => ['new','accepted','cooking','ready'].includes(o.status);
  const pounds = p => money(p / 100);
  function summary(list) {
    const done = list.filter(o => o.status === 'done');
    const sum = rows => rows.reduce((n,o) => n + Math.round(Number(o.total)*100), 0);
    const sales = sum(done);
    const covered = done.filter(o => costFor(o) !== null);
    const missing = done.length - covered.length;
    const next = done.find(o => costFor(o) === null);
    const estimated = covered.filter(o => !costs.has(String(o.id))).length;
    const scope = missing && covered.length ? ' · '+covered.length+' of '+done.length+' orders' : '';
    const known = costs && (!missing || covered.length);
    const goods = done.reduce((n,o) => n + (costFor(o) ?? 0), 0);
    const tile = (title,value) => '<div>'+title+'<strong>'+value+'</strong></div>';
    return '<div class="figures">'+tile('Sales · '+done.length+' done',pounds(sales))+
      tile('Cost of goods'+scope,known ? pounds(goods) : costs ? 'Add costs' : '—')+
      tile('Gross profit'+scope,known ? pounds(sum(covered)-goods) : costs ? 'Pending costs' : '—')+
      tile('Open orders',pounds(sum(list.filter(activeOrder))))+'</div>'+
      (estimated ? '<p>Cost of goods and gross profit include estimates for '+estimated+' of '+done.length+' completed orders. Enter actual costs in Orders to override.</p>' : '')+
      (!costs ? '<p>Cost data unavailable. Check the Kitchen database setup.</p>' :
       missing ? '<p>Costs missing for '+missing+' completed order(s). Profit includes only orders with known or estimated costs.</p>'+
         '<button type="button" class="btn p" data-edit="'+esc(next.id)+'">Add cost for #'+esc(next.number)+' · '+money(next.total)+'</button>' : '')+
      (orders.length >= 1000 ? '<p>Partial totals · 1,000 order limit reached.</p>' : '');
  }

  const editor = $('ticket-editor');
  function editForm(title,html,save) {
    if (!can('customers')) return;
    editor.innerHTML = '<form><h2>'+esc(title)+'</h2>'+html+
      '<p role="alert"></p><div class="bar"><button type="button" class="btn" id="discard">Cancel</button>'+
      '<button class="btn p" type="submit">Save order</button></div></form>';
    const form = editor.querySelector('form');
    const submit = form.querySelector('[type=submit]');
    $('discard').onclick = () => editor.close();
    editor.oncancel = e => { if (submit.disabled) e.preventDefault(); };
    form.onsubmit = async e => {
      e.preventDefault();
      if (submit.disabled || !can('customers')) return;
      submit.disabled = $('discard').disabled = true;
      try {
        const result = await save();
        if (result.error) throw result.error;
        editor.close();
        toast('Order saved');
        await loadAll();
      } catch (err) {
        form.querySelector('[role=alert]').textContent = err.message || 'Check orders before trying again.';
      } finally {
        submit.disabled = false;
        if ($('discard')) $('discard').disabled = false;
      }
    };
    editor.showModal();
  }
  editor.onclose = () => editor.replaceChildren();
  document.addEventListener('click', e => {
    if (!can('customers')) return;
    const id = e.target.closest('[data-edit]')?.dataset.edit;
    if (!id) return;
    const o = orders.find(x => String(x.id) === id);
    if (!o || !costs) return;
    const previous = costs.get(id) ?? null;
    const slot = dayKey(o.slot_at)+'T'+fmtT(o.slot_at);
    editForm('Order #'+o.number,itemsHtml(o)+'<p>Total '+money(o.total)+'</p>'+
      (activeOrder(o) ? '<label>Service time (UK)<input type="datetime-local" required id="edit-slot" value="'+slot+'"></label>'+
      '<label>Kitchen notes<textarea id="edit-notes" maxlength="1000">'+esc(o.notes)+'</textarea></label>' : '')+
      (estimateGoods(o) !== null ? '<p>Estimated cost of goods '+pounds(estimateGoods(o))+' · applies when blank</p>' : '')+
      '<label>Actual cost of goods for this order (£)<input id="edit-cost" type="number" min="0" max="99999" step="0.01" placeholder="Unknown" value="'+
      (previous === null ? '' : (previous/100).toFixed(2))+'"></label><small>Include ingredients and packaging. Leave blank if unknown.</small>', () => {
        const p = {id, previous, status:o.status, original:o.slot_at, before:o.notes ?? null,
          cost:$('edit-cost').value === '' ? null : Math.round($('edit-cost').valueAsNumber*100)};
        if (activeOrder(o) && ($('edit-slot').value !== slot || $('edit-notes').value !== (o.notes || ''))) {
          p.slot = $('edit-slot').value;
          p.notes = $('edit-notes').value;
        }
        return sb.rpc('kitchen_amend',{p});
      });
  });

  $('manual').onclick = () => {
    if (!can('customers')) return;
    const menu = [...C.burgers,...C.sides].filter(i => !C.soldOut.includes(i.id) && !C.comingSoon.includes(i.id));
    const options = values => values.map(v => '<option>'+esc(v)+'</option>').join('');
    const rows = () => [...$('basket').children];
    const price = row => {
      const item = menu[row.querySelector('select').selectedIndex];
      return item.tier ? C.tiers[item.tier][row.querySelector('[name=meal]').checked?'meal':'burger'] : item.price;
    };
    function update() {
      const total = rows().reduce((n,row) => n + Math.round(price(row)*100)*Number(row.querySelector('[name=qty]').value),0);
      $('basket-total').textContent = 'Collection total '+pounds(total);
    }
    function add() {
      const row = document.createElement('fieldset');
      row.innerHTML = '<label>Item<select>'+options(menu.map(i=>i.name))+'</select></label><div></div>'+
        '<label>Quantity<input name="qty" type="number" min="1" max="20" required value="1"></label>'+
        '<button class="btn sm r" type="button">Remove</button>';
      $('basket').append(row);
      const select = row.querySelector('select');
      select.onchange = () => {
        const i = menu[select.selectedIndex];
        row.querySelector('div').innerHTML = i.tier ?
          (i.veg?'':'<label>Patty<select name="patty">'+options(C.patties.map(x=>x.label))+'</select></label>')+
          '<label><input type="checkbox" name="meal"> Meal deal</label>'+
          '<div hidden><label>Fries<select name="fries">'+options(C.fries)+'</select></label><label>Drink<select name="drink">'+options(C.cans)+'</select></label></div>' :
          (i.choose?'<label>Choice<select name="choice">'+options(C[i.choose])+'</select></label>':'');
        const meal = row.querySelector('[name=meal]');
        if (meal) meal.onchange = () => { meal.parentElement.nextElementSibling.hidden = !meal.checked; };
        update();
      };
      select.onchange();
      row.querySelector('button').onclick = () => { row.remove(); update(); };
    }
    editForm('Manual collection', '<label>Customer name<input id="buyer" required maxlength="100"></label>'+
      '<label>Phone<input id="telephone" required type="tel"></label>'+
      '<label>Collection time (UK)<input id="collect" required type="datetime-local"></label>'+
      '<div id="basket"></div><button type="button" id="more" class="btn sm">+ Add item</button>'+
      '<label>Kitchen notes<textarea id="instructions" maxlength="500"></textarea></label><strong id="basket-total"></strong>', () => {
        if (!rows().length) throw Error('Add at least one item.');
        const items = rows().map(row => {
          const i = menu[row.querySelector('select').selectedIndex];
          const field = key => row.querySelector('[name='+key+']');
          const item = {id:i.id,qty:field('qty').valueAsNumber,detail:field('choice')?.value || ''};
          if (i.tier) {
            item.patty = field('patty')?.value || null;
            item.mods = [];
            item.meal = field('meal').checked;
            item.detail = [item.patty,item.meal?'Meal deal: '+field('fries').value+' fries, '+field('drink').value:'Burger only'].filter(Boolean).join(' · ');
          }
          return item;
        });
        return sb.rpc('place_order',{p:{name:$('buyer').value.trim(),phone:$('telephone').value.trim(),
          email:'',marketing:false,mode:'Collection',slot_local:$('collect').value,address:'',postcode:'',
          delivery_fee:0,delivery_miles:null,notes:$('instructions').value.trim(),source:'manual',items}});
      });
    $('more').onclick = add;
    $('basket').oninput = update;
    add();
  };

  function renderOrders() {
    if (!can('customers')) return;
    const q = $('o-q').value.trim().toLowerCase(), today = dayKey(Date.now());
    let list = orders.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (ofilter === 'today') list = list.filter((o) => dayKey(o.slot_at) === today);
    if (ofilter === 'open') list = list.filter((o) => ['new', 'accepted', 'cooking', 'ready'].includes(o.status));
    if (q) list = list.filter((o) => (String(o.number) + ' ' + ((o.customers && o.customers.name) || '') + ' ' + ((o.customers && o.customers.phone) || '')).toLowerCase().includes(q));
    document.querySelectorAll('[data-of]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.of === ofilter)));
    $('running').innerHTML = '<small>Matching orders · created in the last 60 days</small>'+summary(list);
    $('o-table').innerHTML = '<thead><tr><th>#</th><th>When</th><th>Customer</th><th>Mode</th><th>Items</th><th class="n">Total</th><th>Status</th><th>Goods / edit</th></tr></thead><tbody>' +
      (list.length ? list.map((o) => '<tr><td><b>' + esc(o.number) + '</b></td><td>' + fmtD(o.slot_at) + '<br><span class="sub">' + fmtT(o.slot_at) + '</span></td><td>' + esc((o.customers || {}).name) + '<br><span class="sub">' + esc((o.customers || {}).phone) + '</span></td><td>' + esc(o.mode) + '</td><td>' +
        (o.order_items || []).map((i) => esc(i.qty) + '× ' + esc(i.name) + ((i.mods || []).length ? ' <span class="red">(' + esc(i.mods.join(', ')) + ')</span>' : '')).join('<br>') + '</td><td class="n">' + money(o.total) + '</td><td class="st-' + esc(o.status) + '">' + esc(o.status) + '</td><td>' +
        (costs && o.status !== 'cancelled' ? '<button class="btn sm" data-edit="'+esc(o.id)+'">'+
          (costs.has(String(o.id)) ? pounds(costs.get(String(o.id)))+' · ' : estimateGoods(o) !== null ? 'Est. '+pounds(estimateGoods(o))+' · ' : '')+(activeOrder(o)?'Amend':'Cost')+'</button>' : '—')+'</td></tr>').join('')
        : '<tr><td colspan="8" class="empty">No orders yet.</td></tr>') + '</tbody>';
  }
  let csort = { k: 'last_order_at', dir: -1 };
  function renderCustomers() {
    if (!can('customers')) return;
    const q = $('c-q').value.trim().toLowerCase();
    let list = customers.filter((c) => (!mktOnly || c.marketing_consent) && (!q || ((c.name || '') + ' ' + (c.phone || '') + ' ' + (c.email || '')).toLowerCase().includes(q)));
    list.sort((a, b) => { const x = a[csort.k], y = b[csort.k]; return (x > y ? 1 : x < y ? -1 : 0) * csort.dir; });
    const th = (k, l, n) => '<th data-sort="' + k + '"' + (n ? ' class="n"' : '') + '>' + l + (csort.k === k ? (csort.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>';
    $('c-table').innerHTML = '<thead><tr>' + th('name', 'Name') + th('phone', 'Phone') + th('email', 'Email') + th('marketing_consent', 'Marketing') + th('orders', 'Orders', 1) + th('spent', 'Spent', 1) + th('last_order_at', 'Last order') + '</tr></thead><tbody>' +
      (list.length ? list.map((c) => '<tr class="click" data-c="' + esc(c.id) + '"><td><b>' + esc(c.name) + '</b></td><td>' + esc(c.phone) + '</td><td>' + esc(c.email || '') + '</td><td><span class="pill ' + (c.marketing_consent ? 'yes' : '') + '">' + (c.marketing_consent ? 'Opted in' : 'No') + '</span></td><td class="n">' + esc(c.orders) + '</td><td class="n">' + money(c.spent) + '</td><td>' + (c.last_order_at ? fmtD(c.last_order_at) : '') + '</td></tr>').join('')
        : '<tr><td colspan="7" class="empty">No customers yet.</td></tr>') + '</tbody>';
    $('c-table')._list = list;
  }
  function render() {
    if (!role || !can('tabs').includes(tab)) return;
    if (tab === 'kitchen') renderKitchen();
    if (tab === 'orders') renderOrders();
    if (tab === 'customers') renderCustomers();
    if (tab === 'cash') renderCash();
  }
  function tick() { $('clock').textContent = fmtT(Date.now()); if (tab === 'kitchen') renderKitchen(); }
  setInterval(() => { if (!$('app').hidden) tick(); }, 15000);

  /* ---------- events ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('.tab');
    if (t) {
      if(!can('tabs').includes(t.dataset.tab))return;
      tab = t.dataset.tab;
      document.querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
      ['kitchen', 'orders', 'customers', 'mail', 'cash', 'team'].forEach((n) => { $('v-' + n).hidden = n !== tab; });
      if (tab === 'cash') { loadCashup(); return; }
      if (tab === 'mail') { runMail('list'); return; }
      if (tab === 'team') { loadTeam(); return; }
      render(); return;
    }
    const a = e.target.closest('[data-a]');
    if (a) { setStatus(a.dataset.id, a.dataset.a, false, a.dataset.pay || null); return; }
    const mfb = e.target.closest('[data-mf]');
    if (mfb) { mf = mfb.dataset.mf; document.querySelectorAll('[data-mf]').forEach((x) => x.setAttribute('aria-pressed', String(x === mfb))); renderKitchen(); return; }
    const f = e.target.closest('[data-of]');
    if (f) { ofilter = f.dataset.of; renderOrders(); return; }
    const s = e.target.closest('th[data-sort]');
    if (s) { const k = s.dataset.sort; csort = { k, dir: csort.k === k ? -csort.dir : 1 }; renderCustomers(); return; }
    const row = e.target.closest('tr[data-c]');
    if (row) { openCustomer(row.dataset.c); return; }
    if (e.target.id === 'drawer-x') $('drawer').hidden = true;
  });
  let zoom = 1;
  try { zoom = parseFloat(localStorage.getItem('ds-zoom')) || 1; } catch (e) { /* storage unavailable */ }
  const applyZoom = () => { document.documentElement.style.setProperty('--z', zoom); try { localStorage.setItem('ds-zoom', zoom); } catch (e) { /* optional */ } };
  applyZoom();
  $('zp').addEventListener('click', () => { zoom = Math.min(1.5, +(zoom + 0.1).toFixed(1)); applyZoom(); });
  $('zm').addEventListener('click', () => { zoom = Math.max(0.8, +(zoom - 0.1).toFixed(1)); applyZoom(); });
  $('o-q').addEventListener('input', renderOrders);
  $('c-q').addEventListener('input', renderCustomers);
  $('c-mkt').addEventListener('click', (e) => { mktOnly = !mktOnly; e.target.setAttribute('aria-pressed', String(mktOnly)); e.target.classList.toggle('p', mktOnly); renderCustomers(); });
  $('sound').addEventListener('click', (e) => { soundOn = !soundOn; e.target.setAttribute('aria-pressed', String(soundOn)); e.target.textContent = soundOn ? 'Sound on' : 'Sound off'; if (soundOn) beep(); });

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [880, 1175, 880].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.22); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.22 + 0.2);
        o.start(ctx.currentTime + i * 0.22); o.stop(ctx.currentTime + i * 0.22 + 0.21);
      });
    } catch (e) { /* audio blocked */ }
  }

  /* ---------- customer drawer ---------- */
  function openCustomer(id) {
    if (!can('customers')) return;
    const c = customers.find((x) => x.id === id);
    if (!c) return;
    const hist = orders.filter((o) => o.customer_id === id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const dr = $('drawer');
    dr.hidden = false;
    dr.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><h2>' + esc(c.name) + '</h2><button class="btn sm" id="drawer-x">Close</button></div>' +
      '<div class="sub">' + esc(c.phone) + (c.email ? ' · ' + esc(c.email) : '') + '</div>' +
      '<div><span class="pill ' + (c.marketing_consent ? 'yes' : '') + '">' + (c.marketing_consent ? 'Marketing: opted in ' + (c.marketing_consent_at ? fmtD(c.marketing_consent_at) : '') : 'No marketing consent') + '</span></div>' +
      '<div class="cl"><div><span>Orders</span><b>' + esc(c.orders) + '</b></div><div><span>Total spent</span><b>' + money(c.spent) + '</b></div><div><span>Average order</span><b>' + money(c.orders ? c.spent / c.orders : 0) + '</b></div></div>' +
      '<label class="sub">Notes (allergies, preferences)<input id="c-notes" value="' + esc(c.notes || '') + '"></label>' +
      '<button class="btn p sm" id="c-save">Save note</button>' +
      '<h3>Order history</h3><div class="hist">' + (hist.length ? hist.map((o) => '<div class="h"><b>#' + esc(o.number) + '</b> · ' + fmtD(o.slot_at) + ' · ' + money(o.total) + ' · <span class="st-' + esc(o.status) + '">' + esc(o.status) + '</span><br><span class="sub">' + (o.order_items || []).map((i) => esc(i.qty) + '× ' + esc(i.name)).join(', ') + '</span></div>').join('') : '<div class="empty">Only the last 60 days are loaded.</div>') + '</div>';
    $('c-save').onclick = async () => {
      const { error } = await sb.from('customers').update({ notes: $('c-notes').value.trim() || null }).eq('id', id);
      toast(error ? 'Could not save' : 'Saved'); if (!error) loadAll();
    };
  }

  /* ---------- exports ---------- */
  function csv(rows) {
    return rows.map((r) => r.map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\n');
  }
  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  $('c-csv').addEventListener('click', () => {
    if (!can('customers')) return;
    const list = $('c-table')._list || customers;
    download('desismash-customers.csv', csv([['Name', 'Phone', 'Email', 'Marketing consent', 'Consent date', 'Orders', 'Spent', 'First order', 'Last order', 'Notes']].concat(
      list.map((c) => [c.name, c.phone, c.email, c.marketing_consent ? 'yes' : 'no', c.marketing_consent_at || '', c.orders, Number(c.spent).toFixed(2), c.first_order_at || '', c.last_order_at || '', c.notes || '']))));
  });
  $('o-csv').addEventListener('click', () => {
    if (!can('customers')) return;
    download('desismash-orders.csv', csv([['Order', 'Created', 'Slot', 'Customer', 'Phone', 'Mode', 'Postcode', 'Items', 'Subtotal', 'Delivery', 'Total', 'Status', 'Notes']].concat(
      orders.map((o) => [o.number, o.created_at, o.slot_at, (o.customers || {}).name, (o.customers || {}).phone, o.mode, o.postcode || '', (o.order_items || []).map((i) => i.qty + 'x ' + i.name + ((i.mods || []).length ? ' (' + i.mods.join(', ') + ')' : '')).join('; '), o.subtotal, o.delivery_fee, o.total, o.status, o.notes || '']))));
  });
  $('c-mails').addEventListener('click', async () => {
    if (!can('customers')) return;
    const mails = customers.filter((c) => c.marketing_consent && c.email).map((c) => c.email).join(', ');
    try { await navigator.clipboard.writeText(mails); toast(mails ? 'Copied ' + mails.split(',').length + ' emails' : 'No opted-in emails yet'); } catch (e) { toast('Could not copy'); }
  });


  /* ---------- cash up / end of shift ---------- */
  let cuDay = dayKey(Date.now()), cuSaved = null, cuTyped = { float: '', counted: '', terminal: '', notes: '' };
  const num = (v) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; };
  async function loadCashup() {
    if (!can('customers')) return;
    const version = epoch;
    const r = await sb.from('cash_ups').select('*').eq('day', cuDay);
    if (version !== epoch || !can('customers')) return;
    cuSaved = (r.data && r.data[0]) || null;
    if (cuSaved) cuTyped = { float: String(cuSaved.opening_float ?? ''), counted: cuSaved.counted_cash == null ? '' : String(cuSaved.counted_cash), terminal: cuSaved.card_terminal_total == null ? '' : String(cuSaved.card_terminal_total), notes: cuSaved.notes || '' };
    else cuTyped = { float: cuTyped.float || '', counted: '', terminal: '', notes: '' };
    renderCash();
  }
  function dayStats() {
    const dayOrders = orders.filter((o) => dayKey(o.slot_at) === cuDay);
    const done = dayOrders.filter((o) => o.status === 'done');
    const open = dayOrders.filter((o) => ['new', 'accepted', 'cooking', 'ready'].includes(o.status));
    const cancelled = dayOrders.filter((o) => o.status === 'cancelled');
    const total = (a) => a.reduce((s, o) => s + Number(o.total || 0), 0);
    const cash = done.filter((o) => o.payment_method === 'cash'), card = done.filter((o) => o.payment_method === 'card');
    const unrec = done.filter((o) => o.payment_method !== 'cash' && o.payment_method !== 'card');
    const sold = {};
    done.forEach((o) => (o.order_items || []).forEach((i) => { sold[i.name] = (sold[i.name] || 0) + i.qty; }));
    return {
      done, open, cancelled, unrec,
      gross: total(done), cash: total(cash), card: total(card), unrecorded: total(unrec),
      fees: done.reduce((s, o) => s + Number(o.delivery_fee || 0), 0),
      coll: total(done.filter((o) => o.mode === 'Collection')), deliv: total(done.filter((o) => o.mode === 'Delivery')),
      nColl: done.filter((o) => o.mode === 'Collection').length, nDeliv: done.filter((o) => o.mode === 'Delivery').length,
      openValue: total(open), sold: Object.entries(sold).sort((a, b) => b[1] - a[1])
    };
  }
  function renderCash() {
    if (!can('customers')) return;
    const s = dayStats();
    const avg = s.done.length ? s.gross / s.done.length : 0;
    const dlabel = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(cuDay + 'T12:00:00Z'));
    $('cash').innerHTML =
      '<div class="cash-top"><button class="btn sm" id="cu-prev">◀</button><input type="date" id="cu-date" value="' + cuDay + '"><button class="btn sm" id="cu-next">▶</button><button class="btn sm" id="cu-today">Today</button><span class="sub">' + esc(dlabel) + '</span><span class="grow"></span>' +
      (cuSaved ? '<span class="pill yes">Saved ' + fmtT(cuSaved.closed_at) + '</span>' : '<span class="pill">Not saved yet</span>') + '</div>' +
      summary([...s.done,...s.open]) +
      '<div class="bigtotal"><div><div class="lbl">Total takings</div><div class="big">' + money(s.gross) + '</div></div>' +
      '<div class="stat"><span class="lbl">Orders</span><b>' + s.done.length + '</b></div><div class="stat"><span class="lbl">Average order</span><b>' + money(avg) + '</b></div>' +
      '<div class="stat"><span class="lbl">Cancelled</span><b>' + s.cancelled.length + '</b></div></div>' +
      (s.open.length ? '<div class="note"><span class="tag">Open</span><span>' + s.open.length + ' order' + (s.open.length > 1 ? 's' : '') + ' not finished yet (' + money(s.openValue) + '). They are not in the totals until handed over.</span></div>' : '') +
      '<div class="grid2">' +
        '<div class="panelx"><h3>How it was paid</h3>' +
          '<div class="kv"><span>Cash</span><b>' + money(s.cash) + '</b></div><div class="kv"><span>Card</span><b>' + money(s.card) + '</b></div>' +
          '<div class="kv"><span>Not recorded</span><b class="' + (s.unrecorded > 0 ? 'warn' : '') + '">' + money(s.unrecorded) + '</b></div></div>' +
        '<div class="panelx"><h3>Collection and delivery</h3>' +
          '<div class="kv"><span>Collection (' + s.nColl + ')</span><b>' + money(s.coll) + '</b></div><div class="kv"><span>Delivery (' + s.nDeliv + ')</span><b>' + money(s.deliv) + '</b></div>' +
          '<div class="kv"><span>of which delivery fees</span><b>' + money(s.fees) + '</b></div></div>' +
        '<div class="panelx"><h3>Cash drawer</h3>' +
          '<label class="fld">Opening float (£)<input id="cu-float" inputmode="decimal" value="' + esc(cuTyped.float) + '" placeholder="0.00"></label>' +
          '<label class="fld">Cash counted at close (£)<input id="cu-counted" inputmode="decimal" value="' + esc(cuTyped.counted) + '" placeholder="0.00"></label>' +
          '<div class="kv"><span>Expected in drawer</span><b id="cu-exp">£0.00</b></div><div class="kv big"><span>Over / short</span><b id="cu-var">–</b></div>' +
          '<div class="kv big"><span>Cash to bank</span><b id="cu-bank">–</b></div></div>' +
        '<div class="panelx"><h3>Card terminal</h3>' +
          '<label class="fld">Terminal total for the day (£)<input id="cu-term" inputmode="decimal" value="' + esc(cuTyped.terminal) + '" placeholder="From SumUp / Zettle report"></label>' +
          '<div class="kv"><span>Card sales recorded here</span><b>' + money(s.card) + '</b></div><div class="kv big"><span>Difference</span><b id="cu-tvar">–</b></div></div>' +
      '</div>' +
      (s.unrec.length ? '<div class="panelx"><h3>Fix payments not recorded (' + s.unrec.length + ')</h3>' + s.unrec.map((o) => '<div class="fix"><span><b>#' + esc(o.number) + '</b> ' + esc((o.customers || {}).name) + ' · ' + money(o.total) + '</span><span class="btns2" style="width:auto"><button class="btn sm b" data-fixpay="card" data-id="' + esc(o.id) + '">Card</button><button class="btn sm g" data-fixpay="cash" data-id="' + esc(o.id) + '">Cash</button></span></div>').join('') + '</div>' : '') +
      '<div class="grid2"><div class="panelx"><h3>What sold</h3>' + (s.sold.length ? s.sold.slice(0, 12).map(([n, q]) => '<div class="kv"><span>' + esc(n) + '</span><b>' + q + '</b></div>').join('') : '<div class="empty">No finished orders yet.</div>') + '</div>' +
      '<div class="panelx"><h3>Notes</h3><label class="fld">Anything to remember about this shift<input id="cu-notes" value="' + esc(cuTyped.notes) + '" placeholder="e.g. ran out of brioche at 9pm"></label>' +
      '<div class="btns2"><button class="btn p" id="cu-save">Save cash up</button><button class="btn" id="cu-csv">Export day CSV</button></div></div></div>';
    recalcCash();
  }
  function recalcCash() {
    if (!$('cu-float')) return;
    const s = dayStats();
    cuTyped.float = $('cu-float').value; cuTyped.counted = $('cu-counted').value; cuTyped.terminal = $('cu-term').value; cuTyped.notes = $('cu-notes').value;
    const exp = num(cuTyped.float) + s.cash;
    $('cu-exp').textContent = money(exp);
    const v = $('cu-var'), bank = $('cu-bank'), tv = $('cu-tvar');
    if (cuTyped.counted.trim() === '') { v.textContent = '–'; v.className = ''; bank.textContent = '–'; }
    else {
      const diff = num(cuTyped.counted) - exp;
      v.textContent = (diff > 0 ? '+' : diff < 0 ? '−' : '') + money(Math.abs(diff));
      v.className = Math.abs(diff) < 0.005 ? 'ok' : 'bad';
      bank.textContent = money(Math.max(0, num(cuTyped.counted) - num(cuTyped.float)));
    }
    if (cuTyped.terminal.trim() === '') { tv.textContent = '–'; tv.className = ''; }
    else { const d = num(cuTyped.terminal) - s.card; tv.textContent = (d > 0 ? '+' : d < 0 ? '−' : '') + money(Math.abs(d)); tv.className = Math.abs(d) < 0.005 ? 'ok' : 'bad'; }
  }
  async function saveCashup() {
    if (!can('customers')) return;
    const version = epoch;
    const s = dayStats();
    const u = await sb.auth.getUser();
    if (version !== epoch || !can('customers') || u.error || !u.data?.user) return;
    const row = {
      day: cuDay, opening_float: num(cuTyped.float), counted_cash: cuTyped.counted.trim() === '' ? null : num(cuTyped.counted),
      card_terminal_total: cuTyped.terminal.trim() === '' ? null : num(cuTyped.terminal), notes: cuTyped.notes.trim() || null,
      closed_at: new Date().toISOString(), closed_by: (u.data && u.data.user && u.data.user.email) || null,
      snapshot: { gross: s.gross, cash: s.cash, card: s.card, unrecorded: s.unrecorded, orders: s.done.length, cancelled: s.cancelled.length, delivery_fees: s.fees, collection: s.coll, delivery: s.deliv }
    };
    const { error } = await sb.from('cash_ups').upsert(row, { onConflict: 'day' });
    if (error) { toast('Could not save: ' + error.message); return; }
    if (version !== epoch || !can('customers')) return;
    cuSaved = row; toast('Cash up saved for ' + cuDay); renderCash();
  }
  document.addEventListener('input', (e) => { if (e.target.id && e.target.id.indexOf('cu-') === 0 && e.target.id !== 'cu-date') recalcCash(); });
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!can('customers')) return;
    const shift = (n) => { const d = new Date(cuDay + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); cuDay = d.toISOString().slice(0, 10); loadCashup(); };
    if (t.id === 'cu-prev') shift(-1);
    else if (t.id === 'cu-next') shift(1);
    else if (t.id === 'cu-today') { cuDay = dayKey(Date.now()); loadCashup(); }
    else if (t.id === 'cu-save') saveCashup();
    else if (t.id === 'cu-csv') {
      const list = orders.filter((o) => dayKey(o.slot_at) === cuDay);
      download('desismash-' + cuDay + '.csv', csv([['Order', 'Time', 'Customer', 'Mode', 'Status', 'Payment', 'Subtotal', 'Delivery', 'Total']].concat(
        list.map((o) => [o.number, fmtT(o.slot_at), (o.customers || {}).name, o.mode, o.status, o.payment_method, o.subtotal, o.delivery_fee, o.total]))));
    } else if (t.dataset && t.dataset.fixpay) {
      sb.rpc('set_order_payment', { p_id: t.dataset.id, p_payment: t.dataset.fixpay }).then((r) => {
        if (r && r.error) toast('Could not update'); else { const o = orders.find((x) => x.id === t.dataset.id); if (o) o.payment_method = t.dataset.fixpay; renderCash(); loadAll(); }
      });
    }
  });
  document.addEventListener('change', (e) => { if (e.target.id === 'cu-date' && e.target.value) { cuDay = e.target.value; loadCashup(); } });


  /* ---------- team (owner only) ---------- */
  const ROLE_HELP = {
    owner: 'Everything, including the team list',
    manager: 'Orders, customers, cash up, delivery switch',
    counter: 'Kitchen board with order values, takes payments. No customer list, history or cash up',
    kitchen: 'Tickets only: no prices, no phone numbers, no takings',
    driver: 'Delivery tickets only, with address and phone while on the job'
  };
  async function loadTeam() {
    if (role !== 'owner') return;
    const version = epoch;
    const r = await sb.from('staff').select('email,role,created_at').order('created_at');
    if (version !== epoch || role !== 'owner') return;
    staffRows = r.data || [];
    renderTeam();
  }
  function renderTeam() {
    if (role !== 'owner') return;
    const opts = (sel) => Object.keys(ROLE_LABEL).map((x) => '<option value="' + x + '"' + (x === sel ? ' selected' : '') + '>' + ROLE_LABEL[x] + '</option>').join('');
    $('team').innerHTML = '<div class="panelx"><h3>Team</h3><p class="hint">Each person signs in with their own email. They create an account on the sign-in page, then you add their email here with a role.</p>' +
      staffRows.map((s) => '<div class="fix"><span><b>' + esc(s.email) + '</b><br><span class="hint">' + esc(ROLE_HELP[s.role] || '') + '</span></span>' +
        '<span class="btns2" style="width:auto"><select data-staffrole="' + esc(s.email) + '" style="width:auto">' + opts(s.role) + '</select><button class="btn sm r" data-rmstaff="' + esc(s.email) + '">Remove</button></span></div>').join('') + '</div>' +
      '<div class="panelx"><h3>Add someone</h3><label class="fld">Email<input id="tm-email" type="email" placeholder="name@example.com"></label>' +
      '<label class="fld">Role<select id="tm-role">' + opts('kitchen') + '</select></label>' +
      '<button class="btn p" id="tm-add">Add to team</button></div>';
  }
  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (role !== 'owner') return;
    if (t.id === 'tm-add') {
      const email = $('tm-email').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { toast('Enter a valid email'); return; }
      const { error } = await sb.from('staff').insert({ email, role: $('tm-role').value });
      toast(error ? 'Could not add: ' + error.message : 'Added ' + email); loadTeam();
    } else if (t.dataset && t.dataset.rmstaff) {
      const { error } = await sb.from('staff').delete().eq('email', t.dataset.rmstaff);
      toast(error ? error.message : 'Removed'); loadTeam();
    }
  });
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (role !== 'owner') return;
    if (t.dataset && t.dataset.staffrole) {
      const { error } = await sb.from('staff').update({ role: t.value }).eq('email', t.dataset.staffrole);
      toast(error ? error.message : 'Role updated'); loadTeam();
    }
  });

  const mail = document.createElement('section');
  mail.id='v-mail'; mail.hidden=true;
  $('v-team').before(mail);
  document.querySelector('[data-tab=team]').insertAdjacentHTML('beforebegin','<button class="tab" hidden role="tab" data-tab="mail" aria-selected="false">Marketing</button>');
  mail.innerHTML=`<style>
  .tabs{flex-wrap:wrap}
  #v-mail{max-width:1180px;margin:auto}
  #v-mail .rowm{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between}
  #v-mail .boxm{background:var(--card);border:1px solid var(--line);padding:18px;border-radius:16px;min-width:0}
  #v-mail label{display:block;margin:12px 0;font-weight:bold}
  #v-mail :is(input,select,textarea){display:block;margin-top:6px;width:100%;padding:12px;border:1px solid var(--line);background:#130f0e;color:#fff;border-radius:10px;font:inherit;font-weight:400}
  #v-mail button:disabled{opacity:.48;cursor:default}
  #m-preview{background:#fff5e9;color:#241913;font:17px/1.5 Arial;padding:28px;border-radius:14px;overflow-wrap:anywhere}
  #m-preview p{white-space:pre-wrap}
  #m-history button{width:100%;margin:4px 0;overflow-wrap:anywhere;text-align:left}
  #m-status{color:var(--brand2);min-height:1.5em}
  #m-work{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
  @media(max-width:800px){#m-work{grid-template-columns:1fr}}
  </style>
  <div class="rowm"><h2>Email marketing</h2><div><button class="btn" id="m-refresh">Refresh</button> <button class="btn p" id="m-new">New campaign</button></div></div>
  <div id="m-metrics" class="figures"></div><small id="m-info"></small>
  <p role="status" id="m-status"></p>
  <div id="m-work">
  <div class="boxm"><div class="rowm"><b>Campaign editor</b><select aria-label="Start from template" id="m-template"><option value="">Choose a template</option><option>Weekend menu</option><option>Welcome</option><option>Win back</option></select></div>
  <label>Audience<select id="m-segment"></select></label>
  <label>Subject<input id="m-subject" maxlength="120" placeholder="Give your email a subject"></label>
  <label>Message<textarea id="m-body" rows="7" maxlength="4000" placeholder="Write your message here"></textarea></label>
  <div class="rowm"><button class="btn" id="m-save">Save draft</button><button class="btn" id="m-test">Test to myself</button><button class="btn p" id="m-send">Review &amp; send</button></div></div>
  <div class="boxm"><b>Live preview</b><hr><div id="m-preview"><b style="color:#b63904">DESISMASH</b><h1 id="m-title"></h1><p id="m-copy"></p><p><a style="display:inline-block;padding:12px 22px;background:#ff820e;color:#19120e;border-radius:26px" href="https://www.desismash.co.uk/" target="_blank" rel="noopener">View the menu</a></p><small>DesiSmash by Chef Hass · You opted in to DesiSmash emails. <u>Unsubscribe</u></small></div></div></div>
  <h3>Campaign history</h3><div id="m-history"></div>`;
  const m=k=>$('m-'+k);
  let overview=null, draft=null, dirty=false, busy=false;
  const templates=[
    ['Weekend menu','Your weekend smash fix','From the OG Smash to the Naga Firecracker, pick your favourite and check the latest collection and delivery slots.',0],
    ['Welcome','Welcome to DesiSmash','Thanks for joining us. Explore our menu and find your first favourite. See you soon!\n\nChef Hass',3],
    ['Win back','Fancy another smash?','It’s been a while. Come back for an old favourite or try something different this time.',2]
  ];
  function preview(){
    m('title').textContent=m('subject').value||'Your subject';
    m('copy').textContent=m('body').value||'Your email will appear here.';
    const n=overview?.counts[m('segment').selectedIndex]||0;
    m('send').textContent='Review & send ('+n+')';
    m('send').disabled=busy||!overview?.ready||!n||n>25;
    m('test').disabled=busy||!overview?.ready;
    m('save').disabled=busy||!overview;
  }
  function editMail(c){
    if(dirty&&!confirm('Discard unsaved changes?'))return;
    draft=c?.state==='draft'?c:null;
    m('subject').value=c?.subject||'';m('body').value=c?.body||'';
    m('segment').value=c?.segment||'Everyone';
    m('status').textContent=c&&!draft?'Editing a new copy.':'';
    dirty=!!c&&!draft;preview();
  }
  async function callMail(body){
    const r=await sb.functions.invoke('kitchen-mail',{body});
    if(r.error||r.data?.error)throw Error(r.data?.error||'Marketing unavailable. Refresh and try again.');
    return r.data;
  }
  async function refreshMail(){
    const version = epoch;
    const data=await callMail({action:'list'});
    if (version !== epoch || !can('customers')) return;
    overview=data;
    const prev=m('segment').value;
    m('segment').replaceChildren(...data.segments.map((s,i)=>new Option(s+' · '+data.counts[i],s)));
    if(prev)m('segment').value=prev;
    m('metrics').innerHTML=data.segments.map((s,i)=>'<div>'+esc(s)+'<strong>'+data.counts[i]+'</strong></div>').join('');
    m('info').textContent='Unique opted-in emails only · Up to 25 per campaign · '+(data.ready?'Sender configured. Send yourself a test first.':'Sending off. Set RESEND_API_KEY and MARKETING_FROM in Supabase Edge Function secrets.');
    m('history').textContent=data.campaigns.length?'':'No campaigns yet. Save your first draft above.';
    for(const c of data.campaigns){
      const b=document.createElement('button');b.className='btn rowm';
      b.innerHTML='<span>'+esc(c.subject)+' · '+esc(c.segment)+'</span><small>'+new Date(c.updated).toLocaleDateString('en-GB')+' · '+esc(c.state)+' · '+c.accepted+' accepted · '+c.failed+' unsuccessful · '+(c.state==='draft'?'Edit':'Copy')+'</small>';
      b.onclick=()=>{editMail(c);m('subject').focus()};m('history').append(b);
    }
  }
  async function runMail(action){
    if(busy||!can('customers'))return;
    const version = epoch;
    busy=true;mail.querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=true);
    m('status').textContent='Working…';
    let message='';
    try{
      if(action!=='list'){
        const subject=m('subject').value.trim(),body=m('body').value.trim(),segment=m('segment').value;
        if(!subject||!body)throw Error('Enter a subject and message.');
        const count=overview.counts[m('segment').selectedIndex];
        if(action==='send'&&!confirm('Send “'+subject+'” to '+count+' opted-in addresses in '+segment+' now? This cannot be undone.')){m('status').textContent='Send cancelled.';return}
        const saved = await callMail({action:'save',id:draft?.id,updated:draft?.updated,subject,body,segment});
        if (version !== epoch || !can('customers')) return;
        draft=saved.campaign;
        dirty=false;message='Draft saved.';
        if(action!=='save'){
          const result=await callMail({action,id:draft.id,updated:draft.updated,confirm:count});
          if (version !== epoch || !can('customers')) return;
          message=(action==='test'?'Test email':'Campaign')+' · '+result.accepted+' accepted by provider · '+result.failed+' unsuccessful.';
          if(action==='send')editMail(null);
        }
      }
      if (version !== epoch || !can('customers')) return;
      await refreshMail(); if (version === epoch) m('status').textContent=message;
    }catch(e){m('status').textContent=e.message}
    finally{busy=false;mail.querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=false);preview()}
  }
  mail.oninput=()=>{dirty=true;preview()};
  m('template').onchange=()=>{
    const t=templates.find(t=>t[0]===m('template').value);
    if(t&&overview&&(!m('body').value||confirm('Replace the current subject and message?'))){
      m('subject').value=t[1];m('body').value=t[2];m('segment').selectedIndex=t[3];dirty=true;preview();
    }
    m('template').value='';
  };
  m('new').onclick=()=>editMail(null);
  m('refresh').onclick=()=>runMail('list');
  for(const k of ['save','test','send'])m(k).onclick=()=>runMail(k);

  sb.auth.onAuthStateChange((ev) => {
    // Never await Auth or Data API calls inside the SDK's auth callback.
    if (ev === 'PASSWORD_RECOVERY') { showReset(); return; }
    if (ev === 'SIGNED_OUT') { setRecovery(false); showLogin($('login-msg').hidden ? '' : $('login-msg').textContent); return; }
    if (['SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(ev) && !loginBusy && !blocked && !recoveryMode) {
      setTimeout(() => { if (!blocked && !recoveryMode) enter(); }, 0);
    }
  });
  // Recovery links must never open the dashboard before the reset flow is completed.
  if (recoveryMode) showReset(); else if (blocked) showLogin(); else enter();
})();
