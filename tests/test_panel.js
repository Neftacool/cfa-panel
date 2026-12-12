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
  const storage = {}, el = () => ({innerHTML:'', textContent:'', hidden:true, value:'', classList:{toggle(){}, add(){}, remove(){}}, scrollIntoView(){}, querySelectorAll:() => []});
  const els = {};
  const RealDate = Date;
  let now = new RealDate(today + 'T10:00:00').getTime();
  class FakeDate extends RealDate { constructor(...a){ super(...(a.length ? a : [now])); } static now(){ return now; } }
  const ctx = {
    console, TextEncoder, Date:FakeDate, btoa, fetch:hub.fetch, confirm:() => true,
    setTimeout:() => 0, clearTimeout(){}, setInterval:() => 0, clearInterval(){},
    localStorage:{getItem:k => k in storage ? storage[k] : null, setItem:(k, v) => { storage[k] = String(v); }, removeItem:k => { delete storage[k]; }},
    document:{getElementById:id => els[id] || (els[id] = el()), querySelectorAll:() => [], querySelector:() => null, addEventListener(){}, body:el(), title:''},
    location:{hash:'', href:'https://x/'}, history:{pushState(){}, replaceState(){}}, toast:m => { ctx.lastToast = m; }
  };
  ctx.window = ctx; ctx.window.scrollTo = () => {}; ctx.window.addEventListener = () => {};
  Object.assign(ctx, {PLAN_DATA:plan, CARD_DATA:cards, MOCK_DATA:mocks});
  vm.createContext(ctx);
  for (const f of ['github.js', 'nucleo.js', 'vistas.js', 'slides.js', 'practicar.js']) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf-8'), ctx, {filename:f});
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
  d.run(`AREA_KEYS.forEach(a => { done[a + '-mock'] = true; }); startParcial(1)`);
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

(async () => {
  let failed = 0;
  for (const [name, fn] of tests){
    try { await fn(); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FALLA ' + name + '\n' + (e.stack || e)); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} pruebas pasan`);
  process.exit(failed ? 1 : 0);
})();
