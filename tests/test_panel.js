/* Reglas del panel y guardado. Necesita los datos privados en ../../panel_datos (no van en este repo).
   Uso: node tests/test_panel.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const APP = path.join(__dirname, '..'), DATA = path.join(APP, '..', 'panel_datos', 'contenido');
const json = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf-8'));
const plan = json('plan.json'), cards = json('cards.json'), mocks = json('mocks.json');

/* GitHub de mentira, compartido entre «dispositivos» */
function fakeGitHub(){
  const files = {}; let n = 0, offline = false;
  const reply = (status, body) => ({ok:status < 300, status, json:async () => body, text:async () => body});
  return {
    files, setOffline:v => { offline = v; }, read:p => files[p] && JSON.parse(files[p].text),
    fetch:async (url, o = {}) => {
      if (offline) throw new TypeError('sin red');
      const p = url.split('/contents/')[1];
      if (o.method === 'PUT'){
        const b = JSON.parse(o.body);
        if ((files[p] && files[p].sha) !== b.sha) return reply(files[p] ? 409 : 422);
        files[p] = {sha:'s' + ++n, text:Buffer.from(b.content, 'base64').toString('utf-8')};
        return reply(200, {content:{sha:files[p].sha}});
      }
      if (files[p]) return reply(200, files[p].text);
      const dir = Object.keys(files).filter(f => path.posix.dirname(f) === p);
      return dir.length ? reply(200, dir.map(f => ({type:'file', name:path.posix.basename(f), sha:files[f].sha}))) : reply(404);
    }
  };
}
function device(hub, {today = '2026-12-12'} = {}){
  const storage = {}, el = () => ({innerHTML:'', textContent:'', hidden:true, value:'', classList:classes(), style:{setProperty(k, v){ this[k] = v; }}, scrollIntoView(){}, addEventListener(){}, querySelectorAll:() => []});
  function classes(){ const on = new Set(); return {add:c => on.add(c), remove:c => on.delete(c), contains:c => on.has(c), toggle(c, want = !on.has(c)){ if (want) on.add(c); else on.delete(c); }}; }
  const els = {};
  const RealDate = Date;
  let now = new RealDate(today + 'T10:00:00').getTime();
  class FakeDate extends RealDate { constructor(...a){ super(...(a.length ? a : [now])); } static now(){ return now; } }
  const ctx = {
    console, TextEncoder, Date:FakeDate, btoa, fetch:hub.fetch, confirm:() => true,
    setTimeout:() => 0, clearTimeout(){}, setInterval:() => 1, clearInterval(){},
    localStorage:{getItem:k => k in storage ? storage[k] : null, setItem:(k, v) => { storage[k] = String(v); }, removeItem:k => { delete storage[k]; }},
    document:{getElementById:id => els[id] || (els[id] = el()), querySelectorAll:() => [], querySelector:() => null, addEventListener(){}, body:el(), documentElement:{}, title:''},
    location:{hash:'', href:'https://x/', reload(){ ctx.reloads = (ctx.reloads || 0) + 1; }}, history:{state:null, backs:0, pushState(v){ this.state = v; }, replaceState(v){ this.state = v; }, back(){ this.backs++; this.state = null; }}, toast:m => { ctx.lastToast = m; }
  };
  ctx.window = ctx; ctx.window.scrollTo = () => {}; ctx.window.addEventListener = () => {};
  Object.assign(ctx, {PLAN_DATA:plan, CARD_DATA:cards, MOCK_DATA:mocks});
  vm.createContext(ctx);
  for (const f of ['github.js', 'nucleo.js', 'vistas.js', 'slides.js', 'practicar.js', 'calc.js', 'calcui.js']) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf-8'), ctx, {filename:f});
  vm.runInContext('store.pulledAt = Date.now()', ctx);   // como si el avance acabara de bajar
  return {ctx, storage, run:code => vm.runInContext(code, ctx), advance:secs => { now += secs * 1000; }, els};
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const answer = (d, howMany, right = true) => d.run(`for (let i = 0; i < ${howMany}; i++){ const q = question(run.ids[i]); run.ans[i] = ${right} ? q.ans : (q.ans + 1) % 3; }`);

test('bancos: 669 preguntas, 3 opciones y una correcta; 1,176 ejercicios por tema', () => {
  const qs = Object.values(mocks).flatMap(m => m.questions);
  assert.strictEqual(qs.length, 669);
  assert(qs.every(q => q.opts.length === 3 && [0, 1, 2].includes(q.ans)));
  assert.strictEqual(new Set(qs.map(q => q.id)).size, 669);
  assert.strictEqual(cards.filter(c => c.t === 'm').length, 1176);
});
test('tarjetas: cada una se entiende sola y pertenece a un LM del plan', () => {
  const d = device(fakeGitHub()), seen = new Set();
  const tasks = new Set([...d.run(`ALL.map(t => t.k)`)]);
  for (const c of cards){
    assert(tasks.has(`${c.a}-lm${c.lm}-p`), `${c.id}: sin Practice de LM${c.lm}`);
    const words = c.q.replace(/<[^>]+>/g, ' ').replace(/\$[^$]*\$/g, ' ').trim().split(/\s+/);
    assert(c.o && c.o.length === 3 && new Set(c.o).size === 3 && c.c >= 0 && c.c < 3, `${c.id}: sin sus tres opciones`);
    if (c.t === 'f') assert(words.length >= 3, `${c.id}: solo trae una etiqueta: ${c.q}`);
    const key = c.q + (c.o || []).join('|');
    assert(!seen.has(key), `${c.id}: pregunta repetida`); seen.add(key);
  }
  assert(/<table>.*>60<.*<\/table>/.test(cards.find(c => c.id === 'q6-8dd543d9a2').q));
  assert(!cards.some(c => /^(Using the table|The same|The exporter)|two roasters above|that note/.test(c.q)));
});
test('tarjetas nuevas: solo de LMs con su Practice hecha', () => {
  const d = device(fakeGitHub());
  d.run(`['c-lm1-p', 'c-lm2-p'].forEach(k => { done[k] = true; })`);
  assert.deepStrictEqual([...new Set(d.run(`CARDS.filter(unlocked).map(c => c.a + c.lm)`))].sort(), ['c1', 'c2']);
  const s = [...d.run(`buildSession('2026-12-14').map(id => { const c = cardItem(id); return c.a + c.lm; })`)];
  assert(s.length === 20 && s.every(x => ['c1', 'c2'].includes(x)));
});
test('cada slide de la lista y de las tareas tiene su PDF en cfa-datos', () => {
  const d = device(fakeGitHub()), have = new Set(fs.readdirSync(path.join(DATA, 'slides')));
  const listed = [...d.run(`AREAS.flatMap(a => a.parts.map(p => slideFile(a.k, p)))`)];
  assert.deepStrictEqual(listed.slice().sort(), [...have].sort());
  const tasks = [...d.run(`ALL.map(t => actionFor(t)).filter(a => a && a.type === 'slides' && a.lm).map(a => { const p = partOf(a.area, a.lm); return p ? slideFile(a.area, p) : a.area + a.lm; })`)];
  assert(tasks.length > 100 && tasks.every(f => have.has(f)));
  assert.strictEqual(d.run(`partOf('f', 5).lm`), 'LM4-LM5');
});
test('cada tarea de ejercicio o formulario del 12 dic al 22 feb abre lo que le toca', () => {
  const d = device(fakeGitHub());
  const missing = d.run(`ALL.filter(t => t.date >= '2026-12-12' && t.date <= '2027-02-22' && !actionFor(t)).map(t => t.k + ' ' + t.text)`)
    .filter(s => !/-lm\d+-p |^sim\d-(s\d|pause|rev) | 🧾 /.test(s));
  assert.deepStrictEqual([...missing], []);
  assert(d.run(`ALL.every(t => { const a = actionFor(t); return !a || a.type !== 'form' || (a.forms.length && a.forms.every(f => FORM_CODE[f])); })`));
  assert.deepStrictEqual([...d.run(`actionFor(TASK.get('rp-20270126-1')).forms`)], ['e', 'c']);
  assert.strictEqual(d.run(`actionFor(TASK.get('rp-20270125-2')).n`), 45);
});
test('mock completo marca la tarea y guarda el %; el repetido conserva el primero', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('c', 'examen')`); answer(d, 50);
  d.run(`finish('ask')`);
  assert.strictEqual(d.run(`done['c-mock']`), true);
  assert.strictEqual(d.run(`log['c-mock'].score`), 100);
  d.run(`startMock('c', 'examen')`); answer(d, 50, false);
  d.run(`finish('ask')`);
  assert.strictEqual(d.run(`log['c-mock'].score`), 100);
  assert.strictEqual(d.run(`practice.exams.length`), 2);
  assert.strictEqual(d.run(`saved`), null);
});
test('mock a medias: pregunta, y calificarlo o guardarlo no marca', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('c', 'examen')`); answer(d, 10);
  d.run(`finish('ask')`);
  assert.strictEqual(d.run(`run.asking`), true);
  d.run(`saveForLater()`);
  assert.strictEqual(d.run(`saved.ans.filter(x => x !== null).length`), 10);
  d.run(`resumeExam(); finish('grade')`);
  assert.strictEqual(d.run(`!!done['c-mock']`), false);
  assert.strictEqual(d.run(`practice.exams[0].partial`), true);
  assert.strictEqual(d.run(`lastMock('c')`), null);
  assert.strictEqual(d.run(`wrongList(practice.exams[0])`), '');
});
test('tiempo agotado: se califica y marca', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('c', 'examen')`); answer(d, 25);
  d.run(`finish('time')`);
  assert.strictEqual(d.run(`log['c-mock'].score`), 50);
});
test('área protegida: ni estudio, ni parcial, ni errores muestran sus preguntas', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('fi', 'estudio')`);
  assert.strictEqual(d.run(`run`), null);
  assert.strictEqual(d.run(`parcialIds(2).length`), 0);
  d.run(`practice.hist['06-01-001'] = {n:1, ok:0, last:0}`);
  assert.strictEqual(d.run(`errorIds().length`), 0);
});
test('parciales: 15 o 20 por área, sin repetir', () => {
  const d = device(fakeGitHub());
  d.run(`AREA_KEYS.forEach(a => { done[a + '-mock'] = true; })`);
  for (const [n, each] of [[1, 15], [2, 20], [3, 20]]){
    const ids = [...d.run(`parcialIds(${n})`)];
    assert.strictEqual(ids.length, 60); assert.strictEqual(new Set(ids).size, 60);
    const areas = d.run(`PARCIALES[${n}].areas`);
    for (const a of areas) assert.strictEqual(ids.filter(id => d.run(`question('${id}').area`) === a).length, each);
  }
});
test('parcial reabierto sigue descontando tiempo; al agotarse se califica', () => {
  const d = device(fakeGitHub());
  d.run(`AREA_KEYS.forEach(a => { done[a + '-mock'] = true; }); startParcial(1); choose((question(run.ids[0]).ans + 1) % 3)`);
  d.run(`run = null`); d.advance(600);
  d.run(`resumeExam()`);
  assert.strictEqual(d.run(`run.left`), 90 * 60 - 600);
  d.run(`run = null`); d.advance(6000);
  d.run(`resumeExam()`);
  assert.strictEqual(d.run(`run.kind`), 'resultado');
  assert.strictEqual(d.run(`log['par1-ex'].score`), 0);
  assert.strictEqual(d.run(`Object.keys(practice.exams[0].byArea).length`), 4);
});
test('terminar una slide marca sus tareas del plan y se puede quitar', () => {
  const d = device(fakeGitHub()), i = lm => d.run(`AREA_BY_K.q.parts.indexOf(partOf('q', ${lm}))`);
  d.run(`toggleDeck('q', ${i(7)})`);
  assert.deepStrictEqual([...d.run(`Object.keys(done).sort()`)], ['q-lm7-s1', 'q-lm7-s2']);
  assert.deepStrictEqual([...d.run(`lmsDone('q', 's')`)], [1, 11]);
  d.run(`toggleDeck('q', ${i(7)})`);
  assert.strictEqual(d.run(`Object.keys(done).length`), 0);
  d.run(`toggleDeck('f', AREA_BY_K.f.parts.indexOf(partOf('f', 5)))`);
  assert(d.run(`deckDone('f', partOf('f', 4))`) && d.run(`lmsDone('f', 's')[0]`) === 2);
});
test('error en «Por tema» regresa mañana como tarjeta, dentro de las 20', () => {
  const d = device(fakeGitHub(), {today:'2026-12-14'});
  d.run(`startTopic(['fi'], 10); choose((question(run.ids[0]).ans + 1) % 3)`);
  const id = d.run(`run.ids[0]`);
  assert.strictEqual(d.run(`cardState.s['${id}'].due`), '2026-12-15');
  const s = [...d.run(`buildSession('2026-12-15')`)];
  assert(s.includes(id)); assert(s.length <= 20);
});
test('ritmo: 10 preguntas, al menos la mitad de LM10 y LM6, y marca la tarea del día', () => {
  const d = device(fakeGitHub());
  d.run(`done['q-mock'] = true; startRitmo()`);
  assert.strictEqual(d.run(`run.ids.length`), 10);
  assert(d.run(`run.ids.filter(id => [6, 10].includes(question(id).lm)).length`) >= 5);
  answer(d, 10); d.run(`finish('ask')`);
  assert.strictEqual(d.run(`done['qp-20261212']`), true);
});
test('segundo intento de Quant marca su propia tarea', () => {
  const d = device(fakeGitHub(), {today:'2027-01-24'});
  d.run(`done['q-mock'] = true`);
  assert.strictEqual(d.run(`mockTask('q', todayStr())`), 'q-mock2');
  assert.strictEqual(d.run(`mockTask('e', todayStr())`), 'e-mock');
});
test('historial pegado de un mock', () => {
  const d = device(fakeGitHub());
  const id = mocks.q.questions[0].id;
  assert.strictEqual(d.run(`importHistory(JSON.stringify({cfa:'hist', code:'01', hist:{'${id}':{n:2, ok:1, last:0}, otro:{n:1}}}))`), 1);
  assert.strictEqual(d.run(`importHistory('basura')`), 0);
});
test('rondas: cada día del plan conserva sus minutos y ninguna pasa de 60, salvo los exámenes', () => {
  const d = device(fakeGitHub());
  const bad = d.run(`PLAN.map(day => {
    const ts = ALL.filter(t => t.date === day.date);
    const rs = rounds(ts.map(t => ({k:t.k, min:t.min, left:t.min, exam:isExamTask(t.k)})));
    const sum = k => rs.reduce((s, r) => s + r.parts.filter(p => p.k === k).reduce((x, p) => x + p.min, 0), 0);
    const ok = ts.every(t => sum(t.k) === t.min) && rs.every(r => r.exam || (r.min <= 60 && r.min === r.parts.reduce((s, p) => s + p.min, 0)));
    return ok ? null : day.date;
  }).filter(Boolean)`);
  assert.deepStrictEqual([...bad], []);
  assert.deepStrictEqual([...d.run(`['2026-12-14', '2027-01-04', '2027-01-20'].map(pomosFor)`)], [4, 3, 1]);
});
test('rondas: «Me faltó» deja 15 min, «Hecha» completa la tarea, y se une entre dos dispositivos', async () => {
  const hub = fakeGitHub(), pc = device(hub), cel = device(hub);
  const k = pc.run(`ALL.find(t => t.date === '2026-12-12' && t.min >= 60 && !isExamTask(t.k)).k`), min = pc.run(`TASK.get('${k}').min`);
  pc.run(`closeRound([{k:'${k}', min:50, at:0}], false, '2026-12-12')`);
  assert.strictEqual(pc.run(`focusParts['${k}']`), 35);
  assert.strictEqual(pc.run(`pendingToday('2026-12-12').find(x => x.k === '${k}').left`), min - 35);
  await pc.run(`push()`);
  cel.run(`loadLocal()`); await cel.run(`sync()`);
  assert.strictEqual(cel.run(`focusParts['${k}']`), 35);
  cel.run(`closeRound([{k:'${k}', min:${min - 35}, at:35}], true, '2026-12-12')`);
  assert.strictEqual(cel.run(`done['${k}']`), true);
  assert.strictEqual(cel.run(`focusParts['${k}']`), undefined);
  assert.strictEqual(cel.run(`focusRounds['2026-12-12']`), 2);
  cel.run(`setCompleted('${k}', false)`);
  assert.strictEqual(cel.run(`pendingToday('2026-12-12').find(x => x.k === '${k}').left`), min);
});
test('reloj: a los 50 min pregunta, «Hecha» inicia el descanso y sobrevive a recargar', () => {
  const hub = fakeGitHub(), d = device(hub);
  d.run(`startRound()`);
  const parts = d.run(`JSON.stringify(pomo.parts)`);
  d.advance(1500);
  const again = device(hub); Object.assign(again.storage, d.storage); again.advance(1500);
  again.run(`loadPomo()`);
  assert.strictEqual(again.run(`pomo.left`), 25 * 60);
  assert.strictEqual(again.run(`JSON.stringify(pomo.parts)`), parts);
  again.advance(1600); again.run(`tick()`);
  assert.strictEqual(again.run(`pomo.phase`), 'ask');
  again.run(`finishRound(true)`);
  assert.strictEqual(again.run(`pomo.phase`), 'rest');
  assert.strictEqual(again.run(`focusRounds['2026-12-12']`), 1);
  assert.strictEqual(Math.round(again.run(`focusDays['2026-12-12']`)), 50);
  again.advance(601); again.run(`tick()`);
  assert.strictEqual(again.run(`pomo.phase`), 'focus');   // la segunda ronda empieza sola
});
test('quitar el ✓ de una slide respeta los bloques que ya estaban hechos', () => {
  const d = device(fakeGitHub()), i = d.run(`AREA_BY_K.q.parts.indexOf(partOf('q', 7))`);
  d.run(`setCompleted('q-lm7-s1', true); toggleDeck('q', ${i}); toggleDeck('q', ${i})`);
  assert.deepStrictEqual([...d.run(`Object.keys(done)`)], ['q-lm7-s1']);
});
test('páginas de cada ronda: los bloques cubren el PDF en orden', () => {
  const d = device(fakeGitHub()), pg = d.run(`partOf('q', 7).pg`);
  const [m1, m2] = [...d.run(`[TASK.get('q-lm7-s1').min, TASK.get('q-lm7-s2').min]`)];
  const a = [...d.run(`pageRange('q-lm7-s1', 0, ${m1})`)], b = [...d.run(`pageRange('q-lm7-s2', 0, ${m2})`)];
  assert.strictEqual(a[0], 1); assert.strictEqual(b[1], pg); assert(b[0] === a[1] || b[0] === a[1] + 1);
  assert.strictEqual(d.run(`pageRange('f-lm4-s1', 0, 30)`), null);
});
test('mocks: LM y LOS solo al estudiar; la sesión de LMs no cambia el % ni toca un mock a medias', () => {
  const d = device(fakeGitHub());
  d.run(`openPick('c')`); assert.strictEqual(d.run(`pr.pick`), null);           // área protegida
  assert(!d.run(`examsView()`).includes('data-pickarea="c"'));
  d.run(`startMock('c', 'examen'); renderRun()`);
  assert(!/LM\d/.test(d.els.app.innerHTML.split('class="meter"')[0].split('qhead')[1]));
  answer(d, 50); d.run(`finish('ask')`);
  const pct = d.run(`lastMock('c').pct`);
  d.run(`startMock('c', 'examen'); choose(1); saveForLater()`);
  d.run(`openPick('c'); pr.pick.n = 10; pr.pick.mode = 'examen'; startLms()`);
  answer(d, 10, false); d.run(`finish('ask')`);
  assert.strictEqual(d.run(`lastMock('c').pct`), pct);
  assert.strictEqual(d.run(`practice.exams[practice.exams.length - 1].kind`), 'lms');
  assert.strictEqual(d.run(`log['c-mock'].score`), 100);
  assert.strictEqual(d.run(`saved.title`), 'Mock Corp Fin');
  d.run(`openPick('c'); startLms(); renderRun()`);
  assert(/LM\d/.test(d.els.app.innerHTML));
});
test('errores de mock: tarjeta mañana al repasar, 3 días si aciertas y máximo la mitad del día', () => {
  const d = device(fakeGitHub());
  d.run(`done['q-mock'] = true; startRetry([MOCKS.q.questions[0].id], 'x', 'mocks')`);
  d.run(`choose((question(run.ids[0]).ans + 1) % 3)`);
  const id = d.run(`run.ids[0]`);
  assert.strictEqual(d.run(`cardState.s['${id}'].due`), '2026-12-13');
  d.run(`startRetry(['${id}'], 'x', 'mocks'); choose(question(run.ids[0]).ans)`);
  assert.strictEqual(d.run(`cardState.s['${id}'].due`), '2026-12-15');
  d.run(`MOCKS.q.questions.slice(0, 30).forEach(q => { cardState.s[q.id] = {b:-1, f:1, due:'2026-12-13'}; })`);
  d.run(`cardState.s = cardState.s; AREA_KEYS.forEach(a => { done[a + '-lm1-p'] = true; })`);
  const s = [...d.run(`buildSession('2026-12-13')`)];
  assert.strictEqual(s.filter(x => d.run(`MOCKQ.has('${x}')`)).length, 10);
  assert(s.length <= 20);
  assert.strictEqual([...d.run(`buildSession('2027-01-30')`)].filter(x => d.run(`MOCKQ.has('${x}')`)).length, 5);
  d.run(`delete done['q-mock']`);
  assert.strictEqual([...d.run(`buildSession('2026-12-13')`)].filter(x => d.run(`MOCKQ.has('${x}')`)).length, 0);
});
test('reloj flotante: fuera de Hoy, no en exámenes; reiniciar deja la misma ronda en pausa', () => {
  const d = device(fakeGitHub());
  d.els.viewer = {hidden:true};
  d.run(`drawFloat()`); assert.strictEqual(d.run(`$('float').hidden`), true);
  d.run(`startRound(); ui.page = 'material'; drawFloat()`);
  assert.strictEqual(d.run(`$('float').hidden`), false);
  const parts = d.run(`JSON.stringify(pomo.parts)`);
  d.advance(600); d.run(`tick(); pomoReset()`);
  assert.deepStrictEqual([d.run(`pomo.left`), d.run(`!!pomo.timer`), d.run(`JSON.stringify(pomo.parts)`)], [3000, false, parts]);
  d.run(`startMock('c', 'examen'); drawFloat()`);
  assert.strictEqual(d.run(`$('float').hidden`), true);
});
test('reloj flotante: se queda donde se suelta, dentro de la pantalla, y aparte en slides y páginas', () => {
  const d = device(fakeGitHub());
  assert.deepStrictEqual({...d.run(`floatSpot(6, 6, 100, 40, 412, 892)`)}, {x:0, y:0});
  assert.deepStrictEqual({...d.run(`floatSpot(156, 426, 100, 40, 412, 892)`)}, {x:.5, y:.5});
  assert.deepStrictEqual({...d.run(`floatSpot(-50, 5000, 100, 40, 412, 892)`)}, {x:0, y:1});
  d.storage['cfa-reloj'] = JSON.stringify({slides:{x:.25, y:.75}});
  d.els.viewer = {hidden:false};
  d.run(`startRound(); ui.page = 'material'; drawFloat()`);
  assert.deepStrictEqual([d.els.float.style['--x'], d.els.float.style['--y']], [.25, .75]);
  assert.strictEqual(d.run(`$('viewer').hidden = true; floatPlaces()[floatView()]`), undefined);
});
/* Cierra la pestaña y abre otra con lo guardado en el equipo, `secs` segundos después */
function reopen(d, secs = 0, today){
  d.run(`saveLast()`);
  const again = device(fakeGitHub(), today && {today});
  Object.assign(again.storage, d.storage); again.advance(d.ctx.Date.now() - again.ctx.Date.now() + secs);
  again.run(`start()`);
  return again;
}
function signedIn(opts){ const d = device(fakeGitHub(), opts); d.storage.cfa_gh = 'prueba'; return d; }
test('reabrir: sigue en la misma pregunta, con sus respuestas, y el tiempo fuera no corre', () => {
  const d = signedIn();
  d.run(`done['q-mock'] = true; persist('progress'); startTopic(['fi'], 10); choose(1); run.i = 3; run.elapsed = 90; render()`);
  const a = reopen(d, 3600);
  assert.deepStrictEqual([a.run(`ui.page`), a.run(`run.i`), a.run(`run.ans[0]`), a.run(`run.elapsed`), a.run(`run.pauses`)], ['practicar', 3, 1, 90, 0]);
  assert.strictEqual(a.run(`run.ids.join()`), d.run(`run.ids.join()`));
  assert(a.els.app.innerHTML.includes('Question 4 of 10'));
  d.run(`startRitmo(); run.left = 400; render()`);
  const b = reopen(d, 600);
  assert.deepStrictEqual([b.run(`run.left`), b.run(`run.pauses`), b.run(`run.pausedSecs`)], [400, 1, 600]);
  d.run(`delete done['q-mock']; persist('progress')`);                 // área protegida otra vez: no se muestra
  const c = reopen(d);
  assert.deepStrictEqual([c.run(`ui.page`), c.run(`run`)], ['practicar', null]);
});
test('reabrir: tarjeta contestada, página con sus filtros, slide y formulario', () => {
  const d = signedIn();
  d.run(`done['c-lm1-p'] = true; persist('progress'); go('practicar'); answered.choice = 2; persist('cards'); render()`);
  const a = reopen(d, 600);
  assert.deepStrictEqual([a.run(`answered.choice`), a.run(`answered.id`)], [2, d.run(`answered.id`)]);
  assert(a.run(`Date.now() - shownAt`) < 5000);
  d.run(`ui.sub = 'mes'; ui.cal = 0; go('plan')`);
  assert.deepStrictEqual([reopen(d).run(`ui.sub + ui.cal`), reopen(d, 86400).run(`ui.sub + (ui.cal === 0)`)], ['mes0', 'mesfalse']);
  d.run(`go('material'); openSlides('q', partOf('q', 7))`);
  const s = reopen(d);
  assert.deepStrictEqual([s.run(`ui.page`), s.run(`deck.file`), s.run(`$('viewer').hidden`)], ['material', d.run(`slideFile('q', partOf('q', 7))`), false]);
  d.run(`closeForm(); ui.form = 'fi'; render()`);
  assert.strictEqual(reopen(d).run(`ui.form`), 'fi');
});
test('reabrir: un examen no arranca su reloj solo; queda «A medias» en Mocks', () => {
  const d = signedIn();
  d.run(`startMock('c', 'examen'); choose(1)`);
  const a = reopen(d, 3600);
  assert.deepStrictEqual([a.run(`ui.page`), a.run(`run`), a.run(`saved.ans[0]`)], ['mocks', null, 1]);
  assert(a.els.app.innerHTML.includes('A medias'));
  a.run(`resumeExam()`);
  assert.deepStrictEqual([a.run(`run.left`), a.run(`run.pauses`)], [d.run(`run.left`), 1]);
});
test('reabrir: sin nada guardado abre en Hoy; si lo guardado no sirve, lo borra; al salir no queda rastro', () => {
  const d = device(fakeGitHub());
  d.run(`start()`); assert.strictEqual(d.run(`ui.page`), 'hoy');
  d.run(`saveLast()`); assert(!('cfa_lugar' in d.storage));             // sin clave no guarda
  for (const bad of ['{', '{"ui":{"page":"nada"},"pr":{},"open":[]}']){
    const b = signedIn(); b.storage.cfa_lugar = bad;
    b.run(`start()`);
    assert(!('cfa_lugar' in b.storage)); assert.strictEqual(b.ctx.reloads, 1);
  }
});
test('tarjetas: una sesión sin empezar no pisa la que ya va en otro dispositivo', async () => {
  const hub = fakeGitHub(), cel = device(hub), pc = device(hub);
  for (const d of [cel, pc]) d.run(`done['c-lm1-p'] = true; startDay()`);
  cel.run(`currentCard(); answered = {id:'x', choice:0}; grade('knew')`); await cel.run(`push()`);
  pc.run(`persist('cards')`); await pc.run(`sync()`);
  assert.strictEqual(pc.run(`cardState.day.seen`), 1);
  assert.strictEqual(pc.run(`cardState.day.queue.join()`), cel.run(`cardState.day.queue.join()`));
  assert.strictEqual(hub.read('avance/cards.json').day.seen, 1);
});
test('pantalla completa: «atrás» solo sale de ella, y salir con ✕ o Escape no cierra la slide', () => {
  const d = device(fakeGitHub());
  d.run(`setFull(true)`);
  assert(d.run(`isFull() && history.state.full`));
  d.run(`history.state = null`);                                        // «atrás» del celular
  assert.strictEqual(d.run(`backInFull()`), true);
  assert.deepStrictEqual([d.run(`isFull()`), d.run(`history.backs`)], [false, 0]);
  assert.strictEqual(d.run(`backInFull()`), false);                     // el siguiente «atrás» ya es normal
  d.run(`setFull(true); ACTS.exitFull()`);
  assert.deepStrictEqual([d.run(`isFull()`), d.run(`history.backs`), d.run(`backInFull()`), d.run(`backInFull()`)], [false, 1, true, false]);
});
/* Lo que se ve sin abrir nada: de cada plegado solo cuenta su título */
const seen = html => html.replace(/<details[^>]*>\s*(<summary[\s\S]*?<\/summary>)[\s\S]*?<\/details>/g, '$1').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean);
test('Hoy: una sola ronda a la vista y pocas palabras, aun con atraso', () => {
  const d = device(fakeGitHub(), {today:'2026-12-15'});
  d.run(`render()`);
  const words = [...seen(d.els.app.innerHTML), ...seen(d.els.pomo.innerHTML)];
  assert(words.length <= 120, `${words.length} palabras: ${words.join(' ')}`);
  assert(/<summary>Después · \d+ rondas<\/summary>/.test(d.els.app.innerHTML));
  assert(!/atrasado \d/.test(d.els.app.innerHTML));
});
test('títulos cortos: ninguno vacío, ninguno de más de 70 letras', () => {
  const d = device(fakeGitHub());
  assert.deepStrictEqual([...d.run(`ALL.map(t => shortTitle(t)).filter(s => !s || s.length > 70)`)], []);
  assert.strictEqual(d.run(`shortTitle(TASK.get('c-lm4-s1'))`), 'Slides · LM4 Working Capital · 1 de 2');
  assert.strictEqual(d.run(`shortTitle(TASK.get('c-lm4-p'))`), 'Practice en Canvas · LM4 (meta 70%)');
  assert.strictEqual(d.run(`shortTitle(TASK.get('c-mock'))`), 'Mock Corp Fin completo');
});
test('% de la Practice: se pide al marcarla; con «Luego» no insiste', () => {
  const d = device(fakeGitHub());
  assert.strictEqual(d.run(`scoreCard()`), '');
  d.run(`closeRound([{k:'c-lm3-p', min:45, at:0}], true, todayStr())`);
  assert(d.run(`scoreCard()`).includes('Corp Fin LM3'));
  d.run(`setScore('c-lm3-p', '80')`);
  assert.deepStrictEqual([d.run(`scoreCard()`), d.run(`log['c-lm3-p'].score`)], ['', 80]);
  d.run(`setCompleted('c-lm4-p', true); skipScore('c-lm4-p')`);
  assert.strictEqual(d.run(`scoreCard()`), '');
  assert.deepStrictEqual([...d.run(`withoutScore().map(t => t.k)`)], ['c-lm4-p']);
});
test('tarjetas: regresan 4 errores de mock, máximo 4 por LM y al menos 5 de lo reciente', () => {
  const d = device(fakeGitHub(), {today:'2026-12-14'});
  d.run(`done['q-mock'] = true; ALL.filter(t => /^(q|e)-lm\\d+-p$/.test(t.k)).forEach(t => { done[t.k] = true; })`);
  d.run(`['c-lm3-p', 'c-lm4-p'].forEach(k => { done[k] = true; log[k] = {day:'2026-12-13'}; })`);
  d.run(`MOCKS.q.questions.slice(0, 30).forEach(q => { practice.hist[q.id] = {n:1, ok:0, last:0}; })`);
  const s = [...d.run(`buildSession('2026-12-14').map(id => { const c = cardItem(id); return [MOCKQ.has(id), c.a + c.lm]; })`)].map(x => [...x]);
  assert.strictEqual(s.length, 20);
  assert.strictEqual(s.filter(x => x[0]).length, 4);
  assert.strictEqual(new Set(s.filter(x => x[0]).map(x => x[1])).size, 4);
  const perLm = {}; s.forEach(x => { perLm[x[1]] = (perLm[x[1]] || 0) + 1; });
  assert(Math.max(...Object.values(perLm)) <= 4, JSON.stringify(perLm));
  assert(s.filter(x => ['c3', 'c4'].includes(x[1])).length >= 5);
});
test('antes de un LM: 5 preguntas que no dejan errores ni tarjetas', () => {
  const d = device(fakeGitHub());
  d.run(`startProbe('f', 2)`);
  assert.deepStrictEqual([d.run(`run.ids.length`), d.run(`new Set(run.ids).size`), d.run(`run.page`)], [5, 5, 'practicar']);
  const concepts = [...d.run(`run.ids.map(id => conceptOf(question(id).los))`)];
  assert.deepStrictEqual(concepts, concepts.slice().sort((x, y) => x - y));
  assert(new Set(concepts).size >= 2);
  d.run(`for (let i = 0; i < 5; i++){ run.i = i; const q = question(run.ids[i]); choose(i ? q.ans : (q.ans + 1) % 3); } finish('ask')`);
  assert.deepStrictEqual([d.run(`Object.keys(practice.hist).length`), d.run(`Object.keys(cardState.s).length`), d.run(`practice.exams.length`)], [0, 0, 0]);
  assert.deepStrictEqual([...d.run(`practice.probe['f-lm2'].slow`)], [concepts[0]]);
  assert(d.els.app.innerHTML.includes('Con calma: ' + concepts[0]));
  assert(d.run(`probeLine('f', partOf('f', 2))`).includes('LM2 · Con calma'));
  assert.strictEqual(d.run(`canProbe('f', 2)`), false);
});
test('por qué fallaste y las 5 previas sobreviven a la unión entre dispositivos', async () => {
  const hub = fakeGitHub(), a = device(hub), b = device(hub);
  a.run(`setWhy('x', 'formula'); practice.probe['q-lm1'] = {slow:[1], fast:[]}; persist('practice')`); await a.run(`push()`);
  b.run(`setWhy('y', 'leer')`); await b.run(`sync()`); await a.run(`sync()`);
  for (const d of [a, b]) assert.deepStrictEqual([Object.keys(d.run(`practice.why`)).sort().join(), Object.keys(d.run(`practice.probe`)).join()], ['x,y', 'q-lm1']);
  a.run(`setWhy('x', 'formula')`);                                     // tocar otra vez la quita
  await a.run(`push()`); await b.run(`sync()`);
  assert.deepStrictEqual(Object.keys(b.run(`practice.why`)), ['y']);
});
test('parcial: separa lo que ya habías acertado de lo que habías fallado', () => {
  const d = device(fakeGitHub());
  d.run(`AREA_KEYS.forEach(a => { done[a + '-mock'] = true; }); startParcial(1)`);
  d.run(`run.ids.forEach((id, i) => { if (i < 20) practice.hist[id] = {n:1, ok:i < 12 ? 1 : 0, last:i < 12 ? 1 : 0}; })`);
  answer(d, 60); d.run(`finish('ask')`);
  assert.strictEqual(d.run(`JSON.stringify(run.over.seen)`), JSON.stringify({right:[12, 12], wrong:[8, 8], new:[40, 40]}));
  assert(d.els.app.innerHTML.includes('Las habías fallado: 8/8'));
});
test('mixto: solo lo que ya estudiaste', () => {
  const d = device(fakeGitHub());
  d.run(`done['c-lm1-p'] = true; done['e-lm2-p'] = true; pr.area = 'mix'; PRACTICE_ACTS.topic()`);
  assert.deepStrictEqual([...new Set(d.run(`run.ids.map(id => question(id).area + question(id).lm)`))].sort(), ['c1', 'e2']);
});
test('un examen sin respuestas no se guarda ni entra al historial', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('c', 'examen')`);
  assert.strictEqual(d.run(`saved`), null);
  d.run(`finish('grade')`);
  assert.deepStrictEqual([d.run(`practice.exams.length`), d.run(`!!done['c-mock']`)], [0, false]);
  d.run(`practice.exams.push({id:'v', kind:'mock', area:'f', title:'Mock FSA', date:'2026-12-12', n:2, ok:0, pct:0, partial:true, wrong:['a', 'b'], mine:[null, null]})`);
  assert(!d.run(`examHistory()`).includes('Mock FSA'));
});
test('descartar un examen a medias', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('c', 'examen'); choose(1); saveForLater()`);
  assert(d.run(`savedCard()`).includes('data-act="discard"'));
  d.run(`ACTS.discard()`);
  assert.strictEqual(d.run(`saved`), null);
});
test('tiempo por pregunta: promedio, pasadas de 90 s y las más lentas', () => {
  const d = device(fakeGitHub());
  d.run(`startMock('c', 'examen')`); answer(d, 50);
  d.run(`run.t = []; run.t[0] = 200; run.t[1] = 40; finish('ask')`);
  assert.strictEqual(d.run(`practice.exams[0].t.length`), 50);
  assert(d.els.app.innerHTML.includes('120 s en promedio · 1 pasaron de 90 s'));
  assert(d.els.app.innerHTML.includes('P1 3:20'));
});
test('terminar con preguntas sin contestar pregunta antes', () => {
  const d = device(fakeGitHub());
  d.run(`startTopic(['fi'], 10); window.confirm = () => false; finish('ask')`);
  assert.strictEqual(d.run(`run.kind`), 'tema');
});
test('pantalla encendida mientras corre un reloj y se suelta al pausar', async () => {
  const d = device(fakeGitHub()), log = [];
  d.ctx.navigator = {wakeLock:{request:async () => { log.push('pide'); return {addEventListener(){}, release:async () => { log.push('suelta'); }}; }}};
  d.run(`startRound()`); await d.run(`keepAwake()`);
  d.run(`creditFocus(); stopTimer()`); await d.run(`keepAwake()`);
  assert.deepStrictEqual(log, ['pide', 'suelta']);
});
test('Plan vive en Avance y las acciones del análisis salen en Hoy', () => {
  const d = device(fakeGitHub());
  assert(d.run(`ui.page = 'plan'; pagePlan()`).includes('data-go="avance"'));
  assert.strictEqual(d.run(`actionsCard()`), '');
  d.run(`analysis = {date:'2026-12-11', text:'x', acciones:['Uno', 'Dos', 'Tres', 'Cuatro']}`);
  const card = d.run(`actionsCard()`);
  assert(card.includes('3 acciones de la semana') && card.includes('Tres') && !card.includes('Cuatro'));
  d.run(`analysis.date = '2026-11-20'`);
  assert.strictEqual(d.run(`actionsCard()`), '');
});
test('unión: conserva las marcas de ambos y respeta las quitadas', () => {
  const d = device(fakeGitHub());
  const out = d.run(`mergeDoc('progress', {done:{a:true, b:true}}, {done:{a:true, b:true, m:true}}, {done:{a:true, t:true}})`);
  assert.deepStrictEqual(Object.keys(out.done).sort(), ['a', 'm', 't']);
});
test('dos dispositivos, sin internet y conflicto de escritura', async () => {
  const hub = fakeGitHub();
  hub.files['avance/progress.json'] = {sha:'s0', text:JSON.stringify({done:{'q-mock':true}})};
  const pc = device(hub), cel = device(hub);
  for (const d of [pc, cel]){ d.run(`loadLocal()`); await d.run(`sync()`); assert.strictEqual(d.run(`done['q-mock']`), true); }
  pc.run(`setCompleted('c-lm3-p', true)`); cel.run(`setCompleted('c-lm4-p', true)`);
  await pc.run(`push()`); await cel.run(`push()`);                 // el celular escribe con un sha viejo
  await pc.run(`sync()`);
  for (const d of [pc, cel]) assert.deepStrictEqual(Object.keys(d.run(`done`)).sort(), ['c-lm3-p', 'c-lm4-p', 'q-mock']);
  hub.setOffline(true);
  cel.run(`setCompleted('c-lm5-p', true); setCompleted('q-mock', false)`);
  await cel.run(`push()`);
  assert(cel.run(`Object.keys(store.dirty).length`) > 0);
  const reopened = device(hub);                                    // cerrar y abrir con lo guardado en el equipo
  Object.assign(reopened.storage, cel.storage);
  hub.setOffline(false);
  reopened.run(`loadLocal()`); await reopened.run(`sync()`);
  assert.deepStrictEqual(Object.keys(hub.read('avance/progress.json').done).sort(), ['c-lm3-p', 'c-lm4-p', 'c-lm5-p']);
});

test('explicación: fórmula, regla, pasos, tu respuesta y plegables, en ese orden; sin x, el texto de siempre', () => {
  const d = device(fakeGitHub());
  const x = {f:[['Teorema de Bayes', 'a=b']], r:'regla uno', s:['paso uno', 'paso dos'], n:[['A', 'nota A'], ['B', 'nota B']], k:"<div class='keys'>teclas</div>"};
  const h = d.run(`explain(${JSON.stringify({x, correct:2, chosen:0})})`);
  const at = s => { const i = h.indexOf(s); assert(i >= 0, s); return i; };
  assert(at('Fórmula') < at('Regla') && at('Regla') < at('Paso a paso') && at('Paso a paso') < at('Tu respuesta (A)') && at('Tu respuesta (A)') < at('¿Y las otras?') && at('¿Y las otras?') < at('Teclas BA II Plus'));
  assert.strictEqual(h.split('nota A').length, 2);                                   // tu respuesta no se repite en «las otras»
  assert(h.includes('nota B') && h.includes('$$a=b$$'));
  assert(!d.run(`explain(${JSON.stringify({x, correct:2, chosen:2})})`).includes('Tu respuesta'));
  const old = d.run(`explain(${JSON.stringify({correct:1, chosen:1, old:'texto viejo', calc:'1 [+] 1'})})`);
  assert(old.includes('texto viejo') && old.includes('BA II Plus') && !old.includes('Paso a paso'));
});
test('explicación: no se ve antes de contestar ni en examen; los datos traen x en las áreas entregadas', () => {
  const d = device(fakeGitHub());
  d.run(`startTopic(['q'], 5, 0)`); d.run(`renderRun()`);
  assert(!d.els.app.innerHTML.includes('class="xp"'));
  d.run(`choose(0)`); d.run(`renderRun()`);
  assert(d.els.app.innerHTML.includes('class="xp"'));
  d.run(`startMock('q', 'examen'); choose(0); renderRun()`);
  assert(!d.els.app.innerHTML.includes('class="xp"') && !d.els.app.innerHTML.includes('class="exp"'));
  for (const a of ['q', 'e', 'c', 'f']){
    const qs = mocks[a].questions;
    assert(qs.every(q => q.x && (q.x.f || q.x.r || (q.x.s && q.x.s.length))), `${a}: hay preguntas sin fórmula, regla ni pasos`);
  }
  assert(cards.filter(c => c.t === 'm' && 'qecf'.includes(c.a.length === 1 ? c.a : '-')).every(c => c.x));
});
test('calculadora: el botón solo sale con una pregunta en pantalla; memorias y flujos se conservan', () => {
  const d = device(fakeGitHub());
  d.run(`document.querySelector = s => s.includes('div.stem') ? {} : null`);
  d.run(`ui.page = 'practicar'; drawCalc()`); assert.strictEqual(d.els.calcBtn.hidden, false);
  d.run(`ui.page = 'hoy'; drawCalc()`); assert.strictEqual(d.els.calcBtn.hidden, true);
  d.run(`document.querySelector = () => null; ui.page = 'mocks'; drawCalc()`); assert.strictEqual(d.els.calcBtn.hidden, true);   // sin pregunta (resultados, pausa)
  d.run(`calcPress('2'); calcPress('+'); calcPress('3'); calcPress('=')`);
  assert.strictEqual(d.run(`calcGet().view().main`), '5.0000');
  d.run(`calcPress('9'); calcPress('STO'); calcPress('1')`);
  const otro = device(fakeGitHub()); Object.assign(otro.storage, d.storage);          // cerrar y abrir
  otro.run(`calcPress('RCL'); calcPress('1')`);
  assert.strictEqual(otro.run(`calcGet().view().main`), '9.0000');
});
test('calculadora: el tamaño parte del actual como mínimo y crece hasta 80% (celular) u 85% (computadora)', () => {
  const d = device(fakeGitHub());
  const lim = (H, W, wide) => d.run(`calcLimits(${H}, ${W}, ${wide})`);
  assert(Math.abs(lim(740, 390, false).base - 384.8) < 0.1);
  assert(Math.abs(lim(740, 390, false).max - 0.8 * 740 / 384.8) < 0.001);
  assert.strictEqual(lim(900, 1400, true).base, 430);
  assert(Math.abs(lim(900, 1400, true).max - 0.85 * 900 / 430) < 0.001);
  assert(lim(900, 500, true).max < lim(900, 1400, true).max);               // una ventana angosta limita el ancho
  assert.strictEqual(d.run(`calcClamp(0.4, 740, 390, false)`), 1);          // nunca menos que hoy
  assert.strictEqual(d.run(`calcClamp(NaN, 740, 390, false)`), 1);          // un valor guardado roto no la descompone
  assert(Math.abs(d.run(`calcClamp(9, 740, 390, false)`) - lim(740, 390, false).max) < 1e-9);
  const w = d.run(`(() => { let w = {}; window.innerHeight = 740; window.innerWidth = 390; document.documentElement.style = {setProperty(k, v){ w[k] = v; }}; calcApply(1.2); return w; })()`);
  assert.strictEqual(w['--cs'], '1.200');
  assert.strictEqual(w['--calch'], (384.8 * 1.2).toFixed(1) + 'px');
  assert.strictEqual(w['--calcw'], '432.0px');
});
test('calculadora: el teclado (también el numérico) pulsa sus teclas', () => {
  const d = device(fakeGitHub());
  const f = k => d.run(`calcKeyFor(${JSON.stringify(k)})`);
  assert.strictEqual(f('7'), '7'); assert.strictEqual(f('+'), 'ADD'); assert.strictEqual(f('-'), 'SUB');
  assert.strictEqual(f('*'), 'MUL'); assert.strictEqual(f('/'), 'DIV'); assert.strictEqual(f('Enter'), 'EQ');
  assert.strictEqual(d.run(`calcKeyFor('Home', 'Numpad7')`), '7'); assert.strictEqual(d.run(`calcKeyFor('Unidentified', 'NumpadAdd')`), 'ADD');   // por su posición física
  assert.strictEqual(f('.'), 'DOT'); assert.strictEqual(f('Backspace'), 'BKSP'); assert.strictEqual(f('a'), null);
  const key = k => ({key:k, target:{tagName:'DIV'}, preventDefault(){ this.stopped = true; }});
  d.run(`calcOpen = false`);
  const cerrada = key('5'); d.ctx.calcKeyboard(cerrada); assert(!cerrada.stopped);          // cerrada: no toca el teclado
  d.run(`calcOpen = true; document.querySelector = () => null`);
  for (const k of ['2', '+', '3', 'Enter']) d.ctx.calcKeyboard(key(k));
  assert.strictEqual(d.run(`calcGet().view().main`), '5.0000');
  const campo = key('5'); campo.target.tagName = 'INPUT'; d.ctx.calcKeyboard(campo); assert(!campo.stopped);   // en un campo de texto no
});

test('ronda del día: no se arma sin bajar el avance y no repite lo contestado en otro dispositivo', async () => {
  const hub = fakeGitHub(), cel = device(hub);
  cel.run(`done['c-lm1-p'] = true; persist('progress'); startDay()`);
  const hecha = cel.run(`cardState.day.queue[0]`);
  cel.run(`currentCard(); grade('knew')`); await cel.run(`push()`);
  const pc = device(hub, {today:'2026-12-13'});
  hub.setOffline(true);
  pc.run(`store.pulledAt = 0; done['c-lm1-p'] = true`);
  assert(pc.run(`cardsView()`).includes('Esperando conexión'));
  await pc.run(`store.chain`);
  assert.strictEqual(pc.run(`cardState.day`), null);
  hub.setOffline(false);
  await pc.run(`sync()`);
  assert(!pc.run(`cardsView()`).includes('Esperando'));
  assert(pc.run(`cardState.day.queue.length`) > 0 && !pc.run(`cardState.day.queue`).includes(hecha));
  hub.setOffline(true); pc.run(`store.pulledAt = 0`);                  // sin señal a media ronda: se sigue contestando
  assert(!pc.run(`cardsView()`).includes('Esperando'));
});
test('tarjetas: al menos 8 nuevas de 20 (4 de 10) aunque sobren vencidas', () => {
  const d = device(fakeGitHub(), {today:'2026-12-18'});
  d.run(`AREA_KEYS.forEach(a => { for (let i = 1; i < 20; i++) done[a + '-lm' + i + '-p'] = true; })`);
  d.run(`CARDS.slice(0, 60).forEach(c => { cardState.s[c.id] = {b:-1, f:1, due:'2026-12-15'}; })`);
  for (const [day, size, min] of [['2026-12-18', 20, 8], ['2027-01-30', 10, 4]]){
    const s = [...d.run(`buildSession('${day}')`)];
    assert.strictEqual(s.length, size);
    assert(s.filter(id => d.run(`!cardState.s['${id}']`)).length >= min, day);
  }
});
test('⚑: la pregunta sale de las rondas, no cuenta como error y el reporte se sube', async () => {
  const hub = fakeGitHub(), d = device(hub);
  d.run(`done['c-lm1-p'] = true; persist('progress'); startDay()`);
  let id = d.run(`currentCard().c.id`);
  const total = d.run(`cardState.day.total`);
  d.run(`flagging = '${id}'; flagDraft = 'clave mal'; sendFlag()`);
  assert.deepStrictEqual([d.run(`cardState.day.total`), d.run(`cardState.day.queue.includes('${id}')`), d.run(`reported('${id}')`)], [total - 1, false, true]);
  assert(!d.run(`buildSession('2026-12-12')`).includes(id) && !d.run(`topicPool(['c'], 1).map(c => c.id)`).includes(id));
  id = d.run(`currentCard().c.id`);
  d.run(`grade('wrong')`); d.run(`flagging = '${id}'; sendFlag()`);     // ya fallada: se descuenta
  assert.deepStrictEqual([d.run(`cardState.day.seen`), d.run(`cardState.day.total`), d.run(`JSON.stringify(cardState.acc.c)`), d.run(`!!cardState.s['${id}']`)], [0, total - 2, '[0,0]', false]);
  d.run(`startTopic(['c'], 10, 1); choose((question(run.ids[0]).ans + 1) % 3)`);
  const q = d.run(`run.ids[0]`), started = d.run(`run.ids.length`);
  d.run(`flagging = '${q}'; sendFlag()`);
  assert.deepStrictEqual([d.run(`run.ids.length`), d.run(`errorIds().includes('${q}')`), d.run(`!!practice.hist['${q}']`)], [started - 1, false, false]);
  await d.run(`push()`);
  assert.strictEqual(hub.read('avance/reportes.json').items[q].estado, 'pendiente');
  d.run(`unflag('${q}')`);
  assert.strictEqual(d.run(`reported('${q}')`), false);
});
test('Revisión: la corrección de un reporte se aplica y la página muestra cambios y reportes', async () => {
  const hub = fakeGitHub(), d = device(hub), c = cards.find(x => x.a === 'c');
  hub.files['avance/reportes.json'] = {sha:'r1', text:JSON.stringify({items:{[c.id]:{at:'2026-12-12T01:00:00Z', date:'2026-12-12', estado:'corregida', a:'c', lm:c.lm, q:c.q, respuesta:'Se corrigió la opción B.', slide_pendiente:true, parche:{o:['x', 'y', 'z']}}}})};
  await d.run(`sync()`);
  assert.deepStrictEqual([...d.run(`cardById.get('${c.id}').o`)], ['x', 'y', 'z']);
  d.run(`revTab = 'reportes'`);
  const h = d.run(`pageReview()`);
  assert(h.includes('Corregida') && h.includes('Se corrigió la opción B.') && !h.includes('Retirar'));
  d.run(`revTab = 'cambios'; window.REV_DATA = {cambios:[{a:'q', lm:2, tipo:'corregida', antes:'uno', despues:'dos', motivo:'tres'}]}`);
  assert(d.run(`pageReview()`).includes('1 corregida'));
  assert(d.run(`pageProgress()`).includes('data-go="revision"'));
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests){
    try { await fn(); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FALLA ' + name + '\n' + (e.stack || e)); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} pruebas pasan`);
  process.exit(failed ? 1 : 0);
})();
