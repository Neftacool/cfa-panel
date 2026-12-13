/* Visor de slides: baja el PDF privado al abrirlo, una página a la vez, y recuerda dónde ibas en este dispositivo. */
'use strict';
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/';
const PLACE_KEY = 'cfa_slides';
const slideFile = (a, part) => `${a}-${part.p.replace(/\D/g, '').padStart(2, '0')}.pdf`;
/* «LM4-LM5» cubre del 4 al 5 */
function partOf(a, lm){
  return AREA_BY_K[a].parts.find(p => { const n = p.lm.match(/\d+/g).map(Number); return lm >= n[0] && lm <= n[n.length - 1]; });
}
/* Páginas que tocan a un tramo de una tarea de slides, repartiendo el PDF entre sus bloques; null si dos LMs comparten PDF */
function pageRange(k, at, min){
  const m = k.match(/^(q|e|c|f|eq|fi|d|a|p|et)-lm(\d+)-s\d*$/);
  if (!m) return null;
  const part = partOf(m[1], Number(m[2]));
  if (!part || part.lm.match(/\d+/g).length > 1) return null;
  const re = new RegExp(`^${m[1]}-lm${m[2]}-s\\d*$`), blocks = ALL.filter(t => re.test(t.k));
  const total = blocks.reduce((s, t) => s + t.min, 0), before = blocks.slice(0, blocks.findIndex(t => t.k === k)).reduce((s, t) => s + t.min, 0) + at;
  const from = Math.min(part.pg, Math.floor(before * part.pg / total) + 1);
  return [from, Math.max(from, Math.min(part.pg, Math.ceil((before + min) * part.pg / total)))];
}
const places = () => { try { return JSON.parse(localStorage.getItem(PLACE_KEY)) || {}; } catch (e) { return {}; } };

/* Con internet usa siempre la versión vigente; sin internet, la última que se abrió aquí */
async function slidePdf(file){
  const path = 'contenido/slides/' + file, box = await caches.open(CONTENT_CACHE), hit = await box.match(cacheUrl(path));
  let sha = null;
  try { sha = (await ghList('contenido/slides'))[file]; } catch (e) { if (!hit) throw e; }
  if (hit && (!sha || hit.headers.get('x-sha') === sha)) return hit.blob();
  const blob = new Blob([await gh(path, {raw:'bytes'})], {type:'application/pdf'});
  await box.put(cacheUrl(path), new Response(blob, {headers:{'x-sha':sha || '', 'Content-Type':'application/pdf'}}));
  return blob;
}

let deck = null;   // {file, doc, page, job}
async function openSlides(a, part, range){
  closeForm();
  const file = slideFile(a, part), mine = deck = {file, page:1}, box = $('viewer');
  box.innerHTML = `<div class="viewer-bar"><b>${esc(AREA_BY_K[a].short)} · ${esc(part.lm)}</b><span><button class="btn ${deckDone(a, part) ? 'done' : ''}" id="deckMark" data-mark="${a}" data-part="${AREA_BY_K[a].parts.indexOf(part)}">${markLabel(a, part)}</button> <button class="btn" data-act="fullDeck" aria-label="Pantalla completa">⛶</button> <button class="btn" data-act="closeForm">Cerrar ✕</button></span></div>
    ${probeLine(a, part)}<div class="deck" id="deck"><p class="muted">Abriendo…</p></div>
    <div class="deck-bar"><button class="btn" data-act="prevSlide" aria-label="Anterior">‹</button><label><input id="deckPage" type="number" min="1" inputmode="numeric" aria-label="Página"> <span id="deckTotal"></span></label><button class="btn primary" data-act="nextSlide" aria-label="Siguiente">›</button></div>`;
  box.hidden = false; document.body.classList.add('viewing'); drawFloat(); saveLast();
  try {
    const [pdfjs, blob] = await Promise.all([import(PDFJS + 'pdf.min.mjs'), slidePdf(file)]);
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument({data:await blob.arrayBuffer(), isEvalSupported:false}).promise;
    if (deck !== mine) return doc.destroy();
    deck.doc = doc; $('deckTotal').textContent = 'de ' + doc.numPages;
    const last = places()[file] || 1;   // si ya vas dentro del rango de la ronda, sigue donde ibas
    await showSlide(range && (last < range[0] || last > range[1]) ? range[0] : last);
  } catch (e) {
    if (deck === mine) $('deck').innerHTML = `<p class="muted">${e.status === 404 ? 'Este PDF no está en cfa-datos.' : 'No se pudo abrir. Revisa tu conexión: sin internet solo se ven las slides que ya abriste en este dispositivo.'}</p>`;
  }
}
async function showSlide(n){
  const d = deck;
  if (!d || !d.doc) return;
  d.page = Math.max(1, Math.min(d.doc.numPages, Math.round(n) || 1));
  $('deckPage').value = d.page;
  localStorage.setItem(PLACE_KEY, JSON.stringify(Object.assign(places(), {[d.file]:d.page})));
  if (d.job) d.job.cancel();
  const want = d.page, page = await d.doc.getPage(want), box = $('deck');
  if (deck !== d || d.page !== want) return;
  const unit = page.getViewport({scale:1}), scale = Math.min(box.clientWidth / unit.width, box.clientHeight / unit.height);
  const view = page.getViewport({scale}), dpr = Math.max(2, window.devicePixelRatio || 1);   // al menos 2x: nítida al acercar con los dedos
  const canvas = document.createElement('canvas'), sheet = document.createElement('div');
  canvas.width = Math.round(view.width * dpr); canvas.height = Math.round(view.height * dpr);
  sheet.className = 'sheet'; sheet.style.cssText = `width:${view.width}px;height:${view.height}px`; sheet.appendChild(canvas);
  const job = d.job = page.render({canvasContext:canvas.getContext('2d'), viewport:page.getViewport({scale:scale * dpr})});
  try { await job.promise; } catch (e) { if (e.name === 'RenderingCancelledException') return; throw e; }
  const links = await page.getAnnotations();
  if (deck !== d || d.page !== want) return;
  links.filter(l => l.subtype === 'Link' && (l.dest || l.url)).forEach(l => {
    const [x1, y1, x2, y2] = view.convertToViewportRectangle(l.rect), el = document.createElement('a');
    el.style.cssText = `left:${Math.min(x1, x2)}px;top:${Math.min(y1, y2)}px;width:${Math.abs(x2 - x1)}px;height:${Math.abs(y2 - y1)}px`;
    if (l.url){ el.href = l.url; el.target = '_blank'; el.rel = 'noopener'; }
    else { el.href = '#'; el.onclick = async e => { e.preventDefault(); const to = typeof l.dest === 'string' ? await d.doc.getDestination(l.dest) : l.dest; if (to) showSlide(await d.doc.getPageIndex(to[0]) + 1); }; }
    sheet.appendChild(el);
  });
  box.replaceChildren(sheet);
}
const turnSlide = by => { if (deck && deck.doc && deck.page + by >= 1 && deck.page + by <= deck.doc.numPages) return showSlide(deck.page + by); };
/* Solo la slide. El iPhone no deja ocultar el navegador: ahí se quitan las barras del panel.
   Se sale únicamente con la ✕, con Escape o deslizando desde la orilla hacia el centro. En el celular ese gesto es el «atrás»
   del sistema: al entrar se agrega un paso al historial para que «atrás» quite la pantalla completa y no cierre la slide. */
const isFull = () => document.body.classList.contains('full');
const EDGE = 24;        // ancho de la orilla, en px
let skipBack = false;   // el «atrás» que hace el propio panel al salir
function setFull(on){
  if (on === isFull()) return;
  const cl = document.body.classList, root = document.documentElement;
  cl.toggle('full', on); cl.remove('controls');
  if (on) history.pushState({full:true}, '');
  else if (history.state && history.state.full){ skipBack = true; history.back(); }
  try {
    if (on && root.requestFullscreen && !document.fullscreenElement) root.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch (e) {}
  if (deck && deck.doc) setTimeout(() => { if (deck) showSlide(deck.page); }, 60);
}
/* «Atrás» dentro de pantalla completa solo sale de ella; devuelve true si ya quedó atendido */
function backInFull(){
  if (skipBack){ skipBack = false; return true; }
  if (!isFull()) return false;
  setFull(false); return true;
}
/* En pantalla completa: los lados pasan de página y el centro muestra u oculta la barra de páginas */
function tapDeck(e){
  if (!isFull() || !e.target.closest('#deck') || e.target.closest('a')) return;
  if (window.visualViewport && visualViewport.scale > 1.05) return;
  const x = e.clientX / window.innerWidth;
  if (x < .3) turnSlide(-1); else if (x > .7) turnSlide(1); else document.body.classList.toggle('controls');
}
function closeSlides(){
  setFull(false);
  if (!deck) return;
  if (deck.doc) deck.doc.destroy();
  deck = null;
}
function startSlides(){
  document.addEventListener('click', tapDeck);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isFull()) return setFull(false);
    if (!deck || e.target.tagName === 'INPUT') return;
    const by = {ArrowRight:1, PageDown:1, ' ':1, ArrowLeft:-1, PageUp:-1}[e.key];
    if (by){ e.preventDefault(); turnSlide(by); } else if (e.key === 'Escape') ACTS.closeForm();
  });
  let x0 = null, y0 = 0;
  const zoomed = () => window.visualViewport && visualViewport.scale > 1.05;   // con zoom, el dedo mueve la slide
  document.addEventListener('touchstart', e => { x0 = deck && e.touches.length === 1 && !zoomed() && e.target.closest('#deck') ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, {passive:true});
  document.addEventListener('touchend', e => {
    if (x0 === null) return;
    const from = x0, dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (isFull() && ((from < EDGE && dx > 60) || (from > window.innerWidth - EDGE && dx < -60))) return setFull(false);
    if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) turnSlide(dx < 0 ? 1 : -1);
  }, {passive:true});
  document.addEventListener('touchcancel', () => { x0 = null; }, {passive:true});   // el sistema tomó el gesto
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (deck && deck.doc) showSlide(deck.page); }, 150); });
}
