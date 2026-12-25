(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const page = $('#page'), dialog = $('#dialog');
  const t = (key, values) => I18N.t(key, values);
  const data = { customers: [], loans: [], payments: [], files: [], meta: [] };

  /* ---------- formatting ---------- */
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [whole, exact] = [0, 2].map(d => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: d, maximumFractionDigits: d }));
  const money = paise => (paise % 100 ? exact : whole).format(paise / 100);
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString(I18N.locale, { day: 'numeric', month: 'short', year: 'numeric' }) : t('Not recorded');
  const monthLabel = d => new Date(d + 'T00:00:00').toLocaleDateString(I18N.locale, { month: 'short', year: '2-digit' });
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const METHODS = { simple: 'Interest on balance', total: 'Fixed total to collect', flat: 'Flat rate instalments', reducing: 'Reducing balance EMI' };
  const FREQS = { month: 'Every month', week: 'Every week', day: 'Every day' };
  const COUNT = { month: '{n} monthly instalments', week: '{n} weekly instalments', day: '{n} daily instalments' };
  const opts = map => Object.entries(map).map(([v, label]) => [v, t(label)]);
  const MODES = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', waiver: 'Waived (no money received)' };
  const ID_TYPES = ['Aadhaar card', 'PAN card', 'Voter ID', 'Driving licence', 'Passport', 'Ration card', 'Other'];
  const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

  /* ---------- data ---------- */
  async function load() {
    for (const s of Store.STORES) data[s] = await Store.all(s);
    data.customers.sort((a, b) => a.name.localeCompare(b.name));
  }
  async function save(ops, message) {
    try { await Store.write(ops); }
    catch (e) { toast(t('Could not save. The browser storage may be full or blocked.')); throw e; }
    await load();
    render();
    if (message) toast(message);
  }
  const customer = id => data.customers.find(c => c.id === id);
  const loansOf = cid => data.loans.filter(l => l.customerId === cid).sort((a, b) => a.date.localeCompare(b.date));
  const paymentsOf = lid => data.payments.filter(p => p.loanId === lid);
  const summary = (loan, asOf = today()) => Engine.summarize(loan, paymentsOf(loan.id), asOf);

  function totals(loans) {
    const sum = { lent: 0, received: 0, principalOutstanding: 0, outstanding: 0, interestPaid: 0, principalPaid: 0, interestOutstanding: 0, overdue: 0, waived: 0, active: 0, dues: 0, met: 0, daysLate: 0 };
    for (const loan of loans) {
      const s = summary(loan);
      sum.lent += loan.principal;
      for (const k of ['received', 'principalOutstanding', 'outstanding', 'interestPaid', 'principalPaid', 'interestOutstanding', 'overdue', 'waived']) sum[k] += s[k];
      if (!s.closed) sum.active++;
      sum.dues += s.dues.length; sum.met += s.dues.filter(d => d.met).length;
      sum.daysLate = Math.max(sum.daysLate, s.daysLate);
    }
    return sum;
  }

  /* ---------- pieces ---------- */
  function toast(text) {
    const el = $('#toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
  }
  const figures = list => `<dl class="figures">${list.map(([label, value, tone]) => `<div><dt>${label}</dt><dd class="${tone || ''}">${value}</dd></div>`).join('')}</dl>`;
  function status(s) {
    if (s.closed) return `<span class="status closed">${t('Closed')}</span>`;
    if (s.overdue > 0) return `<span class="status late">${t('Overdue {n} days', { n: s.daysLate })}</span>`;
    return `<span class="status ok">${t('On time')}</span>`;
  }
  const empty = (title, text, button = '') => `<div class="empty"><h2>${title}</h2><p>${text}</p>${button}</div>`;

  function railList() {
    const q = $('#rail-search').value.trim().toLowerCase();
    const current = location.hash.split('/')[2];
    $('#rail-list').innerHTML = data.customers.filter(c => matches(c, q)).map(c => {
      const sum = totals(loansOf(c.id));
      return `<li><a href="#/c/${esc(c.id)}" ${c.id === current ? 'aria-current="page"' : ''}><span>${esc(c.name)}</span><span class="amt">${money(sum.outstanding)}</span>${sum.overdue ? `<i class="flag" title="${t('Overdue')}"></i>` : ''}</a></li>`;
    }).join('');
  }
  const matches = (c, q) => !q || (c.name + ' ' + c.phone + ' ' + (c.altPhone || '')).toLowerCase().includes(q);

  /* ---------- pages ---------- */
  const openRows = () => data.loans.map(l => ({ l, s: summary(l), c: customer(l.customerId) })).filter(r => r.c && !r.s.closed);
  const link = r => `<a href="#/c/${esc(r.c.id)}/loans">${esc(r.c.name)}</a>`;

  function backupNote() {
    if (data.customers.every(c => c.sample)) return '';
    const last = data.meta.find(m => m.id === 'backup');
    if (last && Engine.daysBetween(last.date, today()) <= 7) return '';
    return last ? `<p class="note">${t('It has been more than a week since your last backup.')} <a href="#/data">${t('Back up now')}</a></p>` : `<p class="note">${t('No backup taken yet.')} <a href="#/data">${t('Back up now')}</a></p>`;
  }

  function overview() {
    if (!data.customers.length) {
      return `<header class="head"><h1>${t('Your ledger is empty')}</h1></header>
        <p class="lede">${t('Add your first borrower, then record the loan you gave them. Repayments, interest and dues are worked out for you.')}</p>
        <p class="actions"><button class="btn primary" data-act="add-customer">${t('Add customer')}</button><button class="btn" data-act="sample">${t('Try with sample data')}</button></p>`;
    }
    const sum = totals(data.loans);
    const rows = openRows();
    const late = rows.filter(r => r.s.overdue > 0).sort((a, b) => b.s.daysLate - a.s.daysLate);
    const limit = Engine.addMonths(today(), 1);
    const soon = rows.filter(r => r.s.nextDue && r.s.nextDue.date <= limit).sort((a, b) => a.s.nextDue.date.localeCompare(b.s.nextDue.date));
    const table = (list, cols, row) => `<div class="scroll"><table class="stack"><thead><tr><th>${t('Customer')}</th><th>${t(cols[0])}</th><th class="num">${t(cols[1])}</th><th><span class="sr">${t('Actions')}</span></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`;
    const pay = r => `<button class="btn small" data-act="pay" data-id="${esc(r.l.id)}">${t('Record repayment')}</button>`;
    return `${sampleNote()}${backupNote()}<header class="head"><h1>${t('Overview')}</h1><p>${t('As of {date}', { date: fmtDate(today()) })}</p></header>
      ${figures([[t('Still to come in'), money(sum.outstanding), 'big'], [t('Overdue now'), money(sum.overdue), sum.overdue ? 'late' : ''], [t('Total lent'), money(sum.lent)], [t('Total received'), money(sum.received), 'good'], [t('Interest earned'), money(sum.interestPaid)], [t('Active loans'), sum.active]])}
      <section><h2>${t('Overdue')}</h2>${late.length ? table(late, ['Late by', 'Overdue'], r => `<tr><td>${link(r)}</td><td data-label="${t('Late by')}">${t('{n} days', { n: r.s.daysLate })}</td><td class="num late" data-label="${t('Overdue')}">${money(r.s.overdue)}</td><td class="num">${pay(r)}</td></tr>`) : `<p class="quiet">${t('Nobody is overdue.')}</p>`}</section>
      <section><h2>${t('Due in the next month')}</h2>${soon.length ? table(soon, ['Date', 'Amount'], r => `<tr><td>${link(r)}</td><td data-label="${t('Due')}">${fmtDate(r.s.nextDue.date)}</td><td class="num" data-label="${t('Amount')}">${money(r.s.nextDue.amount)}</td><td class="num">${pay(r)}</td></tr>`) : `<p class="quiet">${t('Nothing falls due this month.')}</p>`}</section>`;
  }

  function collectPage() {
    const due = openRows().filter(r => r.s.dueNow > 0).sort((a, b) => a.c.name.localeCompare(b.c.name));
    const got = data.payments.filter(p => p.date === today() && p.mode !== 'waiver').sort((a, b) => b.createdAt - a.createdAt);
    const sumOf = list => list.reduce((x, y) => x + y, 0);
    return `${sampleNote()}<header class="head"><h1>${t('Collections')}</h1><p>${fmtDate(today())}</p></header>
      ${figures([[t('To collect today'), money(sumOf(due.map(r => r.s.dueNow))), 'big'], [t('Collected today'), money(sumOf(got.map(p => p.amount))), 'good'], [t('Customers to visit'), new Set(due.map(r => r.c.id)).size]])}
      <section><h2>${t('Due today')}</h2>${due.length ? `<ul class="rounds">${due.map(r => `<li><div>${link(r)}<small>${r.s.overdue ? `<span class="late">${t('Includes {x} overdue', { x: money(r.s.overdue) })}</span>` : esc(r.c.phone)}</small></div><a class="btn" href="tel:${esc(r.c.phone)}">${t('Call')}</a><button class="btn primary" data-act="collect" data-id="${esc(r.l.id)}">${t('Collect {x}', { x: money(r.s.dueNow) })}</button></li>`).join('')}</ul>` : `<p class="quiet">${t('Nothing left to collect today.')}</p>`}</section>
      <section><h2>${t('Received today')}</h2>${got.length ? `<ul class="rounds">${got.map(p => { const loan = data.loans.find(l => l.id === p.loanId), c = loan && customer(loan.customerId); return c ? `<li><div><a href="#/c/${esc(c.id)}/loans">${esc(c.name)}</a><small>${t(MODES[p.mode])}</small></div><b class="good">${money(p.amount)}</b><button class="btn" data-act="receipt" data-id="${esc(p.id)}">${t('Receipt')}</button></li>` : ''; }).join('')}</ul>` : `<p class="quiet">${t('Nothing collected yet today.')}</p>`}</section>`;
  }

  function sampleNote() {
    return data.customers.some(c => c.sample) ? `<p class="note">${t('You are looking at made-up sample records.')} <button class="link" data-act="clear-sample">${t('Remove sample data')}</button></p>` : '';
  }

  function customersPage() {
    return `<header class="head"><h1>${t('Customers')}</h1><button class="btn primary" data-act="add-customer">${t('Add customer')}</button></header>
      <input type="search" id="search" placeholder="${t('Find by name or phone')}" aria-label="${t('Find a customer')}">
      <div id="customer-table">${customerTable('')}</div>`;
  }
  function customerTable(q) {
    const list = data.customers.filter(c => matches(c, q));
    if (!list.length) return `<p class="quiet">${t(data.customers.length ? 'No customer matches that search.' : 'No customers yet.')}</p>`;
    return `<div class="scroll"><table class="stack"><thead><tr><th>${t('Name')}</th><th>${t('Contact')}</th><th class="num">${t('Lent')}</th><th class="num">${t('Outstanding')}</th><th>${t('Status')}</th></tr></thead><tbody>${list.map(c => {
      const loans = loansOf(c.id), sum = totals(loans);
      const [tone, label] = !loans.length ? ['closed', 'No loans'] : !sum.active ? ['closed', 'Closed'] : sum.overdue ? ['late', 'Overdue'] : ['ok', 'On time'];
      return `<tr><td><a href="#/c/${esc(c.id)}">${esc(c.name)}</a></td><td data-label="${t('Contact')}">${esc(c.phone)}</td><td class="num" data-label="${t('Lent')}">${money(sum.lent)}</td><td class="num" data-label="${t('Outstanding')}">${money(sum.outstanding)}</td><td><span class="status ${tone}">${t(label)}</span></td></tr>`;
    }).join('')}</tbody></table></div>`;
  }

  const waNumber = phone => { const d = phone.replace(/\D/g, ''); return d.length === 10 ? '91' + d : d; };
  function customerPage(c, tab) {
    const tabs = [['loans', 'Loans and repayments'], ['analytics', 'Analytics'], ['profile', 'Details and ID proof']];
    const sum = totals(loansOf(c.id));
    const message = t('Namaste {name}, a reminder that {amount} is overdue on your loan. Please arrange payment.', { name: c.name, amount: money(sum.overdue) });
    return `<header class="head customer"><div><h1>${esc(c.name)}</h1><p>${esc(c.phone)}${c.address ? ', ' + esc(c.address) : ''}</p></div>
        <div class="actions"><a class="btn" href="tel:${esc(c.phone)}">${t('Call')}</a>${sum.overdue ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(waNumber(c.phone))}?text=${encodeURIComponent(message)}">${t('WhatsApp reminder')}</a>` : ''}${loansOf(c.id).length ? `<button class="btn" data-act="statement" data-id="${esc(c.id)}">${t('Share statement')}</button>` : ''}<button class="btn primary" data-act="add-loan" data-id="${esc(c.id)}">${t('Give a loan')}</button></div></header>
      <nav class="tabs" aria-label="${t('Customer sections')}">${tabs.map(([k, label]) => `<a href="#/c/${esc(c.id)}/${k}" ${k === tab ? 'aria-current="page"' : ''}>${t(label)}</a>`).join('')}</nav>
      ${tab === 'analytics' ? analyticsTab(c) : tab === 'profile' ? profileTab(c) : loansTab(c)}`;
  }

  function terms(loan) {
    const freq = loan.freq || 'month';
    const parts = [loan.method === 'total' ? t('collect {x} in all', { x: money(loan.total) }) : t(loan.ratePeriod === 'year' ? '{rate}% a year' : '{rate}% a month', { rate: loan.rate }), t(METHODS[loan.method])];
    if (loan.method === 'simple') parts.push(loan.term ? t('{n} months', { n: loan.term }) : t('no fixed end'));
    else parts.push(t(COUNT[freq], { n: loan.term }));
    if (freq === 'day' && loan.skipSunday) parts.push(t('Sundays skipped'));
    if (loan.security) parts.push(t('Security: {x}', { x: esc(loan.security) }));
    return parts.join(', ');
  }

  function loansTab(c) {
    const loans = loansOf(c.id);
    if (!loans.length) return empty(t('No loans yet'), t('Record the first amount you give this customer.'), `<button class="btn primary" data-act="add-loan" data-id="${esc(c.id)}">${t('Give a loan')}</button>`);
    return loans.slice().reverse().map(loan => {
      const s = summary(loan), id = esc(loan.id);
      const pays = paymentsOf(loan.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
      const split = new Map(s.splits.map(x => [x.id, x]));
      return `<article class="loan">
        <header><div><h2>${money(loan.principal)} <span>${t('given {date}', { date: fmtDate(loan.date) })}</span></h2>
          <p>${terms(loan)}</p></div>${status(s)}</header>
        ${figures([[t('To close'), money(s.outstanding), 'big'], [t('Principal left'), money(s.principalOutstanding)], [t(loan.method === 'simple' ? 'Interest due' : 'Interest left'), money(s.interestOutstanding)], [t('Overdue'), money(s.overdue), s.overdue ? 'late' : ''], [t('Next due'), s.nextDue ? `${money(s.nextDue.amount)} <small>${t('on {date}', { date: fmtDate(s.nextDue.date) })}</small>` : t('None')]])}
        <div class="khata">
          <div class="side given"><h3>${t('Given')}</h3><ul><li><span>${fmtDate(loan.date)}<small>${esc(loan.note) || t('Loan amount')}</small></span><b>${money(loan.principal)}</b></li></ul>
            <p class="total"><span>${t('Total given')}</span><b>${money(loan.principal)}</b></p></div>
          <div class="side got"><h3>${t('Received')}</h3><ul>${pays.length ? pays.map(p => {
            const x = split.get(p.id);
            return `<li><span>${fmtDate(p.date)}<small>${t(MODES[p.mode])}${x ? `: ${t('{p} principal, {i} interest', { p: money(x.principal), i: money(x.interest) })}` : ''}${p.note ? '. ' + esc(p.note) : ''}</small>${p.mode === 'waiver' ? '' : `<button class="link small" data-act="receipt" data-id="${esc(p.id)}">${t('Receipt')}</button>`}</span><b>${money(p.amount)}</b><button class="x" data-act="del-payment" data-id="${esc(p.id)}" aria-label="${t('Delete the {amount} entry of {date}', { amount: money(p.amount), date: fmtDate(p.date) })}">×</button></li>`;
          }).join('') : `<li class="quiet">${t('Nothing received yet.')}</li>`}</ul>
            <p class="total"><span>${t('Total received')}</span><b>${money(s.received)}</b></p></div>
        </div>
        ${s.excess ? `<p class="note">${t('{x} was received beyond what was owed.', { x: money(s.excess) })}</p>` : ''}
        ${s.schedule.length ? `<details><summary>${t('Instalment schedule')}</summary><div class="scroll"><table><thead><tr><th>${t('No.')}</th><th>${t('Due date')}</th><th class="num">${t('Principal')}</th><th class="num">${t('Interest')}</th><th class="num">${t('Left to pay')}</th></tr></thead><tbody>${s.schedule.map(r => `<tr><td>${r.n}</td><td>${fmtDate(r.date)}</td><td class="num">${money(r.principal)}</td><td class="num">${money(r.interest)}</td><td class="num">${money(r.principalLeft + r.interestLeft)}</td></tr>`).join('')}</tbody></table></div><p class="quiet">${t('Early payments settle later instalments. They do not reduce the interest agreed in this schedule; record a waiver if you give a discount.')}</p></details>` : ''}
        <p class="actions">${s.closed ? '' : `<button class="btn primary" data-act="pay" data-id="${id}">${t('Record repayment')}</button>`}<button class="btn" data-act="edit-loan" data-id="${id}">${t('Edit loan')}</button><button class="btn danger" data-act="del-loan" data-id="${id}">${t('Delete loan')}</button></p>
      </article>`;
    }).join('');
  }

  function monthEnds(first) {
    const out = [], now = today();
    let [y, m] = first.split('-').map(Number);
    for (;;) {
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      if (end >= now) { out.push(now); break; }
      out.push(end);
      if (++m > 12) { m = 1; y++; }
    }
    return out.slice(-12);
  }

  function analyticsTab(c) {
    const loans = loansOf(c.id);
    if (!loans.length) return empty(t('Nothing to analyse yet'), t('Charts appear once this customer has a loan.'));
    const sum = totals(loans);
    const ends = monthEnds(loans[0].date);
    const months = ends.map(end => {
      const key = end.slice(0, 7);
      let balance = 0, a = 0, b = 0;
      for (const loan of loans.filter(l => l.date <= end)) {
        const s = summary(loan, end);
        balance += s.principalOutstanding;
        for (const x of s.splits) if (!x.waiver && x.date.startsWith(key)) { a += x.principal; b += x.interest; }
      }
      return { label: monthLabel(end), balance, a, b };
    });
    const onTime = sum.dues ? Math.round(100 * sum.met / sum.dues) : null;
    const share = sum.lent ? Math.round(100 * sum.principalPaid / sum.lent) : 0;
    return `${figures([[t('Total lent'), money(sum.lent)], [t('Total received'), money(sum.received), 'good'], [t('Interest earned'), money(sum.interestPaid)], [t('Outstanding'), money(sum.outstanding)], [t('Paid on time'), onTime === null ? t('No dues yet') : `${onTime}% <small>${t('{a} of {b}', { a: sum.met, b: sum.dues })}</small>`], [t('Longest delay now'), t('{n} days', { n: sum.daysLate }), sum.daysLate ? 'late' : '']])}
      <section><h2>${t('Principal recovered')}</h2><div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}" aria-label="${t('Principal recovered')}"><span style="width:${share}%"></span></div><p>${t('{a} of {b} ({n}%)', { a: money(sum.principalPaid), b: money(sum.lent), n: share })}${sum.waived ? `. ${t('{x} waived.', { x: money(sum.waived) })}` : ''}</p></section>
      <section><h2>${t('Principal outstanding, month by month')}</h2>${Charts.line(t('Principal outstanding at each month end'), months.map(m => ({ label: m.label, value: m.balance, tip: `${m.label}: ${money(m.balance)}` })))}</section>
      <section><h2>${t('Money received each month')}</h2><p class="legend"><span class="k1">${t('Principal')}</span><span class="k2">${t('Interest')}</span></p>${Charts.stacked(t('Repayments per month, split into principal and interest'), months.map(m => ({ ...m, tip: t('{m}: principal {a}, interest {b}', { m: m.label, a: money(m.a), b: money(m.b) }) })))}</section>
      <details><summary>${t('The same numbers as a table')}</summary><div class="scroll"><table><thead><tr><th>${t('Month')}</th><th class="num">${t('Principal outstanding')}</th><th class="num">${t('Principal received')}</th><th class="num">${t('Interest received')}</th></tr></thead><tbody>${months.map(m => `<tr><td>${m.label}</td><td class="num">${money(m.balance)}</td><td class="num">${money(m.a)}</td><td class="num">${money(m.b)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }

  const mask = v => v ? '•••• ' + esc(v.slice(-4)) : t('Not recorded');
  function profileTab(c) {
    const files = data.files.filter(f => f.customerId === c.id);
    const row = (k, v) => `<div><dt>${t(k)}</dt><dd>${v || t('Not recorded')}</dd></div>`;
    return `<dl class="details">${row('Name', esc(c.name))}${row('Contact', esc(c.phone))}${row('Other contact', esc(c.altPhone))}${row('Address', esc(c.address))}${row('ID type', c.idType ? esc(t(c.idType)) : '')}${row('ID number', `<span id="idnum">${mask(c.idNumber)}</span> ${c.idNumber ? `<button class="link" data-act="reveal" data-id="${esc(c.id)}">${t('Show')}</button>` : ''}`)}${row('Guarantor', esc(c.guarantor))}${row('Guarantor contact', esc(c.guarantorPhone))}${row('Notes', esc(c.notes))}</dl>
      <p class="actions"><button class="btn" data-act="edit-customer" data-id="${esc(c.id)}">${t('Edit details')}</button><button class="btn danger" data-act="del-customer" data-id="${esc(c.id)}">${t('Delete customer')}</button></p>
      <section><h2>${t('ID proof')}</h2>
        ${files.length ? `<ul class="files">${files.map(f => `<li><button class="link" data-act="open-file" data-id="${esc(f.id)}">${esc(f.name)}</button><span class="quiet">${Math.ceil(f.blob.size / 1024)} KB</span><button class="link danger" data-act="del-file" data-id="${esc(f.id)}">${t('Remove')}</button></li>`).join('')}</ul>` : `<p class="quiet">${t('No documents attached.')}</p>`}
        <label class="btn upload">${t('Attach photo or PDF')}<input type="file" id="id-file" data-id="${esc(c.id)}" accept="${FILE_TYPES.join(',')}" multiple></label></section>`;
  }

  function dataPage() {
    const last = data.meta.find(m => m.id === 'backup');
    return `<header class="head"><h1>${t('Backup')}</h1></header>
      <p class="lede">${t('Your records are stored only in this browser on this device. Clearing browser data deletes them, so download a backup regularly and keep it somewhere safe.')}</p>
      <p>${last ? t('Last backup: {date}', { date: fmtDate(last.date) }) : t('No backup taken yet.')}</p>
      <p class="actions"><button class="btn primary" data-act="backup">${t('Back up to Google Drive')}</button></p>
      <p class="quiet">${t('Tap the button, then choose Drive in the share menu. The same menu can send the file by email or WhatsApp.')}</p>
      <section><h2>${t('Restore from backup')}</h2><p class="quiet">${t('To restore, download the backup file from Drive to this phone, then choose it here.')}</p>
      <p class="actions"><label class="btn upload">${t('Restore from backup')}<input type="file" id="restore" accept=".txt,.json,text/plain,application/json"></label><button class="btn" data-act="csv">${t('Download loans as CSV')}</button></p></section>`;
  }

  function settingsPage() {
    return `<header class="head"><h1>${t('Settings')}</h1></header>
      <section><h2>${t('Language')} / ${I18N.lang === 'hi' ? 'Language' : 'भाषा'}</h2><p class="actions">${[['en', 'English'], ['hi', 'हिन्दी']].map(([v, label]) => `<button class="btn ${I18N.lang === v ? 'primary' : ''}" data-act="lang" data-id="${v}" aria-pressed="${I18N.lang === v}">${label}</button>`).join('')}</p></section>
      <section><h2>${t('App lock')}</h2><p>${t('A PIN is asked when the app opens, and after it has been in the background for a minute.')}</p><p class="quiet">${t('The PIN keeps others from casually opening the app. It does not encrypt your records.')}</p>
      <p class="actions">${Lock.on ? `<button class="btn primary" data-act="lock-now">${t('Lock now')}</button><button class="btn" data-act="set-pin">${t('Change PIN')}</button><button class="btn danger" data-act="remove-pin">${t('Turn off lock')}</button>` : `<button class="btn primary" data-act="set-pin">${t('Set a PIN')}</button>`}</p></section>`;
  }

  /* ---------- routing ---------- */
  function chrome() {
    document.documentElement.lang = I18N.lang;
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    const search = $('#rail-search');
    search.placeholder = t('Find by name or phone'); search.setAttribute('aria-label', t('Find a customer'));
  }
  function render() {
    const [, section = '', id, tab] = location.hash.split('/');
    const c = section === 'c' && customer(id);
    const pages = { customers: customersPage, collect: collectPage, data: dataPage, settings: settingsPage };
    chrome();
    page.innerHTML = c ? customerPage(c, tab || 'loans') : (pages[section] || overview)();
    const nav = c ? 'customers' : pages[section] ? section : 'home';
    document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === nav));
    railList();
  }

  /* ---------- forms ---------- */
  function form(title, fields, submitLabel, onSubmit) {
    dialog.innerHTML = `<form novalidate><h2>${title}</h2><div class="fields">${fields}</div><p class="error" role="alert"></p><div class="actions"><button class="btn primary">${submitLabel}</button><button type="button" class="btn" data-close>${t('Cancel')}</button></div></form>`;
    const f = $('form', dialog);
    let busy = false;
    f.onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const bad = [...f.elements].find(el => el.willValidate && (!el.checkValidity() || (el.required && !el.value.trim())));
      if (bad) { $('.error', f).textContent = `${bad.closest('label').firstChild.textContent.trim()}: ${bad.validationMessage || t('this is required')}`; bad.focus(); return; }
      busy = true;
      try {
        const error = await onSubmit(Object.fromEntries(new FormData(f)));
        if (error) $('.error', f).textContent = error; else dialog.close();
      } finally { busy = false; }
    };
    dialog.showModal();
  }
  const input = (label, name, value = '', attrs = '', wide = false) => `<label class="${wide ? 'wide' : ''}">${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const select = (label, name, options, value, wide = false) => `<label class="${wide ? 'wide' : ''}">${label}<select name="${name}">${options.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  function confirmBox(title, text, action, run) {
    form(title, `<p class="wide">${text}</p>`, action, async () => { await run(); });
  }

  function customerForm(c = {}) {
    form(t(c.id ? 'Edit details' : 'Add customer'),
      input(t('Full name'), 'name', c.name, 'required autocomplete="off"', true) +
      input(t('Contact number'), 'phone', c.phone, 'required type="tel" pattern="\\+?[0-9 \\-]{7,16}"') +
      input(t('Other contact'), 'altPhone', c.altPhone, 'type="tel"') +
      `<label class="wide">${t('Address')}<textarea name="address" rows="2">${esc(c.address)}</textarea></label>` +
      select(t('ID type'), 'idType', [['', t('Choose')], ...ID_TYPES.map(v => [v, t(v)])], c.idType || '') +
      input(t('ID number'), 'idNumber', c.idNumber, 'autocomplete="off"') +
      input(t('Guarantor name'), 'guarantor', c.guarantor) +
      input(t('Guarantor contact'), 'guarantorPhone', c.guarantorPhone, 'type="tel"') +
      input(t('Notes'), 'notes', c.notes, '', true) +
      (c.id ? '' : `<p class="wide quiet">${t('You can attach ID proof photos after saving.')}</p>`),
      t(c.id ? 'Save changes' : 'Save customer'),
      async v => {
        for (const k in v) v[k] = v[k].trim();
        const record = { ...c, ...v, id: c.id || uid() };
        await save([['customers', 'put', record]], t(c.id ? 'Changes saved' : 'Customer saved'));
        if (!c.id) location.hash = `#/c/${record.id}/profile`;
      });
  }

  function loanForm(customerId, loan = {}) {
    form(t(loan.id ? 'Edit loan' : 'Give a loan'),
      input(t('Amount given (₹)'), 'principal', loan.principal ? loan.principal / 100 : '', 'required type="number" min="1" step="0.01" inputmode="decimal"') +
      input(t('Date given'), 'date', loan.date || today(), `required type="date" max="${today()}"`) +
      select(t('How it is repaid'), 'method', opts(METHODS), loan.method || 'simple', true) +
      `<div class="sub" data-for="total flat">${select(t('How often'), 'freq', opts(FREQS), loan.freq || (loan.id ? 'month' : 'day'))}</div>` +
      `<div class="sub" data-for="total">${input(t('Total to collect (₹)'), 'total', loan.total ? loan.total / 100 : '', 'type="number" min="1" step="0.01" inputmode="decimal"')}</div>` +
      `<div class="sub" data-for="simple flat reducing">${input(t('Interest rate (%)'), 'rate', loan.method === 'total' ? '' : loan.rate ?? '', 'type="number" min="0" max="1000" step="0.01" inputmode="decimal"')}</div>` +
      `<div class="sub" data-for="simple flat reducing">${select(t('Rate is per'), 'ratePeriod', [['month', t('Month ')], ['year', t('Year')]], loan.ratePeriod || 'month')}</div>` +
      `<div class="sub" data-for="total flat reducing">${input(t('Number of instalments'), 'count', loan.method !== 'simple' ? loan.term || '' : '', 'type="number" min="1" max="1000" step="1" inputmode="numeric"')}</div>` +
      `<div class="sub" data-for="simple">${input(t('Term in months'), 'months', loan.method === 'simple' || !loan.id ? loan.term || '' : '', 'type="number" min="1" max="600" step="1" inputmode="numeric"')}</div>` +
      `<label class="wide check sub" data-for="total flat" data-freq="day"><input type="checkbox" name="skipSunday" ${loan.skipSunday ? 'checked' : ''}> ${t('No collection on Sundays')}</label>` +
      input(t('Security or collateral'), 'security', loan.security) +
      input(t('Note'), 'note', loan.note),
      t(loan.id ? 'Save changes' : 'Save loan'),
      async v => {
        const simple = v.method === 'simple', fixed = v.method === 'total';
        const principal = Math.round(v.principal * 100);
        const term = Number(simple ? v.months : v.count) || 0;
        const total = fixed ? Math.round(v.total * 100) : 0;
        if (!simple && !term) return t('Enter the number of instalments.');
        if (fixed && !(total >= principal)) return t('Total to collect cannot be less than the amount given.');
        if (!fixed && v.rate === '') return t('Enter the interest rate.');
        if (loan.id && paymentsOf(loan.id).some(p => p.date < v.date)) return t('A repayment is dated before this loan date.');
        const freq = v.method === 'total' || v.method === 'flat' ? v.freq : 'month';
        const record = { id: loan.id || uid(), customerId, principal, date: v.date, rate: fixed ? 0 : Number(v.rate), ratePeriod: v.ratePeriod, method: v.method, term, freq, total, skipSunday: freq === 'day' && v.skipSunday === 'on', security: v.security.trim(), note: v.note.trim() };
        await save([['loans', 'put', record]], t(loan.id ? 'Changes saved' : 'Loan saved'));
        location.hash = `#/c/${customerId}/loans`;
      });
    const f = $('form', dialog);
    const sync = () => {
      const method = f.elements.method.value, freq = f.elements.freq.value;
      f.querySelectorAll('.sub').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(method) || (!!el.dataset.freq && el.dataset.freq !== freq); });
    };
    f.addEventListener('change', sync);
    sync();
  }

  function paymentForm(loan, suggested) {
    const s = summary(loan);
    const owed = `${t('{name}: {total} to close', { name: esc(customer(loan.customerId).name), total: money(s.outstanding) })}${s.overdue ? `, ${t('{x} overdue', { x: money(s.overdue) })}` : ''}`;
    form(t('Record repayment'),
      `<p class="wide">${owed}</p>` +
      input(t('Amount received (₹)'), 'amount', suggested ? suggested / 100 : '', 'required type="number" min="0.01" step="0.01" inputmode="decimal"') +
      input(t('Date received'), 'date', today(), `required type="date" min="${loan.date}" max="${today()}"`) +
      select(t('Received by'), 'mode', opts(MODES), 'cash', true) +
      input(t('Note'), 'note', '', '', true),
      t('Save repayment'),
      async v => {
        const amount = Math.round(v.amount * 100);
        const record = { id: uid(), loanId: loan.id, amount, date: v.date, mode: v.mode, note: v.note.trim(), createdAt: Date.now() };
        const trial = Engine.summarize(loan, [...paymentsOf(loan.id), record], today());
        if (trial.excess > s.excess) return t('That is {x} more than is owed. Enter a smaller amount.', { x: money(trial.excess - s.excess) });
        await save([['payments', 'put', record]], t('Repayment saved'));
        /* Offer the receipt once the form has closed. */
        if (v.mode !== 'waiver') setTimeout(() => receipt(record.id), 0);
      });
  }

  /* ---------- receipts and statements ---------- */
  const fileName = text => text.replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim() || 'customer';
  async function receipt(id) {
    const p = data.payments.find(x => x.id === id), loan = data.loans.find(l => l.id === p.loanId), c = customer(loan.customerId);
    /* The balance as it stood right after this payment, ignoring anything recorded later. */
    const upto = paymentsOf(loan.id).filter(x => x.date < p.date || (x.date === p.date && x.createdAt <= p.createdAt));
    const after = Engine.summarize(loan, upto, p.date);
    const number = p.id.replace(/-/g, '').slice(-8).toUpperCase();
    const blob = await Share.picture([
      { text: 'Samreshmicro', title: true, size: 52, color: '#8f1d24', center: true },
      { text: t('Payment receipt'), center: true, color: '#56627a' },
      { rule: true },
      { text: t('Receipt no.'), right: number }, { text: t('Date'), right: fmtDate(p.date) }, { text: t('Customer'), right: c.name.slice(0, 28) },
      { rule: true },
      { text: t('Amount received'), color: '#56627a', center: true },
      { text: money(p.amount), bold: true, size: 64, color: '#1e7350', center: true },
      { text: t(MODES[p.mode]), center: true, color: '#56627a' },
      { rule: true },
      { text: t('Loan of {x} given {date}', { x: money(loan.principal), date: fmtDate(loan.date) }), size: 24 },
      { text: t('Balance after this payment'), right: money(after.outstanding), bold: true },
      { text: t('Thank you'), center: true, gap: 30, color: '#56627a' },
    ]);
    Share.offer(dialog, { title: t('Receipt'), preview: true, file: new File([blob], `receipt-${fileName(c.name)}-${p.date}-${number}.png`, { type: 'image/png' }) });
  }
  async function statement(cid) {
    const c = customer(cid), blocks = [
      { text: 'Samreshmicro', title: true, size: 52, color: '#8f1d24', center: true },
      { text: t('Account statement'), center: true, color: '#56627a' },
      { rule: true }, { text: c.name, bold: true, size: 34 }, { text: t('As of {date}', { date: fmtDate(today()) }), color: '#56627a' },
    ];
    for (const loan of loansOf(cid)) {
      const s = summary(loan), pays = paymentsOf(loan.id).sort((a, b) => a.date.localeCompare(b.date));
      blocks.push({ rule: true }, { text: t('Loan of {x} given {date}', { x: money(loan.principal), date: fmtDate(loan.date) }), bold: true });
      if (pays.length > 40) blocks.push({ text: '…', color: '#56627a' });
      for (const p of pays.slice(-40)) blocks.push({ text: `${fmtDate(p.date)}, ${t(MODES[p.mode])}`, right: money(p.amount), size: 24 });
      blocks.push({ text: t('Total received'), right: money(s.received), gap: 12 }, { text: t('To close'), right: money(s.outstanding), bold: true });
      if (s.overdue) blocks.push({ text: t('Overdue'), right: money(s.overdue), bold: true, color: '#b3261e' });
    }
    const blob = await Share.picture(blocks);
    Share.offer(dialog, { title: t('Account statement'), preview: true, file: new File([blob], `statement-${fileName(c.name)}-${today()}.png`, { type: 'image/png' }) });
  }

  /* ---------- backup ---------- */
  function download(name, type, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const toDataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  function fromDataUrl(url) {
    const m = /^data:([^;,]+);base64,(.*)$/.exec(url);
    if (!m || !FILE_TYPES.includes(m[1])) throw new Error('bad file');
    return new Blob([Uint8Array.from(atob(m[2]), ch => ch.charCodeAt(0))], { type: m[1] });
  }
  async function backupText() {
    const files = await Promise.all(data.files.map(async f => ({ ...f, blob: await toDataUrl(f.blob) })));
    return JSON.stringify({ app: 'samreshmicro', version: 2, customers: data.customers, loans: data.loans, payments: data.payments, files });
  }
  function backup() {
    form(t('Back up to Google Drive'),
      input(t('Password for this backup (recommended)'), 'password', '', 'type="password" autocomplete="new-password"', true) +
      `<p class="wide quiet">${t('Without a password, anyone with the file can read ID numbers and documents. A forgotten password cannot be recovered.')}</p>`,
      t('Prepare backup'),
      async v => {
        if (v.password && v.password.length < 8) return t('Use at least 8 characters, or leave it empty.');
        let text = await backupText();
        if (v.password) text = await Share.encrypt(text, v.password);
        /* Phones will share a .txt file but not a .json one. */
        const file = new File([text], `samreshmicro-backup-${today()}.txt`, { type: 'text/plain' });
        setTimeout(() => Share.offer(dialog, { title: t('Backup is ready'), file, onSaved: () => save([['meta', 'put', { id: 'backup', date: today() }]], t('Backup saved')) }), 0);
      });
  }
  function parseBackup(text) {
    const b = JSON.parse(text);
    const isId = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
    const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
    const str = v => v === undefined || typeof v === 'string';
    const ok = ['samreshmicro', 'khata'].includes(b.app) && // 'khata' was the first name
       ['customers', 'loans', 'payments', 'files'].every(k => Array.isArray(b[k]) && b[k].every(r => isId(r.id))) &&
      b.customers.every(c => typeof c.name === 'string' && typeof c.phone === 'string' && ['altPhone', 'address', 'idType', 'idNumber', 'guarantor', 'guarantorPhone', 'notes'].every(k => str(c[k]))) &&
      b.loans.every(l => isId(l.customerId) && Number.isInteger(l.principal) && l.principal > 0 && isDate(l.date) && Number.isFinite(l.rate) && l.rate >= 0 && ['month', 'year'].includes(l.ratePeriod) && Object.hasOwn(METHODS, l.method) && Number.isInteger(l.term) && l.term >= 0 && l.term <= 1000 && (l.method === 'simple' || l.term > 0) &&
        (l.freq === undefined || Object.hasOwn(FREQS, l.freq)) && (l.method !== 'total' || (Number.isInteger(l.total) && l.total >= l.principal))) &&
      b.payments.every(p => isId(p.loanId) && Number.isInteger(p.amount) && p.amount > 0 && isDate(p.date) && Object.hasOwn(MODES, p.mode)) &&
      b.files.every(f => isId(f.customerId) && typeof f.name === 'string');
    if (!ok) throw new Error('bad backup');
    b.files = b.files.map(f => ({ ...f, blob: fromDataUrl(f.blob) }));
    return b;
  }
  async function restore(file) {
    const reject = () => toast(t('That file is not a Samreshmicro backup. Nothing was changed.'));
    const proceed = b => confirmBox(t('Restore backup'), t('This replaces everything here with the backup: {c} customers and {l} loans.', { c: b.customers.length, l: b.loans.length }), t('Replace records'), async () => {
      const ops = ['customers', 'loans', 'payments', 'files'].flatMap(s => [[s, 'clear'], ...b[s].map(r => [s, 'put', r])]);
      await save(ops, t('Backup restored'));
      location.hash = '#/';
    });
    try {
      const text = await file.text(), box = JSON.parse(text);
      if (!box.encrypted) { proceed(parseBackup(text)); return; }
      form(t('Open backup'), input(t('Backup password'), 'password', '', 'required type="password" autocomplete="off"', true), t('Open backup'), async v => {
        let b;
        try { b = parseBackup(await Share.decrypt(box, v.password)); }
        catch { return t('Wrong password, or the file is damaged.'); }
        setTimeout(() => proceed(b), 0);
      });
    } catch { reject(); }
  }
  function csv() {
    /* A leading = + - @ would be run as a formula by spreadsheet apps. */
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [['Name', 'Contact', 'Loan date', 'Principal', 'Rate %', 'Per', 'Method', 'Every', 'Term', 'Received', 'Outstanding', 'Overdue']];
    for (const l of data.loans) {
      const c = customer(l.customerId), s = summary(l);
      if (c) rows.push([c.name, c.phone, l.date, l.principal / 100, l.rate, l.ratePeriod, METHODS[l.method], l.freq || 'month', l.term || '', s.received / 100, s.outstanding / 100, s.overdue / 100]);
    }
    download(`samreshmicro-loans-${today()}.csv`, 'text/csv', '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n'));
  }

  /* ---------- sample data ---------- */
  async function addSample() {
    const ago = n => Engine.addMonths(today(), -n);
    const ops = [];
    const person = (name, phone, address) => { const id = uid(); ops.push(['customers', 'put', { id, name, phone, address, idType: 'Voter ID', idNumber: 'SAMPLE0000', sample: true }]); return id; };
    const loan = (customerId, principal, months, rate, method, term, security) => { const l = { id: uid(), customerId, principal: principal * 100, date: ago(months), rate, ratePeriod: 'month', method, term, security, note: '' }; ops.push(['loans', 'put', l]); return l; };
    const pay = (l, monthsAgo, rupees, mode) => ops.push(['payments', 'put', { id: uid(), loanId: l.id, amount: rupees * 100, date: ago(monthsAgo), mode, note: '', createdAt: Date.now() }]);
    const a = loan(person('Sample: Ramesh Kumar', '00000 00001', 'Made-up address, Ward 4'), 50000, 7, 2, 'simple', 12, 'Gold chain');
    [6, 5, 4].forEach(m => pay(a, m, 1000, 'cash')); pay(a, 3, 11000, 'upi'); pay(a, 2, 800, 'cash'); pay(a, 1, 800, 'upi'); pay(a, 0, 800, 'cash');
    const b = loan(person('Sample: Sunita Devi', '00000 00002', 'Made-up address, Market Road'), 24000, 6, 1.5, 'flat', 12, '');
    [5, 4, 3].forEach(m => pay(b, m, 2360, 'cash'));
    const c = loan(person('Sample: Imran Ali', '00000 00003', 'Made-up address, Station Road'), 100000, 4, 1.5, 'reducing', 10, 'Scooter papers');
    [3, 2, 1, 0].forEach(m => pay(c, m, 10844, 'bank'));
    const d = { id: uid(), customerId: person('Sample: Geeta Sharma', '00000 00004', 'Made-up address, Bazaar Lane'), principal: 1000000, date: Engine.addDays(today(), -10), rate: 0, ratePeriod: 'month', method: 'total', freq: 'day', term: 100, total: 1200000, security: '', note: '' };
    ops.push(['loans', 'put', d]);
    for (let k = 9; k >= 1; k--) ops.push(['payments', 'put', { id: uid(), loanId: d.id, amount: 12000, date: Engine.addDays(today(), -k), mode: 'cash', note: '', createdAt: Date.now() }]);
    await save(ops);
  }
  async function removeCustomers(list, message) {
    const ops = [];
    for (const c of list) {
      ops.push(['customers', 'delete', c.id]);
      data.files.filter(f => f.customerId === c.id).forEach(f => ops.push(['files', 'delete', f.id]));
      loansOf(c.id).forEach(l => { ops.push(['loans', 'delete', l.id]); paymentsOf(l.id).forEach(p => ops.push(['payments', 'delete', p.id])); });
    }
    await save(ops, message);
  }

  /* ---------- app lock ---------- */
  function pinForm(remove) {
    const pinAttrs = 'required type="password" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]{4,6}"';
    form(t(remove ? 'Turn off lock' : Lock.on ? 'Change PIN' : 'Set a PIN'),
      (Lock.on ? input(t('Current PIN'), 'current', '', pinAttrs, true) : '') +
      (remove ? '' : input(t('New PIN (4 to 6 digits)'), 'pin', '', pinAttrs) + input(t('Repeat new PIN'), 'again', '', pinAttrs)),
      t(remove ? 'Turn off lock' : 'Save PIN'),
      async v => {
        if (Lock.on && !await Lock.check(v.current)) return t('Wrong PIN.');
        if (remove) { Lock.set(null); await save([['meta', 'delete', 'lock']], t('Lock turned off')); return; }
        if (v.pin !== v.again) return t('The two PINs do not match.');
        const record = await Lock.make(v.pin);
        Lock.set(record);
        await save([['meta', 'put', record]], t('PIN saved'));
      });
  }
  async function eraseAll() {
    await Store.write(Store.STORES.map(s => [s, 'clear']));
    await load();
    dialog.close();
    location.hash = '#/';
    render();
  }

  /* ---------- events ---------- */
  const actions = {
    'add-customer': () => customerForm(),
    'edit-customer': id => customerForm(customer(id)),
    'del-customer': id => { const c = customer(id); confirmBox(t('Delete customer'), t('Delete {name} with all loans, repayments and documents? This cannot be undone.', { name: esc(c.name) }), t('Delete customer'), async () => { location.hash = '#/customers'; await removeCustomers([c], t('Customer deleted')); }); },
    'add-loan': id => loanForm(id),
    'edit-loan': id => { const l = data.loans.find(x => x.id === id); loanForm(l.customerId, l); },
    'del-loan': id => confirmBox(t('Delete loan'), t('Delete this loan and its repayments? This cannot be undone.'), t('Delete loan'), () => save([['loans', 'delete', id], ...paymentsOf(id).map(p => ['payments', 'delete', p.id])], t('Loan deleted'))),
    pay: id => paymentForm(data.loans.find(l => l.id === id)),
    collect: id => { const loan = data.loans.find(l => l.id === id); paymentForm(loan, summary(loan).dueNow); },
    receipt, statement,
    'del-payment': id => confirmBox(t('Delete entry'), t('Delete this repayment entry? Balances will be recalculated.'), t('Delete entry'), () => save([['payments', 'delete', id]], t('Entry deleted'))),
    reveal: id => { $('#idnum').textContent = customer(id).idNumber; },
    'open-file': id => {
      const f = data.files.find(x => x.id === id), url = URL.createObjectURL(f.blob);
      dialog.innerHTML = `<div class="viewer"><h2>${esc(f.name)}</h2>${f.blob.type.startsWith('image/') ? `<img src="${url}" alt="${t('ID proof')}">` : ''}<div class="actions"><a class="btn primary" href="${url}" download="${esc(f.name)}">${t('Download')}</a><button class="btn" data-close>${t('Close')}</button></div></div>`;
      dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
      dialog.showModal();
    },
    'del-file': id => confirmBox(t('Remove document'), t('Remove this document from the customer?'), t('Remove document'), () => save([['files', 'delete', id]], t('Document removed'))),
    backup, csv, sample: addSample,
    'clear-sample': () => removeCustomers(data.customers.filter(c => c.sample)),
    lang: id => { I18N.set(id); render(); },
    'set-pin': () => pinForm(false),
    'remove-pin': () => pinForm(true),
    'lock-now': () => Lock.lock(),
  };

  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) dialog.close();
    const el = e.target.closest('[data-act]');
    if (el) actions[el.dataset.act](el.dataset.id);
  });
  $('#add-customer').addEventListener('click', () => customerForm());
  $('#rail-search').addEventListener('input', railList);
  document.addEventListener('input', e => { if (e.target.id === 'search') $('#customer-table').innerHTML = customerTable(e.target.value.trim().toLowerCase()); });
  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.id === 'restore' && el.files[0]) { await restore(el.files[0]); el.value = ''; }
    if (el.id === 'id-file') {
      const files = [...el.files];
      const good = files.filter(f => FILE_TYPES.includes(f.type) && f.size <= 5 * 1024 * 1024);
      if (good.length) await save(good.map(f => ['files', 'put', { id: uid(), customerId: el.dataset.id, name: f.name, blob: f }]), t(good.length < files.length ? 'Some files were skipped. Use JPG, PNG, WebP or PDF up to 5 MB.' : 'Document attached'));
      else toast(t('Use a JPG, PNG, WebP or PDF up to 5 MB.'));
    }
  });

  /* chart tooltips */
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; document.body.append(tip);
  const showTip = e => {
    const hit = e.target.closest?.('[data-tip]');
    if (!hit) { tip.hidden = true; return; }
    const box = hit.getBoundingClientRect();
    tip.textContent = hit.dataset.tip; tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, box.left + box.width / 2 - tip.offsetWidth / 2)) + 'px';
    tip.style.top = Math.max(8, (e.clientY || box.top) - 40) + 'px';
  };
  document.addEventListener('pointermove', showTip);
  document.addEventListener('focusin', showTip);

  window.addEventListener('hashchange', () => { if (dialog.open) dialog.close(); render(); window.scrollTo(0, 0); });

  /* Offline support needs a web address; it does not apply when index.html is opened as a file. */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');

  Store.open().then(load).then(() => {
    Lock.start(data.meta.find(m => m.id === 'lock'), eraseAll);
    render();
    navigator.storage?.persist?.();
  }).catch(() => { page.innerHTML = empty(t('Storage is blocked'), t('This browser is not allowing the app to save records. Turn off private browsing, then reload.')); });
})();
