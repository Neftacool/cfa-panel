/* Calculadora BA II Plus en pantalla: botón flotante 🧮 (arrastrable) y teclado en la mitad inferior.
   El motor vive en calc.js; aquí solo se dibuja y se guarda su estado en este dispositivo. */
'use strict';
const CALC_KEY = 'cfa-calc', CALC_BTN_KEY = 'cfa-calc-btn';
let calcEngine = null, calcOpen = false, calcDrag = null;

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
  box.innerHTML = `<div class="calc-head"><b>BA II Plus</b><button class="calc-x" data-ck-close aria-label="Cerrar la calculadora">✕</button></div>
    <div id="calcScreen" class="calc-screen" aria-live="polite"></div><div class="calc-pad">${calcKeys()}</div>`;
  document.body.appendChild(box);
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
  if (on) calcPaint();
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
function bindCalc(){
  const btn = document.getElementById('calcBtn');
  if (!btn || calcDrag) return;
  calcDrag = makeDraggable(btn, CALC_BTN_KEY, calcView);
  btn.addEventListener('click', () => calcSetOpen(true));
}
