/* Páginas Hoy, Avance, Plan y Material; navegación y pomodoro. */
'use strict';
const $ = id => document.getElementById(id);
const ui = {page:'hoy', sub:'semana', filter:'Todas', query:'', cal:null, day:null, form:null};
const tag = (label, c) => `<span class="tag" style="--c:${c}">${esc(label)}</span>`;
const areaTag = t => tag(areaOf(t.topic).short, color(t.topic));

/* ---------- filas de tareas ---------- */
const OPENS = {mock:'Abrir mock', revision:'Ver errores', form:'Abrir formulario', slides:'Ver slides', parcial:'Abrir parcial', cards:'Tarjetas', ritmo:'Empezar ritmo', tema:'Practicar', errores:'Repasar errores', dominio:'Ver dominio'};
function renderTask(t, opts = {}){
  const isDone = !!done[t.k], a = actionFor(t), sc = log[t.k] && log[t.k].score;
  const score = isDone && scorable(t) ? `<label class="score">Tu % <input type="number" min="0" max="100" inputmode="numeric" data-score="${t.k}" value="${typeof sc === 'number' ? sc : ''}"></label>` : '';
  return `<div class="item ${isDone ? 'done' : ''}">
    <input type="checkbox" class="check" data-key="${t.k}" ${isDone ? 'checked' : ''} aria-label="Completada: ${esc(t.text)}">
    <div class="body">
      <p class="title">${esc(t.text)}</p>
      <div class="meta">${opts.late ? tag(fmtDateShort(t.date), 'var(--red)') : ''}${areaTag(t)}<span>${t.min} min</span>${a ? `<button class="link" data-open="${t.k}">${OPENS[a.type]} →</button>` : ''}${score}</div>
    </div></div>`;
}
function renderDay(date, label){
  const d = byDate.get(date);
  if (!d) return '';
  const ts = ALL.filter(t => t.date === date), nd = ts.filter(t => done[t.k]).length;
  const left = ts.filter(t => !done[t.k]).reduce((s, t) => s + t.min, 0);
  return `<div class="day">
    <p class="day-head ${date === todayStr() ? 'now' : ''}"><span>${label}</span><span>${nd}/${ts.length} · ${left ? fmtH(left) + ' h restantes' : 'completo ✓'}</span></p>
    <p class="muted small">${esc(d.sub)}</p>${ts.map(t => renderTask(t)).join('')}</div>`;
}

/* ---------- Hoy ---------- */
const PACE_TEXT = {
  early:['⏳ Aún es pronto', 'La fecha estimada aparece con 3 días de datos.'],
  ahead:['🚀 Adelantado', 'Llevas más de un día de trabajo de ventaja.'],
  ok:['✅ En tiempo', 'Estás a un día o menos del plan.'],
  late:['⚠️ Rezagado', 'Más de un día atrás, pero todavía llegas al 10 de febrero.'],
  risk:['🔴 En riesgo', 'A tu ritmo actual terminas después del 10 de febrero.']
};
const balance = p => Math.abs(p.diff) < 1 ? 'Sin diferencia contra el plan' : `${fmtH(Math.abs(p.diff))} h ${p.diff > 0 ? 'por delante' : 'por detrás'}`;
function nextTask(){
  const t = todayStr();
  return ALL.find(x => isLate(x, t)) || ALL.find(x => x.date === t && !done[x.k]) || ALL.find(x => x.date > t && !done[x.k]) || null;
}
function pageToday(){
  const t = todayStr(), nx = nextTask(), p = computePace(ALL, done, log, t);
  const items = ALL.filter(x => x.date === t), late = ALL.filter(x => isLate(x, t));
  const total = items.reduce((s, x) => s + x.min, 0), made = items.filter(x => done[x.k]).reduce((s, x) => s + x.min, 0);
  const pct = total ? Math.round(100 * made / total) : 0;
  const when = !nx ? '' : nx.date === t ? 'hoy' : nx.date < t ? 'atrasada del ' + fmtDateShort(nx.date) : 'del ' + fmtDateShort(nx.date);
  return `
  ${saved ? `<div class="card warn"><b>Tienes un examen a medias:</b> ${esc(saved.title)} · ${saved.ans.filter(x => x !== null).length}/${saved.ids.length} contestadas
    <div class="row"><button class="btn primary" data-act="resume">Seguir</button></div></div>` : ''}
  <div class="hero">
    <div class="hero-top"><span>Siguiente acción · ${esc(when)}</span><span class="days">${Math.max(0, diffDays(t, EXAM))} días al examen</span></div>
    <p class="hero-title">${nx ? esc(nx.text) : '🎉 Terminaste el plan.'}</p>
    ${nx ? `<p class="hero-sub">${esc(areaOf(nx.topic).short)} · ${nx.min} min</p>
    <div class="row"><button class="btn light" data-start="${nx.k}">Empezar ▶</button><button class="btn outline" data-done="${nx.k}">Hecho ✓</button></div>` : ''}
    <div class="meter"><i style="width:${pct}%"></i></div>
    <p class="hero-sub">${total ? `Hoy: ${fmtH(made)} de ${fmtH(total)} h (${pct}%)` : 'Hoy es día libre.'}</p>
  </div>
  <div class="card pomo" id="pomo"></div>
  <button class="card verdict ${p.status}" data-go="avance"><b>${PACE_TEXT[p.status][0]}</b><span>${esc(balance(p))} →</span></button>
  <div class="card">${items.length ? renderDay(t, esc(fmtDateLong(t))) : '<p class="muted">🎉 Hoy no tienes tareas.</p>'}
  ${late.length ? `<details><summary class="red">Atrasadas (${late.length}) · ${fmtH(late.reduce((s, x) => s + x.min, 0))} h</summary>${late.map(x => renderTask(x, {late:true})).join('')}</details>` : ''}</div>`;
}

/* ---------- Avance ---------- */
function cumulative(){
  const core = ALL.filter(t => t.date >= PLAN_START && !isDaily(t)), today = todayStr(), plan = [], made = [];
  let p = 0, m = 0;
  for (let d = PLAN_START; d <= LAST_DAY; d = shift(d, 1)){
    p += core.filter(t => t.date === d).reduce((s, t) => s + t.min, 0);
    plan.push({d, v:p / 60});
    if (d <= today){ m += core.filter(t => done[t.k] && log[t.k] && log[t.k].day === d).reduce((s, t) => s + t.min, 0); made.push({d, v:m / 60}); }
  }
  return {plan, made};
}
function renderChart(){
  const box = $('chartBox');
  if (!box) return;
  const {plan, made} = cumulative();
  const W = Math.max(300, Math.min(1000, box.clientWidth || 700)), H = 220, L = 36, R = 44, T = 10, B = 24;
  const max = Math.ceil(plan[plan.length - 1].v / 50) * 50;
  const x = i => L + i * (W - L - R) / (plan.length - 1), y = v => T + (H - T - B) * (1 - v / max);
  const path = s => s.map((q, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(q.v).toFixed(1)).join(' ');
  let g = '';
  for (let v = 0; v <= max; v += 50) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  plan.forEach((q, i) => { if (q.d === PLAN_START || q.d.endsWith('-01')) g += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i ? 'middle' : 'start'}">${esc(parse(q.d).toLocaleDateString('es-MX', {day:'numeric', month:'short'}))}</text>`; });
  const di = plan.findIndex(q => q.d === DEADLINE);
  g += `<line x1="${x(di)}" x2="${x(di)}" y1="${T}" y2="${H - B}" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="2 3"/>`;
  g += `<path d="${path(plan)}" fill="none" stroke="#eb6834" stroke-width="2" stroke-dasharray="6 4"/>`;
  if (made.length) g += `<path d="${path(made)}" fill="none" stroke="#2a78d6" stroke-width="2"/><circle cx="${x(made.length - 1)}" cy="${y(made[made.length - 1].v)}" r="4" fill="#2a78d6" stroke="#fff" stroke-width="2"/>`;
  g += `<text x="${W - R + 4}" y="${y(plan[plan.length - 1].v) + 4}">${Math.round(plan[plan.length - 1].v)} h</text><line id="cross" y1="${T}" y2="${H - B}" stroke="var(--text)" visibility="hidden"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Horas acumuladas planeadas y hechas">${g}</svg><div class="tip" hidden></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('.tip'), cross = $('cross');
  const move = e => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(plan.length - 1, Math.round(((e.clientX - r.left) * W / r.width - L) / (W - L - R) * (plan.length - 1))));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.textContent = `${fmtDateShort(plan[i].d)} · plan ${plan[i].v.toFixed(0)} h${made[i] ? ' · hecho ' + made[i].v.toFixed(0) + ' h' : ''}`;
    tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, x(i) * r.width / W - tip.offsetWidth / 2)) + 'px';
  };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
}
/* LMs terminados [hechos, total]: kind 's' (slides, todos sus bloques) o 'p' (ejercicios) */
function lmsDone(a, kind){
  const lms = new Map(), re = new RegExp(`^${a}-lm(\\d+)-${kind}\\d*$`);
  ALL.forEach(t => { const m = t.k.match(re); if (m) lms.set(m[1], lms.get(m[1]) !== false && !!done[t.k]); });
  return [[...lms.values()].filter(Boolean).length, lms.size];
}
/* Una tarjeta por área: avance total, slides, ejercicios y mock */
function mastery(){
  const bar = (label, n, total, text) => `<div class="abar"><span>${label}</span><div class="track"><i style="width:${total ? 100 * n / total : 0}%"></i></div><b>${text || `${n}/${total}`}</b></div>`;
  return `<div class="areas">${AREAS.map(a => {
    const ts = ALL.filter(t => t.topic === a.topic), nd = ts.filter(t => done[t.k]).length, pct = ts.length ? Math.round(100 * nd / ts.length) : 0;
    const avg = mean(taskScores(a.k).map(o => o.v)), acc = cardState.acc[a.k], last = lastMock(a.k), weak = weakLms(a.k), mock = last || done[a.k + '-mock'];
    const notes = [
      avg === null ? '' : `Promedio registrado: <b>${Math.round(avg)}%</b>${avg < 70 ? ' ⚠️' : ''}`,
      acc && acc[1] ? `Tarjetas: <b>${Math.round(100 * acc[0] / acc[1])}%</b> de ${acc[1]}` : '',
      weak.length ? `Por reforzar: ${weak.map(([lm, p]) => `LM${lm} (${p}%)`).join(', ')}` : ''
    ].filter(Boolean);
    return `<div class="area" style="--c:var(--a-${a.k})">
      <div class="area-head"><b>${esc(a.short)}</b><span class="area-pct">${pct}%</span></div>
      <div class="track big"><i style="width:${pct}%"></i></div>
      <p class="muted small">${nd} de ${ts.length} tareas · peso ${esc(a.w)}</p>
      ${bar('Slides', ...lmsDone(a.k, 's'))}${bar('Ejercicios', ...lmsDone(a.k, 'p'))}${bar('Mock', last ? last.pct : mock ? 100 : 0, 100, last ? last.pct + '%' : mock ? 'Hecho' : '—')}
      ${notes.map(n => `<p class="small">${n}</p>`).join('')}</div>`;
  }).join('')}</div>`;
}
function examHistory(){
  if (!practice.exams.length) return '<p class="muted">Aún no hay exámenes registrados.</p>';
  return `<div class="scroll"><table><tr><th>Fecha</th><th>Examen</th><th>Resultado</th><th>Tiempo</th><th></th></tr>${[...practice.exams].reverse().map(x => `<tr>
    <td>${esc(fmtDateShort(x.date))}</td><td>${esc(x.title)}${x.partial ? ' (incompleto)' : ''}</td><td><b>${x.pct}%</b> (${x.ok}/${x.n})</td>
    <td>${x.secs ? Math.round(x.secs / 60) + ' min' : '—'}${x.pauses ? ` · ${x.pauses} pausa${x.pauses > 1 ? 's' : ''}` : ''}</td>
    <td>${x.wrong && x.wrong.length ? `<button class="link" data-review="${x.id}">Errores</button>` : ''}</td></tr>`).join('')}</table></div>`;
}
function pageProgress(){
  const t = todayStr(), p = computePace(ALL, done, log, t);
  const minDone = ALL.filter(x => done[x.k]).reduce((s, x) => s + x.min, 0);
  const kpi = (label, value) => `<div class="kpi"><span>${label}</span><b>${value}</b></div>`;
  return `
  <div class="card verdict ${p.status}"><b>${PACE_TEXT[p.status][0]}</b><span>${PACE_TEXT[p.status][1]}</span></div>
  <div class="kpis">
    ${kpi('Horas hechas', `${fmtH(minDone)} <small>de ${fmtH(TOTAL_MIN)}</small>`)}
    ${kpi('Contra el plan', balance(p))}
    ${kpi('Cumplimiento 7 días', p.status === 'early' ? '—' : Math.round(p.rate * 100) + '%')}
    ${kpi('Fin estimado', p.status === 'early' ? '—' : p.eta ? fmtDateShort(p.eta) : 'tras el examen')}
  </div>
  <div class="card"><h2>Planeado contra hecho</h2><p class="muted small"><i class="ln done"></i>Hecho <i class="ln plan"></i>Planeado <i class="ln dead"></i>10 feb</p><div id="chartBox"></div></div>
  <div class="card" id="dominio"><h2>Avance por área</h2>${mastery()}</div>
  <div class="card"><h2>Historial de exámenes</h2>${examHistory()}</div>
  <div class="card"><h2>Último análisis</h2>${analysis ? `<p class="muted small">${esc(analysis.date || '')}</p><div class="pre">${esc(analysis.text)}</div>` : '<p class="muted">El primero toca el viernes 18 de diciembre.</p>'}</div>`;
}

/* ---------- Plan ---------- */
const msColor = m => m.kind === 'exam' ? 'var(--red)' : m.kind === 'parcial' ? 'var(--a-ev)' : 'var(--accent)';
function renderMilestone(m){
  const dd = diffDays(todayStr(), m.date);
  return `<div class="item"><i class="dot" style="--c:${msColor(m)}"></i><div class="body"><p class="title">${m.kind === 'exam' ? '📝' : '📌'} ${esc(m.title)}</p>
    <div class="meta"><span>${esc(fmtDateShort(m.date))}</span><span>${dd > 0 ? `en ${dd} días` : dd === 0 ? 'HOY' : 'pasado'}</span></div><p class="muted small">${esc(m.desc)}</p></div></div>`;
}
function planWeek(){
  let html = '';
  for (let i = 0; i < 7; i++){ const d = addDays(todayStr(), i); html += renderDay(d, (i ? '' : 'Hoy · ') + esc(fmtDateShort(d))); }
  return `<div class="card">${html || '<p class="muted">No hay tareas en los próximos 7 días.</p>'}</div>`;
}
function planMonth(){
  if (ui.cal === null){ const i = MONTH_KEYS.indexOf(todayStr().slice(0, 7)); ui.cal = Math.max(0, i); }
  const ym = MONTH_KEYS[ui.cal], [year, month] = ym.split('-').map(Number);
  let cells = '<span></span>'.repeat((new Date(year, month - 1, 1).getDay() + 6) % 7);
  for (let n = 1; n <= new Date(year, month, 0).getDate(); n++){
    const s = `${ym}-${pad(n)}`, d = byDate.get(s), ms = MS_BY_DATE.get(s);
    const ts = d ? ALL.filter(x => x.date === s) : [], nd = ts.filter(x => done[x.k]).length;
    cells += `<button class="cell ${s === todayStr() ? 'now' : ''} ${s === ui.day ? 'sel' : ''}" data-day="${s}" ${d || ms ? '' : 'disabled'} aria-label="${esc(fmtDateLong(s))}">
      <b>${n}</b><span>${d ? `<i class="dot" style="--c:${color(d.topic)}"></i>` : ''}${ms ? `<i class="dot sq" style="--c:${msColor(ms)}"></i>` : ''}</span>
      <small>${d ? (nd === ts.length ? '✓' : nd + '/' + ts.length) : ''}</small></button>`;
  }
  const detail = ui.day && ui.day.startsWith(ym) ? (MS_BY_DATE.get(ui.day) ? renderMilestone(MS_BY_DATE.get(ui.day)) : '') + renderDay(ui.day, esc(fmtDateLong(ui.day))) : '<p class="muted">Toca un día para ver el detalle.</p>';
  return `<div class="card"><div class="cal-nav"><button class="btn" data-cal="-1" ${ui.cal <= 0 ? 'disabled' : ''}>←</button><b>${esc(monthKey(ym + '-01'))}</b><button class="btn" data-cal="1" ${ui.cal >= MONTH_KEYS.length - 1 ? 'disabled' : ''}>→</button></div>
    <div class="cal">${['L','M','M','J','V','S','D'].map(x => `<em>${x}</em>`).join('')}${cells}</div>
    <p class="muted small">${AREAS.map(a => `<i class="dot" style="--c:var(--a-${a.k})"></i>${esc(a.short)}`).join(' ')}</p></div><div class="card">${detail}</div>`;
}
function monthList(){
  const q = ui.query.trim().toLowerCase();
  const days = PLAN.filter(d => (ui.filter === 'Todas' || d.topic === ui.filter || ALL.some(x => x.date === d.date && x.topic === ui.filter))
    && (!q || (d.topic + ' ' + d.sub + ' ' + d.tasks.map(x => x[0]).join(' ')).toLowerCase().includes(q)));
  if (!days.length) return '<p class="muted">Sin resultados.</p>';
  return [...new Set(days.map(d => d.date.slice(0, 7)))].map(ym => `<details ${q || ui.filter !== 'Todas' ? 'open' : ''}><summary>${esc(monthKey(ym + '-01'))}</summary>
    ${days.filter(d => d.date.startsWith(ym)).map(d => renderDay(d.date, esc(fmtDateShort(d.date)) + ' · ' + esc(areaOf(d.topic).short))).join('')}</details>`).join('');
}
function planAll(){
  const chips = [['Todas', 'Todas'], ...AREAS.map(a => [a.topic, a.short]), ['Evaluación', 'Parciales'], ['Repaso', 'Repaso']];
  return `<div class="card"><input type="search" id="search" placeholder="Buscar por área, LM o palabra…" value="${esc(ui.query)}">
    <div class="chips">${chips.map(([v, l]) => `<button class="chip ${v === ui.filter ? 'on' : ''}" data-f="${esc(v)}">${esc(l)}</button>`).join('')}</div>
    <div id="monthList">${monthList()}</div></div>`;
}
function pagePlan(){
  const subs = [['semana', 'Semana'], ['mes', 'Mes'], ['hitos', 'Hitos'], ['todo', 'Todo el plan']];
  const body = ui.sub === 'semana' ? planWeek() : ui.sub === 'mes' ? planMonth() : ui.sub === 'todo' ? planAll()
    : `<div class="card">${MILESTONES.filter(m => m.date >= todayStr()).map(renderMilestone).join('') || '<p class="muted">No quedan hitos.</p>'}</div>`;
  return `<div class="seg">${subs.map(([k, l]) => `<button class="${ui.sub === k ? 'on' : ''}" data-sub="${k}">${l}</button>`).join('')}</div>${body}`;
}

/* ---------- Material ---------- */
/* Terminar una slide marca sus tareas de slides del plan (todos los bloques; «LM4-LM5» cubre las dos) */
function slideKeys(a, part){
  const n = part.lm.match(/\d+/g).map(Number), re = new RegExp(`^${a}-lm(\\d+)-s\\d*$`);
  return ALL.filter(t => { const m = t.k.match(re); return m && m[1] >= n[0] && m[1] <= n[n.length - 1]; }).map(t => t.k);
}
const deckDone = (a, part) => { const ks = slideKeys(a, part); return ks.length > 0 && ks.every(k => done[k]); };
const markLabel = (a, part) => deckDone(a, part) ? '✓ Terminada' : 'Terminar';
function toggleDeck(a, i){
  const part = AREA_BY_K[a].parts[i], was = deckDone(a, part);
  if (was && !confirm(`¿Quitar la marca de terminada a ${AREA_BY_K[a].short} ${part.lm}?`)) return;
  slideKeys(a, part).forEach(k => { if (was || !done[k]) setCompleted(k, !was); });
  const b = $('deckMark');
  if (b){ b.textContent = markLabel(a, part); b.classList.toggle('done', !was); }
  render();
}
const FORM_LABEL = {maestro:'Formulario maestro', baii:'BA II Plus (teclas)', trampas:'Trampas de examen'};
const formName = k => FORM_LABEL[k] || AREA_BY_K[k].short;
function pageMaterial(){
  const keys = ['maestro', ...AREA_KEYS, 'baii', 'trampas'];
  return `<div class="card"><h2>Formularios</h2><div class="chips">${keys.map(k => `<button class="chip ${ui.form === k ? 'on' : ''}" data-form="${k}">${esc(formName(k))}</button>`).join('')}</div></div>
  <div class="card"><h2>Slides por área</h2><p class="muted small">Toca ✓ cuando termines de estudiar una slide; cuenta en tu avance.</p>${AREAS.map(a => {
    const nd = a.parts.filter(p => deckDone(a.k, p)).length;
    return `<details id="slides-${a.k}"><summary><i class="dot" style="--c:var(--a-${a.k})"></i>${esc(a.topic)} <span class="muted small">· ${esc(a.w)} · ${nd}/${a.parts.length} terminadas</span></summary>
      <div class="decks">${a.parts.map((p, i) => { const on = deckDone(a.k, p); return `<span class="deck-item ${on ? 'done' : ''}"><button class="chip" data-slides="${a.k}" data-part="${i}">${esc(p.lm)} <span class="small">${p.pg} págs</span></button><button class="chip mark" data-mark="${a.k}" data-part="${i}" aria-pressed="${on}" aria-label="Terminada: ${esc(a.short)} ${esc(p.lm)}">✓</button></span>`; }).join('')}</div></details>`; }).join('')}</div>
  <div class="card"><h2>Reglas del plan</h2><ul class="small">${(window.PLAN_DATA.reglas || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>
  <div class="card"><h2>Este dispositivo</h2><button class="btn" data-act="logout">Salir y borrar la clave</button></div>`;
}
async function openForm(k){
  ui.form = k;
  const path = 'contenido/formularios/' + FORM_CODE[k] + '.html';
  let have = await cached(path);
  if (!have){ try { await refreshContent(); have = await cached(path); } catch (e) {} }
  if (!have) return toast('Ese formulario todavía no está descargado y no hay conexión.');
  const box = $('viewer');
  box.innerHTML = `<div class="viewer-bar"><b>${esc(formName(k))}</b><button class="btn" data-act="closeForm">Cerrar ✕</button></div>`;
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts allow-modals');   // sin acceso a la clave
  frame.title = formName(k); frame.srcdoc = have.text;
  box.appendChild(frame); box.hidden = false; document.body.classList.add('viewing');
}
function closeForm(){ closeSlides(); $('viewer').hidden = true; $('viewer').innerHTML = ''; document.body.classList.remove('viewing'); ui.form = null; }

/* ---------- navegación ---------- */
const PAGES = {hoy:pageToday, practicar:() => pagePractice(), avance:pageProgress, plan:pagePlan, material:pageMaterial};
function render(){
  if (ui.page === 'practicar' && run) return renderRun();
  const name = s => s.parentNode.id || s.textContent;
  const open = [...document.querySelectorAll('#app details[open] > summary')].map(name);
  $('app').innerHTML = PAGES[ui.page]();
  document.querySelectorAll('#app details > summary').forEach(s => { if (open.includes(name(s))) s.parentNode.open = true; });
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === ui.page));
  if (ui.page === 'avance') renderChart();
  if (ui.page === 'hoy') drawPomo();
  if (ui.page === 'practicar') typeset($('app'));
}
function go(page){ ui.page = page; if (location.hash !== '#' + page) history.pushState(null, '', '#' + page); render(); window.scrollTo(0, 0); }

/* Abre lo que le toca a una tarea */
function openTask(k){
  const t = TASK.get(k), a = t && actionFor(t);
  if (!a) return false;
  const weakest = n => weakAreas()[n ? n - 1 : 0];
  if (a.type === 'form'){ if (a.forms.length > 1){ go('material'); toast('Abre: ' + a.forms.map(formName).join(' y ')); } else { go('material'); openForm(a.forms[0]); } }
  else if (a.type === 'slides'){ go('material'); if (a.lm) openSlides(a.area, partOf(a.area, a.lm)); const el = $('slides-' + (a.area || weakest(a.weak))); if (el){ el.open = true; el.scrollIntoView(); } }
  else if (a.type === 'dominio'){ go('avance'); $('dominio').scrollIntoView(); }
  else {
    go('practicar');
    if (a.type === 'mock') offerMock(a.area);
    else if (a.type === 'parcial') offerParcial(a.n);
    else if (a.type === 'cards') showCards();
    else if (a.type === 'ritmo') startRitmo(k);
    else if (a.type === 'errores') startErrors(k);
    else if (a.type === 'revision') showReview(a);
    else if (a.type === 'tema'){
      const areas = a.weak !== undefined ? (a.weak ? [weakest(a.weak)] : weakAreas().slice(0, 2)) : a.areas.length ? a.areas : AREA_KEYS;
      startTopic(areas, a.n, a.lm, k);
    }
  }
  return true;
}

/* ---------- pomodoro 50/10 ---------- */
const FOCUS = 50 * 60, REST = 10 * 60;
const pomo = {left:FOCUS, phase:'focus', timer:null, end:0, credited:0};
function creditFocus(){
  if (pomo.phase !== 'focus') return;
  const secs = (FOCUS - pomo.left) - pomo.credited;
  if (secs < 30) return;
  pomo.credited = FOCUS - pomo.left;
  focusDays[todayStr()] = Math.round(((focusDays[todayStr()] || 0) + secs / 60) * 10) / 10;
  persist('focus');
}
function drawPomo(){
  const clock = `${pad(Math.floor(pomo.left / 60))}:${pad(pomo.left % 60)}`;
  document.title = pomo.timer ? `${clock} · ${pomo.phase === 'focus' ? 'Foco' : 'Descanso'}` : 'Panel CFA';
  const el = $('pomo');
  if (!el) return;
  const focus = focusDays[todayStr()];
  el.innerHTML = `<span>${pomo.timer ? (pomo.phase === 'focus' ? '🎯 Foco' : '☕ Descanso') : '⏱️ Pomodoro 50/10'}</span><b>${clock}</b>
    <button class="btn" data-act="pomo">${pomo.timer ? 'Pausar' : 'Iniciar'}</button><button class="btn" data-act="pomoReset">Reiniciar</button>
    ${focus ? `<span class="muted small">hoy: ${Math.round(focus)} min</span>` : ''}`;
}
function pomoToggle(){
  if (pomo.timer){ clearInterval(pomo.timer); pomo.timer = null; creditFocus(); }
  else {
    pomo.end = Date.now() + pomo.left * 1000;
    pomo.timer = setInterval(() => {
      pomo.left = Math.max(0, Math.round((pomo.end - Date.now()) / 1000));
      if (!pomo.left){ creditFocus(); pomo.credited = 0; pomo.phase = pomo.phase === 'focus' ? 'rest' : 'focus'; pomo.left = pomo.phase === 'focus' ? FOCUS : REST; pomo.end = Date.now() + pomo.left * 1000; }
      drawPomo();
    }, 1000);
  }
  drawPomo();
}
function pomoReset(){ if (pomo.timer){ creditFocus(); clearInterval(pomo.timer); } Object.assign(pomo, {timer:null, phase:'focus', left:FOCUS, credited:0}); drawPomo(); }

/* ---------- eventos ---------- */
const ACTS = {pomo:pomoToggle, pomoReset, logout:() => logout(), closeForm:() => { closeForm(); render(); }, prevSlide:() => turnSlide(-1), nextSlide:() => turnSlide(1), resume:() => { go('practicar'); resumeExam(); }};
function onClick(e){
  const b = e.target.closest('button, [data-nav]');
  if (!b) return;
  const d = b.dataset;
  if (d.nav){ closeForm(); run = null; go(d.nav); }
  else if (d.go) go(d.go);
  else if (d.act && ACTS[d.act]) ACTS[d.act]();
  else if (d.done){ setCompleted(d.done, true); render(); }
  else if (d.open) openTask(d.open);
  else if (d.start){
    const t = TASK.get(d.start), a = actionFor(t);
    if (!(a && ['mock', 'parcial', 'ritmo'].includes(a.type)) && !pomo.timer) pomoToggle();
    if (!openTask(d.start)) toast('Pomodoro en marcha. Esta tarea se hace fuera del panel (Canvas o simulacro).');
  }
  else if (d.sub){ ui.sub = d.sub; render(); }
  else if (d.cal){ ui.cal += Number(d.cal); ui.day = null; render(); }
  else if (d.day){ ui.day = d.day; render(); }
  else if (d.f){ ui.filter = d.f; render(); }
  else if (d.mark) toggleDeck(d.mark, Number(d.part));
  else if (d.form) openForm(d.form);
  else if (d.slides) openSlides(d.slides, AREA_BY_K[d.slides].parts[d.part]);
  else onPracticeClick(d);
}
function onChange(e){
  const d = e.target.dataset;
  if (e.target.id === 'deckPage') showSlide(Number(e.target.value));
  else if (d.key){ setCompleted(d.key, e.target.checked); render(); }
  else if (d.score !== undefined){ setScore(d.score, e.target.value); render(); }
}

function start(){
  loadLocal();
  startSlides();
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', e => { if (e.target.id === 'search'){ ui.query = e.target.value; $('monthList').innerHTML = monthList(); } });
  window.addEventListener('popstate', () => { closeForm(); ui.page = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'hoy'; render(); });
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderChart, 150); });
  /* Lo que llega de otro dispositivo no debe cambiar una pantalla de examen ni un formulario abierto */
  let paint = null;
  store.onRemote = () => { clearTimeout(paint); paint = setTimeout(() => { if (!run && !$('search') && $('viewer').hidden) render(); }, 100); };
  const refresh = () => { if (!document.hidden){ sync(); } else push(); };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
  history.replaceState(null, '', '#hoy');
  render();
  sync();
}
