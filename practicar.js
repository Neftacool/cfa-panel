/* Practicar: tarjetas del día, ejercicios por tema, ritmo, Mock Exams y parciales. */
'use strict';
const CARDS = window.CARD_DATA, MOCKS = window.MOCK_DATA;   // MOCKS: {k de área: {modules, questions}}
const SEC_PER_Q = 90, LETTERS = ['A', 'B', 'C'];
const cardById = new Map(CARDS.map(c => [c.id, c]));
const MOCKQ = new Map();
AREA_KEYS.forEach(a => MOCKS[a].questions.forEach(q => MOCKQ.set(q.id, Object.assign({area:a, mock:true}, q))));
const exercise = c => ({id:c.id, area:c.a, lm:c.lm, los:c.h, q:c.q, opts:c.o, ans:c.c, exp:c.e, x:c.x});
function question(id){ return MOCKQ.get(id) || (cardById.has(id) && cardById.get(id).t === 'm' ? exercise(cardById.get(id)) : null); }

const pr = {tab:'tarjetas', area:'q', lm:0, n:10, pick:null};   // pick = «Elegir LMs» de un mock
let run = null;          // sesión abierta (mock, parcial, tema, ritmo o repaso de errores)
let ticker = null;

const money = h => h.replace(/&#36;/g, '<span class="usd">&#36;</span>');
function typeset(el){
  if (window.renderMathInElement) renderMathInElement(el, {delimiters:[{left:'$$', right:'$$', display:true}, {left:'$', right:'$', display:false}], ignoredClasses:['usd'], throwOnError:false});
}
function shuffle(a){ for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const clockText = s => `${Math.floor(s / 60)}:${pad(s % 60)}`;

/* ---------- protección de mocks y parciales ---------- */
const mockDone = a => !!done[a + '-mock'];
const PARCIALES = {1:{areas:['q', 'e', 'c', 'f'], each:15}, 2:{areas:['eq', 'fi', 'p'], each:20}, 3:{areas:['d', 'a', 'et'], each:20}};
const showable = id => { const q = question(id); return !!q && (!q.mock || mockDone(q.area)); };
const locked = n => PARCIALES[n].areas.filter(a => !mockDone(a));
function parcialIds(n){
  if (locked(n).length) return [];
  const p = PARCIALES[n];
  return p.areas.flatMap(a => shuffle(MOCKS[a].questions.map(q => q.id)).slice(0, p.each));
}
/* El segundo intento de Quant tiene su propia tarea */
function mockTask(a, today){
  const second = TASK.get(a + '-mock2');
  return second && done[a + '-mock'] && today >= second.date ? second.k : a + '-mock';
}

/* ---------- reportes (⚑) ---------- */
let flagging = null, flagDraft = '', revTab = 'cambios';
const reported = id => (reports[id] || {}).estado === 'pendiente';
/* La corrección de un reporte se aplica encima de la pregunta, hasta que pase a su fuente */
function applyFixes(){
  for (const [id, r] of Object.entries(reports)){
    const c = r.parche && (cardById.get(id) || MOCKQ.get(id));
    if (c) Object.assign(c, r.parche);
  }
}
const flagBtn = id => reported(id) ? '<span class="muted small">⚑ Reportada</span>'
  : `<button class="flag" data-flag="${id}" aria-label="Reportar un problema" title="Reportar un problema">⚑</button>`;
const flagBox = id => flagging !== id ? '' : `<div class="flagbox"><textarea id="flagText" rows="3" placeholder="Opcional: qué está mal o cómo debería decir" aria-label="Qué está mal">${esc(flagDraft)}</textarea>
  <div class="row"><button class="btn primary" data-act="sendFlag">Reportar</button><button class="btn" data-act="cancelFlag">Cancelar</button></div>
  <p class="muted small">No vuelve a salir hasta que se revise y no cuenta como error.</p></div>`;
function sendFlag(){
  const id = flagging, q = id && (cardItem(id) || question(id));
  if (!q) return;
  const a = q.a || q.area, old = reports[id] || {}, kept = old.parche ? {parche:old.parche, slide_pendiente:old.slide_pendiente} : {};
  reports[id] = Object.assign(kept, {at:new Date().toISOString(), date:todayStr(), texto:flagDraft.trim(), estado:'pendiente', a, lm:q.lm, q:q.q, o:q.o || q.opts, c:q.c === undefined ? q.ans : q.c});
  persist('reportes');
  flagging = null; flagDraft = ''; answered = null;
  const d = cardState.day, failed = !!d && d.again.includes(id);
  if (failed){                      // ya contada como fallada hoy: se descuenta
    d.again = d.again.filter(x => x !== id); d.seen--; d.total--;
    const acc = (cardState.acc[a] || [0, 0]).slice(); acc[1] = Math.max(0, acc[1] - 1); cardState.acc[a] = acc;
  } else if (d && d.queue.includes(id)){ d.queue = d.queue.filter(x => x !== id); d.total--; }
  if (failed || (practice.hist[id] || {}).last === 0){
    delete practice.hist[id]; delete practice.why[id]; delete cardState.s[id]; persist('practice');
  }
  if (d && !d.queue.length && !d.again.length && d.total > 0) cardsDone(todayStr());
  persist('cards');
  if (run && !run.over){
    const i = run.ids.indexOf(id);
    if (i >= 0){ run.ids.splice(i, 1); run.ans.splice(i, 1); run.i = Math.min(run.i, run.ids.length - 1); }
    if (!run.ids.length){ stopClock(); run = null; }
  }
  toast('Reportada: no vuelve a salir hasta que se revise.');
  render();
}
function unflag(id){
  const r = reports[id];
  if (!r) return;
  if (r.parche) r.estado = 'corregida'; else delete reports[id];
  persist('reportes'); render();
}

/* ---------- tarjetas (20 al día) ---------- */
const INTERVALS = [3, 7, 14, 30], MOCK_DAYS = ['2027-01-30', '2027-02-06', '2027-02-13', '2027-02-20'];
const unlocked = c => !!done[`${c.a}-lm${c.lm}-p`];   // solo lo que ya estudió: la Practice de ese LM
/* Un error de mock repasado también es tarjeta: se arma con la pregunta del mock */
function cardItem(id){
  const q = MOCKQ.get(id);
  return cardById.get(id) || (q && {id, t:'m', a:q.area, lm:q.lm, h:q.los, q:q.q, o:q.opts, c:q.ans, e:q.exp, calc:q.calc, x:q.x});
}
const lmKey = c => `${c.a}-lm${c.lm}`;
/* Lo estudiado en los últimos 4 días (por el día en que marcaste su Practice) */
const recentLms = today => new Set(ALL.filter(t => PRACTICE_K.test(t.k) && done[t.k] && ((log[t.k] && log[t.k].day) || t.date) >= shift(today, -4)).map(t => t.k.slice(0, -2)));
/* Hasta 20: 5 de lo reciente, 4 errores de mock nuevos, lo vencido y lo nuevo; al menos 8 nuevas; máximo 4 del mismo LM y la mitad de mocks */
function buildSession(today){
  if (today === '2027-02-23') return [];
  const size = MOCK_DAYS.includes(today) ? 10 : 20, st = cardState.s;
  const order = (x, y) => (st[y.id].f || 0) - (st[x.id].f || 0) || st[x.id].due.localeCompare(st[y.id].due);
  const fromMocks = Object.keys(st).filter(id => MOCKQ.has(id) && mockDone(MOCKQ.get(id).area)).map(cardItem);
  const due = [...CARDS.filter(c => st[c.id]), ...fromMocks].filter(c => !reported(c.id) && st[c.id].due <= today).sort(order);   // incluye los errores de «Por tema»
  const skipNew = cardState.last && cardState.last.date === shift(today, -1) && cardState.last.acc < 0.5;
  const weak = new Set(Object.keys(log).filter(k => /-lm\d+-p$/.test(k) && log[k].score < 70));
  const hot = c => weak.has(`${lmKey(c)}-p`) || (c.a === 'q' && (c.lm === 10 || c.lm === 6));
  const rank = c => (weak.has(`${lmKey(c)}-p`) ? 200 : hot(c) ? 100 : 0) + WEIGHT[c.a] + Math.random() * 14;
  const fresh = skipNew ? [] : CARDS.filter(c => unlocked(c) && !st[c.id] && !reported(c.id)).map(c => [rank(c), c]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
  const flojo = q => new Map(weakLms(q.area)).get(q.lm);
  const errors = errorIds().filter(id => MOCKQ.has(id) && !st[id])      // errores de mock que aún no son tarjeta, primero los LM flojos
    .map(id => { const p = flojo(MOCKQ.get(id)); return [(p === undefined ? 100 : p) + Math.random(), cardItem(id)]; }).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const picked = [], perLm = {};
  let nMock = 0, nOld = 0;
  const nuevas = new Set(fresh), reserve = Math.min(fresh.length, Math.round(size * .4));   // 8 de 20 son para lo nunca visto
  const add = (c, cap = 4) => {
    if (picked.length >= size || picked.includes(c) || (perLm[lmKey(c)] || 0) >= cap || (MOCKQ.has(c.id) && nMock >= size / 2)) return false;
    if (!nuevas.has(c)){ if (nOld >= size - reserve) return false; nOld++; }
    if (MOCKQ.has(c.id)) nMock++;
    perLm[lmKey(c)] = (perLm[lmKey(c)] || 0) + 1; picked.push(c);
    return true;
  };
  const upTo = (n, list) => { for (const c of list){ if (n <= 0) break; if (add(c)) n--; } };
  const recent = recentLms(today);
  upTo(Math.min(5, size / 4), [...due, ...fresh].filter(c => recent.has(lmKey(c))));
  const lms = new Set();   // uno por LM, para que no desplacen lo que fallaste ayer
  upTo(Math.min(4, size / 4), errors.filter(c => !lms.has(lmKey(c)) && lms.add(lmKey(c))));
  due.forEach(c => add(c));
  let flips = Math.max(0, Math.round(size / 4) - picked.filter(c => c.t === 'f').length), nHot = 0;
  const perF = {}, perArea = {};
  for (const c of fresh.filter(c => c.t === 'f')){ if (!flips) break; if ((perF[c.a] || 0) >= 2 || !add(c)) continue; perF[c.a] = (perF[c.a] || 0) + 1; flips--; }
  for (const c of fresh.filter(c => c.t === 'm')){       // lo prioritario ocupa a lo más la mitad
    if ((hot(c) ? nHot >= size / 2 : (perArea[c.a] || 0) >= size / 4) || !add(c)) continue;
    if (hot(c)) nHot++;
    perArea[c.a] = (perArea[c.a] || 0) + 1;
  }
  [...fresh.filter(c => c.t === 'm'), ...fresh.filter(c => c.t === 'f')].forEach(c => add(c));
  [...due, ...fresh].forEach(c => add(c, Infinity));   // con pocos LM abiertos no alcanza la variedad
  return shuffle(picked.map(c => c.id));
}
let shownAt = 0, answered = null;
function startDay(){
  const today = todayStr(), d = cardState.day;
  if (d && d.date === today && d.queue.length + d.again.length + d.seen > 0) return;
  const queue = buildSession(today);
  cardState.day = {date:today, queue, again:[], total:queue.length, right:0, seen:0};
}
function currentCard(){
  const d = cardState.day;
  while (d.queue.length && (!cardItem(d.queue[0]) || reported(d.queue[0]))){ d.queue.shift(); d.total--; }
  while (d.again.length && (!cardItem(d.again[0]) || reported(d.again[0]))) d.again.shift();
  if (d.queue.length) return {c:cardItem(d.queue[0]), repeat:false};
  if (d.again.length) return {c:cardItem(d.again[0]), repeat:true};
  return null;
}
/* La ronda del día solo se arma con el avance recién bajado; si no, repetiría lo contestado en otro dispositivo */
function waitingForSync(){
  const d = cardState.day;
  if (d && d.date === todayStr() && d.queue.length + d.again.length + d.seen > 0) return false;
  if (Date.now() - store.pulledAt < 120000) return false;
  if (!store.waiting){ store.waiting = true; sync(); }
  return true;
}
function cardsView(){
  if (waitingForSync()) return `<div class="card"><p class="stem">⏳ Esperando conexión…</p>
    <p class="muted">Primero bajo tu avance de GitHub y después armo las tarjetas de hoy.</p><button class="btn" data-act="retrySync">Reintentar</button></div>`;
  startDay();
  const d = cardState.day, cur = currentCard(), today = todayStr();
  if (!cur) return `<div class="card">${d.seen
    ? `<p class="stem">🎉 Repaso de hoy terminado</p><p class="muted">${d.right} de ${d.total} a la primera (${Math.round(100 * d.right / d.total)}%).</p>`
    : `<p class="muted">${today === '2027-02-23' ? 'Hoy es descanso.' : 'Hoy no hay tarjetas. Se desbloquean al marcar la Practice de cada LM.'}</p>`}</div>`;
  const c = cur.c;
  if (!answered || answered.id !== c.id){ answered = {id:c.id, choice:null}; shownAt = Date.now(); }
  const shown = answered.choice !== null;
  const grades = (list) => list.map(([g, l]) => `<button class="btn ${list.length > 1 ? '' : 'primary'}" data-grade="${g}">${l}</button>`).join('');   // las tres pesan igual
  let body, actions = '';
  if (c.o){   // ejercicios, trampas y fórmulas: siempre con A, B y C
    body = `${c.t === 'f' ? `<p class="muted small">${esc(c.h)}</p>` : ''}<div class="stem">${money(c.q)}</div>${c.o.map((o, i) => `<button class="opt ${!shown ? '' : i === c.c ? 'good' : i === answered.choice ? 'bad' : ''}" data-opt="${i}" ${shown ? 'disabled' : ''}><b>${LETTERS[i]}</b><span>${money(o)}</span></button>`).join('')}`;
    if (shown){ body += (c.t === 'f' ? `<div class="exp">${money(c.e)}</div>` : explain({x:c.x, correct:c.c, chosen:answered.choice, old:c.e, calc:c.calc, head:false})) + (answered.choice !== c.c ? whyRow(c.id) : ''); actions = grades(answered.choice === c.c ? [['knew', 'La sabía'], ['guess', 'Adiviné']] : [['wrong', 'Continuar']]); }
  } else {
    body = `<p class="muted small">${esc(c.h)}</p><div class="stem">${money(c.q)}</div>`;
    if (shown){ body += `<div class="exp">${money(c.e)}</div>`; actions = grades([['knew', 'La sabía'], ['guess', 'Adiviné'], ['wrong', 'No la sabía']]); }
    else actions = '<button class="btn primary" data-opt="0">Ver respuesta</button>';
  }
  return `<div class="card play"><div class="qtop"><p class="muted small">${esc(AREA_BY_K[c.a].short)}${c.lm ? ' · LM' + c.lm : ''} · ${cur.repeat ? 'otra vez' : (d.seen + 1) + ' de ' + d.total}</p>${flagBtn(c.id)}</div>${flagBox(c.id)}${body}<div class="dock">${actions}</div></div>`;
}
function cardsDone(today){
  const d = cardState.day;
  cardState.last = {date:today, acc:d.right / d.total};
  ALL.filter(t => t.date === today && !done[t.k] && actionFor(t) && actionFor(t).type === 'cards').forEach(t => setCompleted(t.k, true));
}
function grade(g){
  const d = cardState.day, cur = currentCard();
  if (!cur) return;
  const c = cur.c, today = todayStr(), slow = Date.now() - shownAt > 90000;
  if (cur.repeat){ d.again.shift(); if (g === 'wrong') d.again.push(c.id); }
  else {
    d.queue.shift(); d.seen++;
    const e = Object.assign({b:-1, f:0}, cardState.s[c.id]), acc = (cardState.acc[c.a] || [0, 0]).slice();
    acc[1]++;
    if (g === 'wrong'){ e.b = -1; e.f++; e.due = shift(today, 1); d.again.push(c.id); }
    else {
      d.right++; acc[0]++;
      if (g === 'guess'){ e.b = -1; e.due = shift(today, 1); }
      else { if (!slow) e.b = Math.min(e.b + 1, INTERVALS.length - 1); const n = INTERVALS[Math.max(e.b, 0)]; e.due = shift(today, slow ? Math.ceil(n / 2) : n); }
    }
    cardState.s[c.id] = e; cardState.acc[c.a] = acc;
  }
  answered = null;
  if (!d.queue.length && !d.again.length && d.total) cardsDone(today);
  persist('cards'); render();
}

/* ---------- errores ---------- */
function errorIds(){
  const ids = new Set(Object.entries(practice.hist).filter(([, h]) => h.last === 0).map(([id]) => id));
  return [...ids].filter(id => showable(id) && !reported(id));
}
function record(q, choice){
  const h = Object.assign({n:0, ok:0}, practice.hist[q.id]);
  h.n++; h.last = choice === q.ans ? 1 : 0; h.ok += h.last;
  practice.hist[q.id] = h;
}
/* Un ejercicio fallado regresa mañana como tarjeta, dentro del tope de 20 */
function toCard(q){
  if (!cardById.has(q.id) && !MOCKQ.has(q.id)) return;
  const e = Object.assign({b:-1, f:0}, cardState.s[q.id]);
  e.b = -1; e.f++; e.due = shift(todayStr(), 1);
  cardState.s[q.id] = e; persist('cards');
}
/* Un error de mock que ya contestas bien vuelve en 3 días y sigue el ciclo 3/7/14/30 */
function reviewedRight(q){
  const e = Object.assign({f:0}, cardState.s[q.id]);
  e.b = 0; e.due = shift(todayStr(), INTERVALS[0]);
  cardState.s[q.id] = e; persist('cards');
}

/* ---------- sesiones ---------- */
const MOCK_KINDS = ['mock', 'parcial', 'lms'];
function begin(cfg){
  stopClock();
  run = Object.assign({page:MOCK_KINDS.includes(cfg.kind) ? 'mocks' : 'practicar', i:0, ans:Array(cfg.ids.length).fill(null), mode:'estudio', elapsed:0, pauses:0, pausedSecs:0, paused:false, at:Date.now()}, cfg);
  if (run.limit){ run.left = run.limit; if (run.kind === 'parcial') run.end = Date.now() + run.limit * 1000; }
  keepExam();
  startClock();
  go(run.page);
}
const isExam = r => r && (r.kind === 'mock' || r.kind === 'parcial') && r.mode === 'examen';
const answeredAny = r => r.ans.some(x => x !== null);
const blankExam = x => x.ok === 0 && !!x.mine && x.mine.length === x.n && x.mine.every(a => a === null);
function keepExam(){
  if (!isExam(run) || !answeredAny(run)) return;
  run.at = Date.now(); saved = clone(run); persist('session');
}
function stopClock(){ clearInterval(ticker); ticker = null; }
function startClock(){
  stopClock();
  if (!run) return;
  let n = 0;
  ticker = setInterval(() => {
    if (!run) return stopClock();
    if (run.paused){ run.pausedSecs++; return; }
    run.elapsed++;
    if (run.limit){
      run.left = run.end ? Math.max(0, Math.round((run.end - Date.now()) / 1000)) : run.left - 1;
      run.t = run.t || []; run.t[run.i] = (run.t[run.i] || 0) + 1;   // segundos en cada pregunta
    }
    const el = document.getElementById('clock');
    if (el){ el.textContent = '⏱ ' + clockText(run.limit ? Math.max(0, run.left) : run.elapsed); el.classList.toggle('red', !!run.limit && run.left < 120); }
    if (run.limit && run.left <= 0) finish('time');
    else if (isExam(run) && answeredAny(run) && ++n % 5 === 0){ run.at = Date.now(); saved = clone(run); saveLocal(); }
  }, 1000);
}
/* El reloj no corre con el panel cerrado; más de 2 min fuera cuentan como pausa */
function countAway(){
  const away = Math.round((Date.now() - run.at) / 1000);
  if (away > 120){ run.pauses++; run.pausedSecs += away; }
}
/* Al volver a abrir el panel, una sesión de práctica o un resultado siguen en pantalla */
function reopenRun(r){
  if (!r || !(r.over || r.ids.every(showable))) return;
  run = r;
  if (run.over) return;
  if (run.limit) countAway();
  startClock();
}
function resumeExam(){
  if (!saved) return;
  if (saved.ids.some(id => !question(id))){ toast('Ese examen ya no coincide con el banco de preguntas y se descartó.'); saved = null; persist('session'); return render(); }
  run = Object.assign(clone(saved), {page:'mocks'});
  if (run.end){                                    // parcial: el tiempo siguió corriendo
    run.elapsed += Math.round((Date.now() - run.at) / 1000); run.left = Math.max(0, Math.round((run.end - Date.now()) / 1000));
  } else countAway();
  if (run.left <= 0) return finish('time');
  startClock(); go('mocks');
}
function discardExam(){
  if (!saved || !confirm(`¿Descartar «${saved.title}»? Sus respuestas se pierden.`)) return;
  saved = null; persist('session'); render();
}
function canReplace(){
  if (!saved) return true;
  if (!confirm(`Tienes a medias «${saved.title}». ¿Descartarlo y empezar otro?`)) return false;
  saved = null; persist('session'); return true;
}
function offerAt(id){ pr.pick = null; run = null; render(); const el = document.getElementById(id); if (el){ el.classList.add('flash'); el.scrollIntoView({block:'center'}); } }
const offerMock = a => offerAt('mock-' + a), offerParcial = n => offerAt('par-' + n);
function showCards(){ pr.tab = 'tarjetas'; run = null; render(); }
function startMock(a, mode){
  if (mode === 'estudio' && !mockDone(a)) return toast('Primero haz el mock completo en modo examen.');
  if (!canReplace()) return;
  const ids = MOCKS[a].questions.map(q => q.id);
  begin({id:`mock-${a}-${Date.now()}`, kind:'mock', area:a, mode, title:`Mock ${AREA_BY_K[a].short}`, ids, limit:mode === 'examen' ? ids.length * SEC_PER_Q : 0, task:mode === 'examen' ? mockTask(a, todayStr()) : undefined});
}
function startParcial(n){
  if (locked(n).length) return toast('Antes haz el mock completo de: ' + locked(n).map(a => AREA_BY_K[a].short).join(', ') + '.');
  if (!canReplace()) return;
  begin({id:`par-${n}-${Date.now()}`, kind:'parcial', parcial:n, mode:'examen', title:`Parcial ${n}`, ids:parcialIds(n), limit:90 * 60, task:`par${n}-ex`});
}
/* ---------- «Elegir LMs» y errores de un mock (se abren al hacerlo completo) ---------- */
const lmName = (a, lm) => (MOCKS[a].modules.find(m => m.lm === lm) || {}).title || '';
function openPick(a){
  if (!mockDone(a)) return;
  pr.pick = {area:a, lms:MOCKS[a].modules.map(m => m.lm), n:0, mode:'estudio', rand:true};
  render(); window.scrollTo(0, 0);
}
function lmsPool(p){ return MOCKS[p.area].questions.filter(q => p.lms.includes(q.lm)); }
function startLms(){
  const p = pr.pick;
  if (!p || !mockDone(p.area)) return;
  let ids = lmsPool(p).map(q => q.id);
  if (!ids.length) return toast('Elige al menos un LM.');
  if (p.rand) ids = shuffle(ids);
  if (p.n) ids = ids.slice(0, p.n);
  const which = p.lms.length === MOCKS[p.area].modules.length ? 'todos los LM' : [...p.lms].sort((x, y) => x - y).map(m => 'LM' + m).join(', ');
  begin({id:`lms-${p.area}-${Date.now()}`, kind:'lms', mode:p.mode, title:`${AREA_BY_K[p.area].short} · ${which}`, ids, limit:p.mode === 'examen' ? ids.length * SEC_PER_Q : 0});
}
const mockErrors = a => errorIds().filter(id => MOCKQ.has(id) && MOCKQ.get(id).area === a);
function startRetry(ids, title, page){
  if (!ids.length) return toast('No hay errores que repasar.');
  begin({kind:'errores', title, ids:shuffle(ids), page});
}
/* Errores de un resultado que se pueden volver a mostrar */
const retryIds = x => x.wrong.filter(showable);

function topicPool(areas, lm){ return CARDS.filter(c => c.t === 'm' && areas.includes(c.a) && (!lm || c.lm === lm) && !reported(c.id)); }
const mixPool = () => topicPool(AREA_KEYS, 0).filter(unlocked);   // todo lo que ya estudiaste, revuelto
const conceptOf = label => Number((label.match(/^Exercise (\d+)/) || [])[1]) || 0;
/* 5 ejercicios antes de estudiar un LM, repartidos entre sus conceptos */
function probeIds(a, lm){
  const by = {};
  shuffle(topicPool([a], lm)).forEach(c => (by[conceptOf(c.h)] = by[conceptOf(c.h)] || []).push(c));
  const groups = shuffle(Object.keys(by)).slice(0, 5).map(k => by[k]), out = [];
  for (let i = 0; out.length < 5 && groups.some(g => g[i]); i++) groups.forEach(g => { if (g[i] && out.length < 5) out.push(g[i]); });
  return out.sort((x, y) => conceptOf(x.h) - conceptOf(y.h)).map(c => c.id);
}
function startProbe(a, lm){
  const ids = probeIds(a, lm);
  if (!ids.length) return toast('Ese LM todavía no tiene ejercicios.');
  closeForm();
  begin({kind:'previa', title:`Antes de ${AREA_BY_K[a].short} LM${lm}`, ids, probe:{a, lm}});
}
/* Lo que se ve sobre las slides: el resultado de las 5 previas, o la invitación a hacerlas */
function probeLine(a, part){
  const n = part.lm.match(/\d+/g).map(Number), rows = [];
  for (let lm = n[0]; lm <= n[n.length - 1]; lm++){
    const r = practice.probe[`${a}-lm${lm}`];
    if (r) rows.push(`<span>LM${lm} · ${probeText(r)}</span>`);
    else if (canProbe(a, lm)) rows.push(`<button class="link" data-probe="${a}:${lm}">LM${lm}: 5 preguntas antes →</button>`);
  }
  return rows.length ? `<p class="probe">${rows.join('')}</p>` : '';
}
function startTopic(areas, n, lm, task, pool = topicPool(areas, lm)){
  const h = practice.hist;
  const rank = c => (!h[c.id] ? 2 : h[c.id].last === 0 ? 3 : 0) + Math.random();
  const ids = pool.map(c => [rank(c), c.id]).sort((x, y) => y[0] - x[0]).slice(0, n).map(x => x[1]);
  if (!ids.length) return toast('No hay ejercicios para esa selección.');
  begin({kind:'tema', title:'Por tema · ' + (areas.length > 2 ? 'mixto' : areas.map(a => AREA_BY_K[a].short).join(' + ')), ids, task});
}
/* 10 preguntas de Quant en 15 minutos, primero LM10 y LM6 */
function ritmoIds(){
  const pool = mockDone('q') ? MOCKS.q.questions : topicPool(['q'], 0).map(exercise);
  const h = practice.hist, rank = q => (q.lm === 10 || q.lm === 6 ? 10 : 0) + (!h[q.id] ? 2 : h[q.id].last === 0 ? 3 : 0) + Math.random() * 2;
  return pool.map(q => [rank(q), q.id]).sort((x, y) => y[0] - x[0]).slice(0, 10).map(x => x[1]);
}
function startRitmo(task){
  const t = task || (ALL.find(x => /^qp-/.test(x.k) && x.date === todayStr()) || {}).k;
  begin({kind:'ritmo', mode:'examen', title:'Ritmo Quant', ids:shuffle(ritmoIds()), limit:15 * 60, task:t});
}
function startErrors(task){
  const ids = shuffle(errorIds()).slice(0, 20);
  if (!ids.length){ run = null; render(); return toast('No tienes errores pendientes.'); }
  begin({kind:'errores', title:'Repaso de errores', ids, task});
}
function showReview(a){
  const x = [...practice.exams].reverse().find(e => (a.parcial ? e.parcial === a.parcial : e.area === a.area) && !blankExam(e));
  if (!x || !x.wrong || !x.wrong.length){ run = null; render(); return toast('No hay errores registrados de ese examen.'); }
  review(x);
}
function review(x){
  stopClock();
  run = {kind:'repaso', title:'Errores · ' + x.title, over:x, page:'mocks'};
  go('mocks');
}

function choose(k){
  const q = question(run.ids[run.i]);
  const study = run.mode === 'estudio';
  if (study && run.ans[run.i] !== null) return;
  run.ans[run.i] = k;
  if (!study) keepExam();
  else if (run.kind !== 'previa'){   // lo que aún no estudias no cuenta como error
    record(q, k); persist('practice');
    if (k !== q.ans && ['tema', 'errores', 'lms'].includes(run.kind)) toCard(q);
    else if (k === q.ans && run.kind === 'errores' && q.mock) reviewedRight(q);
  }
  render();
}
/* why: 'ask' el alumno pide terminar · 'time' se acabó el tiempo · 'grade' calificar incompleto */
function finish(why){
  const blank = run.ans.filter(x => x === null).length;
  if (why === 'ask' && blank && isExam(run)){ run.asking = true; return render(); }
  if (why === 'ask' && blank && !isExam(run) && !confirm(`Te faltan ${blank}. ¿Terminar?`)) return;
  stopClock();
  const qs = run.ids.map(question), by = {}, byArea = {}, seen = {};
  let ok = 0;
  qs.forEach((q, i) => {
    const hit = run.ans[i] === q.ans; if (hit) ok++;
    if (run.kind === 'parcial'){ const h = practice.hist[q.id], was = !h ? 'new' : h.last ? 'right' : 'wrong'; seen[was] = seen[was] || [0, 0]; seen[was][1]++; if (hit) seen[was][0]++; }
    for (const [map, key] of [[by, q.lm], [byArea, q.area]]){ map[key] = map[key] || [0, 0]; map[key][1]++; if (hit) map[key][0]++; }
    if (run.mode === 'examen' && run.ans[i] !== null) record(q, run.ans[i]);
  });
  const complete = why === 'time' || !blank;
  const pct = qs.length ? Math.round(100 * ok / qs.length) : 0;
  const result = {id:run.id || `${run.kind}-${Date.now()}`, at:new Date().toISOString(), date:todayStr(), kind:run.kind, area:run.area || null, parcial:run.parcial || null, title:run.title,
    n:qs.length, ok, pct, by:run.kind === 'mock' ? by : {}, byArea:run.kind === 'parcial' ? byArea : {}, secs:run.elapsed || null, pauses:run.pauses, pausedSecs:run.pausedSecs,
    partial:!complete, wrong:run.ids.filter((id, i) => run.ans[i] !== qs[i].ans), mine:run.ans.filter((a, i) => a !== qs[i].ans)};
  if (run.kind === 'lms') result.byLm = by;   // solo para verlo: no cuenta como mock del área
  if (run.kind === 'parcial') result.seen = seen;
  if (run.limit && MOCK_KINDS.includes(run.kind)) result.t = run.ids.map((id, i) => [id, (run.t && run.t[i]) || 0]);
  if (run.kind === 'previa'){
    const all = [...new Set(qs.map(q => conceptOf(q.los)))], miss = new Set(qs.filter((q, i) => run.ans[i] !== q.ans).map(q => conceptOf(q.los)));
    Object.assign(result, {probe:run.probe, slow:all.filter(c => miss.has(c)), fast:all.filter(c => !miss.has(c))});
    practice.probe[`${run.probe.a}-lm${run.probe.lm}`] = {date:todayStr(), slow:result.slow, fast:result.fast};
  }
  const empty = !answeredAny(run);
  if (run.kind === 'lms' && run.limit){ if (!empty) practice.exams.push(result); }
  else if (isExam(run)){
    if (!empty) practice.exams.push(result);
    saved = null; persist('session');
    if (complete && !empty && run.task) completeTask(run.task, pct);
  } else if (complete && run.task && !(run.task.startsWith('er-') && !qs.length)) completeTask(run.task);
  persist('practice');
  run = {kind:'resultado', title:run.title, over:result, page:run.page};
  go(run.page);
  push();
}
function saveForLater(){ keepExam(); stopClock(); run = null; push(); go('hoy'); }

/* ---------- pantallas ---------- */
/* Explicación en bloques: Fórmula (o Regla) → Paso a paso → Tu respuesta; plegados: «¿Y las otras?» y las teclas.
   Sin `x` (área aún sin entregar) se muestra el texto de siempre. */
function explain({x, correct, chosen, old, calc, head = true}){
  const mark = !head ? '' : chosen === correct ? '✅ <b>Correct.</b> ' : `❌ <b>Answer: ${LETTERS[correct]}.</b> `;
  const keys = (x && x.k) || (calc ? `<div class="calc"><b>BA II Plus</b><br>${calc}</div>` : '');
  if (!x) return `<div class="exp">${mark}${money(old)}</div>${calc ? `<div class="calc"><b>BA II Plus</b><br>${calc}</div>` : ''}`;
  const block = (cls, title, body) => `<div class="xb ${cls}"><b class="xt">${title}</b>${body}</div>`;
  const notes = x.n || [], mine = chosen !== null && chosen !== undefined && chosen !== correct ? notes.find(n => n[0] === LETTERS[chosen]) : null;
  const others = notes.filter(n => n !== mine);
  let h = mark ? `<p class="xhead">${mark}</p>` : '';
  if (x.f) h += block('xf', x.f.length > 1 ? 'Fórmulas' : 'Fórmula', x.f.map(([name, tex]) => `<div class="xfn">${esc(name)}</div><div class="xtex">$$${tex}$$</div>`).join(''));
  if (x.r) h += block('xr', 'Regla', `<p>${money(x.r)}</p>`);
  if (x.s) h += block('xs', 'Paso a paso', x.s.map(l => `<p>${money(l)}</p>`).join(''));
  if (mine) h += block('xw', `Tu respuesta (${mine[0]})`, `<p>${money(mine[1])}</p>`);
  if (others.length) h += `<details class="xd"><summary>¿Y las otras?</summary>${others.map(n => `<p><b>${n[0]}.</b> ${money(n[1])}</p>`).join('')}</details>`;
  if (keys) h += `<details class="xd"><summary>Teclas BA II Plus</summary>${keys}</details>`;
  return `<div class="xp">${h}</div>`;
}
const solution = (q, chosen) => explain({x:q.x, correct:q.ans, chosen, old:q.exp, calc:q.calc});
const whyRow = id => `<div class="chips why"><span class="muted small">¿Por qué fallaste?</span>${WHY.map(([k, l]) => `<button class="chip ${(practice.why[id] || {}).w === k ? 'on' : ''}" data-why="${k}" data-id="${id}">${l}</button>`).join('')}</div>`;
function wrongList(x){
  return x.wrong.map((id, j) => {
    const q = question(id), a = x.mine[j];
    if (!q || (a === null && q.mock && !mockDone(q.area))) return '';   // lo que no contestó de un área protegida no se muestra
    return `<div class="card"><p class="muted small">${tag(AREA_BY_K[q.area].short, `var(--a-${q.area})`)}LM${q.lm}${q.los ? ' · ' + esc(q.los) : ''} · ${a === null ? 'sin contestar' : 'elegiste ' + LETTERS[a]} · correcta ${LETTERS[q.ans]}</p>
      <div class="stem">${money(q.q)}</div>${q.opts.map((o, k) => `<p class="ro ${k === q.ans ? 'good' : ''}">${LETTERS[k]}. ${money(o)}</p>`).join('')}${solution(q, a)}${whyRow(id)}</div>`;
  }).join('');
}
const SEEN = {right:'Las habías acertado antes', wrong:'Las habías fallado', new:'Nunca las habías contestado'};
/* Antes de un LM no hay calificación: solo qué leer despacio */
function probeResult(x){
  const {a, lm} = x.probe, part = AREA_BY_K[a].parts.indexOf(partOf(a, lm));
  const hard = [...new Set(x.wrong.map(id => question(id).los.split('·').pop().trim()))];
  return `<div class="card"><h2>${esc(x.title)}</h2><p class="stem">${probeText(x)}</p>
    ${hard.length ? `<p class="muted small">Con calma: ${esc(hard.join(', '))}.</p>` : ''}<p class="muted small">Son los números de concepto de las slides. No cuenta como error.</p>
    <div class="row">${part < 0 ? '' : `<button class="btn primary" data-slides="${a}" data-part="${part}">Ver slides →</button>`}<button class="btn" data-act="leave">Listo</button></div></div>`;
}
/* En examen hay 90 s por pregunta: dónde se te fue el tiempo */
function timeText(x){
  const timed = (x.t || []).map(([id, s], i) => ({id, s, i})).filter(q => q.s);
  if (!timed.length) return '';
  const avg = Math.round(timed.reduce((n, q) => n + q.s, 0) / timed.length), over = timed.filter(q => q.s > SEC_PER_Q).length, wrong = new Set(x.wrong);
  const slow = [...timed].sort((p, q) => q.s - p.s).slice(0, 5);
  return `<p class="muted small">Por pregunta: ${avg} s en promedio · ${over} pasaron de ${SEC_PER_Q} s</p>
    <p class="muted small">Las más lentas: ${slow.map(q => `P${q.i + 1} ${clockText(q.s)} ${wrong.has(q.id) ? '❌' : '✅'}`).join(' · ')}</p>`;
}
function resultView(){
  if (run.over.kind === 'previa') return probeResult(run.over);
  const x = run.over, bars = Object.keys(x.byArea || {}).length ? Object.entries(x.byArea).map(([a, v]) => [AREA_BY_K[a].short, v])
    : Object.entries(x.byLm || x.by || {}).map(([lm, v]) => ['LM' + lm, v]);
  const again = retryIds(x).length;
  return `${run.kind === 'resultado' ? `<div class="card"><h2>${esc(x.title)}${x.partial ? ' · incompleto' : ''}</h2>
    <p class="big ${x.pct >= 70 ? 'ok' : 'red'}">${x.pct}% <small>(${x.ok}/${x.n})</small></p>
    <p class="muted">${x.secs ? 'Tiempo: ' + clockText(x.secs) : ''}${x.pauses ? ` · ${x.pauses} pausa(s), ${clockText(x.pausedSecs)}` : ''}</p>
    <table>${bars.map(([l, [o, n]]) => `<tr><td>${esc(l)}</td><td>${o}/${n}</td><td class="${o / n >= .7 ? 'ok' : 'red'}">${Math.round(100 * o / n)}%</td></tr>`).join('')}</table>
    ${x.seen ? `<p class="muted small">${Object.keys(SEEN).filter(k => x.seen[k]).map(k => `${SEEN[k]}: ${x.seen[k][0]}/${x.seen[k][1]}`).join(' · ')}</p>` : ''}
    ${timeText(x)}
    <div class="row"><button class="btn primary" data-act="leave">Listo</button>${again ? `<button class="btn" data-act="retry">Reintentar mis errores (${again})</button>` : ''}</div></div>`
    : `<div class="card"><h2>${esc(run.title)}</h2><div class="row"><button class="btn" data-act="leave">← Volver</button>${again ? `<button class="btn" data-act="retry">Reintentar mis errores (${again})</button>` : ''}</div></div>`}${wrongList(x)}`;
}
function renderRun(){
  const app = document.getElementById('app');
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === run.page));
  if (run.over){ app.innerHTML = resultView(); return typeset(app); }
  const q = question(run.ids[run.i]), a = run.ans[run.i], study = run.mode === 'estudio', shown = study && a !== null;
  const answeredN = run.ans.filter(x => x !== null).length, last = run.i === run.ids.length - 1;
  const ask = run.asking ? `<div class="card warn"><b>Te faltan ${run.ids.length - answeredN} preguntas.</b> ¿Calificas así o lo guardas para seguir?
    <div class="row"><button class="btn primary" data-act="save">Guardar y seguir luego</button><button class="btn" data-act="grade">Calificar incompleto</button><button class="btn" data-act="keep">Volver</button></div>
    <p class="muted small">Un examen incompleto no marca la tarea.</p></div>` : '';
  app.innerHTML = `${ask}<div class="card play">
    <div class="qhead"><b>${esc(run.title)}</b><span id="clock" class="clock">⏱ ${clockText(run.limit ? Math.max(0, run.left) : run.elapsed)}</span>
      ${run.kind === 'mock' && !study ? `<button class="btn" data-act="pause">${run.paused ? '▶ Seguir' : '⏸ Pausa'}</button>` : ''}
      <button class="btn" data-act="end">Terminar</button></div>
    <div class="qtop"><p class="muted small">Question ${run.i + 1} of ${run.ids.length}${run.mode === 'examen' ? '' : ` · ${esc(AREA_BY_K[q.area].short)}${q.lm ? ` · LM${q.lm} ${esc(lmName(q.area, q.lm))}` : ''}${q.los ? ' · ' + esc(q.los) : ''}`}</p>${['tema', 'errores'].includes(run.kind) ? flagBtn(q.id) : ''}</div>${flagBox(q.id)}
    <div class="meter"><i style="width:${100 * answeredN / run.ids.length}%"></i></div>
    ${run.paused ? '<p class="stem">En pausa. Las preguntas se muestran al seguir.</p>' : `
    <div class="stem">${money(q.q)}</div>
    ${q.opts.map((o, k) => `<button class="opt ${shown ? (k === q.ans ? 'good' : k === a ? 'bad' : '') : a === k ? 'sel' : ''}" data-pick="${k}" ${shown ? 'disabled' : ''}><b>${LETTERS[k]}</b><span>${money(o)}</span></button>`).join('')}
    ${shown ? solution(q, a) + (a !== q.ans && run.kind !== 'previa' ? whyRow(q.id) : '') : ''}
    <div class="dock"><button class="btn" data-act="prev" ${run.i ? '' : 'disabled'}>←</button>
      ${last ? '<button class="btn primary" data-act="end">Calificar</button>' : '<button class="btn primary" data-act="next">Siguiente →</button>'}</div>`}
  </div>
  ${isExam(run) && !run.paused ? `<div class="card grid">${run.ids.map((id, i) => `<button class="num ${run.ans[i] !== null ? 'on' : ''} ${i === run.i ? 'now' : ''}" data-jump="${i}">${i + 1}</button>`).join('')}</div>` : ''}`;
  typeset(app);
}
function topicView(){
  const a = pr.area, mix = a === 'mix', mods = mix ? [] : [...new Set(topicPool([a], 0).map(c => c.lm))].sort((x, y) => x - y);
  const pool = mix ? mixPool() : topicPool([a], pr.lm);
  const seen = pool.filter(c => practice.hist[c.id]).length, errs = errorIds().length;
  return `<div class="card"><h2>Ejercicios por tema</h2>
    <div class="chips"><button class="chip ${mix ? 'on' : ''}" data-area="mix">Mixto</button>${AREA_KEYS.map(k => `<button class="chip ${k === a ? 'on' : ''}" data-area="${k}">${esc(AREA_BY_K[k].short)}</button>`).join('')}</div>
    ${mix ? '' : `<div class="chips"><button class="chip ${pr.lm ? '' : 'on'}" data-lm="0">Todos</button>${mods.filter(Boolean).map(m => `<button class="chip ${pr.lm === m ? 'on' : ''}" data-lm="${m}">LM${m}</button>`).join('')}</div>`}
    <div class="chips">${[10, 20, 40].map(n => `<button class="chip ${pr.n === n ? 'on' : ''}" data-n="${n}">${n} preguntas</button>`).join('')}</div>
    <p class="muted small">${pool.length} ejercicios · ${seen} ya vistos. Lo que falles regresa mañana como tarjeta.</p>
    <div class="row"><button class="btn primary" data-act="topic">Empezar</button></div></div>
  <div class="card"><h2>Ritmo Quant</h2><p class="muted small">10 preguntas en 15 min, primero LM10 y LM6.</p><button class="btn" data-act="ritmo">Empezar ritmo</button></div>
  <div class="card"><h2>Mis errores</h2><p class="muted small">${errs} preguntas cuyo último intento fue incorrecto.</p><button class="btn" data-act="errors" ${errs ? '' : 'disabled'}>Repasar hasta 20</button></div>`;
}
function pickView(){
  const p = pr.pick, a = p.area, qs = MOCKS[a].questions, h = practice.hist;
  const rows = MOCKS[a].modules.map(m => {
    const mine = qs.filter(q => q.lm === m.lm), seen = mine.filter(q => h[q.id]), ok = seen.filter(q => h[q.id].last === 1).length;
    const stat = seen.length ? `${ok}/${seen.length} ✓${ok / seen.length < .7 ? ' ⚠️' : ''}` : `${mine.length} preguntas`;
    const on = p.lms.includes(m.lm);
    return `<button class="lm-row ${on ? 'on' : ''}" data-picklm="${m.lm}" aria-pressed="${on}"><span><b>LM${m.lm}</b> ${esc(m.title)}</span><small>${stat}</small></button>`;
  }).join('');
  const chip = (attr, v, cur, label) => `<button class="chip ${v === cur ? 'on' : ''}" ${attr}="${v}">${label}</button>`;
  const avail = lmsPool(p).length, n = p.n ? Math.min(p.n, avail) : avail;
  return `<div class="card"><div class="row between"><h2>Elegir LMs · ${esc(AREA_BY_K[a].short)}</h2><button class="btn" data-act="pickBack">← Volver</button></div>
    <div class="row"><button class="btn" data-act="pickAll">Todos</button><button class="btn" data-act="pickNone">Ninguno</button></div>${rows}</div>
  <div class="card"><h2>Cómo</h2>
    <div class="chips">${[10, 20, 40, 0].map(v => chip('data-pickn', v, p.n, v ? v + ' preguntas' : 'Todas')).join('')}</div>
    <div class="chips">${chip('data-pickmode', 'estudio', p.mode, 'Estudio')}${chip('data-pickmode', 'examen', p.mode, 'Con reloj · 90 s por pregunta')}</div>
    <div class="chips"><button class="chip ${p.rand ? 'on' : ''}" data-act="pickRand" aria-pressed="${p.rand}">Orden aleatorio</button></div>
    <p class="muted small">${p.mode === 'examen' ? 'Queda en el historial; no cambia el % del mock. Si cambias de página, se pierde.' : 'Ves la respuesta al contestar. Lo que falles regresa mañana como tarjeta.'}</p>
    <div class="row"><button class="btn primary" data-act="pickStart" ${n ? '' : 'disabled'}>Empezar · ${n} preguntas</button></div></div>`;
}
function examsView(){
  const parcial = n => {
    const p = PARCIALES[n], miss = locked(n), task = TASK.get(`par${n}-ex`);
    return `<div class="item" id="par-${n}"><div class="body"><p class="title">Parcial ${n} · ${p.areas.map(a => AREA_BY_K[a].short).join(', ')}</p>
      <p class="muted small">${task ? esc(fmtDateShort(task.date)) + ' · ' : ''}60 preguntas · 90 min · sin pausa${miss.length ? ' · 🔒 falta el mock de ' + miss.map(a => AREA_BY_K[a].short).join(', ') : ''}</p>
      <button class="btn" data-parcial="${n}" ${miss.length ? 'disabled' : ''}>Empezar</button></div></div>`;
  };
  const mock = a => {
    const x = lastMock(a), open = mockDone(a), errs = open ? mockErrors(a).length : 0;
    return `<div class="item" id="mock-${a}"><i class="dot" style="--c:var(--a-${a})"></i><div class="body"><p class="title">${esc(AREA_BY_K[a].short)} ${open ? '' : '🔒'}</p>
      <p class="muted small">${MOCKS[a].questions.length} preguntas · ${Math.round(MOCKS[a].questions.length * 1.5)} min${x ? ` · último: ${x.pct}%` : ''}</p>
      <button class="btn primary" data-mock="${a}" data-mode="examen">${open ? 'Repetir en examen' : 'Hacer completo'}</button>
      ${open ? `<button class="btn" data-pickarea="${a}">Elegir LMs</button>` : ''}
      ${errs ? `<button class="btn" data-errors="${a}">Mis errores (${errs})</button>` : ''}</div></div>`;
  };
  return `<div class="card"><h2>Parciales</h2>${[1, 2, 3].map(parcial).join('')}</div>
    <div class="card"><h2>Mock Exams</h2><p class="muted small">🔒 Las preguntas de un área se abren al hacer su mock completo.</p>${AREA_KEYS.map(mock).join('')}</div>
    <div class="card"><h2>Historial de exámenes</h2>${examHistory()}</div>
    <div class="card"><details id="traer"><summary>Traer historial</summary><p class="muted small">En el HTML del mock pulsa «Copiar historial» y pégalo aquí.</p>
      <textarea id="histBox" rows="3" aria-label="Historial copiado"></textarea><button class="btn" data-act="import">Importar</button></details></div>`;
}
const savedCard = () => saved ? `<div class="card warn"><b>A medias:</b> ${esc(saved.title)} · ${saved.ans.filter(x => x !== null).length}/${saved.ids.length}
    <div class="row"><button class="btn primary" data-act="resume">Seguir</button><button class="btn" data-act="discard">Descartar</button></div></div>` : '';
function pageMocks(){ return savedCard() + (pr.pick && mockDone(pr.pick.area) ? pickView() : examsView()); }
function pagePractice(){
  const tabs = [['tarjetas', 'Tarjetas de hoy'], ['tema', 'Por tema']];
  return `${savedCard()}
  <div class="seg">${tabs.map(([k, l]) => `<button class="${pr.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  ${pr.tab === 'tema' ? topicView() : cardsView()}`;
}
/* ---------- Revisión: lo que cambió la validación y lo que tú reportaste ---------- */
const CHANGE = {corregida:['corregida', 'corregidas'], reescrita:['reescrita', 'reescritas'], recortada:['recortada', 'recortadas']};
const REPORT_STATE = {pendiente:'⏳ Pendiente', corregida:'✅ Corregida', sin_cambio:'👌 Revisada: está bien'};
function changesView(){
  const list = (window.REV_DATA && window.REV_DATA.cambios) || [];
  if (!list.length) return '<div class="card"><p class="muted">Todavía no hay cambios de la validación.</p></div>';
  return AREA_KEYS.filter(a => list.some(x => x.a === a)).map(a => {
    const mine = list.filter(x => x.a === a);
    const count = Object.entries(CHANGE).map(([k, [one, many]]) => { const n = mine.filter(x => x.tipo === k).length; return n ? `${n} ${n === 1 ? one : many}` : ''; }).filter(Boolean).join(' · ');
    return `<div class="card"><details id="rev-${a}"><summary>${esc(AREA_BY_K[a].short)} · ${count}</summary>${mine.map(x => `<div class="change">
      <p class="muted small">LM${x.lm} · ${CHANGE[x.tipo] ? CHANGE[x.tipo][0] : esc(x.tipo)}${x.fecha ? ' · ' + esc(x.fecha) : ''}</p>
      ${x.antes ? `<div class="xb xw"><b class="xt">Antes</b><p>${money(x.antes)}</p></div>` : ''}${x.despues ? `<div class="xb xf"><b class="xt">Después</b><p>${money(x.despues)}</p></div>` : ''}
      <p class="small">${money(x.motivo || '')}</p></div>`).join('')}</details></div>`;
  }).join('');
}
function reportsView(){
  const list = Object.entries(reports).sort((x, y) => String(y[1].at).localeCompare(String(x[1].at)));
  if (!list.length) return '<div class="card"><p class="muted">No has reportado preguntas. Usa ⚑ arriba de una pregunta.</p></div>';
  return list.map(([id, r]) => `<div class="card"><p class="muted small">${esc(AREA_BY_K[r.a].short)}${r.lm ? ' · LM' + r.lm : ''} · ${esc(r.date)} · ${REPORT_STATE[r.estado] || esc(r.estado)}</p>
    <div class="stem">${money(r.q)}</div>${r.texto ? `<p class="small">Tú escribiste: ${esc(r.texto)}</p>` : ''}${r.respuesta ? `<div class="exp">${money(r.respuesta)}</div>` : ''}
    ${r.slide_pendiente ? '<p class="muted small">La slide se corrige en la próxima sesión en tu computadora.</p>' : ''}
    ${r.estado === 'pendiente' ? `<button class="btn" data-unflag="${id}">Retirar reporte</button>` : ''}</div>`).join('');
}
function pageReview(){
  const tabs = [['cambios', 'Cambios de la validación'], ['reportes', 'Mis reportes']];
  return `<div class="row"><button class="btn" data-go="avance">← Avance</button></div>
  <div class="seg">${tabs.map(([k, l]) => `<button class="${revTab === k ? 'on' : ''}" data-rev="${k}">${l}</button>`).join('')}</div>
  ${revTab === 'cambios' ? changesView() : reportsView()}`;
}

/* Historial de los HTML de mock: {cfa:'hist', code:'01', hist:{id:{n, ok, last}}} */
function importHistory(text){
  let v;
  try { v = JSON.parse(text); } catch (e) { return 0; }
  if (!v || v.cfa !== 'hist' || !v.hist) return 0;
  let n = 0;
  for (const [id, h] of Object.entries(v.hist)){
    if (!MOCKQ.has(id) || (practice.hist[id] && practice.hist[id].n >= h.n)) continue;
    practice.hist[id] = {n:h.n, ok:h.ok, last:h.last}; n++;
  }
  if (n) persist('practice');
  return n;
}

const PRACTICE_ACTS = {
  sendFlag, cancelFlag:() => { flagging = null; flagDraft = ''; render(); }, retrySync:() => sync(),
  topic:() => pr.area === 'mix' ? startTopic(AREA_KEYS, pr.n, 0, undefined, mixPool()) : startTopic([pr.area], pr.n, pr.lm), ritmo:() => startRitmo(), errors:() => startErrors(),
  prev:() => { run.i--; keepExam(); render(); }, next:() => { run.i++; keepExam(); render(); },
  end:() => finish('ask'), grade:() => finish('grade'), keep:() => { run.asking = false; render(); }, save:saveForLater,
  pause:() => { run.paused = !run.paused; if (run.paused) run.pauses++; keepExam(); render(); },
  leave:() => { run = null; render(); window.scrollTo(0, 0); },
  pickBack:() => { pr.pick = null; render(); }, pickAll:() => { pr.pick.lms = MOCKS[pr.pick.area].modules.map(m => m.lm); render(); },
  pickNone:() => { pr.pick.lms = []; render(); }, pickRand:() => { pr.pick.rand = !pr.pick.rand; render(); }, pickStart:startLms,
  retry:() => startRetry(retryIds(run.over), 'Mis errores · ' + run.over.title, run.page),
  import:() => { const n = importHistory(document.getElementById('histBox').value.trim()); toast(n ? `Importadas ${n} respuestas.` : 'No encontré historial nuevo en lo pegado.'); if (n) render(); }
};
function onPracticeClick(d){
  if (d.act && PRACTICE_ACTS[d.act]) PRACTICE_ACTS[d.act]();
  else if (d.flag){ flagging = flagging === d.flag ? null : d.flag; flagDraft = ''; render(); }
  else if (d.unflag) unflag(d.unflag);
  else if (d.rev){ revTab = d.rev; render(); }
  else if (d.tab){ pr.tab = d.tab; render(); }
  else if (d.opt !== undefined){ answered.choice = Number(d.opt); render(); }
  else if (d.grade) grade(d.grade);
  else if (d.pick !== undefined) choose(Number(d.pick));
  else if (d.jump !== undefined){ run.i = Number(d.jump); keepExam(); render(); window.scrollTo(0, 0); }
  else if (d.area){ pr.area = d.area; pr.lm = 0; render(); }
  else if (d.lm !== undefined){ pr.lm = Number(d.lm); render(); }
  else if (d.n){ pr.n = Number(d.n); render(); }
  else if (d.mock) startMock(d.mock, d.mode);
  else if (d.pickarea) openPick(d.pickarea);
  else if (d.picklm !== undefined){ const m = Number(d.picklm), l = pr.pick.lms; pr.pick.lms = l.includes(m) ? l.filter(x => x !== m) : [...l, m]; render(); }
  else if (d.pickn !== undefined){ pr.pick.n = Number(d.pickn); render(); }
  else if (d.pickmode){ pr.pick.mode = d.pickmode; render(); }
  else if (d.errors) startRetry(mockErrors(d.errors), 'Mis errores · ' + AREA_BY_K[d.errors].short, 'mocks');
  else if (d.parcial) startParcial(Number(d.parcial));
  else if (d.review) review(practice.exams.find(x => x.id === d.review));
}
