// Builds the Canna Cabana web smoke summary (same layout as the manual QA report)
// from Playwright's JSON results. Usage: node scripts/cc-report.mjs [results.json] [outDir]
// Writes: <outDir>/cc-summary.html, cc-summary.md and cc-summary.json
import fs from 'node:fs';
import path from 'node:path';

const resultsFile = process.argv[2] || 'test-results/results.json';
const outDir = process.argv[3] || 'cc-report';
const cases = JSON.parse(fs.readFileSync(new URL('../data/cannacabana-web-cases.json', import.meta.url)));
const PROVINCES = ['Alberta', 'Manitoba', 'Saskatchewan', 'Ontario', 'British Columbia'];
const FLOWS = ['Account', 'Catalog', 'Store locator', 'Pricing', 'Elite exclusives', 'Cart pricing', 'Store switching', 'Checkout'];
// Cases that stay manual by design (sign-up needs a new account and an email OTP each time; confirmed with QA).
const MANUAL = new Set(['Web-01', 'Web-02', 'Web-03', 'Web-04', 'Web-05']);
const MANUAL_NOTE = 'Stays manual: needs a new account and email OTP each time';
// Why a case that is not automated yet is planned, by flow.
const PLANNED_NOTE = {
  'Cart pricing': 'Next batch: Elite membership in the cart (/pages/elite)',
  Checkout: 'Next batch: opening checkout and Express Delivery (nothing is filled in or ordered)',
};
const notRun = (c) => MANUAL.has(c.id)
  ? { status: 'Manual', error: '', note: MANUAL_NOTE }
  : { status: 'Planned next', error: '', note: PLANNED_NOTE[c.flow] || 'Next batch' };

// Collect results by Test Case ID (the test title starts with it, e.g. "Web-16 ...")
const byId = {};
const walk = (suite) => {
  for (const s of suite.suites || []) walk(s);
  for (const spec of suite.specs || []) {
    const m = spec.title.match(/\b(Web-\d{2})\b/);
    if (!m) continue;
    for (const t of spec.tests || []) {
      const last = (t.results || []).at(-1);
      let status = 'Planned next';
      const blocked = (t.annotations || []).some(a => a.type === 'skip' && /blocked by/i.test(a.description || ''));
      if (blocked) status = 'Blocked (bot check)';
      else if (t.status === 'skipped' || !last) status = 'Planned next';
      else if (t.status === 'expected') status = 'Passed';
      else if (t.status === 'flaky') status = 'Passed';
      else status = 'Failed';
      const err = last?.error?.message?.split('\n')[0]?.replace(/\u001b\[[0-9;]*m/g, '') || '';
      const note = (t.annotations || []).map(a => a.description).filter(Boolean).join('; ');
      if (status === 'Planned next') continue; // placeholder (e.g. test.fixme): described by notRun() below
      byId[m[1]] = { status, error: err.slice(0, 200), note, duration: last?.duration || 0 };
    }
  }
};
const raw = fs.existsSync(resultsFile) ? JSON.parse(fs.readFileSync(resultsFile)) : { suites: [] };
walk(raw);

const rows = cases.map(c => ({ ...c, ...(byId[c.id] || notRun(c)) }));
const count = (list) => ({
  cases: list.length,
  passed: list.filter(r => r.status === 'Passed').length,
  failed: list.filter(r => r.status === 'Failed').length,
  blocked: list.filter(r => r.status === 'Blocked (bot check)').length,
  manual: list.filter(r => r.status === 'Manual').length,
  planned: list.filter(r => r.status === 'Planned next').length,
  get pending() { return this.manual + this.planned; }, // kept for older readers of cc-summary.json
});
const total = count(rows);
const byProvince = PROVINCES.map(p => ({ name: p, ...count(rows.filter(r => r.province === p)) }));
const byFlow = FLOWS.map(f => ({ name: f, ...count(rows.filter(r => r.flow === f)) })).filter(x => x.cases);
const failed = rows.filter(r => r.status === 'Failed');
const runAt = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'cc-summary.json'), JSON.stringify({ runAt, total, byProvince, byFlow, failed, rows }, null, 1));

// Markdown / plain text (for Teams and email body)
const md = [
  `**Canna Cabana web smoke tests: ${runAt}**`,
  ``,
  `Automated: ${total.cases - total.pending} of ${total.cases} cases. Passed: ${total.passed}. Failed: ${total.failed}. Blocked by bot check: ${total.blocked}. Manual by design: ${total.manual}. Planned next: ${total.planned}.`,
  ``,
  `| Province | Cases | Passed | Failed | Blocked | Manual | Planned |`, `|---|---|---|---|---|---|---|`,
  ...byProvince.map(x => `| ${x.name} | ${x.cases} | ${x.passed} | ${x.failed} | ${x.blocked} | ${x.manual} | ${x.planned} |`),
  ``,
  `| Flow | Cases | Passed | Failed | Blocked | Manual | Planned |`, `|---|---|---|---|---|---|---|`,
  ...byFlow.map(x => `| ${x.name} | ${x.cases} | ${x.passed} | ${x.failed} | ${x.blocked} | ${x.manual} | ${x.planned} |`),
  ...(failed.length ? ['', '**Failed**', ...failed.map(r => `- ${r.id} ${r.flow}, ${r.province}: ${r.error}`)] : []),
].join('\n');
fs.writeFileSync(path.join(outDir, 'cc-summary.md'), md + '\n');

// HTML report (black text, grey tables)
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tbl = (head, body) => `<table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Canna Cabana Web Smoke Tests</title>
<style>body{font-family:Helvetica,Arial,sans-serif;color:#000;max-width:1000px;margin:24px auto;padding:0 16px;font-size:14px}
h1{font-size:22px;margin-bottom:4px}h2{font-size:16px;margin-top:28px}.sub{color:#444}
.k{display:inline-block;margin:12px 24px 0 0}.k b{display:block;font-size:26px}
table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #BFBFBF;padding:6px 8px;text-align:left;vertical-align:top}th{background:#E7E6E6}</style></head><body>
<h1>Canna Cabana Web Smoke Tests</h1><div class="sub">Automated run: ${esc(runAt)} · Site: cannacabana.com (read-only: no orders, payments or account changes)</div>
<div><span class="k"><b>${total.cases}</b>Test cases</span><span class="k"><b>${total.passed}</b>Passed</span><span class="k"><b>${total.failed}</b>Failed</span><span class="k"><b>${total.blocked}</b>Blocked by bot check</span><span class="k"><b>${total.manual}</b>Manual (by design)</span><span class="k"><b>${total.planned}</b>Planned next</span></div>
<h2>Results by province</h2>${tbl(['Province', 'Cases', 'Passed', 'Failed', 'Blocked', 'Manual', 'Planned'], byProvince.map(x => [x.name, x.cases, x.passed, x.failed, x.blocked, x.manual, x.planned]))}
<h2>Results by flow</h2>${tbl(['Flow', 'Cases', 'Passed', 'Failed', 'Blocked', 'Manual', 'Planned'], byFlow.map(x => [x.name, x.cases, x.passed, x.failed, x.blocked, x.manual, x.planned]))}
${failed.length ? `<h2>Failed</h2>${tbl(['Case ID', 'Flow', 'Province', 'Error'], failed.map(r => [r.id, r.flow, r.province, r.error]))}` : ''}
<h2>Detailed test cases</h2>${tbl(['Case ID', 'Flow', 'Province', 'Persona', 'Scenario / expected result', 'Status', 'Notes'], rows.map(r => [r.id, r.flow, r.province, r.persona, r.scenario, r.status, r.status === 'Failed' ? r.error : r.note]))}
</body></html>`;
fs.writeFileSync(path.join(outDir, 'cc-summary.html'), html);
console.log(md);
