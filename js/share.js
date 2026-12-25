/* Receipt and statement pictures, the share menu, and password protection for backup files. */
(function (root) {
  'use strict';
  const t = (k, v) => root.I18N.t(k, v);

  /* blocks: [{text, right, size, bold, color, center, gap, rule}] drawn top to bottom */
  async function picture(blocks) {
    const W = 720, PAD = 44, sample = blocks.map(b => (b.text || '') + (b.right || '')).join('') + '₹';
    const font = b => `${b.bold ? 700 : 400} ${b.size || 28}px ${b.title ? 'Rozha, ' : ''}Anek, AnekHi, sans-serif`;
    await Promise.all(['400 28px Anek', '700 28px Anek', '400 28px AnekHi', '700 28px AnekHi', '400 40px Rozha'].map(f => document.fonts.load(f, sample)));
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = W;
    const wrap = (text, width) => {
      const lines = [''];
      for (const word of String(text).split(' ')) {
        const next = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + word : word;
        if (ctx.measureText(next).width > width && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = next;
      }
      return lines;
    };
    const rows = blocks.map(b => {
      if (b.rule) return { ...b, height: 30 };
      ctx.font = font(b);
      const lines = wrap(b.text || '', W - 2 * PAD - (b.right ? ctx.measureText(b.right).width + 20 : 0));
      return { ...b, lines, height: lines.length * (b.size || 28) * 1.45 + (b.gap || 0) };
    });
    canvas.height = Math.min(8000, rows.reduce((s, r) => s + r.height, 2 * PAD));
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, canvas.height);
    ctx.fillStyle = '#8f1d24'; ctx.fillRect(0, 0, W, 14);
    let y = PAD;
    for (const r of rows) {
      if (r.rule) { ctx.fillStyle = '#c8d5ea'; ctx.fillRect(PAD, y + 14, W - 2 * PAD, 2); y += r.height; continue; }
      y += r.gap || 0;
      ctx.font = font(r); ctx.fillStyle = r.color || '#16233d'; ctx.textBaseline = 'middle';
      const step = (r.size || 28) * 1.45;
      if (r.right) { ctx.textAlign = 'right'; ctx.fillText(r.right, W - PAD, y + step / 2); }
      ctx.textAlign = r.center ? 'center' : 'left';
      for (const line of r.lines) { ctx.fillText(line, r.center ? W / 2 : PAD, y + step / 2); y += step; }
    }
    return new Promise(ok => canvas.toBlob(ok, 'image/png'));
  }

  /* The share menu only opens straight from a tap, so the file is built first and shared from this dialog. */
  function offer(dialog, { title, file, preview, onSaved }) {
    const url = URL.createObjectURL(file);
    const canShare = !!navigator.canShare && navigator.canShare({ files: [file] });
    dialog.innerHTML = `<div class="viewer"><h2></h2>${preview ? `<img src="${url}" alt="">` : ''}<p class="error" role="alert"></p><div class="actions">${canShare ? `<button class="btn primary" data-share>${t('Share')}</button>` : ''}<a class="btn ${canShare ? '' : 'primary'}" data-save href="${url}">${t('Download')}</a><button class="btn" data-close>${t('Close')}</button></div></div>`;
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('[data-save]').download = file.name;
    dialog.querySelector('[data-save]').addEventListener('click', () => onSaved?.());
    dialog.querySelector('[data-share]')?.addEventListener('click', async () => {
      try { await navigator.share({ files: [file], title }); onSaved?.(); }
      catch (e) { if (e.name !== 'AbortError') dialog.querySelector('.error').textContent = t('Could not share. Download the file instead.'); }
    });
    dialog.addEventListener('close', () => setTimeout(() => URL.revokeObjectURL(url), 60000), { once: true });
    if (!dialog.open) dialog.showModal();
  }

  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  async function keyFrom(password, salt) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encrypt(text, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt), new TextEncoder().encode(text));
    return JSON.stringify({ app: 'samreshmicro', encrypted: 1, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) });
  }
  async function decrypt(box, password) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await keyFrom(password, unb64(box.salt)), unb64(box.data));
    return new TextDecoder().decode(plain);
  }

  root.Share = { picture, offer, encrypt, decrypt, b64, unb64 };
})(this);
