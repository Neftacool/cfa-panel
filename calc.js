/* BA II Plus: motor de teclas, sin pantalla. Lo usan calcui.js (el celular) y tests/test_calc.js.
   const c = Calc.create(); c.press('2ND'); c.press('CF'); c.view() → {top, main, ind}
   Modo Chain (de izquierda a derecha), 4 decimales y P/Y = 1, como pide la hoja «BA II Plus» del curso. */
(function (root) {
'use strict';

/* ---------- teclado: filas de 5; «=» ocupa dos filas ---------- */
const LAYOUT = [
  [['CPT', 'CPT', 'QUIT'], ['ENTER', 'ENTER', 'SET'], ['UP', '↑', 'INS'], ['DOWN', '↓', 'DEL'], ['ONOFF', 'ON/OFF', '']],
  [['2ND', '2ND', ''], ['CF', 'CF', 'DATA'], ['NPV', 'NPV', 'STAT'], ['IRR', 'IRR', 'BRKEVN'], ['BKSP', '⌫', '']],
  [['N', 'N', 'xP/Y'], ['I/Y', 'I/Y', 'P/Y'], ['PV', 'PV', 'AMORT'], ['PMT', 'PMT', 'BGN'], ['FV', 'FV', 'CLR TVM']],
  [['%', '%', 'Δ%'], ['SQRT', '√x', ''], ['SQ', 'x²', ''], ['RECIP', '1/x', ''], ['DIV', '÷', '']],
  [['INV', 'INV', ''], ['LP', '(', ''], ['RP', ')', ''], ['POW', 'yˣ', ''], ['MUL', '×', 'x!']],
  [['LN', 'LN', 'eˣ'], ['7', '7', 'BOND'], ['8', '8', 'DEPR'], ['9', '9', ''], ['SUB', '−', 'nCr']],
  [['STO', 'STO', ''], ['4', '4', ''], ['5', '5', ''], ['6', '6', ''], ['ADD', '+', 'nPr']],
  [['RCL', 'RCL', ''], ['1', '1', 'DATE'], ['2', '2', 'ICONV'], ['3', '3', 'PRFT'], ['EQ', '=', '']],
  [['CE', 'CE|C', 'CLR WORK'], ['0', '0', 'MEM'], ['DOT', '.', 'FORMAT'], ['NEG', '+/−', 'RESET'], ['EQ', '', '']]
];
/* nombres que usa el material (teclas y funciones de 2ND) → tecla física */
const ALIAS = {'↑':'UP', '↓':'DOWN', '√x':'SQRT', '$\\sqrt{x}$':'SQRT', 'x²':'SQ', '1/x':'RECIP', '÷':'DIV', '×':'MUL', '−':'SUB', '-':'SUB', '+':'ADD', '=':'EQ',
  'y^x':'POW', 'yˣ':'POW', '(':'LP', ')':'RP', '+/-':'NEG', '+/−':'NEG', 'CE/C':'CE', 'CE|C':'CE', '.':'DOT', '⌫':'BKSP', '←':'BKSP', 'ON/OFF':'ONOFF'};
const PHYS = new Set(LAYOUT.flat().map(k => k[0]));
const SECOND_OF = {};      // etiqueta de 2ND → tecla física
LAYOUT.forEach(r => r.forEach(([k, , s]) => { if (s) SECOND_OF[s] = k; }));
SECOND_OF['e^x'] = 'LN'; SECOND_OF['eˣ'] = 'LN';
const DIGITS = new Set('0123456789'.split(''));
const TVM_KEYS = {'N':'N', 'I/Y':'I', 'PV':'PV', 'PMT':'PMT', 'FV':'FV'};
function normalize(raw){
  if (ALIAS[raw]) return [ALIAS[raw], false];
  if (PHYS.has(raw)) return [raw, false];
  if (SECOND_OF[raw]) return [SECOND_OF[raw], true];
  return [raw, false];
}

/* ---------- números ---------- */
const pad2 = n => String(n).padStart(2, '0');
function roundTo(x, d){   // redondea «como decimal»: 1.005 → 1.01
  const k = Math.pow(10, d), s = Math.sign(x);
  return s * Math.round(Math.abs(x) * k * (1 + 4e-15)) / k;
}
const group = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function fmtNum(x, dec){
  if (x === 0 || Math.abs(x) < 1e-12) x = 0;
  if (Math.abs(x) >= 1e10) return x.toExponential(4).replace('e+', 'E');
  if (dec >= 9){ const [i, f] = String(Number(x.toPrecision(10))).split('.'); return (x < 0 ? '-' : '') + group(i.replace('-', '')) + (f ? '.' + f : ''); }
  const r = roundTo(x, dec), [i, f] = Math.abs(r).toFixed(dec).split('.');
  return (r < 0 ? '-' : '') + group(i) + (f ? '.' + f : '');
}
function fmtBuf(b){
  if (b === '' || b === '-') return b === '-' ? '-0' : '0';
  const neg = b[0] === '-', t = neg ? b.slice(1) : b, [i, f] = t.split('.');
  return (neg ? '-' : '') + group(i || '0') + (t.includes('.') ? '.' + (f || '') : '');
}

/* ---------- raíz de una función: la que quede más cerca de la tasa inicial (IRR e I/Y) ---------- */
function findRoot(f, guess){
  const grid = [];
  for (let r = -0.95; r < 0; r += 0.05) grid.push(r);
  for (let r = 0; r < 1; r += 0.005) grid.push(r);
  for (let r = 1; r <= 60; r *= 1.05) grid.push(r);
  grid.sort((a, b) => a - b);
  let best = null, prev = null;
  for (const r of grid){
    const y = f(r);
    if (y === 0) return r;
    if (prev && isFinite(y) && Math.sign(y) !== Math.sign(prev.y)){
      const mid = (prev.r + r) / 2;
      if (!best || Math.abs(mid - guess) < Math.abs(best.mid - guess)) best = {a:prev.r, b:r, mid};
    }
    if (isFinite(y)) prev = {r, y};
  }
  if (!best) return null;
  let {a, b} = best;
  const fa = f(a);
  for (let i = 0; i < 200; i++){ const m = (a + b) / 2; if (Math.sign(f(m)) === Math.sign(fa)) a = m; else b = m; }
  return (a + b) / 2;
}
function fact(x){ if (x < 0 || x > 69 || x !== Math.floor(x)) return NaN; let r = 1; for (let i = 2; i <= x; i++) r *= i; return r; }
function combin(n, r, perm){
  if (n < 0 || r < 0 || r > n || n !== Math.floor(n) || r !== Math.floor(r)) return NaN;
  let p = 1; for (let i = 0; i < r; i++) p *= (n - i);
  return perm ? p : p / fact(r);
}

function create(saved){
  /* ----- lo que se conserva: TVM, memorias y hojas de trabajo ----- */
  const fresh = () => ({
    dec:4, chain:true, py:1, cy:1, bgn:false,
    tvm:{N:0, I:0, PV:0, PMT:0, FV:0}, mem:Array(10).fill(0),
    cf:{c:[0], f:[]}, npv:{i:0, v:0, fv:0}, irr:0,
    x:[], y:[], stype:'LIN',
    am:{p1:1, p2:1}, ic:{nom:0, eff:0, cy:1}, dp:{old:0, nw:0, chg:0, pd:1},
    dep:{m:'SL', life:0, m01:1, cst:0, sal:0, db:100, yr:1}, deg:'DEG', dt:'US', num:'US'
  });
  let S = fresh();
  if (saved){ try { const o = JSON.parse(saved); Object.keys(S).forEach(k => { if (o[k] !== undefined && typeof o[k] === typeof S[k]) S[k] = o[k]; }); } catch (e) {} }

  /* ----- lo de un momento ----- */
  let v = 0, buf = null, frames = [], entered = false, stale = true, tag = '';
  let second = false, cptArmed = false, pendMem = null, err = null, ws = null, lastClear = false, note = '';
  const newFrame = () => ({vals:[], ops:[]});
  const reset = () => { frames = [newFrame()]; entered = false; buf = null; };
  reset();
  const top = () => frames[frames.length - 1];
  const curVal = () => buf !== null ? (parseFloat(buf) || 0) : v;
  function commit(){ const x = curVal(); v = x; buf = null; return x; }
  function fail(n){ err = n; buf = null; reset(); second = cptArmed = false; pendMem = null; return false; }
  const flash = t => { note = t; };

  /* ----- aritmética: Chain (todo de izquierda a derecha) o AOS ----- */
  const PREC = {'+':1, '-':1, '*':2, '/':2, '^':3, 'nCr':3, 'nPr':3};
  const prec = op => S.chain ? 1 : PREC[op];
  function apply(op, a, b){
    switch (op){
      case '+': return a + b; case '-': return a - b; case '*': return a * b;
      case '/': return b === 0 ? NaN : a / b;
      case '^': return Math.pow(a, b);
      case 'nCr': return combin(a, b, false);
      default: return combin(a, b, true);
    }
  }
  function reduce(f, op){
    while (f.ops.length && (op === null || prec(f.ops[f.ops.length - 1]) >= prec(op))){
      const b = f.vals.pop(), a = f.vals.pop(), r = apply(f.ops.pop(), a, b);
      if (!isFinite(r)) return fail(1);
      f.vals.push(r);
    }
    return true;
  }
  /* un renglón de hoja a la vista (NPV = 190.9) se usa como número en la cuenta que sigue */
  function takeShown(){
    if (!ws || buf !== null) return;
    const r = row();
    if (r.txt) return;
    v = r.get(); entered = true; ws = null;
  }
  function binop(op){
    takeShown();
    const f = top();
    if (!entered && f.ops.length){ f.ops[f.ops.length - 1] = op; return; }   // dos operadores seguidos: gana el último
    f.vals.push(commit());
    if (!reduce(f, op)) return;
    f.ops.push(op);
    v = f.vals[f.vals.length - 1]; entered = false; stale = false; tag = '';
  }
  /* «=» y ENTER: resuelve lo pendiente, también paréntesis sin cerrar */
  function evaluate(){
    const x = commit();
    if (frames.length === 1 && !top().ops.length){ v = x; entered = true; stale = false; return true; }
    let f = top(); f.vals.push(x);
    if (!reduce(f, null)) return false;
    let res = f.vals[0];
    while (frames.length > 1){
      frames.pop(); f = top(); f.vals.push(res);
      if (!reduce(f, null)) return false;
      res = f.vals[0];
    }
    v = res; reset(); entered = true; stale = false; tag = '';
    return true;
  }
  function unary(fn){
    takeShown();
    const r = fn(commit());
    if (r === null || !isFinite(r)) return fail(1);
    v = r; entered = true; stale = false; tag = '';
  }
  function digit(d){
    stale = false; tag = ''; entered = true; lastClear = false;
    if (buf === null) buf = '';
    const raw = buf.replace('-', '');
    if (d === '.'){ if (!buf.includes('.')) buf += (raw === '' ? '0.' : '.'); return; }
    if (raw.replace('.', '').length >= 10) return;
    buf = raw === '0' && !buf.includes('.') ? (buf[0] === '-' ? '-' : '') + d : buf + d;
  }

  /* ----- TVM ----- */
  const rate = () => {
    const nom = S.tvm.I / 100;
    return S.cy === S.py ? nom / S.py : Math.pow(1 + nom / S.cy, S.cy / S.py) - 1;
  };
  function tvmEq(i, T){
    const {N, PV, PMT, FV} = T, s = S.bgn ? 1 : 0;
    if (Math.abs(i) < 1e-14) return PV + PMT * N + FV;
    const w = Math.pow(1 + i, -N);
    return PV + PMT * (1 + i * s) * (1 - w) / i + FV * w;
  }
  function tvmCompute(key){
    const T = S.tvm, i = rate(), s = S.bgn ? 1 : 0, N = T.N;
    let r;
    if (key === 'I'){
      const root = findRoot(x => tvmEq(x, T), 0.1 / S.py);
      if (root === null) return fail(5);
      r = S.cy === S.py ? root * S.py * 100 : (Math.pow(1 + root, S.py / S.cy) - 1) * S.cy * 100;
    } else if (Math.abs(i) < 1e-14){
      if (key === 'PV') r = -(T.FV + T.PMT * N);
      else if (key === 'FV') r = -(T.PV + T.PMT * N);
      else if (key === 'PMT'){ if (!N) return fail(1); r = -(T.PV + T.FV) / N; }
      else { if (!T.PMT) return fail(5); r = -(T.PV + T.FV) / T.PMT; }
    } else {
      const g = Math.pow(1 + i, N), a = (1 - 1 / g) / i * (1 + i * s);
      if (key === 'PV') r = -(T.FV / g + T.PMT * a);
      else if (key === 'FV') r = -(T.PV * g + T.PMT * (1 + i * s) * (g - 1) / i);
      else if (key === 'PMT'){ if (!a) return fail(1); r = -(T.PV + T.FV / g) / a; }
      else {
        const P = T.PMT * (1 + i * s), num = P - i * T.FV, den = P + i * T.PV;
        if (!(den !== 0 && num / den > 0)) return fail(5);
        r = Math.log(num / den) / Math.log(1 + i);
      }
    }
    if (!isFinite(r)) return fail(5);
    S.tvm[key] = r; v = r; buf = null; entered = true; stale = true; tag = key === 'I' ? 'I/Y' : key;
    return true;
  }

  /* ----- flujos de caja ----- */
  function cfList(){
    const out = [{c:S.cf.c[0] || 0, f:1}];
    for (let j = 1; j <= 24; j++) if (S.cf.c[j] !== undefined && S.cf.c[j] !== null) out.push({c:S.cf.c[j] || 0, f:S.cf.f[j] == null ? 1 : S.cf.f[j]});
    return out;
  }
  function npvAt(r, list = cfList()){
    let t = 1, tot = list[0].c;
    list.slice(1).forEach(e => {
      tot += Math.abs(r) < 1e-14 ? e.c * e.f : e.c * (1 - Math.pow(1 + r, -e.f)) / r * Math.pow(1 + r, -(t - 1));
      t += e.f;
    });
    return tot;
  }
  const cfPeriods = () => cfList().slice(1).reduce((n, e) => n + e.f, 0);

  /* ----- estadística ----- */
  function stats(){
    const one = S.stype === '1-V', X = [], Y = [], W = [];
    for (let i = 0; i < S.x.length; i++){
      if (S.x[i] === null || S.x[i] === undefined) continue;
      let x = S.x[i], y = S.y[i] === null || S.y[i] === undefined ? (one ? 1 : 0) : S.y[i];
      if (one){ X.push(x); W.push(y); continue; }
      if (S.stype === 'LN' || S.stype === 'PWR'){ if (x <= 0) return null; x = Math.log(x); }
      if (S.stype === 'EXP' || S.stype === 'PWR'){ if (y <= 0) return null; y = Math.log(y); }
      X.push(x); Y.push(y); W.push(1);
    }
    const n = W.reduce((a, b) => a + b, 0);
    if (!n) return null;
    const ones = X.map(() => 1), sum = (A, B) => A.reduce((s, a, i) => s + a * B[i] * W[i], 0);
    const sumx = sum(X, ones), sumx2 = sum(X, X), mx = sumx / n, vx = sumx2 - n * mx * mx;
    const out = {n, mx, sx:n > 1 ? Math.sqrt(Math.max(vx, 0) / (n - 1)) : 0, px:Math.sqrt(Math.max(vx, 0) / n), sumx, sumx2};
    if (!one){
      const sumy = sum(Y, ones), sumy2 = sum(Y, Y), sumxy = sum(X, Y), my = sumy / n, vy = sumy2 - n * my * my, cxy = sumxy - n * mx * my;
      const b = vx ? cxy / vx : 0;
      let a = my - b * mx;
      if (S.stype === 'EXP' || S.stype === 'PWR') a = Math.exp(a);
      Object.assign(out, {my, sy:n > 1 ? Math.sqrt(Math.max(vy, 0) / (n - 1)) : 0, py:Math.sqrt(Math.max(vy, 0) / n), a, b,
        r:(vx > 0 && vy > 0) ? cxy / Math.sqrt(vx * vy) : 0, sumy, sumy2, sumxy});
    }
    return out;
  }

  /* ----- amortización y depreciación ----- */
  function amort(){
    const {p1, p2} = S.am, PMT = S.tvm.PMT, i = rate();
    let bal = S.tvm.PV, prn = 0, int = 0;
    for (let k = 1; k <= p2; k++){
      const I = S.bgn && k === 1 ? 0 : -(bal * i), P = PMT - I;
      bal += P;
      if (k >= p1){ prn += P; int += I; }
    }
    return {bal, prn, int};
  }
  function depr(){
    const d = S.dep;
    if (!(d.life > 0) || d.m01 !== 1 || d.yr < 1) return null;
    let bv = d.cst, dep = 0;
    for (let y = 1; y <= Math.floor(d.yr); y++){
      if (y > d.life){ dep = 0; continue; }
      if (d.m === 'SL') dep = (d.cst - d.sal) / d.life;
      else if (d.m === 'SYD') dep = (d.cst - d.sal) * (d.life - y + 1) * 2 / (d.life * (d.life + 1));
      else dep = bv * (d.db / 100) / d.life;
      dep = Math.min(dep, Math.max(bv - d.sal, 0));
      bv -= dep;
    }
    return {dep, rbv:bv, rdv:bv - d.sal};
  }

  /* ----- hojas de trabajo: cada una es una lista de renglones ----- */
  const field = (l, get, set, extra) => Object.assign({l, get, set}, extra);
  const outRow = (l, get, calc) => ({l, out:true, get, calc});
  function statRows(){
    const one = S.stype === '1-V';
    const r = [{l:'STAT', txt:() => S.stype, toggle:() => { const t = ['LIN', 'LN', 'EXP', 'PWR', '1-V']; S.stype = t[(t.indexOf(S.stype) + 1) % t.length]; }}];
    const add = (l, k) => r.push(outRow(l, () => { const s = stats(); if (!s){ fail(1); return 0; } return s[k]; }));
    add('n', 'n'); add('X̄', 'mx'); add('Sx', 'sx'); add('σx', 'px');
    if (one){ add('ΣX', 'sumx'); add('ΣX²', 'sumx2'); }
    else ['Ȳ:my', 'Sy:sy', 'σy:py', 'a:a', 'b:b', 'r:r', 'ΣX:sumx', 'ΣX²:sumx2', 'ΣY:sumy', 'ΣY²:sumy2', 'ΣXY:sumxy'].forEach(p => add(...p.split(':')));
    return r;
  }
  function rowsOf(w){
    switch (w){
      case 'CF': {
        const r = [field('CF0', () => S.cf.c[0] || 0, x => { S.cf.c[0] = x; })];
        for (let j = 1; j <= 24; j++){
          r.push(field('C' + pad2(j), () => S.cf.c[j] || 0, x => { S.cf.c[j] = x; if (S.cf.f[j] == null) S.cf.f[j] = 1; }),
            field('F' + pad2(j), () => S.cf.f[j] == null ? 1 : S.cf.f[j], x => { S.cf.f[j] = Math.max(1, Math.round(x)); }));
        }
        return r;
      }
      case 'NPV': return [field('I', () => S.npv.i, x => { S.npv.i = x; }),
        outRow('NPV', () => S.npv.v, () => { S.npv.v = npvAt(S.npv.i / 100); }),
        outRow('NFV', () => S.npv.fv, () => { S.npv.fv = npvAt(S.npv.i / 100) * Math.pow(1 + S.npv.i / 100, cfPeriods()); })];
      case 'IRR': return [outRow('IRR', () => S.irr, () => {
        const list = cfList(), r = findRoot(x => npvAt(x, list), 0.1);
        if (r === null) return fail(5);
        S.irr = r * 100;
      })];
      case 'DATA': {
        const r = [];
        for (let j = 0; j < 50; j++) r.push(field('X' + pad2(j + 1), () => S.x[j] == null ? 0 : S.x[j], x => { S.x[j] = x; }),
          field('Y' + pad2(j + 1), () => S.y[j] == null ? 0 : S.y[j], x => { S.y[j] = x; }));
        return r;
      }
      case 'STAT': return statRows();
      case 'AMORT': return [field('P1', () => S.am.p1, x => { S.am.p1 = Math.max(1, Math.round(x)); }),
        field('P2', () => S.am.p2, x => { S.am.p2 = Math.max(S.am.p1, Math.round(x)); }),
        outRow('BAL', () => amort().bal), outRow('PRN', () => amort().prn), outRow('INT', () => amort().int)];
      case 'ICONV': return [
        field('NOM', () => S.ic.nom, x => { S.ic.nom = x; }, {calc:() => { const c = S.ic.cy; S.ic.nom = c === 0 ? Math.log(1 + S.ic.eff / 100) * 100 : c * (Math.pow(1 + S.ic.eff / 100, 1 / c) - 1) * 100; }}),
        field('EFF', () => S.ic.eff, x => { S.ic.eff = x; }, {calc:() => { const c = S.ic.cy; S.ic.eff = c === 0 ? (Math.exp(S.ic.nom / 100) - 1) * 100 : (Math.pow(1 + S.ic.nom / 100 / c, c) - 1) * 100; }}),
        field('C/Y', () => S.ic.cy, x => { S.ic.cy = x; })];
      case 'DPCT': return [
        field('OLD', () => S.dp.old, x => { S.dp.old = x; }, {calc:() => { S.dp.old = S.dp.nw / Math.pow(1 + S.dp.chg / 100, S.dp.pd); }}),
        field('NEW', () => S.dp.nw, x => { S.dp.nw = x; }, {calc:() => { S.dp.nw = S.dp.old * Math.pow(1 + S.dp.chg / 100, S.dp.pd); }}),
        field('%CH', () => S.dp.chg, x => { S.dp.chg = x; }, {calc:() => { if (!S.dp.old) return fail(1); S.dp.chg = (Math.pow(S.dp.nw / S.dp.old, 1 / S.dp.pd) - 1) * 100; }}),
        field('#PD', () => S.dp.pd, x => { S.dp.pd = x || 1; })];
      case 'PY': return [field('P/Y', () => S.py, x => { if (x >= 1) S.py = S.cy = x; else fail(1); }), field('C/Y', () => S.cy, x => { if (x >= 1) S.cy = x; else fail(1); })];
      case 'FORMAT': return [field('DEC', () => S.dec, x => { S.dec = Math.min(9, Math.max(0, Math.round(x))); }),
        {l:'DEG', txt:() => S.deg, toggle:() => { S.deg = S.deg === 'DEG' ? 'RAD' : 'DEG'; }},
        {l:'DT', txt:() => S.dt, toggle:() => { S.dt = S.dt === 'US' ? 'EU' : 'US'; }},
        {l:'NUM', txt:() => S.num, toggle:() => { S.num = S.num === 'US' ? 'EU' : 'US'; }},
        {l:'MODE', txt:() => S.chain ? 'Chn' : 'AOS', toggle:() => { S.chain = !S.chain; }}];
      case 'BGN': return [{l:'', txt:() => S.bgn ? 'BGN' : 'END', toggle:() => { S.bgn = !S.bgn; }}];
      case 'MEM': return S.mem.map((_, j) => field('M' + j, () => S.mem[j], x => { S.mem[j] = x; }));
      case 'DEPR': {
        const d = S.dep, r = [{l:'DEPR', txt:() => d.m, toggle:() => { const t = ['SL', 'SYD', 'DB']; d.m = t[(t.indexOf(d.m) + 1) % t.length]; }},
          field('LIF', () => d.life, x => { d.life = x; }), field('M01', () => d.m01, x => { d.m01 = x; }),
          field('CST', () => d.cst, x => { d.cst = x; }), field('SAL', () => d.sal, x => { d.sal = x; })];
        if (d.m === 'DB') r.push(field('DB', () => d.db, x => { d.db = x; }));
        r.push(field('YR', () => d.yr, x => { d.yr = x; }),
          outRow('DEP', () => { const z = depr(); if (!z){ fail(1); return 0; } return z.dep; }),
          outRow('RBV', () => { const z = depr(); return z ? z.rbv : 0; }),
          outRow('RDV', () => { const z = depr(); return z ? z.rdv : 0; }));
        return r;
      }
      default: return [];
    }
  }
  const NA = {BOND:'Bond', BRKEVN:'Brkevn', DATE:'Date', PRFT:'Profit'};
  function openWs(name){
    if (NA[name]){ ws = null; flash(NA[name] + ': no disponible en este panel'); return; }
    ws = {n:name, i:0}; reset(); stale = true; tag = '';
  }
  const ws_txt = () => !!row().txt;
  const row = () => { const r = rowsOf(ws.n); ws.i = Math.max(0, Math.min(ws.i, r.length - 1)); return r[ws.i]; };
  function wsEnter(){
    const r = row(), pending = top().ops.length || frames.length > 1;
    if (r.set && (buf !== null || pending)){
      if (pending && !evaluate()) return;
      r.set(curVal());
    }
    reset();
  }
  function clearWork(){
    const n = ws && ws.n;
    if (n === 'CF') S.cf = {c:[0], f:[]};
    else if (n === 'DATA') { S.x = []; S.y = []; }
    else if (n === 'NPV') S.npv = {i:0, v:0, fv:0};
    else if (n === 'ICONV') S.ic = {nom:0, eff:0, cy:S.ic.cy};
    else if (n === 'AMORT') S.am = {p1:1, p2:1};
    else if (n === 'DPCT') S.dp = {old:0, nw:0, chg:0, pd:1};
    else if (n === 'DEPR') S.dep = Object.assign(fresh().dep, {});
    else if (n === 'MEM') S.mem = Array(10).fill(0);
    if (ws) ws.i = 0;
    buf = null; stale = true;
  }
  function insDel(what){
    if (!ws) return;
    if (ws.n === 'CF' && ws.i > 0){
      const j = Math.ceil(ws.i / 2);
      if (what === 'DEL'){ S.cf.c.splice(j, 1); S.cf.f.splice(j, 1); } else { S.cf.c.splice(j, 0, 0); S.cf.f.splice(j, 0, 1); }
    } else if (ws.n === 'DATA'){
      const j = Math.floor(ws.i / 2);
      if (what === 'DEL'){ S.x.splice(j, 1); S.y.splice(j, 1); } else { S.x.splice(j, 0, 0); S.y.splice(j, 0, 0); }
    }
  }

  /* ----- teclas ----- */
  function secondKey(key){
    switch (key){
      case 'CPT': ws = null; buf = null; stale = true; return;                                  // QUIT
      case 'ENTER': { if (ws){ const r = row(); if (r.toggle) r.toggle(); } return; }           // SET
      case 'UP': return insDel('INS');
      case 'DOWN': return insDel('DEL');
      case 'CF': return openWs('DATA');
      case 'NPV': return openWs('STAT');
      case 'IRR': return openWs('BRKEVN');
      case 'N': { const x = commit(); v = x * S.py; entered = true; stale = false; return; }      // xP/Y
      case 'I/Y': return openWs('PY');
      case 'PV': return openWs('AMORT');
      case 'PMT': return openWs('BGN');
      case 'FV': S.tvm = {N:0, I:0, PV:0, PMT:0, FV:0}; v = 0; buf = null; stale = true; tag = ''; return;   // CLR TVM
      case '%': return openWs('DPCT');
      case 'LN': return unary(Math.exp);
      case 'MUL': return unary(x => { const r = fact(x); return isNaN(r) ? null : r; });
      case 'SUB': return binop('nCr');
      case 'ADD': return binop('nPr');
      case '7': return openWs('BOND');
      case '8': return openWs('DEPR');
      case '1': return openWs('DATE');
      case '2': return openWs('ICONV');
      case '3': return openWs('PRFT');
      case 'CE': return clearWork();
      case '0': return openWs('MEM');
      case 'DOT': return openWs('FORMAT');
      case 'NEG': S = fresh(); ws = null; v = 0; reset(); stale = true; tag = ''; flash('RST'); return;   // RESET
      default: return;
    }
  }
  function plainKey(key){
    switch (key){
      case 'CE':
        if (buf !== null){ buf = null; lastClear = true; if (!ws) v = 0; return; }
        if (lastClear || ws){ lastClear = false; reset(); v = 0; return; }
        v = 0; lastClear = true; return;
      case 'BKSP': if (buf !== null){ buf = buf.slice(0, -1); if (buf === '' || buf === '-') buf = null; } return;
      case 'NEG': if (buf !== null) buf = buf[0] === '-' ? buf.slice(1) : '-' + buf; else { v = -v; entered = true; } return;
      case 'UP': case 'DOWN': {
        if (!ws) return;
        reset();
        ws.i = Math.max(0, Math.min(rowsOf(ws.n).length - 1, ws.i + (key === 'UP' ? -1 : 1)));
        return;
      }
      case 'ENTER': return ws ? wsEnter() : evaluate();
      case 'CPT': {
        if (!ws){ cptArmed = true; return; }
        const r = row();
        if (r.calc){ buf = null; r.calc(); }
        else if (ws.n === 'AMORT' && ws.i === 0){ const d = S.am.p2 - S.am.p1 + 1; S.am.p1 = S.am.p2 + 1; S.am.p2 += d; }
        return;
      }
      case 'CF': return openWs('CF');
      case 'NPV': return openWs('NPV');
      case 'IRR': return openWs('IRR');
      case 'N': case 'I/Y': case 'PV': case 'PMT': case 'FV': {
        ws = null;
        const k = TVM_KEYS[key];
        if (!stale && (buf !== null || entered)){
          if ((top().ops.length || frames.length > 1) && !evaluate()) return;
          S.tvm[k] = curVal();
        }
        v = S.tvm[k]; buf = null; entered = true; stale = true; tag = key; return;
      }
      case 'STO': pendMem = 'sto'; return;
      case 'RCL': pendMem = 'rcl'; return;
      case 'ADD': return binop('+');
      case 'SUB': return binop('-');
      case 'MUL': return binop('*');
      case 'DIV': return binop('/');
      case 'POW': return binop('^');
      case 'LP': frames.push(newFrame()); entered = false; buf = null; return;
      case 'RP': {
        if (frames.length < 2) return;
        const f = top();
        f.vals.push(commit());
        if (!reduce(f, null)) return;
        const res = f.vals[0];
        frames.pop(); v = res; entered = true; buf = null; return;     // el resultado es el operando que esperaba el nivel de afuera
      }
      case 'EQ': return evaluate();
      case 'SQRT': return unary(x => x < 0 ? null : Math.sqrt(x));
      case 'SQ': return unary(x => x * x);
      case 'RECIP': return unary(x => x === 0 ? null : 1 / x);
      case 'LN': return unary(x => x <= 0 ? null : Math.log(x));
      case '%': {
        takeShown();
        const x = commit(), f = top(), op = f.ops[f.ops.length - 1];
        v = (op === '+' || op === '-') && f.vals.length ? f.vals[f.vals.length - 1] * x / 100 : x / 100;
        entered = true; stale = false; return;
      }
      case 'INV': return flash('INV: no disponible en este panel');
      default: return;     // ONOFF lo atiende la pantalla
    }
  }
  function press(raw){
    note = '';
    const [key, forced] = normalize(raw);
    if (forced) second = true;
    if (err){ if (key === 'CE'){ err = null; v = 0; second = false; } return; }
    if (key === '2ND'){ second = !second; return; }
    const sec = second; second = false;
    if (pendMem){
      const m = pendMem; pendMem = null;
      if (DIGITS.has(key)){
        if (m === 'sto'){ takeShown(); S.mem[+key] = commit(); }
        else if (ws && !ws_txt()){ buf = String(Number(S.mem[+key].toPrecision(12))); }   // en un renglón, RCL escribe el número para ENTER
        else { v = S.mem[+key]; buf = null; }
        entered = true; stale = false; tag = ''; return;
      }
    }
    if (cptArmed){
      cptArmed = false;
      if (TVM_KEYS[key] && !sec){ ws = null; return tvmCompute(TVM_KEYS[key]); }
    }
    if (sec) return secondKey(key);
    if (DIGITS.has(key)) return digit(key);
    if (key === 'DOT') return digit('.');
    return plainKey(key);
  }

  /* ----- lo que se ve ----- */
  function view(){
    const ind = [];
    if (second) ind.push('2ND');
    if (cptArmed) ind.push('CPT');
    if (pendMem) ind.push(pendMem === 'sto' ? 'STO' : 'RCL');
    if (S.bgn) ind.push('BGN');
    if (!S.chain) ind.push('AOS');
    let top = tag ? tag + ' =' : '', main;
    if (ws){
      const r = row();
      top = r.l ? r.l + (r.txt ? '' : ' =') : '';
      main = r.txt ? r.txt() : buf !== null ? fmtBuf(buf) : fmtNum(r.get(), S.dec);
    } else main = buf !== null ? fmtBuf(buf) : fmtNum(v, S.dec);
    if (buf !== null && !ws) top = '';
    if (err) return {top:'', main:'Error ' + err, ind, note:''};
    return {top, main, ind, note};
  }

  return {
    press, view,
    text(){ const w = view(); return (w.top ? w.top + ' ' : '') + w.main; },
    value:() => curVal(),
    save:() => JSON.stringify(S),
    state:() => S,
    clearAll(){ S = fresh(); v = 0; ws = null; err = null; second = cptArmed = false; pendMem = null; reset(); stale = true; tag = ''; }
  };
}

const api = {create, LAYOUT, ALIAS, SECOND_OF, normalize, fmtNum};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
