/* Loan arithmetic. No DOM here, so it can be tested with Node.
   Money is in paise (integers). Dates are "YYYY-MM-DD" strings. */
(function (root) {
  'use strict';

  const DAY = 86400000;
  const toUTC = d => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day); };
  const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);

  /* Same day k months later; 31 Jan + 1 month = last day of February. */
  function addMonths(date, k) {
    const [y, m, d] = date.split('-').map(Number);
    const last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + k, Math.min(d, last))).toISOString().slice(0, 10);
  }

  /* Months from start to date: whole months, plus the share of the running month. */
  function monthsBetween(start, date) {
    if (date <= start) return 0;
    const [ys, ms] = start.split('-').map(Number);
    const [yd, md] = date.split('-').map(Number);
    let k = (yd - ys) * 12 + (md - ms);
    if (addMonths(start, k) > date) k--;
    const from = addMonths(start, k);
    return k + daysBetween(from, date) / daysBetween(from, addMonths(start, k + 1));
  }

  const monthlyRate = loan => (loan.ratePeriod === 'year' ? loan.rate / 12 : loan.rate) / 100;

  const byDate = (a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0);

  /* ---------- Interest on the balance (open-ended or with a due date) ---------- */
  function runSimple(loan, payments, asOf) {
    const r = monthlyRate(loan);
    let principal = loan.principal, due = 0, accrued = 0, prev = 0;
    let principalPaid = 0, interestPaid = 0, waived = 0, interestSettled = 0, excess = 0;
    const splits = [];
    const accrueTo = date => {
      const m = monthsBetween(loan.date, date);
      const x = principal * r * (m - prev);
      due += x; accrued += x; prev = m;
    };
    for (const p of payments) {
      if (p.date > asOf) break;
      accrueTo(p.date);
      const toInterest = Math.min(p.amount, Math.round(due));
      const toPrincipal = Math.min(p.amount - toInterest, principal);
      due -= toInterest; if (Math.abs(due) < 1) due = 0;
      principal -= toPrincipal;
      interestSettled += toInterest;
      excess += p.amount - toInterest - toPrincipal;
      if (p.mode === 'waiver') waived += toInterest + toPrincipal;
      else { interestPaid += toInterest; principalPaid += toPrincipal; }
      splits.push({ id: p.id, date: p.date, principal: toPrincipal, interest: toInterest, waiver: p.mode === 'waiver' });
    }
    accrueTo(asOf);
    return { principal, due: Math.round(due), accrued: Math.round(accrued), principalPaid, interestPaid, waived, interestSettled, excess, splits };
  }

  function summarizeSimple(loan, payments, asOf) {
    const now = runSimple(loan, payments, asOf);
    const dueDate = loan.term ? addMonths(loan.date, loan.term) : null;
    const closed = now.principal === 0 && now.due === 0;
    const dues = [];
    let overdueInterest = 0, firstMissed = null;
    for (let k = 1; addMonths(loan.date, k) < asOf; k++) {
      const date = addMonths(loan.date, k);
      const then = runSimple(loan, payments, date);
      dues.push({ date, met: then.interestSettled >= then.accrued });
      overdueInterest = Math.max(0, then.accrued - now.interestSettled);
      if (!firstMissed && then.accrued > now.interestSettled) firstMissed = date;
    }
    let overduePrincipal = 0;
    if (dueDate && dueDate < asOf && now.principal > 0) {
      overduePrincipal = now.principal;
      overdueInterest = now.due;
      if (!firstMissed || dueDate < firstMissed) firstMissed = dueDate;
    }
    let nextDue = null;
    if (!closed) {
      // First monthly date from today on which something is still to be paid.
      for (let k = 1; !nextDue; k++) {
        const date = addMonths(loan.date, k);
        if (date < asOf) continue;
        const then = runSimple(loan, payments, date);
        const amount = Math.max(0, then.accrued - now.interestSettled) + (dueDate && date >= dueDate ? now.principal : 0);
        if (amount > 0) nextDue = { date, amount };
        else if (loan.rate === 0 || date > addMonths(asOf, 2)) break;
      }
    }
    return {
      principalPaid: now.principalPaid, interestPaid: now.interestPaid, waived: now.waived, excess: now.excess,
      principalOutstanding: now.principal, interestOutstanding: now.due,
      overdue: overdueInterest + overduePrincipal, firstMissed, nextDue, dueDate, closed, dues,
      splits: now.splits, schedule: [],
    };
  }

  /* ---------- Fixed instalments: flat rate, or reducing-balance EMI ---------- */
  function buildSchedule(loan) {
    const n = loan.term, P = loan.principal, r = monthlyRate(loan), rows = [];
    let balance = P;
    if (loan.method === 'flat') {
      const totalInterest = Math.round(P * r * n);
      for (let k = 1; k <= n; k++) {
        const principal = k === n ? balance : Math.round(P / n);
        const interest = k === n ? totalInterest - Math.round(totalInterest / n) * (n - 1) : Math.round(totalInterest / n);
        balance -= principal;
        rows.push({ n: k, date: addMonths(loan.date, k), principal, interest });
      }
    } else {
      const emi = r === 0 ? P / n : (P * r) / (1 - Math.pow(1 + r, -n));
      for (let k = 1; k <= n; k++) {
        const interest = Math.round(balance * r);
        const principal = k === n ? balance : Math.min(balance, Math.round(emi) - interest);
        balance -= principal;
        rows.push({ n: k, date: addMonths(loan.date, k), principal, interest });
      }
    }
    return rows;
  }

  function summarizeScheduled(loan, payments, asOf) {
    const schedule = buildSchedule(loan).map(row => ({ ...row, principalLeft: row.principal, interestLeft: row.interest, paidOn: null }));
    let principalPaid = 0, interestPaid = 0, waived = 0, excess = 0;
    const splits = [];
    for (const p of payments) {
      if (p.date > asOf) break;
      let left = p.amount, toP = 0, toI = 0;
      for (const row of schedule) {
        if (!left) break;
        const i = Math.min(left, row.interestLeft); row.interestLeft -= i; left -= i; toI += i;
        const q = Math.min(left, row.principalLeft); row.principalLeft -= q; left -= q; toP += q;
        if ((i || q) && !row.interestLeft && !row.principalLeft) row.paidOn = p.date;
      }
      excess += left;
      if (p.mode === 'waiver') waived += toP + toI;
      else { principalPaid += toP; interestPaid += toI; }
      splits.push({ id: p.id, date: p.date, principal: toP, interest: toI, waiver: p.mode === 'waiver' });
    }
    const owed = row => row.principalLeft + row.interestLeft;
    const late = schedule.filter(row => row.date < asOf && owed(row) > 0);
    const next = schedule.find(row => row.date >= asOf && owed(row) > 0);
    const principalOutstanding = schedule.reduce((s, row) => s + row.principalLeft, 0);
    const interestOutstanding = schedule.reduce((s, row) => s + row.interestLeft, 0);
    return {
      principalPaid, interestPaid, waived, excess, principalOutstanding, interestOutstanding,
      overdue: late.reduce((s, row) => s + owed(row), 0),
      firstMissed: late.length ? late[0].date : null,
      nextDue: next ? { date: next.date, amount: owed(next) } : null,
      dueDate: addMonths(loan.date, loan.term),
      closed: principalOutstanding + interestOutstanding === 0,
      dues: schedule.filter(row => row.date < asOf).map(row => ({ date: row.date, met: !!row.paidOn && row.paidOn <= row.date })),
      splits, schedule,
    };
  }

  function summarize(loan, allPayments, asOf) {
    const payments = [...allPayments].sort(byDate);
    const s = loan.method === 'simple' ? summarizeSimple(loan, payments, asOf) : summarizeScheduled(loan, payments, asOf);
    s.outstanding = s.principalOutstanding + s.interestOutstanding;
    s.received = s.principalPaid + s.interestPaid;
    s.daysLate = s.overdue > 0 && s.firstMissed ? daysBetween(s.firstMissed, asOf) : 0;
    return s;
  }

  const api = { addMonths, daysBetween, monthsBetween, buildSchedule, summarize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(this);
