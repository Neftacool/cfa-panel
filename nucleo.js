/* Datos, fechas, ritmo y guardado. Lo usan vistas.js y practicar.js. */
'use strict';
const PLAN = window.PLAN_DATA.plan, AREAS = window.PLAN_DATA.areas, INFO = window.PLAN_DATA.info || {};
const EXAM = '2027-02-24';
const AREA_BY_K = Object.fromEntries(AREAS.map(a => [a.k, a]));
const AREA_BY_TOPIC = Object.fromEntries(AREAS.map(a => [a.topic, a]));
const SPECIAL = {'Evaluación': {k:'ev', short:'Parcial'}, 'Repaso': {k:'rp', short:'Repaso'}};
const byDate = new Map(PLAN.map(d => [d.date, d]));
const MONTH_KEYS = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02'];

function pad(n){ return String(n).padStart(2, '0'); }
function iso(d){ return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function todayStr(){ return iso(new Date()); }
function parse(s){ return new Date(s + 'T00:00:00'); }
function addDays(s, n){ const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function diffDays(a, b){ return Math.round((parse(b) - parse(a)) / 864e5); }
function fmtDateLong(s){ return parse(s).toLocaleDateString('es-MX', {weekday:'long', day:'numeric', month:'long'}); }
function fmtDateShort(s){ return parse(s).toLocaleDateString('es-MX', {weekday:'short', day:'numeric', month:'short'}); }
function monthKey(s){ return parse(s).toLocaleDateString('es-MX', {month:'long', year:'numeric'}); }
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function areaOf(topic){ return AREA_BY_TOPIC[topic] || SPECIAL[topic] || {k:'rp', short:topic}; }
function color(topic){ return `var(--a-${areaOf(topic).k})`; }
function fmtH(m){ return (m / 60).toFixed(m >= 600 ? 0 : 1).replace(/\.0$/, ''); }

const ALL = [];
function topicFor(k, day){
  const m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-/);
  if (m) return AREA_BY_K[m[1]].topic;
  return day.topic === 'Evaluación' ? 'Evaluación' : 'Repaso';
}
PLAN.forEach(d => d.tasks.forEach((t, i) => {
  const k = t[2] || 't' + d.date.replace(/-/g, '') + '_' + i;
  ALL.push({date:d.date, i, text:t[0], min:t[1], topic:topicFor(k, d), k});
}));
const TASK = new Map(ALL.map(t => [t.k, t]));

/* ---------- ritmo (funciones puras) ---------- */
const PLAN_START = '2026-12-12', DEADLINE = '2027-02-10', LAST_DAY = '2027-02-23';
const FREE_DAYS = ['2026-12-19', '2026-12-20', '2026-12-25', '2027-01-01'];
function isoUTC(d){ return d.toISOString().slice(0, 10); }
function shift(s, n){ const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return isoUTC(d); }
function weekday(s){ return new Date(s + 'T12:00:00Z').getUTCDay(); }
function capMin(s){
  if (FREE_DAYS.includes(s)) return 0;
  const w = weekday(s);
  if (s <= '2026-12-18') return 600;
  if (s <= '2027-01-10') return w === 0 ? 265 : 480;
  return w === 0 ? 360 : w === 6 ? 480 : 180;
}
/* Tareas de hábito (flashcards, ritmo, repaso de errores, pausas): si se saltan no se acumulan */
function isDaily(t){ return /^(fc|qp|er|buf)-/.test(t.k) || /^(🃏 Flashcards|☕)/.test(t.text); }

function computePace(all, done, log, today){
  const core = all.filter(t => t.date >= PLAN_START && !isDaily(t));
  const due = core.filter(t => t.date < today).reduce((s, t) => s + t.min, 0);
  const made = core.filter(t => done[t.k]).reduce((s, t) => s + t.min, 0);
  const diff = made - due;
  const nextDay = core.find(t => t.date >= today);
  const unit = nextDay ? core.filter(t => t.date === nextDay.date).reduce((s, t) => s + t.min, 0) : 180;

  let from = shift(today, -7); if (from < PLAN_START) from = PLAN_START;
  const inWin = s => s >= from && s < today;
  const plannedWin = core.filter(t => inWin(t.date)).reduce((s, t) => s + t.min, 0);
  const dataDays = new Set(core.filter(t => inWin(t.date)).map(t => t.date)).size;
  const doneWin = core.filter(t => done[t.k] && log[t.k] && log[t.k].at && inWin(log[t.k].day)).reduce((s, t) => s + t.min, 0);
  const rate = plannedWin ? Math.min(1.2, doneWin / plannedWin) : null;

  let eta = null;
  const early = dataDays < 3 || rate === null;
  if (!early){
    const pend = core.filter(t => t.date <= DEADLINE && !done[t.k]).map(t => ({date:t.date, left:t.min}));
    if (!pend.length) eta = today;
    let d = today < PLAN_START ? PLAN_START : today;
    while (!eta && d <= LAST_DAY){
      let budget = rate * capMin(d);
      for (const p of pend){
        if (budget <= 0) break;
        if (p.left <= 0 || (p.date > '2027-01-23' && p.date > d)) continue;
        const x = Math.min(p.left, budget); p.left -= x; budget -= x;
      }
      if (pend.every(p => p.left <= 0.5)) eta = d;
      d = shift(d, 1);
    }
  }
  let status = 'early';
  if (!early){
    if (!eta || eta > DEADLINE) status = 'risk';
    else if (diff < -unit) status = 'late';
    else if (diff > unit) status = 'ahead';
    else status = 'ok';
  }
  return {status, diff, unit, rate, eta, dataDays};
}
/* ---------- fin ritmo ---------- */

const MILESTONES = [];
PLAN.forEach(d => {
  if (d.topic === 'Evaluación') MILESTONES.push({date:d.date, kind:'parcial', title:d.sub.replace(/^🧪\s*/, ''), desc:(d.tasks.find(t => /^par\d-ex$/.test(t[2])) || d.tasks[0])[0]});
  else if (/MOCK \d/.test(d.sub)) MILESTONES.push({date:d.date, kind:'mock', title:'Simulacro ' + d.sub.replace(/^🧪\s*MOCK\s*/, '') + ' · 180 preguntas', desc:'Dos sesiones de 90 preguntas (2 h 15 min) en condiciones reales'});
});
MILESTONES.push({date:EXAM, kind:'exam', title:'EXAMEN CFA Level I', desc:INFO.examen || ''});
MILESTONES.sort((a, b) => a.date.localeCompare(b.date));
const MS_BY_DATE = new Map(MILESTONES.map(m => [m.date, m]));

/* ---------- estado ---------- */
let done = {}, log = {}, focusDays = {}, analysis = null;
let focusParts = {}, focusRounds = {};   // minutos ya estudiados de una tarea sin terminar; rondas cerradas por día
let cardState = {s:{}, day:null, last:null, acc:{}};
let practice = {hist:{}, exams:[], probe:{}, why:{}};   // probe = 5 preguntas antes de un LM; why = por qué fallaste
let saved = null;   // examen (mock o parcial) en curso
let reports = {};   // ⚑ por id de pregunta; la revisión semanal les pone estado, respuesta y parche

const scorable = t => /-lm\d+-p$|-mock2?$|-ex$|^sim\d-s2$/.test(t.k);
const isLate = (t, today) => t.date < today && !done[t.k] && !isDaily(t);
const TOTAL_MIN = ALL.reduce((s, t) => s + t.min, 0);

/* ---------- guardado: primero en el dispositivo; segundos después en cfa-datos (avance/<nombre>.json) ---------- */
const DOCS = {
  progress:{get:() => ({done}), set:v => { done = v.done || {}; }},
  reportes:{get:() => ({items:reports}), set:v => { reports = v.items || {}; applyFixes(); }},
  log:{get:() => ({entries:log}), set:v => { log = v.entries || {}; }},
  focus:{get:() => ({days:focusDays, parts:focusParts, rounds:focusRounds}), set:v => { focusDays = v.days || {}; focusParts = v.parts || {}; focusRounds = v.rounds || {}; }},
  cards:{get:() => cardState, set:v => { cardState = Object.assign({s:{}, day:null, last:null, acc:{}}, v);
    if (cardState.day){ cardState.day.queue = cardState.day.queue || []; cardState.day.again = cardState.day.again || []; } }},
  practice:{get:() => practice, set:v => { practice = {hist:v.hist || {}, exams:v.exams || [], probe:v.probe || {}, why:v.why || {}}; }},
  session:{get:() => ({s:saved}), set:v => { saved = v.s || null; }},
  analysis:{get:() => analysis || {}, set:v => { analysis = v && v.text ? v : null; }}   // solo lo escribe la tarea programada
};
const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
/* Un examen en curso y la sesión de tarjetas del día no se mezclan campo por campo */
function mergeDoc(name, base, mine, theirs){
  const whole = (b, m, t) => same(m, b) ? t : m;
  if (name === 'session') return whole(base, mine, theirs);
  if (name === 'analysis') return theirs;
  const out = clone(merge3(base, mine, theirs));
  if (name === 'cards'){
    const [b, m, t] = [base, mine, theirs].map(x => x && x.day);
    out.day = clone(m && t && !m.seen && m.date === t.date ? t : whole(b, m, t));   // una sesión sin empezar no reemplaza la de otro dispositivo
  }
  return out;
}

const SYNC_KEY = 'cfa27_sync';
const store = {base:{}, sha:{}, dirty:{}, timer:null, at:0, chain:Promise.resolve(), ready:false, pulledAt:0, waiting:false, onRemote:() => {}};
function setStatus(text){ const el = document.getElementById('syncStatus'); if (el) el.textContent = text; }
function saveLocal(){
  const docs = {};
  for (const n in DOCS) docs[n] = DOCS[n].get();
  try { localStorage.setItem(SYNC_KEY, JSON.stringify({docs, base:store.base, sha:store.sha, dirty:store.dirty})); }
  catch (e) { setStatus('Este navegador no deja guardar.'); }
}
function loadLocal(){
  let v = null;
  try { v = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) {}
  if (v){
    for (const n in DOCS) if (v.docs[n]) DOCS[n].set(v.docs[n]);
    Object.assign(store, {base:v.base || {}, sha:v.sha || {}, dirty:v.dirty || {}});
  }
  store.ready = true;
}
function persist(name){
  store.dirty[name] = (store.dirty[name] || 0) + 1;
  saveLocal();
  schedule(name === 'session' ? 20000 : 3000);
}
function schedule(ms){
  const when = Date.now() + ms;
  if (store.timer && store.at <= when) return;
  clearTimeout(store.timer); store.at = when;
  store.timer = setTimeout(() => { store.timer = null; push(); }, ms);
}
/* Las escrituras van una tras otra: cada una es un commit en la misma rama */
function queued(fn){ return store.chain = store.chain.then(fn).then(() => setStatus('Avance guardado en GitHub.'), failed); }
function failed(e){
  if (e.status === 401 || e.status === 403) setStatus('GitHub rechazó la clave; se guarda solo en este equipo. Revísala en Material.');
  else { setStatus('Sin conexión: guardado en este equipo; se subirá al volver.'); schedule(30000); }
}
async function pullOne(name, sha){
  const theirs = JSON.parse(await gh(`avance/${name}.json`, {raw:true}));
  const mine = clone(DOCS[name].get());
  const merged = mergeDoc(name, store.base[name] || {}, mine, theirs);
  store.base[name] = theirs; store.sha[name] = sha;
  if (!same(merged, theirs)) store.dirty[name] = (store.dirty[name] || 0) + 1; else delete store.dirty[name];
  if (!same(merged, mine)){ DOCS[name].set(clone(merged)); store.onRemote(name); }
  saveLocal();
}
async function pullNow(){
  const list = await ghList('avance');
  for (const name in DOCS){
    const sha = list[name + '.json'];
    if (sha && sha !== store.sha[name]) await pullOne(name, sha);
  }
}
async function pushNow(){
  for (const name of Object.keys(store.dirty)){
    if (name === 'analysis'){ delete store.dirty[name]; continue; }
    for (let tries = 0; store.dirty[name]; tries++){
      const version = store.dirty[name], body = clone(DOCS[name].get());
      try {
        const r = await gh(`avance/${name}.json`, {method:'PUT', body:{message:'avance: ' + name, content:toBase64(JSON.stringify(body)), sha:store.sha[name]}});
        store.sha[name] = r.content.sha; store.base[name] = body;
        if (store.dirty[name] === version) delete store.dirty[name];
        saveLocal();
      } catch (e) {
        if ((e.status !== 409 && e.status !== 422) || tries >= 3) throw e;
        const sha = (await ghList('avance'))[name + '.json'];          // otro dispositivo escribió antes: leer y unir
        if (sha) await pullOne(name, sha); else delete store.sha[name];
      }
    }
  }
}
function push(){ return Object.keys(store.dirty).length ? queued(pushNow) : store.chain; }
function sync(){
  return queued(async () => {
    await pullNow();
    store.pulledAt = Date.now();
    if (store.waiting){ store.waiting = false; store.onRemote(); }   // las tarjetas esperaban este momento
    await pushNow();
  });
}

function setCompleted(k, val){
  if (val){ done[k] = true; log[k] = Object.assign({}, log[k], {at:new Date().toISOString(), day:todayStr()}); }
  else { delete done[k]; delete log[k]; }
  if (k in focusParts){ delete focusParts[k]; persist('focus'); }
  persist('progress'); persist('log');
}
function setScore(k, raw){
  const n = raw === '' || raw === null ? null : Math.max(0, Math.min(100, Math.round(Number(raw))));
  const e = Object.assign({}, log[k]);
  if (n === null || Number.isNaN(n)) delete e.score; else e.score = n;
  log[k] = e; persist('log');
}
/* Marca la tarea y guarda el %. Se conserva el primer %; una tarea hecha antes del registro no recibe uno. */
function completeTask(k, score){
  if (!TASK.has(k)) return;
  const was = !!done[k];
  if (!was) setCompleted(k, true);
  if (typeof score === 'number' && log[k] && typeof log[k].score !== 'number') setScore(k, score);
}

/* ---------- tu % de cada Practice ---------- */
const PRACTICE_K = /^(q|e|c|f|eq|fi|d|a|p|et)-lm(\d+)-p$/;
const hasScore = k => !!(log[k] && typeof log[k].score === 'number');
/* La Practice que marcaste hoy y todavía no tiene %; «Luego» deja de preguntar */
const askScore = today => Object.keys(log).find(k => PRACTICE_K.test(k) && done[k] && log[k].day === today && !hasScore(k) && !log[k].later);
const withoutScore = () => ALL.filter(t => PRACTICE_K.test(t.k) && done[t.k] && !hasScore(t.k));
function skipScore(k){ log[k] = Object.assign({}, log[k], {later:true}); persist('log'); }

/* ---------- antes de un LM y por qué fallaste ---------- */
const canProbe = (a, lm) => !done[`${a}-lm${lm}-p`] && !practice.probe[`${a}-lm${lm}`];
const join = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : String(a[0]);
const probeText = r => [r.slow.length && `Con calma: ${join(r.slow)}`, r.fast.length && `Rápido: ${join(r.fast)}`].filter(Boolean).join(' · ');
const WHY = [['no', 'No lo sabía'], ['formula', 'Fórmula'], ['leer', 'Leí mal'], ['cuentas', 'Cuentas']];
function setWhy(id, w){
  if (practice.why[id] && practice.why[id].w === w) delete practice.why[id]; else practice.why[id] = {w, d:todayStr()};
  persist('practice');
}

/* ---------- títulos cortos (el buscador del plan usa el texto completo) ---------- */
function shortLm(s){
  s = s.split(':')[0].trim();
  if (s.length > 28){ const cut = s.split(/,| and /)[0]; if (cut.length >= 15) s = cut; }
  if (s.length > 46) s = s.slice(0, 43).replace(/\s+\S*$/, '').replace(/\s+(for|in|of|and|the|with|a|an)$/i, '') + '…';
  return s;
}
function shortTitle(t){
  const k = t.k, s = t.text;
  let m;
  if ((m = k.match(PRACTICE_K))) return `Practice en Canvas · LM${m[2]} (meta 70%)`;
  if ((m = s.match(/Slides [^·]*· LM(\d+): (.*?)(?: · bloque (\d+)\/(\d+).*| \(mapa.*)?$/))) return `Slides · LM${m[1]} ${shortLm(m[2])}${m[3] ? ` · ${m[3]} de ${m[4]}` : ''}`;
  if ((m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-(mock2?(?:rev)?|form)$/))){
    const name = AREA_BY_K[m[1]].short;
    return {mock:`Mock ${name} completo`, mock2:`Mock ${name} · 2º intento`, mockrev:`Revisa tus errores · Mock ${name}`, mock2rev:`Revisa tus errores · 2º intento de ${name}`, form:`Formulario ${name}`}[m[2]];
  }
  if (/^fc-/.test(k) || /^🃏 (Flashcards|Repaso diario)/.test(s)) return 'Tarjetas de hoy';
  if (/^qp-/.test(k)) return 'Ritmo Quant · 10 preguntas';
  if (/^er-/.test(k)) return 'Repasa tus errores';
  if ((m = k.match(/^par(\d)-(ex|rev|weak)$/))) return m[2] === 'ex' ? `Parcial ${m[1]} · 60 preguntas` : m[2] === 'rev' ? `Revisa tus errores · Parcial ${m[1]}` : 'Anota tus LM débiles';
  return s.replace(/^[^\p{L}\p{N}]+/u, '').split(' → ')[0].split(' — ')[0].replace(/\s*\([^)]*\)/g, '').trim() || s;
}

/* ---------- rondas de 50 min (3 rondas + descansos = 1 pomodoro) ---------- */
const ROUND = 50, SLACK = 10, MIN_START = 15, PER_POMO = 3;
/* Los mocks, parciales y simulacros van corridos, como en el examen */
const isExamTask = k => /-mock2?$|^par\d-ex$|^sim\d-s\d$/.test(k);
/* items: [{k, min, left, exam}] en el orden en que se estudian. No pierde ni inventa minutos. */
function rounds(items){
  const out = [];
  let r = null;
  const close = () => { if (r){ out.push(r); r = null; } };
  for (const it of items){
    let left = it.left;
    if (left <= 0) continue;
    if (it.exam){ close(); out.push({exam:true, min:left, parts:[{k:it.k, min:left, at:it.min - left}]}); continue; }
    while (left > 0){
      if (r && ROUND - r.min < MIN_START) close();
      if (!r) r = {min:0, parts:[]};
      const room = ROUND - r.min, take = left <= room + SLACK ? left : room;
      r.parts.push({k:it.k, min:take, at:it.min - left});
      r.min += take; left -= take;
      if (r.min >= ROUND) close();
    }
  }
  close();
  return out;
}
/* Cuántas rondas «gasta» una ronda corrida larga */
const slots = r => r.exam ? Math.max(1, Math.round(r.min / 60)) : 1;
const pomosFor = day => Math.max(1, Math.round(capMin(day) / (PER_POMO * 50)));
/* Lo pendiente de hoy: primero lo atrasado */
function pendingToday(today){
  return [...ALL.filter(t => isLate(t, today)), ...ALL.filter(t => t.date === today && !done[t.k])]
    .map(t => ({k:t.k, min:t.min, left:t.min - Math.min(t.min - 1, focusParts[t.k] || 0), exam:isExamTask(t.k)}));
}
/* Cierra una ronda: «Hecha» acredita todo; «Me faltó» deja 15 min de la última tarea para la siguiente */
function closeRound(parts, finished, today){
  parts.forEach((p, i) => {
    const t = TASK.get(p.k);
    if (!t || done[p.k]) return;
    const had = focusParts[p.k] || 0;
    let now = had + p.min;
    if (!finished && i === parts.length - 1) now = Math.max(had, Math.min(now - MIN_START, t.min - MIN_START));
    if (now >= t.min) setCompleted(p.k, true);
    else if (now > 0) focusParts[p.k] = now;
  });
  focusRounds[today] = (focusRounds[today] || 0) + slots({exam:parts.length === 1 && isExamTask(parts[0].k), min:parts.reduce((s, p) => s + p.min, 0)});
  persist('focus');
}

/* ---------- dominio ---------- */
const AREA_KEYS = AREAS.map(a => a.k);
const WEIGHT = {q:12.5, f:12.5, eq:12.5, fi:12.5, et:12.5, p:10, e:7.5, c:7.5, d:7.5, a:7.5};
function taskScores(a){ return ALL.filter(t => t.topic === AREA_BY_K[a].topic && done[t.k] && log[t.k] && typeof log[t.k].score === 'number').map(t => ({t, v:log[t.k].score})); }
const mean = x => x.length ? x.reduce((s, v) => s + v, 0) / x.length : null;
function lastMock(a){ for (let i = practice.exams.length - 1; i >= 0; i--){ const x = practice.exams[i]; if (x.kind === 'mock' && x.area === a && !x.partial) return x; } return null; }
function weakLms(a){
  const out = new Map();
  taskScores(a).forEach(o => { const m = o.t.k.match(/-lm(\d+)-p$/); if (m && o.v < 70) out.set(Number(m[1]), o.v); });
  const x = lastMock(a);
  if (x) Object.entries(x.by).forEach(([lm, [ok, n]]) => { const p = Math.round(100 * ok / n); if (p < 70 && !out.has(Number(lm))) out.set(Number(lm), p); });
  return [...out].sort((p, q) => p[0] - q[0]);
}
/* Áreas de la más débil a la más fuerte; las que no tienen datos van al final, por peso */
function weakAreas(){
  const val = a => {
    const c = cardState.acc[a], parts = [mean(taskScores(a).map(o => o.v))];
    if (c && c[1] >= 5) parts.push(100 * c[0] / c[1]);
    return mean(parts.filter(v => v !== null));
  };
  return AREA_KEYS.map(a => [a, val(a)]).sort((x, y) => (x[1] === null) - (y[1] === null) || (x[1] === null ? WEIGHT[y[0]] - WEIGHT[x[0]] : x[1] - y[1])).map(x => x[0]);
}

/* ---------- qué abre cada tarea ---------- */
const FORM_CODE = {q:'01', e:'02', c:'03', f:'04', eq:'05', fi:'06', d:'07', a:'08', p:'09', et:'10', maestro:'00', baii:'11', trampas:'12'};
const AREA_WORDS = [['q', /Quant/], ['e', /Econ(?!om)|Economics/], ['c', /Corp Fin/], ['f', /FSA/], ['eq', /Equities/], ['fi', /Fixed Income/], ['d', /Derivs/], ['a', /Alts/], ['p', /\bPC\b/], ['et', /Ética|Ethics/]];
function actionFor(t){
  const k = t.k, s = t.text;
  let m;
  if ((m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-mock2?$/))) return {type:'mock', area:m[1]};
  if ((m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-mock2?rev$/))) return {type:'revision', area:m[1]};
  if ((m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-form$/))) return {type:'form', forms:[m[1]]};
  if ((m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-lm(\d+)-s/))) return {type:'slides', area:m[1], lm:Number(m[2])};
  if ((m = k.match(/^par(\d)-(ex|rev|weak)$/))) return m[2] === 'ex' ? {type:'parcial', n:Number(m[1])} : m[2] === 'rev' ? {type:'revision', parcial:Number(m[1])} : {type:'dominio'};
  if (/^fc-/.test(k) || /^🃏 (Flashcards|Repaso diario)/.test(s)) return {type:'cards'};
  if (/^qp-/.test(k)) return {type:'ritmo'};
  if (/^(sim|buf)/.test(k) || /-lm\d+-p$/.test(k)) return null;
  const areas = AREA_WORDS.filter(([, re]) => re.test(s)).map(([a]) => a);
  const weak = /tema débil|temas (más )?débiles/.test(s) ? {weak:(s.match(/#(\d)/) || [])[1] ? Number(s.match(/#(\d)/)[1]) : 0} : null;
  if (/^🎯/.test(s)){
    const n = Number((s.match(/(\d+) preguntas/) || [])[1]) || (/todos los casos/.test(s) ? 100 : 20);
    return Object.assign({type:'tema', areas, n}, weak, /LM10/.test(s) ? {lm:10} : null);
  }
  if (/Slides del tema débil/.test(s)) return Object.assign({type:'slides'}, weak);
  if (/Formulario maestro/i.test(s)) return {type:'form', forms:['maestro']};
  if (/Formularios? /.test(s)) return {type:'form', forms:areas};
  if (/BA II Plus/.test(s)) return {type:'form', forms:['baii']};
  if (/Standards|Code of Ethics/.test(s)) return {type:'form', forms:['et']};
  if (/Clasifica errores|Actualiza tus 3/.test(s)) return {type:'dominio'};
  if (/^(er|rev)-/.test(k) || /Errores|tabla de errores/.test(s)) return {type:'errores'};
  return null;
}
