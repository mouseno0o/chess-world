/* Chess World — startup: load profile, check server, wire global UI, register service worker. */
(function () {
  'use strict';
  const { store } = CW;
  store.load();

  function updateConn() {
    const on = CW.api.online;
    for (const el of CW.$$('.conn')) {
      el.classList.toggle('on', on === true);
      el.classList.toggle('off', on === false);
      const t = el.querySelector('.conn-text');
      const s = CW.api.stats;
      t.textContent = on === true ? (s ? `${s.online} online` : 'Online') : on === false ? 'Offline mode' : 'Checking…';
      el.title = on === false ? 'Server unreachable — bots, pass & play, puzzles and classes still work' : 'Connected to the Chess World server';
    }
  }
  function updateAuthBtn() {
    const b = CW.$('#auth-btn');
    if (!b) return;
    b.textContent = store.session ? '👤 ' + store.session.username : 'Sign in';
    b.onclick = () => store.session ? CW.go('#/profile') : CW.authModal('login');
  }

  document.addEventListener('cw:online', () => { updateConn(); if (CW.api.online) CW.sync.pull(); });
  document.addEventListener('cw:stats', updateConn);
  document.addEventListener('cw:auth', updateAuthBtn);
  // Dialogs belong to the page they were opened on; drop them when the user navigates away.
  window.addEventListener('hashchange', e => { CW.prevPage = new URL(e.oldURL).hash; CW.$$('.modal-bg').forEach(m => m.remove()); CW.render(); });
  window.addEventListener('online', () => CW.api.check());
  window.addEventListener('offline', () => CW.api.setOnline(false));

  // When the server tells us a new game started (matchmaking, challenge accepted, rematch), go there.
  CW.online.on((type, g) => {
    if (type === 'game' && g && g.status === 'active' && g.you && !location.hash.includes('/online/' + g.id)) {
      CW.sound.play('start');
      CW.go('#/online/' + g.id);
    }
  });

  updateConn();
  updateAuthBtn();
  CW.render();

  CW.api.check().then(on => {
    if (!on) return;
    // reconnect to a running online game after a reload
    // Connect the live channel so challenges, rematches and the online count work everywhere.
    CW.online.ensure().then(() => setTimeout(() => CW.api.check(), 800)).catch(() => {});
  });
  setInterval(() => { if (document.visibilityState === 'visible') CW.api.check(); }, 60000);

  // Friend challenges: pop up new ones anywhere except the friends page (lists them itself) and live games.
  const seenInvites = new Set();
  async function checkInvites() {
    if (!store.session || CW.api.online !== true || document.visibilityState !== 'visible' || location.hash.startsWith('#/friends') || location.hash.startsWith('#/online/')) return;
    let d;
    try { d = await CW.api.req('/api/friends'); } catch (e) { return; }
    const fresh = d.invites.filter(i => !seenInvites.has(i.code));
    fresh.forEach(i => seenInvites.add(i.code));
    const i = fresh[fresh.length - 1];
    if (!i) return;
    CW.sound.play('start');
    CW.modal({
      title: '⚔️ Challenge from ' + i.from,
      body: CW.h('p', null, `${i.from} wants to play ${i.tc} (${i.rated ? 'rated' : 'casual'}).`),
      actions: [{ label: 'Later' }, { label: 'Play', cls: 'btn-primary', onClick: () => { CW.api.req('/api/friends/dismiss', { body: { code: i.code } }).catch(() => {}); CW.go('#/join/' + i.code + '?accept=1'); } }],
    });
  }
  setInterval(checkInvites, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') CW.sync.schedule(0); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
