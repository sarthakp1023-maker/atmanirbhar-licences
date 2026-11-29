// A small always-visible calculator (＋ − × ÷) for the metal shop: on the Bill page, in the cut pop-up and in Receive material.
// "Put in box" writes the answer into the number box that was tapped last inside `scope`.
//   mountCalc(box, { key, scope })   key = remembers what was typed while the page redraws
const KEYS = ['7', '8', '9', '÷', '(', ')', '⌫', '4', '5', '6', '×', '−', '+', 'C', '1', '2', '3', '0', '00', '.', '='];   // 7 across, 3 rows
const KEYS_TALL = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '00', '.', '+', '(', ')', '⌫', 'C', '='];        // 4 across, for the panel beside a pop-up
const memory = new Map();          // key → { expr, target }

/** Works out an expression such as "6000÷3+12.5×(2−1)". Returns a number, or null if it is not complete or not valid. No eval. */
export function calculate(text) {
  const src = String(text).replace(/\s+/g, ''), toks = src.match(/\d+\.?\d*|\.\d+|[+−×÷()]/g) || [];
  if (!toks.length || toks.join('') !== src) return null;
  let i = 0;
  const peek = () => toks[i], next = () => toks[i++];
  function factor() {
    const t = next();
    if (t === '−') { const v = factor(); return v == null ? null : -v; }
    if (t === '+') return factor();
    if (t === '(') { const v = sum(); return next() === ')' ? v : null; }
    return t !== undefined && /^[\d.]/.test(t) ? Number(t) : null;
  }
  function product() {
    let v = factor();
    while (v != null && (peek() === '×' || peek() === '÷')) { const op = next(), r = factor(); if (r == null) return null; v = op === '×' ? v * r : v / r; }
    return v;
  }
  function sum() {
    let v = product();
    while (v != null && (peek() === '+' || peek() === '−')) { const op = next(), r = product(); if (r == null) return null; v = op === '+' ? v + r : v - r; }
    return v;
  }
  const v = sum();
  return v == null || i !== toks.length || !Number.isFinite(v) ? null : Math.round(v * 1e6) / 1e6;
}
export const show = n => (n == null ? '' : String(Math.round(n * 1000) / 1000));
const isNumBox = el => el instanceof HTMLInputElement && !el.readOnly && !el.disabled && (el.type === 'number' || ['numeric', 'decimal'].includes(el.dataset.npMode ?? el.inputMode));
const nameOf = el => (el.closest('label')?.childNodes[0]?.textContent || el.getAttribute('aria-label') || el.placeholder || 'box').trim().slice(0, 28);

export function mountCalc(box, { key = 'calc', scope = document, startShut = false, big = false, tall = false } = {}) {
  const st = memory.get(key) || { expr: '', target: null, shut: startShut }; memory.set(key, st);
  if (st.target && !st.target.isConnected) st.target = null;
  box.classList.add('calc'); box.classList.toggle('big', big || tall); box.classList.toggle('tall', tall); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Calculator');
  box.innerHTML = `<div class="calc-top"><button type="button" class="calc-title" data-ck="toggle" aria-label="Show or hide the calculator keys">🧮 Calculator <span class="calc-arrow"></span></button><div class="calc-disp"><span class="calc-expr"></span><b class="calc-ans"></b></div>
    <button type="button" class="btn sm pri calc-put" data-ck="put" disabled>Put in box</button></div>
    <div class="calc-keys">${(tall ? KEYS_TALL : KEYS).map(k => `<button type="button" data-ck="${k}"${'÷×−+='.includes(k) ? ' class="op"' : ''}>${k}</button>`).join('')}</div>`;
  const exprEl = box.querySelector('.calc-expr'), ansEl = box.querySelector('.calc-ans'), put = box.querySelector('.calc-put');
  function draw() {
    box.classList.toggle('shut', !!st.shut && !big && !tall); box.querySelector('.calc-arrow').textContent = st.shut ? '▸' : '▾';
    const v = calculate(st.expr);
    exprEl.textContent = st.expr || '0'; ansEl.textContent = v != null && /[+−×÷(]/.test(st.expr) ? '= ' + show(v) : '';
    const t = st.target && st.target.isConnected && st.target.offsetParent !== null ? st.target : null;
    put.disabled = !t || v == null || v < 0; put.textContent = t ? 'Put in: ' + nameOf(t) : 'Put in box'; put.title = t ? '' : 'Tap a number box first, then press this';
  }
  function press(k) {
    if (k === 'toggle') st.shut = !st.shut;
    else if (k === 'C') st.expr = '';
    else if (k === '⌫') st.expr = st.expr.slice(0, -1);
    else if (k === '=') { const v = calculate(st.expr); if (v != null) st.expr = show(v).replace('-', '−'); }
    else if (k === 'put') {
      const v = calculate(st.expr), t = st.target; if (v == null || v < 0 || !t?.isConnected) return;
      const whole = t.step === '1' || (t.dataset.npMode ?? t.inputMode) === 'numeric';
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, String(whole ? Math.round(v) : Math.round(v * 1000) / 1000));
      t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
      t.dispatchEvent(new CustomEvent('calc-set', { bubbles: true }));       // tells an on-screen number keypad that the box changed
    }
    else if (st.expr.length < 40) st.expr += k;
    draw();
  }
  // keys act on press and never take the cursor out of the box being filled
  box.addEventListener('pointerdown', e => { const b = e.target.closest('[data-ck]'); if (!b || b.disabled) return; e.preventDefault(); press(b.dataset.ck); });
  box.addEventListener('mousedown', e => e.preventDefault());
  if (!scope._calcBound) {
    scope._calcBound = new Set();
    scope.addEventListener('focusin', e => { if (isNumBox(e.target) && !e.target.closest('.calc')) for (const f of scope._calcBound) f(e.target); });
  }
  const onFocus = el => { if (!box.isConnected) return scope._calcBound.delete(onFocus); if (scope === document ? !el.closest('#modalRoot') || box.closest('#modalRoot') : true) { st.target = el; draw(); } };
  scope._calcBound.add(onFocus);
  draw();
}

/**
 * A calculator that stands BESIDE a pop-up (to its left), so nothing in the pop-up has to be scrolled to reach it.
 * wrap = the pop-up's backdrop element. If the screen has no room beside the pop-up (phone, upright tablet), `inlineBox`
 * gets a "Calculator" button instead, which calls openPopup() to show the calculator on top.
 */
export function sideCalc(wrap, inlineBox, { key, openPopup }) {
  const modal = wrap.querySelector('.modal'); if (!modal) return;
  const side = document.createElement('div'); side.className = 'calc-side'; wrap.appendChild(side);
  mountCalc(side, { key, scope: wrap, tall: true });
  if (inlineBox) { inlineBox.innerHTML = '<button type="button" class="btn calc-inline-btn">🧮 Calculator</button>'; inlineBox.firstChild.onclick = () => openPopup?.(); }
  const W = 300;
  const place = () => {
    if (!wrap.isConnected) return removeEventListener('resize', place);
    const r = modal.getBoundingClientRect(), fits = r.left - 12 - W >= 8;
    side.hidden = !fits; if (inlineBox) inlineBox.hidden = fits;
    if (fits) { side.style.left = Math.round(r.left - 12 - W) + 'px'; side.style.top = Math.round(Math.max(8, Math.min(r.top, innerHeight - side.offsetHeight - 8))) + 'px'; }
  };
  addEventListener('resize', place); place(); requestAnimationFrame(place);
}
