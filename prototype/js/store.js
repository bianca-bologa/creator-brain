/* Persistence. App data in localStorage, media blobs in IndexedDB.
   Original uploads are stored untouched under their own ids; exports are never written back over them. */
'use strict';

const Store = (() => {
  const KEY = 'creatorBrain.v1';
  const fresh = () => ({ projects: [], activeId: null, settings: { latency: true, simulateError: false, lang: I18n.DEFAULT }, ideaSeed: 0 });

  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { state = fresh(); }
  state.settings = Object.assign(fresh().settings, state.settings || {});
  I18n.init(state.settings.lang); // Romanian unless the person picked another language; stored with the other settings.

  function saveNow() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { U.toast(L('store.full'), 'error'); }
  }
  const save = U.debounce(saveNow, 250);
  window.addEventListener('beforeunload', saveNow);

  const project = () => state.projects.find((p) => p.id === state.activeId) || null;
  const content = (id) => { const p = project(); return p ? p.contents.find((c) => c.id === id) : null; };

  function newProject() {
    return {
      id: U.uid('prj'), created: new Date().toISOString(), onboarded: false,
      info: { name: '', creator: '', platform: 'Instagram', url: '', followers: '', country: '', language: I18n.name, status: 'new', handle: '' },
      profile: {}, audience: {}, objectives: {}, extra: '', followups: [],
      strategy: { draft: null, versions: [], approvedVersion: null },
      designSystems: [], defaultDs: null,
      contents: [], calendar: [], metrics: [],
    };
  }

  /* Deleting all data keeps the chosen language and theme: they are preferences of this browser, not project data. */
  function reset() { const { lang, theme } = state.settings; state = fresh(); Object.assign(state.settings, { lang, theme }); saveNow(); return Media.clear(); }

  return {
    get state() { return state; },
    set state(s) { state = s; saveNow(); },
    save, saveNow, project, content, newProject, reset,
  };
})();

const Media = (() => {
  let dbp;
  function db() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const r = indexedDB.open('creatorBrainMedia', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('media');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('media', mode);
      const req = fn(t.objectStore('media'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  }
  const put = (id, blob) => tx('readwrite', (s) => s.put(blob, id));
  const get = (id) => tx('readonly', (s) => s.get(id));
  const del = (id) => { imgCache.delete(id); return tx('readwrite', (s) => s.delete(id)); };
  const clear = () => { imgCache.clear(); return tx('readwrite', (s) => s.clear()); };

  const imgCache = new Map();
  function image(id) {
    if (!id) return Promise.resolve(null);
    if (!imgCache.has(id)) {
      imgCache.set(id, get(id).then((blob) => new Promise((res) => {
        if (!blob) return res(null);
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => res(null);
        img.src = URL.createObjectURL(blob);
      })));
    }
    return imgCache.get(id);
  }
  return { put, get, del, clear, image };
})();
