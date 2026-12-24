(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const page = $('#page'), dialog = $('#dialog');
  const data = { customers: [], loans: [], payments: [], files: [], meta: [] };
  let hindi = localStorage.getItem('samreshmicro-language') === 'hi';
  const hiText = new Map(Object.entries({Overview:'मुख्य पृष्ठ',Customers:'ग्राहक',Backup:'बैकअप','Daily collections':'आज की वसूली','Add customer':'ग्राहक जोड़ें','Find by name or phone':'नाम या फोन से खोजें','Record repayment':'भुगतान दर्ज करें','Give a loan':'ऋण दें','Loans and repayments':'ऋण और भुगतान',Analytics:'विश्लेषण','Details and ID proof':'विवरण और पहचान','Total lent':'कुल दिया','Total received':'कुल प्राप्त','Still to come in':'बाकी वसूली','Overdue now':'अभी बकाया','Active loans':'सक्रिय ऋण',Overdue:'बकाया','Due in the next month':'अगले महीने देय','As of':'तारीख','No customers yet.':'अभी कोई ग्राहक नहीं।','No loans yet':'अभी कोई ऋण नहीं','Nothing received yet.':'अभी कोई भुगतान नहीं।','Save repayment':'भुगतान सहेजें','Amount received (₹)':'प्राप्त राशि (₹)','Date received':'प्राप्ति की तारीख','Received by':'भुगतान माध्यम',Cash:'नकद','UPI':'यूपीआई','Bank transfer':'बैंक ट्रांसफर',Cheque:'चेक','Download backup':'बैकअप डाउनलोड करें','Restore from backup':'बैकअप बहाल करें','Download loans as CSV':'ऋण CSV डाउनलोड करें','App locked':'ऐप लॉक है','Enter your app PIN to open the ledger.':'खाता खोलने के लिए ऐप PIN दर्ज करें।',PIN:'PIN',Unlock:'खोलें','Lock app':'ऐप लॉक करें','Today’s collections':'आज की वसूली','Collected today':'आज प्राप्त','Payments today':'आज के भुगतान','No collections recorded today.':'आज कोई वसूली दर्ज नहीं हुई।','Print receipt':'रसीद प्रिंट करें','Share backup':'बैकअप साझा करें','Set app PIN':'ऐप PIN सेट करें','Enter a new PIN (4–12 digits).':'नया PIN दर्ज करें (4–12 अंक)।'}));

  /* ---------- formatting ---------- */
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const [whole, exact] = [0, 2].map(d => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: d, maximumFractionDigits: d }));
  const money = paise => (paise % 100 ? exact : whole).format(paise / 100);
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set';
  const monthLabel = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const METHODS = { simple: 'Interest on balance', flat: 'Flat rate instalments', reducing: 'Reducing balance EMI' };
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
    catch (e) { toast('Could not save. The browser storage may be full or blocked.'); throw e; }
    await load();
    render();
    if (message) toast(message);
  }
  const customer = id => data.customers.find(c => c.id === id);
  const loansOf = cid => data.loans.filter(l => l.customerId === cid).sort((a, b) => a.date.localeCompare(b.date));
  const paymentsOf = lid => data.payments.filter(p => p.loanId === lid);
  const summary = (loan, asOf = today()) => Engine.summarize(loan, paymentsOf(loan.id), asOf);

  function totals(loans) {
    const t = { lent: 0, received: 0, principalOutstanding: 0, outstanding: 0, interestPaid: 0, principalPaid: 0, interestOutstanding: 0, overdue: 0, waived: 0, active: 0, dues: 0, met: 0, daysLate: 0 };
    for (const loan of loans) {
      const s = summary(loan);
      t.lent += loan.principal;
      for (const k of ['received', 'principalOutstanding', 'outstanding', 'interestPaid', 'principalPaid', 'interestOutstanding', 'overdue', 'waived']) t[k] += s[k];
      if (!s.closed) t.active++;
      t.dues += s.dues.length; t.met += s.dues.filter(d => d.met).length;
      t.daysLate = Math.max(t.daysLate, s.daysLate);
    }
    return t;
  }

  /* ---------- pieces ---------- */
  function toast(text) {
    const el = $('#toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
  }
  const figures = list => `<dl class="figures">${list.map(([label, value, tone]) => `<div><dt>${label}</dt><dd class="${tone || ''}">${value}</dd></div>`).join('')}</dl>`;
  function status(s) {
    if (s.closed) return '<span class="status closed">Closed</span>';
    if (s.overdue > 0) return `<span class="status late">Overdue ${plural(s.daysLate, 'day')}</span>`;
    return '<span class="status ok">On time</span>';
  }
  const empty = (title, text, button = '') => `<div class="empty"><h2>${title}</h2><p>${text}</p>${button}</div>`;

  function railList() {
    const q = $('#rail-search').value.trim().toLowerCase();
    const current = location.hash.split('/')[2];
    $('#rail-list').innerHTML = data.customers.filter(c => matches(c, q)).map(c => {
      const t = totals(loansOf(c.id));
      return `<li><a href="#/c/${esc(c.id)}" ${c.id === current ? 'aria-current="page"' : ''}><span>${esc(c.name)}</span><span class="amt">${money(t.outstanding)}</span>${t.overdue ? '<i class="flag" title="Overdue"></i>' : ''}</a></li>`;
    }).join('');
  }
  const matches = (c, q) => !q || (c.name + ' ' + c.phone + ' ' + (c.altPhone || '')).toLowerCase().includes(q);

  /* ---------- pages ---------- */
  function overview() {
    if (!data.customers.length) {
      return `<header class="head"><h1>Your ledger is empty</h1></header>
        <p class="lede">Add your first borrower, then record the loan you gave them. Repayments, interest and dues are worked out for you.</p>
        <p class="actions"><button class="btn primary" data-act="add-customer">Add customer</button><button class="btn" data-act="sample">Try with sample data</button></p>`;
    }
    const t = totals(data.loans);
    const rows = data.loans.map(l => ({ l, s: summary(l), c: customer(l.customerId) })).filter(r => r.c && !r.s.closed);
    const late = rows.filter(r => r.s.overdue > 0).sort((a, b) => b.s.daysLate - a.s.daysLate);
    const limit = Engine.addMonths(today(), 1);
    const soon = rows.filter(r => r.s.nextDue && r.s.nextDue.date <= limit).sort((a, b) => a.s.nextDue.date.localeCompare(b.s.nextDue.date));
    const table = (list, cols) => `<div class="scroll"><table class="stack"><thead><tr><th>Customer</th><th>${cols[0]}</th><th class="num">${cols[1]}</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${list.map(cols[2]).join('')}</tbody></table></div>`;
    const link = r => `<a href="#/c/${esc(r.c.id)}/loans">${esc(r.c.name)}</a>`;
    const pay = r => `<button class="btn small" data-act="pay" data-id="${esc(r.l.id)}">Record repayment</button>`;
    return `${sampleNote()}<header class="head"><h1>Overview</h1><p>As of ${fmtDate(today())}</p></header>
      ${figures([['Still to come in', money(t.outstanding), 'big'], ['Overdue now', money(t.overdue), t.overdue ? 'late' : ''], ['Total lent', money(t.lent)], ['Total received', money(t.received), 'good'], ['Interest earned', money(t.interestPaid)], ['Active loans', t.active]])}
      <section><h2>Overdue</h2>${late.length ? table(late, ['Late by', 'Overdue', r => `<tr><td>${link(r)}</td><td data-label="Late by">${plural(r.s.daysLate, 'day')}</td><td class="num late" data-label="Overdue">${money(r.s.overdue)}</td><td class="num">${pay(r)}</td></tr>`]) : '<p class="quiet">Nobody is overdue.</p>'}</section>
      <section><h2>Due in the next month</h2>${soon.length ? table(soon, ['Date', 'Amount', r => `<tr><td>${link(r)}</td><td data-label="Due">${fmtDate(r.s.nextDue.date)}</td><td class="num" data-label="Amount">${money(r.s.nextDue.amount)}</td><td class="num">${pay(r)}</td></tr>`]) : '<p class="quiet">Nothing falls due this month.</p>'}</section>`;
  }

  function sampleNote() {
    return data.customers.some(c => c.sample) ? '<p class="note">You are looking at made-up sample records. <button class="link" data-act="clear-sample">Remove sample data</button></p>' : '';
  }

  function customersPage() {
    return `<header class="head"><h1>Customers</h1><button class="btn primary" data-act="add-customer">Add customer</button></header>
      <input type="search" id="search" placeholder="Find by name or phone" aria-label="Find a customer">
      <div id="customer-table">${customerTable('')}</div>`;
  }
  function customerTable(q) {
    const list = data.customers.filter(c => matches(c, q));
    if (!list.length) return `<p class="quiet">${data.customers.length ? 'No customer matches that search.' : 'No customers yet.'}</p>`;
    return `<div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Contact</th><th class="num">Lent</th><th class="num">Outstanding</th><th>Status</th></tr></thead><tbody>${list.map(c => {
      const loans = loansOf(c.id), t = totals(loans);
      const st = !loans.length ? '<span class="status closed">No loans</span>' : !t.active ? '<span class="status closed">Closed</span>' : t.overdue ? '<span class="status late">Overdue</span>' : '<span class="status ok">On time</span>';
      return `<tr><td><a href="#/c/${esc(c.id)}">${esc(c.name)}</a></td><td data-label="Contact">${esc(c.phone)}</td><td class="num" data-label="Lent">${money(t.lent)}</td><td class="num" data-label="Outstanding">${money(t.outstanding)}</td><td>${st}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }

  function customerPage(c, tab) {
    const tabs = [['loans', 'Loans and repayments'], ['analytics', 'Analytics'], ['profile', 'Details and ID proof']];
    const phone = c.phone.replace(/\D/g, '');
    const t = totals(loansOf(c.id));
    const wa = phone.length === 10 ? '91' + phone : phone;
    const message = `Namaste ${c.name}, a reminder that ${money(t.overdue)} is overdue on your loan. Please arrange payment.`;
    return `<header class="head customer"><div><h1>${esc(c.name)}</h1><p>${esc(c.phone)}${c.address ? ', ' + esc(c.address) : ''}</p></div>
        <div class="actions"><a class="btn" href="tel:${esc(c.phone)}">Call</a>${t.overdue ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(wa)}?text=${encodeURIComponent(message)}">WhatsApp reminder</a>` : ''}<button class="btn primary" data-act="add-loan" data-id="${esc(c.id)}">Give a loan</button></div></header>
      <nav class="tabs" aria-label="Customer sections">${tabs.map(([k, label]) => `<a href="#/c/${esc(c.id)}/${k}" ${k === tab ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
      ${tab === 'analytics' ? analyticsTab(c) : tab === 'profile' ? profileTab(c) : loansTab(c)}`;
  }

  function loansTab(c) {
    const loans = loansOf(c.id);
    if (!loans.length) return empty('No loans yet', 'Record the first amount you give this customer.', `<button class="btn primary" data-act="add-loan" data-id="${esc(c.id)}">Give a loan</button>`);
    return loans.slice().reverse().map(loan => {
      const s = summary(loan), id = esc(loan.id);
      const pays = paymentsOf(loan.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
      const split = new Map(s.splits.map(x => [x.id, x]));
      return `<article class="loan">
        <header><div><h2>${money(loan.principal)} <span>given ${fmtDate(loan.date)}</span></h2>
          <p>${loan.rate}% a ${loan.ratePeriod}, ${METHODS[loan.method].toLowerCase().replace('emi', 'EMI')}${loan.term ? `, ${plural(loan.term, 'month')}` : ', no fixed end'}${loan.security ? `. Security: ${esc(loan.security)}` : ''}</p></div>${status(s)}</header>
        ${figures([['To close', money(s.outstanding), 'big'], ['Principal left', money(s.principalOutstanding)], [loan.method === 'simple' ? 'Interest due' : 'Interest left', money(s.interestOutstanding)], ['Overdue', money(s.overdue), s.overdue ? 'late' : ''], ['Next due', s.nextDue ? `${money(s.nextDue.amount)} <small>on ${fmtDate(s.nextDue.date)}</small>` : 'None']])}
        <div class="khata">
          <div class="side given"><h3>Given</h3><ul><li><span>${fmtDate(loan.date)}<small>${esc(loan.note) || 'Loan amount'}</small></span><b>${money(loan.principal)}</b></li></ul>
            <p class="total"><span>Total given</span><b>${money(loan.principal)}</b></p></div>
          <div class="side got"><h3>Received</h3><ul>${pays.length ? pays.map(p => {
            const x = split.get(p.id);
            return `<li><span>${fmtDate(p.date)}<small>${MODES[p.mode]}${x ? `: ${money(x.principal)} principal, ${money(x.interest)} interest` : ''}${p.note ? '. ' + esc(p.note) : ''}</small></span><b>${money(p.amount)}</b><button class="x" data-act="del-payment" data-id="${esc(p.id)}" aria-label="Delete the ${money(p.amount)} entry of ${fmtDate(p.date)}">×</button></li>`;
          }).join('') : '<li class="quiet">Nothing received yet.</li>'}</ul>
            <p class="total"><span>Total received</span><b>${money(s.received)}</b></p></div>
        </div>
        ${s.excess ? `<p class="note">${money(s.excess)} was received beyond what was owed.</p>` : ''}
        ${s.schedule.length ? `<details><summary>Instalment schedule</summary><div class="scroll"><table><thead><tr><th>No.</th><th>Due date</th><th class="num">Principal</th><th class="num">Interest</th><th class="num">Left to pay</th></tr></thead><tbody>${s.schedule.map(r => `<tr><td>${r.n}</td><td>${fmtDate(r.date)}</td><td class="num">${money(r.principal)}</td><td class="num">${money(r.interest)}</td><td class="num">${money(r.principalLeft + r.interestLeft)}</td></tr>`).join('')}</tbody></table></div><p class="quiet">Early payments settle later instalments. They do not reduce the interest agreed in this schedule; record a waiver if you give a discount.</p></details>` : ''}
        <p class="actions">${s.closed ? '' : `<button class="btn primary" data-act="pay" data-id="${id}">Record repayment</button>`}<button class="btn" data-act="edit-loan" data-id="${id}">Edit loan</button><button class="btn danger" data-act="del-loan" data-id="${id}">Delete loan</button></p>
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
    if (!loans.length) return empty('Nothing to analyse yet', 'Charts appear once this customer has a loan.');
    const t = totals(loans);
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
    const onTime = t.dues ? Math.round(100 * t.met / t.dues) : null;
    const share = t.lent ? Math.round(100 * t.principalPaid / t.lent) : 0;
    return `${figures([['Total lent', money(t.lent)], ['Total received', money(t.received), 'good'], ['Interest earned', money(t.interestPaid)], ['Outstanding', money(t.outstanding)], ['Paid on time', onTime === null ? 'No dues yet' : `${onTime}% <small>${t.met} of ${t.dues}</small>`], ['Longest delay now', plural(t.daysLate, 'day'), t.daysLate ? 'late' : '']])}
      <section><h2>Principal recovered</h2><div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}" aria-label="Principal recovered"><span style="width:${share}%"></span></div><p>${money(t.principalPaid)} of ${money(t.lent)} (${share}%)${t.waived ? `. ${money(t.waived)} waived.` : ''}</p></section>
      <section><h2>Principal outstanding, month by month</h2>${Charts.line('Principal outstanding at each month end', months.map(m => ({ label: m.label, value: m.balance, tip: `${m.label}: ${money(m.balance)}` })))}</section>
      <section><h2>Money received each month</h2><p class="legend"><span class="k1">Principal</span><span class="k2">Interest</span></p>${Charts.stacked('Repayments per month, split into principal and interest', months.map(m => ({ ...m, tip: `${m.label}: principal ${money(m.a)}, interest ${money(m.b)}` })))}</section>
      <details><summary>The same numbers as a table</summary><div class="scroll"><table><thead><tr><th>Month</th><th class="num">Principal outstanding</th><th class="num">Principal received</th><th class="num">Interest received</th></tr></thead><tbody>${months.map(m => `<tr><td>${m.label}</td><td class="num">${money(m.balance)}</td><td class="num">${money(m.a)}</td><td class="num">${money(m.b)}</td></tr>`).join('')}</tbody></table></div></details>`;
  }

  const mask = v => v ? '•••• ' + esc(v.slice(-4)) : 'Not recorded';
  function profileTab(c) {
    const files = data.files.filter(f => f.customerId === c.id);
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v || 'Not recorded'}</dd></div>`;
    return `<dl class="details">${row('Name', esc(c.name))}${row('Contact', esc(c.phone))}${row('Other contact', esc(c.altPhone))}${row('Address', esc(c.address))}${row('ID type', esc(c.idType))}${row('ID number', `<span id="idnum">${mask(c.idNumber)}</span> ${c.idNumber ? `<button class="link" data-act="reveal" data-id="${esc(c.id)}">Show</button>` : ''}`)}${row('Guarantor', esc(c.guarantor))}${row('Guarantor contact', esc(c.guarantorPhone))}${row('Notes', esc(c.notes))}</dl>
      <p class="actions"><button class="btn" data-act="edit-customer" data-id="${esc(c.id)}">Edit details</button><button class="btn danger" data-act="del-customer" data-id="${esc(c.id)}">Delete customer</button></p>
      <section><h2>ID proof</h2>
        ${files.length ? `<ul class="files">${files.map(f => `<li><button class="link" data-act="open-file" data-id="${esc(f.id)}">${esc(f.name)}</button><span class="quiet">${Math.ceil(f.blob.size / 1024)} KB</span><button class="link danger" data-act="del-file" data-id="${esc(f.id)}">Remove</button></li>`).join('')}</ul>` : '<p class="quiet">No documents attached.</p>'}
        <label class="btn upload">Attach photo or PDF<input type="file" id="id-file" data-id="${esc(c.id)}" accept="${FILE_TYPES.join(',')}" multiple></label></section>`;
  }

  function dataPage() {
    const last = data.meta.find(m => m.id === 'backup');
    return `<header class="head"><h1>Backup</h1></header>
      <p class="lede">Your records are stored only in this browser on this device. Clearing browser data deletes them, so download a backup regularly and keep it somewhere safe.</p>
      <p class="note">A backup file contains ID numbers and ID documents and is not password protected.</p>
      <p>${last ? `Last backup: ${fmtDate(last.date)}` : 'No backup taken yet.'}</p>
      <p class="actions"><button class="btn primary" data-act="backup">Download backup</button><button class="btn" data-act="share-backup">Share / Google Drive backup</button><label class="btn upload">Import shared backup (merge)<input type="file" id="merge" accept="application/json,.json"></label><label class="btn upload">Restore from backup<input type="file" id="restore" accept="application/json,.json"></label><button class="btn" data-act="csv">Download loans as CSV</button></p>
      <p class="quiet">Share opens your device’s share menu. Choose Drive to save a backup there, or share the file with another user who can restore it. Sharing includes all ledger records and attached ID documents.</p>`;
  }

  /* ---------- routing ---------- */
  function render() {
    const [, section = '', id, tab] = location.hash.split('/');
    const c = section === 'c' && customer(id);
    page.innerHTML = c ? customerPage(c, tab || 'loans') : section === 'customers' ? customersPage() : section === 'data' ? dataPage() : section === 'collections' ? collectionsPage() : overview();
    const nav = c || section === 'customers' ? 'customers' : section === 'data' ? 'data' : section === 'collections' ? 'collections' : 'home';
    document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav === nav));
    railList();
    if (hindi) translatePage();
  }

  function translatePage() {
    const walk = document.createTreeWalker(document.querySelector('.shell'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const n = walk.currentNode, v = n.nodeValue.trim(); if (hiText.has(v)) n.nodeValue = n.nodeValue.replace(v, hiText.get(v)); }
    $('#language-toggle').textContent = 'English';
  }

  function collectionsPage() {
    const list = data.payments.filter(p => p.date === today() && p.mode !== 'waiver').sort((a,b) => (a.createdAt||0)-(b.createdAt||0));
    const total = list.reduce((sum,p) => sum + p.amount, 0);
    const rows = list.map(p => { const loan = data.loans.find(l => l.id === p.loanId), c = loan && customer(loan.customerId); return c ? `<tr><td>${esc(c.name)}</td><td data-label="Time">${new Date(p.createdAt || Date.now()).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}</td><td data-label="Mode">${MODES[p.mode]}</td><td class="num" data-label="Amount">${money(p.amount)}</td><td><button class="btn small" data-act="receipt" data-id="${esc(p.id)}">Receipt</button></td></tr>` : ''; }).join('');
    return `<header class="head"><h1>Today’s collections</h1><p>${fmtDate(today())}</p></header>${figures([['Collected today',money(total),'big'],['Payments today',list.length]])}<section><h2>Entries</h2>${list.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Customer</th><th>Time</th><th>Mode</th><th class="num">Amount</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="quiet">No collections recorded today.</p>'}</section>`;
  }

  function showReceipt(p) {
    const loan = data.loans.find(l => l.id === p.loanId), c = loan && customer(loan.customerId); if (!c) return;
    dialog.innerHTML = `<article class="receipt-print"><p class="brand-mark">Samreshmicro</p><h2>Payment receipt</h2><p class="quiet">Receipt no. ${esc(p.id.slice(0,8).toUpperCase())}</p><dl class="details"><div><dt>Received from</dt><dd>${esc(c.name)}</dd></div><div><dt>Contact</dt><dd>${esc(c.phone)}</dd></div><div><dt>Amount received</dt><dd>${money(p.amount)}</dd></div><div><dt>Date</dt><dd>${fmtDate(p.date)}</dd></div><div><dt>Mode</dt><dd>${MODES[p.mode]}</dd></div><div><dt>Loan given</dt><dd>${money(loan.principal)}</dd></div>${p.note ? `<div><dt>Note</dt><dd>${esc(p.note)}</dd></div>` : ''}</dl><p class="quiet">This receipt confirms the payment recorded above.</p><div class="actions no-print"><button class="btn primary" data-act="print-receipt">Print receipt</button><button class="btn" data-close>Close</button></div></article>`;
    dialog.showModal();
  }

  /* ---------- forms ---------- */
  function form(title, fields, submitLabel, onSubmit) {
    dialog.innerHTML = `<form novalidate><h2>${title}</h2><div class="fields">${fields}</div><p class="error" role="alert"></p><div class="actions"><button class="btn primary">${submitLabel}</button><button type="button" class="btn" data-close>Cancel</button></div></form>`;
    const f = $('form', dialog);
    let busy = false;
    f.onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const bad = [...f.elements].find(el => el.willValidate && (!el.checkValidity() || (el.required && !el.value.trim())));
      if (bad) { $('.error', f).textContent = `${bad.closest('label').firstChild.textContent.trim()}: ${bad.validationMessage || 'this is required'}`; bad.focus(); return; }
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
    form(c.id ? 'Edit details' : 'Add customer',
      input('Full name', 'name', c.name, 'required autocomplete="off"', true) +
      input('Contact number', 'phone', c.phone, 'required type="tel" pattern="\\+?[0-9 \\-]{7,16}"') +
      input('Other contact', 'altPhone', c.altPhone, 'type="tel"') +
      `<label class="wide">Address<textarea name="address" rows="2">${esc(c.address)}</textarea></label>` +
      select('ID type', 'idType', [['', 'Choose'], ...ID_TYPES.map(t => [t, t])], c.idType || '') +
      input('ID number', 'idNumber', c.idNumber, 'autocomplete="off"') +
      input('Guarantor name', 'guarantor', c.guarantor) +
      input('Guarantor contact', 'guarantorPhone', c.guarantorPhone, 'type="tel"') +
      input('Notes', 'notes', c.notes, '', true) +
      (c.id ? '' : '<p class="wide quiet">You can attach ID proof photos after saving.</p>'),
      c.id ? 'Save changes' : 'Save customer',
      async v => {
        for (const k in v) v[k] = v[k].trim();
        const record = { ...c, ...v, id: c.id || uid() };
        await save([['customers', 'put', record]], c.id ? 'Changes saved' : 'Customer saved');
        if (!c.id) location.hash = `#/c/${record.id}/profile`;
      });
  }

  function loanForm(customerId, loan = {}) {
    form(loan.id ? 'Edit loan' : 'Give a loan',
      input('Amount given (₹)', 'principal', loan.principal ? loan.principal / 100 : '', 'required type="number" min="1" step="0.01" inputmode="decimal"') +
      input('Date given', 'date', loan.date || today(), `required type="date" max="${today()}"`) +
      input('Interest rate (%)', 'rate', loan.rate ?? '', 'required type="number" min="0" max="1000" step="0.01" inputmode="decimal"') +
      select('Rate is per', 'ratePeriod', [['month', 'Month'], ['year', 'Year']], loan.ratePeriod || 'month') +
      select('How interest works', 'method', Object.entries(METHODS), loan.method || 'simple', true) +
      input('Term in months', 'term', loan.term || '', 'type="number" min="1" max="600" step="1"') +
      input('Security or collateral', 'security', loan.security) +
      input('Note', 'note', loan.note, '', true) +
      '<p class="wide quiet">Interest on balance charges only on the principal still unpaid, and the term is optional. The two instalment types need a term.</p>',
      loan.id ? 'Save changes' : 'Save loan',
      async v => {
        const term = v.term ? Number(v.term) : 0;
        if (v.method !== 'simple' && !term) return 'Enter the term in months for instalment loans.';
        if (loan.id && paymentsOf(loan.id).some(p => p.date < v.date)) return 'A repayment is dated before this loan date.';
        const record = { ...loan, id: loan.id || uid(), customerId, principal: Math.round(v.principal * 100), date: v.date, rate: Number(v.rate), ratePeriod: v.ratePeriod, method: v.method, term, security: v.security.trim(), note: v.note.trim() };
        await save([['loans', 'put', record]], loan.id ? 'Changes saved' : 'Loan saved');
        location.hash = `#/c/${customerId}/loans`;
      });
  }

  function paymentForm(loan) {
    const s = summary(loan);
    form('Record repayment',
      `<p class="wide">${esc(customer(loan.customerId).name)}: ${money(s.outstanding)} to close${s.overdue ? `, ${money(s.overdue)} overdue` : ''}.</p>` +
      input('Amount received (₹)', 'amount', '', 'required type="number" min="0.01" step="0.01" inputmode="decimal"') +
      input('Date received', 'date', today(), `required type="date" min="${loan.date}" max="${today()}"`) +
      select('Received by', 'mode', Object.entries(MODES), 'cash', true) +
      input('Note', 'note', '', '', true),
      'Save repayment',
      async v => {
        const amount = Math.round(v.amount * 100);
        const record = { id: uid(), loanId: loan.id, amount, date: v.date, mode: v.mode, note: v.note.trim(), createdAt: Date.now() };
        const trial = Engine.summarize(loan, [...paymentsOf(loan.id), record], today());
        if (trial.excess > s.excess) return `That is ${money(trial.excess - s.excess)} more than is owed. Enter a smaller amount.`;
        await save([['payments', 'put', record]], 'Repayment saved');
        showReceipt(record);
      });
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
  async function backup() {
    const files = await Promise.all(data.files.map(async f => ({ ...f, blob: await toDataUrl(f.blob) })));
    download(`samreshmicro-backup-${today()}.json`, 'application/json', JSON.stringify({ app: 'samreshmicro', version: 1, customers: data.customers, loans: data.loans, payments: data.payments, files }));
    await save([['meta', 'put', { id: 'backup', date: today() }]], 'Backup downloaded');
  }
  async function shareBackup() {
    const files = await Promise.all(data.files.map(async f => ({ ...f, blob: await toDataUrl(f.blob) })));
    const blob = new Blob([JSON.stringify({ app:'samreshmicro', version:1, customers:data.customers, loans:data.loans, payments:data.payments, files })], {type:'application/json'});
    const file = new File([blob], `samreshmicro-backup-${today()}.json`, {type:'application/json'});
    if (navigator.share && navigator.canShare?.({files:[file]})) {
      try { await navigator.share({title:'Samreshmicro ledger backup',files:[file]}); }
      catch (e) { if (e.name !== 'AbortError') toast('Could not open the share menu. Download the backup instead.'); }
    } else { download(file.name, file.type, await file.text()); toast('Backup downloaded. Upload it to Drive or send it using your device.'); }
  }

  async function pinHash(pin, salt) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bytes = await crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(salt.match(/../g).map(x=>parseInt(x,16))),iterations:150000,hash:'SHA-256'},key,256);
    return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2,'0')).join('');
  }
  function lockScreen() { $('#lock-screen').hidden = false; $('#unlock-pin').value = ''; $('#unlock-error').textContent = ''; $('#unlock-pin').focus(); }
  async function configureLock() {
    const existing = localStorage.getItem('samreshmicro-pin-hash');
    if (existing) { lockScreen(); return; }
    const pin = prompt('Enter a new PIN (4–12 digits). This lock only protects the app screen on this device.');
    if (pin === null) return;
    if (!/^\d{4,12}$/.test(pin)) { toast('Use 4 to 12 digits for the app PIN.'); return; }
    const salt = [...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
    localStorage.setItem('samreshmicro-pin-salt', salt);
    localStorage.setItem('samreshmicro-pin-hash', await pinHash(pin, salt)); toast('App PIN set. Keep your device PIN private.');
  }
  function parseBackup(text) {
    const b = JSON.parse(text);
    const isId = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
    const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));
    const str = v => v === undefined || typeof v === 'string';
    const ok = ['samreshmicro', 'khata'].includes(b.app) && // 'khata' was the first name
       ['customers', 'loans', 'payments', 'files'].every(k => Array.isArray(b[k]) && b[k].every(r => isId(r.id))) &&
      b.customers.every(c => typeof c.name === 'string' && typeof c.phone === 'string' && ['altPhone', 'address', 'idType', 'idNumber', 'guarantor', 'guarantorPhone', 'notes'].every(k => str(c[k]))) &&
      b.loans.every(l => isId(l.customerId) && Number.isInteger(l.principal) && l.principal > 0 && isDate(l.date) && Number.isFinite(l.rate) && l.rate >= 0 && ['month', 'year'].includes(l.ratePeriod) && METHODS[l.method] && Number.isInteger(l.term) && l.term >= 0 && l.term <= 600 && (l.method === 'simple' || l.term > 0)) &&
      b.payments.every(p => isId(p.loanId) && Number.isInteger(p.amount) && p.amount > 0 && isDate(p.date) && MODES[p.mode]) &&
      b.files.every(f => isId(f.customerId) && typeof f.name === 'string');
    if (!ok) throw new Error('bad backup');
    b.files = b.files.map(f => ({ ...f, blob: fromDataUrl(f.blob) }));
    return b;
  }
  async function restore(file) {
    let b;
    try { b = parseBackup(await file.text()); }
    catch { toast('That file is not a Samreshmicro backup. Nothing was changed.'); return; }
    confirmBox('Restore backup', `This replaces everything here with the backup: ${plural(b.customers.length, 'customer')} and ${plural(b.loans.length, 'loan')}.`, 'Replace records', async () => {
      const ops = ['customers', 'loans', 'payments', 'files'].flatMap(s => [[s, 'clear'], ...b[s].map(r => [s, 'put', r])]);
      await save(ops, 'Backup restored');
      location.hash = '#/';
    });
  }
  async function mergeBackup(file) {
    let b; try { b = parseBackup(await file.text()); } catch { toast('That file is not a Samreshmicro backup. Nothing was changed.'); return; }
    const ops = [];
    for (const store of ['customers','loans','payments','files']) {
      const known = new Set(data[store].map(r => r.id));
      for (const record of b[store]) if (!known.has(record.id)) ops.push([store,'put',record]);
    }
    if (!ops.length) { toast('No new records found in this shared backup.'); return; }
    confirmBox('Import shared backup', `Add ${plural(ops.length, 'new record')} to this device? Existing records will be kept.`, 'Add records', async () => { await save(ops, 'Shared records imported'); location.hash = '#/'; });
  }
  function csv() {
    /* A leading = + - @ would be run as a formula by spreadsheet apps. */
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [['Name', 'Contact', 'Loan date', 'Principal', 'Rate %', 'Per', 'Method', 'Term', 'Received', 'Outstanding', 'Overdue']];
    for (const l of data.loans) {
      const c = customer(l.customerId), s = summary(l);
      if (c) rows.push([c.name, c.phone, l.date, l.principal / 100, l.rate, l.ratePeriod, METHODS[l.method], l.term || '', s.received / 100, s.outstanding / 100, s.overdue / 100]);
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
    await save(ops, 'Sample records added');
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

  /* ---------- events ---------- */
  const actions = {
    'add-customer': () => customerForm(),
    'edit-customer': id => customerForm(customer(id)),
    'del-customer': id => { const c = customer(id); confirmBox('Delete customer', `Delete ${esc(c.name)} with all loans, repayments and documents? This cannot be undone.`, 'Delete customer', async () => { location.hash = '#/customers'; await removeCustomers([c], 'Customer deleted'); }); },
    'add-loan': id => loanForm(id),
    'edit-loan': id => { const l = data.loans.find(x => x.id === id); loanForm(l.customerId, l); },
    'del-loan': id => confirmBox('Delete loan', 'Delete this loan and its repayments? This cannot be undone.', 'Delete loan', () => save([['loans', 'delete', id], ...paymentsOf(id).map(p => ['payments', 'delete', p.id])], 'Loan deleted')),
    pay: id => paymentForm(data.loans.find(l => l.id === id)),
    'del-payment': id => confirmBox('Delete entry', 'Delete this repayment entry? Balances will be recalculated.', 'Delete entry', () => save([['payments', 'delete', id]], 'Entry deleted')),
    reveal: id => { $('#idnum').textContent = customer(id).idNumber; },
    'open-file': id => {
      const f = data.files.find(x => x.id === id), url = URL.createObjectURL(f.blob);
      dialog.innerHTML = `<div class="viewer"><h2>${esc(f.name)}</h2>${f.blob.type.startsWith('image/') ? `<img src="${url}" alt="ID proof">` : ''}<div class="actions"><a class="btn primary" href="${url}" download="${esc(f.name)}">Download</a><button class="btn" data-close>Close</button></div></div>`;
      dialog.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
      dialog.showModal();
    },
    'del-file': id => confirmBox('Remove document', 'Remove this document from the customer?', 'Remove document', () => save([['files', 'delete', id]], 'Document removed')),
    backup, csv, sample: addSample,
    receipt: id => showReceipt(data.payments.find(p => p.id === id)),
    'print-receipt': () => window.print(),
    'share-backup': shareBackup,
    'clear-sample': () => removeCustomers(data.customers.filter(c => c.sample), 'Sample data removed'),
  };

  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) dialog.close();
    const el = e.target.closest('[data-act]');
    if (el) actions[el.dataset.act](el.dataset.id);
  });
  $('#add-customer').addEventListener('click', () => customerForm());
  $('#language-toggle').addEventListener('click', () => { hindi = !hindi; localStorage.setItem('samreshmicro-language', hindi ? 'hi' : 'en'); render(); });
  $('#lock-app').addEventListener('click', configureLock);
  $('#unlock-form').addEventListener('submit', async e => {
    e.preventDefault(); const ok = await pinHash($('#unlock-pin').value,localStorage.getItem('samreshmicro-pin-salt')) === localStorage.getItem('samreshmicro-pin-hash');
    if (ok) $('#lock-screen').hidden = true; else $('#unlock-error').textContent = 'PIN नहीं मिला / Incorrect PIN';
  });
  $('#rail-search').addEventListener('input', railList);
  document.addEventListener('input', e => { if (e.target.id === 'search') $('#customer-table').innerHTML = customerTable(e.target.value.trim().toLowerCase()); });
  document.addEventListener('change', async e => {
    const el = e.target;
    if (el.id === 'restore' && el.files[0]) { await restore(el.files[0]); el.value = ''; }
    if (el.id === 'merge' && el.files[0]) { await mergeBackup(el.files[0]); el.value = ''; }
    if (el.id === 'id-file') {
      const files = [...el.files];
      const good = files.filter(f => FILE_TYPES.includes(f.type) && f.size <= 5 * 1024 * 1024);
      if (good.length) await save(good.map(f => ['files', 'put', { id: uid(), customerId: el.dataset.id, name: f.name, blob: f }]), good.length < files.length ? 'Some files were skipped. Use JPG, PNG, WebP or PDF up to 5 MB.' : 'Document attached');
      else toast('Use a JPG, PNG, WebP or PDF up to 5 MB.');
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
    render();
    navigator.storage?.persist?.();
    if (localStorage.getItem('samreshmicro-pin-hash')) lockScreen();
  }).catch(() => { page.innerHTML = empty('Storage is blocked', 'This browser is not allowing the app to save records. Turn off private browsing, then reload.'); });
})();
