/* Arranque: pide la clave, carga el contenido (copia local primero) y enciende la app. */
'use strict';
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=Panel+CFA&description=Lee+y+guarda+mi+avance&expires_in=365&contents=write';

function entryScreen(error){
  document.body.classList.add('locked');
  document.getElementById('app').innerHTML = `
    <form class="card entry" id="entry" autocomplete="off">
      <h2>Entrar</h2>
      <p class="muted">Pega tu clave de GitHub. Se guarda solo en este dispositivo.</p>
      <ol class="muted">
        <li><a href="${TOKEN_URL}" target="_blank" rel="noopener">Crear la clave</a></li>
        <li>En «Repository access» elige <b>Only select repositories</b> → <b>cfa-datos</b></li>
        <li>Genera, copia y pega aquí</li>
      </ol>
      <input id="token" type="password" placeholder="github_pat_…" aria-label="Clave de GitHub" required>
      <p class="error" role="alert">${error || ''}</p>
      <button class="btn primary" type="submit">Entrar</button>
    </form>`;
  document.getElementById('entry').onsubmit = e => {
    e.preventDefault();
    localStorage.setItem(TOKEN_KEY, document.getElementById('token').value.trim());
    boot();
  };
}
async function logout(){
  if (!confirm('¿Salir de este dispositivo? Se borran la clave y la copia local. Tu avance sigue en GitHub.')) return;
  if (Object.keys(store.dirty).length){ await push(); if (Object.keys(store.dirty).length && !confirm('Hay cambios sin subir y se perderían. ¿Salir de todos modos?')) return; }
  clearTimeout(store.timer);
  [TOKEN_KEY, SYNC_KEY, PLACE_KEY, LAST_KEY, 'cfa-calc', 'cfa-calc-btn', 'cfa-calc-size', 'cfa-calc-pos'].forEach(k => localStorage.removeItem(k));
  await caches.delete(CONTENT_CACHE);
  location.reload();
}
function script(src){
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.body.appendChild(s); });
}
async function boot(){
  if (!getToken()) return entryScreen();
  const app = document.getElementById('app');
  app.innerHTML = '<p class="muted center">Cargando tu panel…</p>';
  try {
    let have = await Promise.all(['plan', 'cards', 'mocks'].map(n => cached(`contenido/${n}.json`)));
    const fresh = have.every(Boolean);
    if (!fresh){
      await refreshContent();
      have = await Promise.all(['plan', 'cards', 'mocks'].map(n => cached(`contenido/${n}.json`)));
    }
    const [plan, cards, mocks] = have.map(x => JSON.parse(x.text));
    const rev = await cached('contenido/revision.json');
    Object.assign(window, {PLAN_DATA:plan, CARD_DATA:cards, MOCK_DATA:mocks, REV_DATA:rev ? JSON.parse(rev.text) : null});
    document.body.classList.remove('locked');
    for (const f of ['nucleo.js', 'vistas.js', 'slides.js', 'practicar.js', 'calc.js', 'calcui.js']) await script(f);
    start();
    if (fresh) refreshContent().then(changed => { if (changed) toast('Hay contenido nuevo. <button class="btn" onclick="location.reload()">Recargar</button>', 0); }, () => {});
  } catch (e) {
    if (e.status === 401 || e.status === 403 || e.status === 404){
      localStorage.removeItem(TOKEN_KEY);
      entryScreen('Esa clave no abre cfa-datos. Revisa que incluya ese repo con permiso «Contents: Read and write».');
    } else app.innerHTML = '<p class="card">No se pudo cargar. Revisa tu conexión y <button class="btn" onclick="location.reload()">reintenta</button></p>';
  }
}
function toast(html, ms = 5000){
  const el = document.getElementById('toast');
  el.innerHTML = html; el.hidden = false;
  clearTimeout(toast.t);
  if (ms) toast.t = setTimeout(() => { el.hidden = true; }, ms);
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
boot();
