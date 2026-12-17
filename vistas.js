/* Páginas Hoy, Avance, Plan y Material; navegación y pomodoro. */
'use strict';
const $ = id => document.getElementById(id);
const ui = {page:'hoy', sub:'semana', filter:'Todas', query:'', cal:null, day:null, form:null};
const tag = (label, c) => `<span class="tag" style="--c:${c}">${esc(label)}</span>`;
const areaTag = t => tag(areaOf(t.topic).short, color(t.topic));

/* ---------- filas de tareas ---------- */
const OPENS = {mock:'Abrir mock', revision:'Ver errores', form:'Abrir formulario', slides:'Ver slides', parcial:'Abrir parcial', cards:'Tarjetas', ritmo:'Empezar ritmo', tema:'Practicar', errores:'Repasar errores', dominio:'Ver dominio'};
/* Lo que se puede abrir desde una tarea; start = es el primer tramo de sus slides */
function taskLinks(t, extra = '', start = true){
  const a = actionFor(t);
  let out = a ? `<button class="link" data-open="${t.k}"${extra}>${OPENS[a.type]} →</button>` : '';
  if (PRACTICE_K.test(t.k) && INFO.canvas && !done[t.k]) out += `<a class="link" href="${esc(INFO.canvas)}" target="_blank" rel="noopener">Abrir Canvas →</a>`;
  if (a && a.type === 'slides' && a.lm && start && /-s1?$/.test(t.k) && canProbe(a.area, a.lm)) out += `<button class="link" data-probe="${a.area}:${a.lm}">5 preguntas antes</button>`;
  return out;
}
function renderTask(t, opts = {}){
  const isDone = !!done[t.k], sc = log[t.k] && log[t.k].score;
  const score = isDone && scorable(t) ? `<label class="score">Tu % <input type="number" min="0" max="100" inputmode="numeric" data-score="${t.k}" value="${typeof sc === 'number' ? sc : ''}"></label>` : '';
  return `<div class="item ${isDone ? 'done' : ''}">
    <div class="body">
      <label class="tick"><input type="checkbox" class="check" data-key="${t.k}" ${isDone ? 'checked' : ''} aria-label="Completada: ${esc(t.text)}"><span class="title">${esc(shortTitle(t))}</span></label>
      <div class="meta">${areaTag(t)}<span>${t.min} min</span>${opts.late ? `<span>del ${esc(fmtDateShort(t.date))}</span>` : ''}${taskLinks(t)}${score}</div>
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
/* La ronda en curso (o la que sigue) y las que faltan después de ella */
function dayRounds(){
  const pend = pendingToday(todayStr());
  let cur = pomo.parts && pomo.parts.filter(p => !done[p.k]);
  if (cur && cur.length){
    cur = {exam:cur.length === 1 && isExamTask(cur[0].k), min:cur.reduce((s, p) => s + p.min, 0), parts:cur};
    cur.parts.forEach(p => { const it = pend.find(x => x.k === p.k); if (it) it.left = Math.max(0, it.left - p.min); });
    return {cur, rest:rounds(pend)};
  }
  const all = rounds(pend);
  return {cur:all[0] || null, rest:all.slice(1)};
}
function partRow(p){
  const t = TASK.get(p.k), pg = pageRange(p.k, p.at, p.min);
  return `<div class="part"><p class="title">${esc(shortTitle(t))}</p>
    <div class="meta">${areaTag(t)}<span>${p.min} min${p.min < t.min ? ' de ' + t.min : ''}</span>${pg ? `<span>págs ${pg[0]}–${pg[1]}</span>` : ''}${t.date < todayStr() ? `<span>del ${esc(fmtDateShort(t.date))}</span>` : ''}${taskLinks(t, ` data-at="${p.at}" data-min="${p.min}"`, p.at === 0)}</div></div>`;
}
/* Las rondas que faltan, plegadas y en tarjetas de 3; lo que pase de los pomodoros del día, aparte */
function pomoCards(cur, rest){
  const today = todayStr(), goal = pomosFor(today), groups = [];
  let at = (focusRounds[today] || 0) + (cur ? slots(cur) : 0);
  rest.forEach(r => {
    const i = Math.floor(at / PER_POMO);
    (groups[i] = groups[i] || []).push(`<div class="round"><p class="round-head">${r.exam ? 'Examen · ' + r.min + ' min seguidos' : 'Ronda ' + (at % PER_POMO + 1) + ' · ' + r.min + ' min'}</p>${r.parts.map(partRow).join('')}</div>`);
    at += slots(r);
  });
  const card = (g, i) => g ? `<div class="card pomo-card"><h2>Pomodoro ${i + 1}</h2>${g.join('')}</div>` : '';
  const planned = groups.slice(0, goal).map(card).join('');
  const n = groups.slice(0, goal).filter(Boolean).reduce((s, g) => s + g.length, 0);
  const extra = groups.slice(goal).map((g, i) => card(g, i + goal)).join('');
  return (planned ? `<details id="despues"><summary>Después · ${n} ronda${n === 1 ? '' : 's'}</summary>${planned}</details>` : '')
    + (extra ? `<details id="extra"><summary>Si te queda tiempo</summary>${extra}</details>` : '');
}
/* Sin el % no se sabe qué reforzar: se pide al marcar la Practice */
function scoreCard(){
  const k = askScore(todayStr());
  if (!k) return '';
  const [, a, lm] = k.match(PRACTICE_K);
  return `<div class="card warn"><b>¿Cuánto sacaste en ${esc(AREA_BY_K[a].short)} LM${lm}?</b>
    <div class="chips">${[50, 60, 70, 80, 90, 100].map(v => `<button class="chip" data-pct="${v}" data-for="${k}">${v}%</button>`).join('')}</div>
    <div class="row"><label class="score">Otro % <input type="number" min="0" max="100" inputmode="numeric" data-score="${k}"></label><button class="link" data-later="${k}">Luego</button></div></div>`;
}
/* El análisis semanal deja hasta tres cosas concretas */
function actionsCard(){
  const list = analysis && analysis.acciones;
  if (!Array.isArray(list) || !list.length || diffDays(analysis.date || todayStr(), todayStr()) > 8) return '';
  const top = list.slice(0, 3);
  return `<div class="card"><details id="acciones"><summary>${top.length === 1 ? '1 acción' : top.length + ' acciones'} de la semana</summary><ul class="small">${top.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details></div>`;
}
function pageToday(){
  const t = todayStr(), p = computePace(ALL, done, log, t);
  const items = ALL.filter(x => x.date === t), late = ALL.filter(x => isLate(x, t));
  const total = items.reduce((s, x) => s + x.min, 0), made = items.reduce((s, x) => s + (done[x.k] ? x.min : focusParts[x.k] || 0), 0);
  const pct = total ? Math.round(100 * made / total) : 0;
  const n = focusRounds[t] || 0, goal = pomosFor(t), {cur, rest} = dayRounds();
  const head = !cur ? '🎉 Terminaste lo de hoy.' : n >= goal * PER_POMO ? `Cumpliste tus ${goal} pomodoros 🎉` : `Pomodoro ${Math.floor(n / PER_POMO) + 1} de ${goal} · ronda ${n % PER_POMO + 1}`;
  return `
  ${savedCard()}
  <div class="hero">
    <div class="hero-top"><span>${esc(fmtDateLong(t))}</span><span class="days">${Math.max(0, diffDays(t, EXAM))} días al examen</span></div>
    <p class="hero-title">${head}</p>
    <div class="meter"><i style="width:${pct}%"></i></div>
    <p class="hero-sub">${total ? `Hoy: ${fmtH(made)} de ${fmtH(total)} h (${pct}%)` : 'Hoy es día libre.'}</p>
  </div>
  ${scoreCard()}${actionsCard()}
  <div class="card pomo" id="pomo"></div>
  ${pomoCards(cur, rest)}
  ${p.status === 'ok' || p.status === 'ahead' ? `<button class="card verdict ${p.status}" data-go="avance"><b>${PACE_TEXT[p.status][0]}</b><span>${esc(balance(p))} →</span></button>` : '<button class="card verdict" data-go="avance"><b>📈 Cómo voy →</b></button>'}
  <div class="card">
    ${items.length ? `<details id="lista"><summary>Lista de tareas de hoy (${items.filter(x => done[x.k]).length}/${items.length})</summary>${renderDay(t, esc(fmtDateLong(t)))}</details>` : '<p class="muted">🎉 Hoy no tienes tareas.</p>'}
    ${late.length ? `<details id="atrasadas"><summary>Atrasadas (${late.length})</summary>${late.map(x => renderTask(x, {late:true})).join('')}</details>` : ''}
  </div>`;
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
  const exams = practice.exams.filter(x => !blankExam(x));
  if (!exams.length) return '<p class="muted">Aún no hay exámenes registrados.</p>';
  return `<div class="scroll"><table><tr><th>Fecha</th><th>Examen</th><th>Resultado</th><th>Tiempo</th><th></th></tr>${exams.reverse().map(x => `<tr>
    <td>${esc(fmtDateShort(x.date))}</td><td>${esc(x.title)}${x.partial ? ' (incompleto)' : ''}</td><td><b>${x.pct}%</b> (${x.ok}/${x.n})</td>
    <td>${x.secs ? Math.round(x.secs / 60) + ' min' : '—'}${x.pauses ? ` · ${x.pauses} pausa${x.pauses > 1 ? 's' : ''}` : ''}</td>
    <td>${x.wrong && x.wrong.length ? `<button class="link" data-review="${x.id}">Errores</button>` : ''}</td></tr>`).join('')}</table></div>`;
}
/* Los 3 LM flojos que más pesan en el examen */
const topGains = () => AREA_KEYS.flatMap(a => weakLms(a).map(([lm, p]) => ({a, lm, p, gain:WEIGHT[a] * (100 - p)}))).sort((x, y) => y.gain - x.gain).slice(0, 3);
function gainsCard(){
  const top = topGains();
  if (!top.length) return '';
  return `<div class="card"><h2>Lo que más puntos te da</h2>${top.map(x => `<div class="item"><div class="body"><p class="title">${esc(AREA_BY_K[x.a].short)} · LM${x.lm} ${esc(shortLm(lmName(x.a, x.lm)))}</p><p class="muted small">Llevas ${x.p}%</p></div><button class="btn" data-weak="${x.a}:${x.lm}">Practicar 10</button></div>`).join('')}</div>`;
}
function whyCard(){
  const all = Object.values(practice.why);
  if (!all.length) return '';
  const rows = WHY.map(([k, label]) => [label, all.filter(x => x.w === k).length]).filter(x => x[1]).sort((x, y) => y[1] - x[1]);
  return `<div class="card"><h2>Por qué fallas</h2>${rows.map(([label, n]) => `<div class="abar wide" style="--c:var(--accent-2)"><span>${label}</span><div class="track"><i style="width:${100 * n / all.length}%"></i></div><b>${n}</b></div>`).join('')}</div>`;
}
function noScoreCard(){
  const ts = withoutScore();
  if (!ts.length) return '';
  return `<div class="card"><details id="sinpct"><summary>Practices sin % (${ts.length})</summary>${ts.map(t => { const [, a, lm] = t.k.match(PRACTICE_K); return `<div class="row between"><span>${esc(AREA_BY_K[a].short)} · LM${lm}</span><label class="score">% <input type="number" min="0" max="100" inputmode="numeric" data-score="${t.k}"></label></div>`; }).join('')}</details></div>`;
}
const avanceTabs = () => `<div class="seg">${[['avance', 'Avance'], ['plan', 'Plan']].map(([k, l]) => `<button class="${ui.page === k ? 'on' : ''}" data-go="${k}">${l}</button>`).join('')}</div>`;
function pageProgress(){
  const t = todayStr(), p = computePace(ALL, done, log, t);
  const minDone = ALL.filter(x => done[x.k]).reduce((s, x) => s + x.min, 0);
  const kpi = (label, value) => `<div class="kpi"><span>${label}</span><b>${value}</b></div>`;
  const open = Object.values(reports).filter(r => r.estado === 'pendiente').length;
  return `${avanceTabs()}
  <button class="card verdict" data-go="revision"><b>🔎 Revisión de preguntas →</b><span>${open ? (open === 1 ? '1 reporte pendiente' : open + ' reportes pendientes') : 'Cambios y reportes'}</span></button>
  <div class="card verdict ${p.status}"><b>${PACE_TEXT[p.status][0]}</b><span>${PACE_TEXT[p.status][1]}</span></div>
  ${gainsCard()}
  <div class="kpis">
    ${kpi('Horas hechas', `${fmtH(minDone)} <small>de ${fmtH(TOTAL_MIN)}</small>`)}
    ${kpi('Contra el plan', balance(p))}
    ${kpi('Cumplimiento 7 días', p.status === 'early' ? '—' : Math.round(p.rate * 100) + '%')}
    ${kpi('Fin estimado', p.status === 'early' ? '—' : p.eta ? fmtDateShort(p.eta) : 'tras el examen')}
  </div>
  <div class="card"><h2>Planeado contra hecho</h2><p class="muted small"><i class="ln done"></i>Hecho <i class="ln plan"></i>Planeado <i class="ln dead"></i>10 feb</p><div id="chartBox"></div></div>
  <div class="card" id="dominio"><h2>Avance por área</h2>${mastery()}</div>
  ${whyCard()}${noScoreCard()}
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
  return `${avanceTabs()}<div class="chips">${subs.map(([k, l]) => `<button class="chip ${ui.sub === k ? 'on' : ''}" data-sub="${k}">${l}</button>`).join('')}</div>${body}`;
}

/* ---------- Material ---------- */
/* Terminar una slide marca sus tareas de slides del plan (todos los bloques; «LM4-LM5» cubre las dos) */
function slideKeys(a, part){
  const n = part.lm.match(/\d+/g).map(Number), re = new RegExp(`^${a}-lm(\\d+)-s\\d*$`);
  return ALL.filter(t => { const m = t.k.match(re); return m && m[1] >= n[0] && m[1] <= n[n.length - 1]; }).map(t => t.k);
}
const deckDone = (a, part) => { const ks = slideKeys(a, part); return ks.length > 0 && ks.every(k => done[k]); };
const markLabel = (a, part) => deckDone(a, part) ? '✓ Terminada' : 'Terminar';
const deckTaps = {};   // lo que marcó cada ✓ en esta visita, para deshacer solo eso
function toggleDeck(a, i){
  const part = AREA_BY_K[a].parts[i], was = deckDone(a, part), id = a + '-' + i;
  if (was){
    const off = deckTaps[id] || slideKeys(a, part);
    if (!confirm(`¿Quitar la marca de terminada a ${AREA_BY_K[a].short} ${part.lm}? Se desmarcan ${off.length} bloque${off.length > 1 ? 's' : ''} del plan.`)) return;
    off.forEach(k => setCompleted(k, false));
    delete deckTaps[id];
  } else {
    deckTaps[id] = slideKeys(a, part).filter(k => !done[k]);
    deckTaps[id].forEach(k => setCompleted(k, true));
  }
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
  box.appendChild(frame); box.hidden = false; document.body.classList.add('viewing'); drawFloat(); saveLast();
}
function closeForm(){ closeSlides(); $('viewer').hidden = true; $('viewer').innerHTML = ''; document.body.classList.remove('viewing'); ui.form = null; }

/* ---------- navegación ---------- */
const PAGES = {hoy:pageToday, practicar:() => pagePractice(), mocks:() => pageMocks(), avance:pageProgress, plan:pagePlan, material:pageMaterial, revision:() => pageReview()};
const detailName = s => s.parentNode.id || s.textContent;
const openNames = () => [...document.querySelectorAll('#app details[open] > summary')].map(detailName);
function openDetails(names){ document.querySelectorAll('#app details > summary').forEach(s => { if (names.includes(detailName(s))) s.parentNode.open = true; }); }
function render(){
  const open = openNames();   // lo desplegado sigue abierto al volver a dibujar
  if (run && ui.page === run.page){ renderRun(); openDetails(open); }
  else {
    $('app').innerHTML = PAGES[ui.page]();
    openDetails(open);
    document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === (['plan', 'revision'].includes(ui.page) ? 'avance' : ui.page)));
    if (ui.page === 'avance') renderChart();
    if (ui.page === 'hoy') drawPomo();
    if (['practicar', 'mocks', 'revision'].includes(ui.page)) typeset($('app'));
  }
  drawFloat(); saveLast();
}
function go(page){ ui.page = page; if (location.hash !== '#' + page) history.pushState(null, '', '#' + page); render(); window.scrollTo(0, 0); }

/* ---------- al cerrar y volver a abrir, el panel sigue donde se quedó (cada dispositivo, lo suyo) ---------- */
const LAST_KEY = 'cfa_lugar';
function saveLast(){
  if (!getToken()) return;         // después de «Salir» no queda nada
  const exam = isExam(run);        // los exámenes se guardan aparte y se retoman con «Seguir», para no arrancar su reloj solos
  const last = {date:todayStr(), ui, pr, answered, spent:Date.now() - shownAt, run:run && !exam ? Object.assign({}, run, {at:Date.now()}) : null,
    deck:deck && deck.file, open:openNames(), y:exam ? 0 : window.scrollY};
  try { localStorage.setItem(LAST_KEY, JSON.stringify(last)); } catch (e) {}
}
function openLast(){
  const v = JSON.parse(localStorage.getItem(LAST_KEY));
  if (!v) return render();
  Object.assign(ui, v.ui, {form:null}, v.date === todayStr() ? {} : {cal:null, day:null});   // otro día, el calendario abre en su mes
  Object.assign(pr, v.pr);
  answered = v.answered; shownAt = Date.now() - v.spent;
  reopenRun(v.run);
  render(); openDetails(v.open); window.scrollTo(0, v.y || 0);
  const a = v.deck && v.deck.split('-')[0], part = a && AREA_BY_K[a].parts.find(p => slideFile(a, p) === v.deck);
  if (part) openSlides(a, part);
  else if (v.ui.form) openForm(v.ui.form);
}

/* Abre lo que le toca a una tarea */
function openTask(k, range){
  const t = TASK.get(k), a = t && actionFor(t);
  if (!a) return false;
  const weakest = n => weakAreas()[n ? n - 1 : 0];
  if (a.type === 'form'){ if (a.forms.length > 1){ go('material'); toast('Abre: ' + a.forms.map(formName).join(' y ')); } else { go('material'); openForm(a.forms[0]); } }
  else if (a.type === 'slides'){ go('material'); if (a.lm) openSlides(a.area, partOf(a.area, a.lm), range); const el = $('slides-' + (a.area || weakest(a.weak))); if (el){ el.open = true; el.scrollIntoView(); } }
  else if (a.type === 'dominio'){ go('avance'); $('dominio').scrollIntoView(); }
  else if (['mock', 'parcial', 'revision'].includes(a.type)){
    go('mocks');
    if (a.type === 'mock') offerMock(a.area);
    else if (a.type === 'parcial') offerParcial(a.n);
    else showReview(a);
  } else {
    go('practicar');
    if (a.type === 'cards') showCards();
    else if (a.type === 'ritmo') startRitmo(k);
    else if (a.type === 'errores') startErrors(k);
    else if (a.type === 'tema'){
      const areas = a.weak !== undefined ? (a.weak ? [weakest(a.weak)] : weakAreas().slice(0, 2)) : a.areas.length ? a.areas : AREA_KEYS;
      startTopic(areas, a.n, a.lm, k);
    }
  }
  return true;
}

/* ---------- pomodoro 50/10 ---------- */
const FOCUS = 50 * 60, REST = 10 * 60, POMO_KEY = 'cfa_pomo';
/* phase: idle · focus · ask (terminó, falta decir cómo te fue) · rest; parts = la ronda que se está estudiando */
const pomo = {phase:'idle', left:FOCUS, end:0, timer:null, parts:null, credited:0, day:null};
let audio = null;
function savePomo(){
  pomo.day = todayStr();
  localStorage.setItem(POMO_KEY, JSON.stringify(Object.assign({}, pomo, {timer:!!pomo.timer})));
}
function creditFocus(){
  if (pomo.phase !== 'focus') return;
  const secs = (FOCUS - pomo.left) - pomo.credited;
  if (secs < 30) return;
  pomo.credited = FOCUS - pomo.left;
  focusDays[todayStr()] = Math.round(((focusDays[todayStr()] || 0) + secs / 60) * 10) / 10;
  persist('focus');
}
/* El navegador solo deja sonar después de un toque: se prepara al empezar */
function primeAudio(){
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio = audio || new Ctx();
  if (audio.state === 'suspended') audio.resume();
}
function alarm(msg){
  if (audio) [0, .35, .7].forEach(at => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; g.gain.value = .25;
    o.connect(g); g.connect(audio.destination); o.start(audio.currentTime + at); o.stop(audio.currentTime + at + .2);
  });
  if (window.navigator && window.navigator.vibrate) window.navigator.vibrate([300, 150, 300, 150, 300]);
  toast(msg, 20000);
}
const pomoClock = () => `${pad(Math.floor(pomo.left / 60))}:${pad(pomo.left % 60)}`;
function drawClock(){
  document.title = pomo.phase === 'ask' ? '⏰ ¿Terminaste?' : pomo.timer ? `${pomoClock()} · ${pomo.phase === 'rest' ? 'Descanso' : 'Foco'}` : 'Panel CFA';
  const el = $('pomoTime');
  if (el) el.textContent = pomoClock();
  const f = $('floatTime');
  if (f) f.textContent = pomoClock();
}
/* La pantalla no se apaga mientras corre un reloj: bloqueado, el navegador lo detiene y la alarma no suena */
let wake = null, waking = false;
const clockRunning = () => !!pomo.timer || !!(run && !run.over && run.limit && !run.paused);
async function keepAwake(){
  const api = window.navigator && window.navigator.wakeLock;
  if (!api || document.hidden || waking) return;
  if (clockRunning() && !wake){
    waking = true;
    try { const w = await api.request('screen'); wake = w; w.addEventListener('release', () => { if (wake === w) wake = null; }); } catch (e) {}
    waking = false;
    if (wake && !clockRunning()) keepAwake();   // se pausó mientras se pedía
  } else if (!clockRunning() && wake){ const w = wake; wake = null; w.release().catch(() => {}); }
}
/* El reloj en marcha acompaña en todas las páginas; en Hoy ya está la tarjeta, y un examen con reloj lleva el suyo */
function drawFloat(){
  if (typeof drawCalc === 'function') drawCalc();
  keepAwake();
  const box = $('float');
  if (!box) return;
  const exam = run && !run.over && run.limit && MOCK_KINDS.includes(run.kind);
  box.hidden = pomo.phase === 'idle' || !!exam || (ui.page === 'hoy' && $('viewer').hidden);
  if (box.hidden){ box.innerHTML = ''; return; }
  if (!clockDrag || !clockDrag.grab) placeFloat(floatPlaces()[floatView()]);
  const btn = (act, label, name, cls = 'ctl') => `<button class="${cls}" data-act="${act}" aria-label="${name}">${label}</button>`;
  const icon = pomo.phase === 'ask' ? '⏰' : pomo.phase === 'rest' ? '☕' : '🎯';
  box.innerHTML = `<button class="time" data-act="goHoy" aria-label="Ir a Hoy">${icon} <b id="floatTime">${pomoClock()}</b></button>${
    pomo.phase === 'ask' ? btn('roundDone', 'Hecha ✓', 'Hecha', 'ask') + btn('roundMiss', 'Me faltó', 'Me faltó', 'ask')
      : btn('pomo', pomo.timer ? '⏸' : '▶', pomo.timer ? 'Pausar' : 'Seguir')}${btn('pomoReset', '↺', 'Reiniciar la ronda')}`;
}
/* El reloj se arrastra a donde estorbe menos. Su lugar se guarda como fracción del espacio libre (0 a 1),
   así sirve igual al girar el celular; las slides y las demás páginas guardan cada una el suyo. */
const FLOAT_KEY = 'cfa-reloj', FLOAT_GAP = 6;   // 6 px: mismo margen que #float.moved en estilo.css
let clockDrag = null;
const floatPlaces = () => { try { return JSON.parse(localStorage.getItem(FLOAT_KEY)) || {}; } catch (e) { return {}; } };
const floatView = () => $('viewer').hidden ? 'paginas' : 'slides';
function floatSpot(left, top, w, h, W, H){
  const part = (at, free) => free > 0 ? Math.min(1, Math.max(0, (at - FLOAT_GAP) / free)) : 0;
  return {x:part(left, W - w - 2 * FLOAT_GAP), y:part(top, H - h - 2 * FLOAT_GAP)};
}
function placeFloat(spot, box = $('float')){
  box.classList.toggle('moved', !!spot);
  if (spot){ box.style.setProperty('--x', spot.x); box.style.setProperty('--y', spot.y); }
}
/* Arrastrable genérico: lo usan el reloj y el botón de la calculadora. `key` es su clave en localStorage y `view()` dice cuál de sus lugares aplica. */
function makeDraggable(box, key, view){
  const places = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } };
  const d = {grab:null, places, place(){ if (!d.grab) placeFloat(places()[view()], box); }};
  box.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary) return;
    const r = box.getBoundingClientRect();
    d.grab = {dx:e.clientX - r.left, dy:e.clientY - r.top, x:e.clientX, y:e.clientY, spot:null};
  });
  window.addEventListener('pointermove', e => {
    const g = d.grab;
    if (!g || !e.isPrimary || (!g.spot && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8)) return;   // menos de 8 px es un toque
    const page = document.documentElement, menu = $('viewer').hidden ? document.querySelector('.tabbar').offsetHeight : 0;
    g.spot = floatSpot(e.clientX - g.dx, e.clientY - g.dy, box.offsetWidth, box.offsetHeight, page.clientWidth, page.clientHeight - menu);
    placeFloat(g.spot, box);
  });
  const drop = () => {
    const g = d.grab;
    if (g && g.spot) localStorage.setItem(key, JSON.stringify(Object.assign(places(), {[view()]:g.spot})));
    setTimeout(() => { d.grab = null; }, 0);   // el clic llega justo después de soltar
  };
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);
  box.addEventListener('click', e => { if (d.grab && d.grab.spot){ e.stopPropagation(); e.preventDefault(); } }, true);   // arrastrar no pulsa botones
  return d;
}
function bindFloat(){ clockDrag = makeDraggable($('float'), FLOAT_KEY, floatView); if (typeof bindCalc === 'function') bindCalc(); }
function drawPomo(){
  const el = $('pomo');
  if (el){
    const cur = dayRounds().cur, btn = (act, label, cls = '') => `<button class="btn ${cls}" data-act="${act}">${label}</button>`;
    const state = {idle:'⏱️ Siguiente ronda', focus:pomo.timer ? '🎯 Foco' : '⏸️ En pausa', ask:'⏰ ¿Terminaste la ronda?', rest:pomo.timer ? '☕ Descanso' : '⏸️ Descanso en pausa'}[pomo.phase];
    const run = btn('pomo', pomo.timer ? 'Pausar' : pomo.phase === 'idle' ? (cur && cur.exam ? 'Abrir' : 'Empezar ▶') : 'Seguir', 'primary');
    const close = cur ? btn('roundDone', 'Hecha ✓') + (cur.exam ? '' : btn('roundMiss', 'Me faltó')) : '';
    const buttons = pomo.phase === 'rest' ? run + btn('skipRest', 'Saltar descanso') : pomo.phase === 'ask' ? close : run + close;
    const focus = focusDays[todayStr()];
    el.innerHTML = `<div class="pomo-top"><span>${state}</span><b id="pomoTime">${pomoClock()}</b></div>
      ${cur && pomo.phase !== 'rest' ? cur.parts.map(partRow).join('') : ''}
      <div class="row">${buttons}${pomo.phase === 'idle' ? '' : btn('pomoReset', 'Reiniciar')}${focus ? `<span class="muted small">hoy: ${Math.round(focus)} min</span>` : ''}</div>`;
  }
  drawClock();
  drawFloat();
}
function stopTimer(){ if (pomo.timer){ clearInterval(pomo.timer); pomo.timer = null; } }
function runTimer(){
  stopTimer();
  pomo.end = Date.now() + pomo.left * 1000;
  pomo.timer = setInterval(tick, 1000);
  savePomo();
}
function tick(){
  pomo.left = Math.max(0, Math.round((pomo.end - Date.now()) / 1000));
  if (pomo.left) return drawClock();
  stopTimer();
  if (pomo.phase === 'focus'){
    creditFocus();
    if (pomo.parts){ pomo.phase = 'ask'; savePomo(); alarm('⏰ Terminó la ronda. Di en Hoy si la terminaste.'); }
    else { startRest(); alarm('☕ Terminó la ronda: descansa 10 minutos.'); }
  } else {
    pomo.phase = 'idle'; pomo.left = FOCUS; savePomo();
    const more = (focusRounds[todayStr()] || 0) % PER_POMO !== 0;   // tras la tercera ronda decides tú cuándo seguir
    if (more) startRound();
    alarm(more ? '🎯 Terminó el descanso: empieza la siguiente ronda.' : '🎉 Pomodoro completo. Empieza el siguiente cuando quieras.');
  }
  if (ui.page === 'hoy') render(); else drawPomo();
}
function startRound(){
  const cur = dayRounds().cur;
  Object.assign(pomo, {phase:'focus', left:FOCUS, credited:0, parts:cur && !cur.exam ? cur.parts : null});
  runTimer();
}
function startRest(){ Object.assign(pomo, {phase:'rest', left:REST, parts:null, credited:0}); runTimer(); }
function pomoToggle(){
  primeAudio();
  if (pomo.timer){ creditFocus(); stopTimer(); savePomo(); }
  else if (pomo.phase !== 'idle') runTimer();
  else {
    const cur = dayRounds().cur, first = cur && cur.parts[0];
    if (!cur || !cur.exam) startRound();   // los exámenes llevan su propio reloj
    render();
    if (first) openTask(first.k, pageRange(first.k, first.at, first.min));
    return;
  }
  drawPomo();
}
function finishRound(finished){
  primeAudio();
  const cur = dayRounds().cur;
  if (!cur) return;
  creditFocus(); stopTimer();
  closeRound(cur.parts, finished, todayStr());
  startRest();
  toast(finished ? 'Ronda guardada. Descansa 10 minutos.' : 'Guardado: lo que faltó va en la siguiente ronda.');
  render();
}
function skipRest(){ stopTimer(); Object.assign(pomo, {phase:'idle', left:FOCUS, parts:null}); savePomo(); render(); }
/* Reiniciar: la misma ronda (o el descanso) vuelve a su inicio, en pausa */
function pomoReset(){
  if (pomo.phase === 'idle' || !confirm(pomo.phase === 'rest' ? '¿Volver a 10:00 el descanso?' : '¿Volver a 50:00 esta ronda?')) return;
  creditFocus(); stopTimer();
  Object.assign(pomo, pomo.phase === 'rest' ? {left:REST} : {phase:'focus', left:FOCUS, credited:0});
  savePomo(); render();
}
/* El reloj sigue donde iba después de recargar */
function loadPomo(){
  let v = null;
  try { v = JSON.parse(localStorage.getItem(POMO_KEY)); } catch (e) {}
  if (!v || v.day !== todayStr()) return;
  const running = v.timer;
  Object.assign(pomo, v, {timer:null});
  if (!running) return;
  pomo.left = Math.max(0, Math.round((pomo.end - Date.now()) / 1000));
  if (pomo.left) return runTimer();
  if (pomo.phase === 'focus'){ creditFocus(); pomo.phase = pomo.parts ? 'ask' : 'idle'; pomo.left = pomo.parts ? 0 : FOCUS; }
  else { pomo.phase = 'idle'; pomo.left = FOCUS; }
  savePomo();
}

/* ---------- eventos ---------- */
const ACTS = {pomo:pomoToggle, fullDeck:() => setFull(true), exitFull:() => setFull(false), goHoy:() => { closeForm(); run = null; pr.pick = null; go('hoy'); }, pomoReset, roundDone:() => finishRound(true), roundMiss:() => finishRound(false), skipRest, logout:() => logout(), closeForm:() => { closeForm(); render(); }, prevSlide:() => turnSlide(-1), nextSlide:() => turnSlide(1), resume:() => resumeExam(), discard:() => discardExam()};
function onClick(e){
  const b = e.target.closest('button, [data-nav]');
  if (!b) return;
  const d = b.dataset;
  if (d.nav){ closeForm(); run = null; pr.pick = null; go(d.nav); }
  else if (d.go) go(d.go);
  else if (d.act && ACTS[d.act]) ACTS[d.act]();
  else if (d.open) openTask(d.open, d.at === undefined ? null : pageRange(d.open, Number(d.at), Number(d.min)));
  else if (d.sub){ ui.sub = d.sub; render(); }
  else if (d.cal){ ui.cal += Number(d.cal); ui.day = null; render(); }
  else if (d.day){ ui.day = d.day; render(); }
  else if (d.f){ ui.filter = d.f; render(); }
  else if (d.mark) toggleDeck(d.mark, Number(d.part));
  else if (d.pct){ setScore(d.for, d.pct); render(); }
  else if (d.later){ skipScore(d.later); render(); }
  else if (d.probe){ const [a, lm] = d.probe.split(':'); startProbe(a, Number(lm)); }
  else if (d.weak){ const [a, lm] = d.weak.split(':'); startTopic([a], 10, Number(lm)); }
  else if (d.why){ setWhy(d.id, d.why); render(); }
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
  loadPomo();
  try { openLast(); }
  catch (e) { localStorage.removeItem(LAST_KEY); return location.reload(); }   // lo guardado ya no sirve: abre en Hoy
  history.replaceState(null, '', '#' + ui.page);
  startSlides();
  document.addEventListener('click', onClick);
  bindFloat();
  document.addEventListener('change', onChange);
  document.addEventListener('input', e => { if (e.target.id === 'flagText') flagDraft = e.target.value; });
  document.addEventListener('input', e => { if (e.target.id === 'search'){ ui.query = e.target.value; $('monthList').innerHTML = monthList(); } });
  window.addEventListener('popstate', () => { if (backInFull()) return; closeForm(); ui.page = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'hoy'; render(); });
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderChart, 150); });
  /* Lo que llega de otro dispositivo no debe cambiar una pantalla de examen ni un formulario abierto */
  let paint = null;
  store.onRemote = () => { clearTimeout(paint); paint = setTimeout(() => { if (!run && !flagging && !$('search') && $('viewer').hidden) render(); }, 100); };
  const refresh = () => { if (!document.hidden){ sync(); keepAwake(); } else { saveLast(); push(); } };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', saveLast);
  window.addEventListener('online', refresh);
  setInterval(() => { if (!document.hidden) sync(); }, 60000);
  sync();
}
