/* La calculadora contra el material: teclea, pregunta por pregunta, las secuencias de «BA II Plus» de los ejercicios y los mocks
   y compara cada «→ resultado» con lo que muestra el motor. Necesita los datos privados en ../../panel_datos (no van en este repo).
   Uso: node tests/test_calc.js [--detalle] */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const Calc = require('../calc.js');
const DATA = path.join(__dirname, '..', '..', 'panel_datos', 'contenido');
const json = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf-8'));
const VERBOSE = process.argv.includes('--detalle');

const ENT = {'&nbsp;':' ', '&#36;':'$', '&lt;':'<', '&gt;':'>', '&amp;':'&'};
const decode = s => s.replace(/&nbsp;|&#36;|&lt;|&gt;|&amp;/g, m => ENT[m]);
const num = s => parseFloat(s.replace(/[,\s]/g, '').replace(/[−–]/g, '-'));

/* Una línea de teclas → pasos: {press:'N'} | {type:'-12.5'} | {want:'0.0498'} */
function parseLine(html){
  let s = html.replace(/<kbd>(.*?)<\/kbd>/g, '⟦$1⟧').replace(/<[^>]+>/g, '');
  s = decode(s);
  if (/^\s*repite/i.test(s)) return [];                                  // «Repite con otros datos»: no son teclas
  /* en los mocks los paréntesis de la cuenta son teclas sueltas; los que explican (con letras) no */
  s = s.replace(/\(([^()]*)\)/g, (all, inner) => /⟦/.test(inner) && /^[\s\d.,]*$/.test(inner.replace(/⟦[^⟧]*⟧/g, '')) ? '⟦(⟧' + inner + '⟦)⟧' : all);
  /* «X01 $= -10$, Y01 $= 20$» describe lo que se teclea: valor, ENTER, ↓ */
  s = s.replace(/\b[XY]\d\d\s*\$=\s*([−-]?[\d.,]+)\$[,;]?/g, (_, n) => ' ' + n + ' ⟦ENTER⟧ ⟦↓⟧ ');
  s = s.replace(/⟦STAT⟧\s*\(1-V\)/, '⟦STAT⟧ ⟦2ND⟧ ⟦SET⟧ ⟦2ND⟧ ⟦SET⟧ ⟦2ND⟧ ⟦SET⟧ ⟦2ND⟧ ⟦SET⟧');
  const steps = [];
  const re = /⟦([^⟧]+)⟧|→\s*(?:[A-Za-zΣσȳ][A-Za-z0-9Σσ̄ȳ/%²\s$\\{}_]{0,14}=\s*|[A-Za-zΣσ/%²]{1,10}\s+)?([−-]?[\d,]*\.?\d+)|\([^)]*\)|\$\s*=\s*([−-]?[\d.,]+)\s*\$|\$[^$]*\$|(?<![A-Za-zΣσ̄ȳ\d.,/²])([−-]?[\d,]*\.?\d+)(?![\d]*[A-Za-z/])/g;
  let m;
  while ((m = re.exec(s))){
    if (m[1] !== undefined) steps.push({press:m[1].trim()});
    else if (m[2] !== undefined) steps.push({want:m[2]});
    else if (m[3] !== undefined) steps.push({type:m[3].replace(/[,\s]/g, '').replace('−', '-')});
    else if (m[4] !== undefined) steps.push({type:m[4].replace(/[,\s]/g, '').replace('−', '-')});
  }
  return steps;
}
function typeNum(c, t){
  const neg = t[0] === '-';
  for (const ch of t.replace('-', '')) c.press(ch === '.' ? '.' : ch);
  if (neg) c.press('+/-');
}
/* Corre las líneas de una pregunta con una calculadora nueva. Devuelve {checks:[{want, got, level}], error} */
function runQuestion(lines){
  const c = Calc.create(), checks = [];
  let last = null;
  try {
    for (const line of lines) for (const st of parseLine(line)){
      if (st.press !== undefined) c.press(st.press);
      else if (st.type !== undefined) typeNum(c, st.type);
      else {
        const w = c.view(), got = num(w.main.replace(/^Error.*/, 'NaN')), want = num(st.want), d = Math.min(4, (st.want.split('.')[1] || '').length), tol = Math.pow(10, -d);
        const diff = Math.abs(got - want), rel = diff / Math.abs(want);
        /* ok: igual a lo que imprime el texto · redondeo: el texto truncó o usó intermedios redondeados (1 a 3 unidades del último decimal) · bad: otra cosa */
        checks.push({want:st.want, got:w.main, level:diff <= 0.51 * tol || rel <= 1e-6 ? 'ok' : diff <= 3.01 * tol || rel <= 1e-5 ? 'redondeo' : 'bad'});
      }
    }
  } catch (e) { return {checks, error:String(e)}; }
  return {checks};
}
const linesOfCard = e => { const k = e.match(/<div class='keys'>(.*?)<\/div>/s); return k ? [...k[1].matchAll(/<li>(.*?)<\/li>/gs)].map(x => x[1]) : []; };

const cards = json('cards.json'), mocks = json('mocks.json');
const items = [];
cards.filter(c => c.t === 'm').forEach(c => { const l = linesOfCard(c.e); if (l.length) items.push({id:c.id, lines:l}); });
Object.values(mocks).forEach(m => m.questions.forEach(q => { if (q.calc) items.push({id:q.id, lines:q.calc.split('<br>')}); }));

const tally = {ok:0, redondeo:0, bad:0}, bad = [], none = [];
let sequences = 0, checks = 0;
for (const it of items){
  const r = runQuestion(it.lines);
  sequences++;
  if (!r.checks.length) none.push(it.id);
  r.checks.forEach(k => { tally[k.level]++; checks++; });
  const worst = r.error ? 'bad' : r.checks.some(k => k.level === 'bad') ? 'bad' : r.checks.some(k => k.level === 'redondeo') ? 'redondeo' : 'ok';
  if (worst !== 'ok') bad.push({id:it.id, worst, error:r.error, checks:r.checks.filter(k => k.level !== 'ok'), lines:it.lines});
}
console.log(`${sequences} secuencias de teclas, ${checks} resultados comparados: ${tally.ok} exactos, ${tally.redondeo} con redondeo distinto en el texto, ${tally.bad} distintos; ${none.length} sin resultado que comparar`);
if (VERBOSE) for (const b of bad){
  console.log(`\n${b.worst.toUpperCase()} ${b.id}${b.error ? ' ' + b.error : ''}`);
  b.checks.forEach(k => console.log(`   quería ${k.want}, mostró ${k.got} (${k.level})`));
  b.lines.forEach(l => console.log('   | ' + decode(l.replace(/<kbd>(.*?)<\/kbd>/g, '[$1]').replace(/<[^>]+>/g, '')).slice(0, 170)));
}
module.exports = {tally, bad};
/* Como prueba: toda secuencia del material debe dar lo impreso (dentro del redondeo del texto). La única excepción
   conocida es una nota con redondeos que no concuerdan entre sí (FI, Exercise 4.2b); no cambia la respuesta. */
if (require.main === module){
  const KNOWN = new Set(['fi9-2721f3bf8e']);
  const wrong = bad.filter(b => (b.worst === 'bad' || b.error) && !KNOWN.has(b.id));
  if (wrong.length){ console.log('FALLA: ' + wrong.map(b => b.id).join(', ')); process.exit(1); }
  console.log('ok: las secuencias del material dan lo impreso');
}
