/* Acceso al repo privado de datos: clave, API de GitHub, copia local del contenido y unión de cambios. */
'use strict';
const REPO = {owner:'Neftacool', name:'cfa-datos'};
const TOKEN_KEY = 'cfa_gh';
const getToken = () => localStorage.getItem(TOKEN_KEY) || '';

class GhError extends Error { constructor(status){ super('GitHub ' + status); this.status = status; } }

async function gh(path, {method = 'GET', body, raw = false} = {}){
  const res = await fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.name}/contents/${path}`, {
    method, cache:'no-store',
    headers:{Authorization:'Bearer ' + getToken(), Accept:raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28'},
    body:body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new GhError(res.status);
  return raw === 'bytes' ? res.arrayBuffer() : raw ? res.text() : res.json();
}
/* Carpeta → {nombre: sha}. Una carpeta que todavía no existe está vacía. */
async function ghList(dir){
  try { return Object.fromEntries((await gh(dir)).filter(f => f.type === 'file').map(f => [f.name, f.sha])); }
  catch (e) { if (e.status === 404) return {}; throw e; }
}
function toBase64(text){
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------- contenido (plan, tarjetas, mocks, formularios) con copia local ---------- */
const CONTENT_CACHE = 'cfa-contenido';
const cacheUrl = path => new URL('./_datos/' + path, location.href).href;
async function cached(path){
  const hit = await (await caches.open(CONTENT_CACHE)).match(cacheUrl(path));
  return hit ? {sha:hit.headers.get('x-sha'), text:await hit.text()} : null;
}
async function download(path, sha){
  const text = await gh(path, {raw:true});
  await (await caches.open(CONTENT_CACHE)).put(cacheUrl(path), new Response(text, {headers:{'x-sha':sha || ''}}));
  return text;
}
/* Baja lo que cambió. Devuelve true si algo cambió respecto a la copia local. */
async function refreshContent(){
  const [top, forms] = await Promise.all([ghList('contenido'), ghList('contenido/formularios')]);
  const all = Object.entries(top).map(([n, sha]) => ['contenido/' + n, sha]).concat(Object.entries(forms).map(([n, sha]) => ['contenido/formularios/' + n, sha]));
  if (!all.length) throw new GhError(404);
  let changed = false;
  for (const [path, sha] of all){
    const have = await cached(path);
    if (have && have.sha === sha) continue;
    await download(path, sha); changed = true;
  }
  return changed;
}

/* ---------- unión de tres vías: base (lo último sincronizado), mío y de GitHub ---------- */
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
function same(a, b){
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (isMap(a) && isMap(b)){
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every(k => same(a[k], b[k]));
  }
  return false;
}
/* Lo que solo cambió de un lado se respeta, incluidas las marcas quitadas. Si ambos cambiaron lo mismo, gana lo local. */
function merge3(base, mine, theirs){
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (isMap(mine) && isMap(theirs)){
    const b = isMap(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])){
      const v = merge3(b[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  const withId = x => Array.isArray(x) && x.every(i => isMap(i) && i.id);
  if (withId(mine) && withId(theirs)){
    const map = x => Object.fromEntries((withId(x) ? x : []).map(i => [i.id, i]));
    return Object.values(merge3(map(base), map(mine), map(theirs))).sort((p, q) => String(p.at).localeCompare(String(q.at)));
  }
  return mine;
}
