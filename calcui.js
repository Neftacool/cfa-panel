/* Calculadora BA II Plus en pantalla: botón flotante 🧮 (arrastrable) y teclado en la mitad inferior.
   El motor vive en calc.js; aquí solo se dibuja y se guarda su estado en este dispositivo. */
'use strict';
const CALC_KEY = 'cfa-calc', CALC_BTN_KEY = 'cfa-calc-btn';
let calcEngine = null, calcOpen = false, calcDrag = null;

/* Tamaño: s vale 1 en el tamaño de siempre (el mínimo). En el celular la calculadora crece hacia arriba hasta 80% del alto;
   en la computadora flota y crece en proporción hasta 85% del alto. Todo (teclas y letras) escala con --cs.
   El tamaño y el lugar se guardan en este dispositivo. */
const CALC_SIZE_KEY = 'cfa-calc-size', CALC_POS_KEY = 'cfa-calc-pos', CALC_W = 360;
let calcS = 1;
const calcWide = () => typeof window.matchMedia === 'function' && window.matchMedia('(min-width:760px)').matches;
function calcLimits(H, W, wide){
  const base = Math.min(0.52 * H, 430);
  const max = wide ? Math.min(2, 0.85 * H / base, 0.9 * W / CALC_W) : 0.8 * H / base;
  return {base, max:Math.max(1, max)};
}
function calcClamp(s, H, W, wide){ return Math.min(calcLimits(H, W, wide).max, Math.max(1, Number.isFinite(s) ? s : 1)); }
function calcApply(s){
  const H = window.innerHeight, W = window.innerWidth, wide = calcWide();
  calcS = calcClamp(s, H, W, wide);
  const st = document.documentElement.style;
  st.setProperty('--calch', (calcLimits(H, W, wide).base * calcS).toFixed(1) + 'px');
  st.setProperty('--calcw', (CALC_W * calcS).toFixed(1) + 'px');
  st.setProperty('--cs', calcS.toFixed(3));
}
function calcSaved(){ return parseFloat(localStorage.getItem(CALC_SIZE_KEY)); }
/* En la computadora vuelve a su lugar guardado; en el celular siempre va abajo. */
function calcPlace(){
  const box = document.getElementById('calc');
  if (!box) return;
  let spot = null;
  if (calcWide()){ try { spot = JSON.parse(localStorage.getItem(CALC_POS_KEY)); } catch (e) { spot = null; } }
  placeFloat(spot && typeof spot.x === 'number' && typeof spot.y === 'number' ? spot : null, box);
}
/* Franja de arriba: en el celular, arrastrarla cambia el alto; en la computadora la mueve. El borde de arriba (computadora) cambia el tamaño. */
function calcBindDrag(box){
  const head = box.querySelector('.calc-head'), edge = box.querySelector('.calc-edge');
  let g = null;
  const down = e => {
    if (e.button || !e.isPrimary || e.target.closest('[data-ck-close]')) return;
    const r = box.getBoundingClientRect();
    g = {mode:(e.currentTarget === edge || !calcWide()) ? 'size' : 'move', x:e.clientX, y:e.clientY, dx:e.clientX - r.left, dy:e.clientY - r.top, h:r.height, left:r.left, bottom:r.bottom, moved:false, spot:null, size:false};
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* sin captura también funciona */ }
    e.preventDefault();
  };
  const move = e => {
    if (!g || !e.isPrimary || (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 3)) return;   // menos de 3 px es un toque
    g.moved = true;
    const page = document.documentElement, wide = calcWide();
    if (g.mode === 'move'){
      g.spot = floatSpot(e.clientX - g.dx, e.clientY - g.dy, box.offsetWidth, box.offsetHeight, page.clientWidth, page.clientHeight);
      placeFloat(g.spot, box);
    } else {
      calcApply((g.h + g.y - e.clientY) / calcLimits(window.innerHeight, window.innerWidth, wide).base);
      g.size = true;
      if (wide){   // la orilla de abajo y la de la izquierda se quedan donde están
        g.spot = floatSpot(g.left, g.bottom - box.offsetHeight, box.offsetWidth, box.offsetHeight, page.clientWidth, page.clientHeight);
        placeFloat(g.spot, box);
      }
    }
  };
  const up = () => {
    if (!g) return;
    try {
      if (g.size) localStorage.setItem(CALC_SIZE_KEY, calcS.toFixed(3));
      if (g.spot) localStorage.setItem(CALC_POS_KEY, JSON.stringify(g.spot));
    } catch (err) { /* sin espacio: se pierde solo el guardado */ }
    g = null;
  };
  [head, edge].forEach(el => { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
}

function calcGet(){
  if (!calcEngine){
    try { calcEngine = Calc.create(localStorage.getItem(CALC_KEY) || undefined); } catch (e) { calcEngine = Calc.create(); }   // create() lee el texto guardado
  }
  return calcEngine;
}
/* ¿Hay una pregunta en pantalla? Solo entonces sale el botón (no en pausa, resultados ni formularios). */
function calcWanted(){
  if (typeof ui === 'undefined' || (ui.page !== 'practicar' && ui.page !== 'mocks')) return false;
  const viewer = document.getElementById('viewer');
  if (viewer && !viewer.hidden) return false;
  return !!document.querySelector('#app .card.play div.stem');
}
function calcKeys(){
  const rows = Calc.LAYOUT, out = [];
  rows.forEach((row, r) => row.forEach(([id, face, second], c) => {
    if (r === 8 && id === 'EQ') return;            // «=» ocupa dos filas
    const tall = id === 'EQ';
    const kind = id === '2ND' ? 'k2' : /^\d$|^DOT$|^NEG$/.test(id) ? 'kn' : /^(DIV|MUL|SUB|ADD|EQ)$/.test(id) ? 'ko' : /^(CPT|ENTER|UP|DOWN|ONOFF|BKSP|CE)$/.test(id) ? 'kc' : /^(N|I\/Y|PV|PMT|FV|CF|NPV|IRR)$/.test(id) ? 'kf' : 'kg';
    out.push(`<button class="ck ${kind}${tall ? ' tall' : ''}" data-ck="${id}" style="grid-row:${r + 1}${tall ? ' / span 2' : ''};grid-column:${c + 1}" aria-label="${esc(face || '=')}${second ? ', 2ND ' + esc(second) : ''}">${second ? `<small>${esc(second)}</small>` : ''}<span>${esc(face || '=')}</span></button>`);
  }));
  return out.join('');
}
function calcScreen(){
  const w = calcGet().view(), ind = (w.ind || []).map(i => `<i>${esc(i)}</i>`).join('');
  return `<div class="cd-ind">${ind}</div><div class="cd-top">${esc(w.top || '')}</div><div class="cd-main">${esc(w.main || '0')}</div>`;
}
function calcPaint(){
  const el = document.getElementById('calcScreen');
  if (el) el.innerHTML = calcScreen();
}
function calcBuild(){
  let box = document.getElementById('calc');
  if (box) return box;
  box = document.createElement('div');
  box.id = 'calc'; box.hidden = true;
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Calculadora BA II Plus');
  box.innerHTML = `<div class="calc-edge" aria-hidden="true"></div><div class="calc-head"><i class="calc-grip" aria-hidden="true"></i><b>BA II Plus</b><button class="calc-x" data-ck-close aria-label="Cerrar la calculadora">✕</button></div>
    <div id="calcScreen" class="calc-screen" aria-live="polite"></div><div class="calc-pad">${calcKeys()}</div>`;
  document.body.appendChild(box);
  calcBindDrag(box);
  box.addEventListener('click', e => {
    if (e.target.closest('[data-ck-close]')) return calcClose();
    const b = e.target.closest('[data-ck]');
    if (!b) return;
    const k = b.dataset.ck;
    if (k === 'ONOFF') return calcClose();
    calcPress(k);
    calcPaint();
  });
  return box;
}
/* Una tecla: la calculadora conserva memorias, TVM y flujos en este dispositivo (se borran al salir) */
function calcPress(k){
  const c = calcGet();
  try { c.press(k); } catch (err) { /* una tecla rara no debe romper el panel */ }
  try { localStorage.setItem(CALC_KEY, c.save()); } catch (err) { /* sin espacio: se pierde solo el guardado */ }
}
function calcSetOpen(on){
  calcOpen = on;
  const box = calcBuild();
  box.hidden = !on;
  document.body.classList.toggle('calc-open', on);
  if (on){ calcApply(calcSaved()); calcPlace(); calcPaint(); }
  drawCalc();
}
function calcClose(){ calcSetOpen(false); }
function drawCalc(){
  const btn = document.getElementById('calcBtn');
  if (!btn) return;
  const want = calcWanted();
  if (!want && calcOpen){ calcOpen = false; const box = document.getElementById('calc'); if (box) box.hidden = true; document.body.classList.remove('calc-open'); }
  btn.hidden = !want || calcOpen;
  if (want && calcDrag && !calcDrag.grab) placeFloat(calcDrag.places()[calcView()], btn);
}
const calcView = () => 'paginas';
/* Teclado: con la calculadora abierta, los números y operadores del teclado (también el numérico) pulsan sus teclas. */
const CALC_KB = {'.':'DOT', ',':'DOT', '+':'ADD', '-':'SUB', '*':'MUL', '/':'DIV', 'Enter':'EQ', '=':'EQ', 'Backspace':'BKSP', 'Delete':'CE', 'c':'CE', 'C':'CE', '(':'LP', ')':'RP', '^':'POW', '%':'%'};
const CALC_PAD = {NumpadAdd:'ADD', NumpadSubtract:'SUB', NumpadMultiply:'MUL', NumpadDivide:'DIV', NumpadDecimal:'DOT', NumpadEnter:'EQ', NumpadComma:'DOT'};
/* Primero lo que dice la tecla; si no sirve (otra distribución, Bloq Num apagado), su posición física en el teclado numérico. */
function calcKeyFor(k, code){
  if (/^\d$/.test(k)) return k;
  if (CALC_KB[k]) return CALC_KB[k];
  if (typeof code === 'string'){
    const m = /^Numpad(\d)$/.exec(code);
    if (m) return m[1];
    return CALC_PAD[code] || null;
  }
  return null;
}
function calcKeyboard(e){
  if (!calcOpen || e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target && e.target.tagName;
  if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
  if (e.key === 'Escape'){ e.preventDefault(); return calcClose(); }
  const id = calcKeyFor(e.key, e.code);
  if (!id) return;
  e.preventDefault();   // que Enter no vuelva a pulsar el último botón con foco
  calcPress(id);
  calcPaint();
  const b = document.querySelector(`#calc [data-ck="${id}"]`);   // la tecla se ve pulsada un instante
  if (b){ b.classList.add('kb'); setTimeout(() => b.classList.remove('kb'), 120); }
}
function bindCalc(){
  const btn = document.getElementById('calcBtn');
  if (!btn || calcDrag) return;
  calcDrag = makeDraggable(btn, CALC_BTN_KEY, calcView);
  btn.addEventListener('click', () => calcSetOpen(true));
  window.addEventListener('keydown', calcKeyboard, true);   // en la captura: ningún otro elemento se lo queda
  window.addEventListener('resize', () => { if (calcOpen){ calcApply(calcS); calcPlace(); } });
}
