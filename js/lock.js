/* PIN screen. It stops casual access; it does not encrypt what is stored. */
(function (root) {
  'use strict';
  const t = (k, v) => root.I18N.t(k, v);
  const screen = () => document.getElementById('lock');
  let record = null, locked = false, tries = 0, waitUntil = 0, hiddenAt = 0, erase;

  async function hash(pin, salt) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: Share.unb64(salt), iterations: 200000, hash: 'SHA-256' }, material, 256);
    return Share.b64(new Uint8Array(bits));
  }
  async function make(pin) {
    const salt = Share.b64(crypto.getRandomValues(new Uint8Array(16)));
    return { id: 'lock', salt, hash: await hash(pin, salt) };
  }
  const check = async pin => !!record && await hash(pin, record.salt) === record.hash;

  function draw(forgot) {
    const el = screen();
    el.innerHTML = forgot
      ? `<form><h2>${t('Forgot PIN?')}</h2><p>${t('A forgotten PIN cannot be recovered. You can erase everything on this phone and then restore your last backup.')}</p><label>${t('Type ERASE to confirm')}<input name="word" autocomplete="off" autocapitalize="characters"></label><div class="actions"><button class="btn danger">${t('Erase everything')}</button><button type="button" class="btn" data-back>${t('Back')}</button></div></form>`
      : `<form><h1>Samreshmicro</h1><label>${t('Enter your PIN')}<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6"></label><p class="error" role="alert"></p><button class="btn primary">${t('Unlock')}</button><button type="button" class="link" data-forgot>${t('Forgot PIN?')}</button></form>`;
    const form = el.querySelector('form');
    el.querySelector('[data-forgot]')?.addEventListener('click', () => draw(true));
    el.querySelector('[data-back]')?.addEventListener('click', () => draw(false));
    form.onsubmit = async e => {
      e.preventDefault();
      if (forgot) {
        if (form.word.value.trim().toUpperCase() === 'ERASE') { await erase(); record = null; unlock(); }
        return;
      }
      const wait = Math.ceil((waitUntil - Date.now()) / 1000);
      const error = form.querySelector('.error');
      if (wait > 0) { error.textContent = t('Too many tries. Wait {n} seconds.', { n: wait }); return; }
      if (await check(form.pin.value)) { tries = 0; unlock(); return; }
      form.pin.value = '';
      if (++tries >= 5) waitUntil = Date.now() + 30000;
      error.textContent = t('Wrong PIN.');
    };
  }
  function lock() {
    if (!record) return;
    locked = true;
    document.body.classList.add('locked');
    draw(false);
    if (!screen().open) screen().showModal();
  }
  function unlock() {
    locked = false;
    document.body.classList.remove('locked');
    screen().close();
    screen().innerHTML = '';
  }

  /* Call once at start-up. The lock dialog must not be dismissable with Back or Escape. */
  function start(saved, onErase) {
    record = saved || null;
    erase = onErase;
    screen().addEventListener('cancel', e => e.preventDefault());
    screen().addEventListener('close', () => { if (locked) { screen().showModal(); } });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60000 && !locked) lock();
    });
    lock();
  }

  root.Lock = { start, lock, make, check, set: r => { record = r; }, get on() { return !!record; } };
})(this);
