// End-to-end test of the Thandal Laa preview with the TEST-ONLY demo accounts.
// Runs against a deployed preview (the dev sandbox cannot reach Supabase). Needs `npm i playwright` where it runs.
// Usage: node run.js <base-url> <vercel-share-token> <out-dir>
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.argv[2];
const SHARE = process.argv[3];
const OUT = process.argv[4] || '/tmp/out';
fs.mkdirSync(OUT, { recursive: true });
const PASS = '123456789';
const results = [];
const errors = [];
const ok = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };

const ist = (d = 0) => { const t = new Date(Date.now() + 5.5 * 3600e3 + d * 864e5); return t.toISOString().slice(0, 10); };

async function ctxFor(browser, phone) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 860 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${page.url()} :: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 500 && r.url().startsWith(BASE)) errors.push(`${r.status()} ${r.url()}`); });
  const orig = page.goto.bind(page);
  page.goto = async (u, o) => { const r = await orig(u, o); await page.waitForLoadState('networkidle').catch(() => {}); return r; };
  await page.goto(`${BASE}/?_vercel_share=${SHARE}`);
  return { ctx, page };
}
async function login(page, who) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name=email]', `demo.${who}@example.com`);
  await page.fill('input[name=password]', PASS);
  await Promise.all([page.waitForURL((u) => /^\/(app|me|onboarding)/.test(u.pathname), { timeout: 30000 }), page.click('form:has(input[name=email]) .btn')]);
  await page.waitForLoadState('networkidle').catch(() => {});
}
async function shot(page, name) { await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 60, fullPage: true }); }
async function submitForm(page, formSel) {
  const form = page.locator(formSel).first();
  await form.locator('button[type=submit], .btn').last().click();
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1200);
}
const msgs = async (page) => (await page.locator('.msg').allTextContents()).join(' | ');

(async () => {
  const browser = await chromium.launch();
  let borrowerId, loanId;
  try {
    // ---------- Anonymous screens ----------
    for (const phone of [false, true]) {
      const { ctx, page } = await ctxFor(browser, phone);
      for (const p of ['/login', '/signup', '/forgot-password']) {
        const r = await page.goto(BASE + p);
        ok(`${phone ? 'phone' : 'desktop'} ${p} loads`, r.status() === 200, String(r.status()));
        await shot(page, `${phone ? 'phone' : 'desk'}-anon${p.replace(/\//g, '-')}`);
      }
      const artVisible = await page.goto(BASE + '/login').then(() => page.locator('.auth-art').isVisible());
      ok(`${phone ? 'phone' : 'desktop'} login brand panel ${phone ? 'hidden' : 'shown'}`, artVisible === !phone);
      await ctx.close();
    }
    {
      const { ctx, page } = await ctxFor(browser, false);
      await page.goto(BASE + '/login');
      await page.fill('input[name=email]', 'demo.admin@example.com');
      await page.fill('input[name=password]', 'wrong-password');
      await submitForm(page, 'form:has(input[name=email])');
      ok('wrong password is refused', /wrong|தவறு/i.test(await msgs(page)) && page.url().includes('/login'), await msgs(page));
      const r = await page.goto(BASE + '/app');
      ok('signed-out user is sent to login', page.url().includes('/login'), page.url());
      await ctx.close();
    }

    // ---------- Admin: register borrower + create loan ----------
    {
      const { ctx, page } = await ctxFor(browser, false);
      await login(page, 'admin');
      ok('admin login lands in agency area', new URL(page.url()).pathname.startsWith('/app'), page.url());
      ok('desktop shows sidebar', await page.locator('aside.side').isVisible());
      ok('desktop hides phone tab bar', !(await page.locator('nav.tabbar').isVisible()));
      ok('dashboard shows hero card', await page.locator('.hero').isVisible());
      await shot(page, 'desk-admin-dashboard');

      await page.goto(`${BASE}/app/borrowers?q=9000000011`);
      let link = page.locator('.list a[href^="/app/borrowers/"]').first();
      if (await link.count()) {
        borrowerId = (await link.getAttribute('href')).split('/').pop();
        ok('demo borrower Kavitha already registered', true, borrowerId);
      } else {
        await page.goto(`${BASE}/app/borrowers/new`);
        await shot(page, 'desk-admin-borrower-new');
        await page.fill('input[name=full_name]', 'Kavitha R (demo)');
        await page.fill('input[name=mobile]', '9000000011');
        await page.fill('input[name=village]', 'Demo Nagar');
        const agentOpt = await page.locator('select[name=assigned_agent_id] option', { hasText: /agent/i }).first().getAttribute('value');
        if (agentOpt) await page.selectOption('select[name=assigned_agent_id]', agentOpt);
        await submitForm(page, 'form:has(input[name=full_name])');
        const m = page.url().match(/\/app\/borrowers\/([0-9a-f-]{36})/);
        if (m) borrowerId = m[1];
        else {
          await page.goto(`${BASE}/app/borrowers?q=9000000011`);
          link = page.locator('.list a[href^="/app/borrowers/"]').first();
          if (await link.count()) borrowerId = (await link.getAttribute('href')).split('/').pop();
        }
        ok('admin registers borrower Kavitha R (demo)', !!borrowerId, `${page.url()} ${await msgs(page)}`);
      }
      // Loan: create once
      await page.goto(`${BASE}/app/loans?q=9000000011`);
      const loanLink = page.locator('.list a[href^="/app/loans/"]').first();
      if (await loanLink.count()) {
        loanId = (await loanLink.getAttribute('href')).split('/').pop();
        ok('demo loan for Kavitha already exists', true, loanId);
      } else if (borrowerId) {
        await page.goto(`${BASE}/app/loans/new?borrower=${borrowerId}`);
        await shot(page, 'desk-admin-loan-new');
        await page.selectOption('select[name=loan_type]', 'standard');
        await page.fill('input[name=principal]', '10000');
        await page.selectOption('select[name=frequency]', 'weekly');
        await page.fill('input[name=installment_count]', '10');
        await page.fill('input[name=disbursed_on]', ist(-14));
        await page.fill('input[name=first_due_date]', ist(-7));
        await page.fill('input[name=interest_rate_percent]', '10');
        const agentOpt = await page.locator('select[name=assigned_agent_id] option', { hasText: /agent/i }).first().getAttribute('value').catch(() => null);
        if (agentOpt) await page.selectOption('select[name=assigned_agent_id]', agentOpt);
        await submitForm(page, 'form:has(input[name=principal])');
        const m = page.url().match(/\/app\/loans\/([0-9a-f-]{36})/);
        loanId = m?.[1];
        ok('admin creates weekly loan ₹10,000 for Kavitha', !!loanId, `${page.url()} ${await msgs(page)}`);
      }
      if (loanId) {
        await page.goto(`${BASE}/app/loans/${loanId}`);
        ok('loan page shows the schedule', (await page.content()).includes('10,000') || (await page.content()).includes('10000'));
        await shot(page, 'desk-admin-loan-detail');
      }
      for (const p of ['/app/loans', '/app/loans?due=1', '/app/borrowers', '/app/collections', '/app/penalties', '/app/settlements', '/app/agents', '/app/settings']) {
        const r = await page.goto(BASE + p);
        ok(`admin desktop ${p} loads`, r.status() === 200 && !(await page.locator('.msg.error').count()), `${r.status()} ${await msgs(page)}`);
        await shot(page, `desk-admin${p.replace(/[/?=]/g, '-')}`);
      }
      if (borrowerId) { await page.goto(`${BASE}/app/borrowers/${borrowerId}`); await shot(page, 'desk-admin-borrower-detail'); }
      await ctx.close();
    }

    // ---------- Agent on a phone: collect + settle ----------
    {
      const { ctx, page } = await ctxFor(browser, true);
      await login(page, 'agent');
      ok('agent login lands in agency area', new URL(page.url()).pathname.startsWith('/app'), page.url());
      ok('phone shows bottom tab bar', await page.locator('nav.tabbar').isVisible());
      ok('phone hides sidebar', !(await page.locator('aside.side').isVisible()));
      await shot(page, 'phone-agent-dashboard');
      // Kavitha drops off the due list once the instalments due so far are paid, so this only checks the list renders.
      ok('agent due list card renders', (await page.locator('.card .cardtitle').count()) > 0);
      // Quick collect search
      const sb = page.locator('.searchbox');
      if (await sb.count()) {
        await sb.pressSequentially('Kavitha', { delay: 60 });
        // One match is picked straight away (.picked); several show a pick list.
        await page.locator('.picked, .picklist').first().waitFor({ timeout: 10000 }).catch(() => {});
        ok('quick collect finds Kavitha by name', (await page.locator('.picked, .picklist').first().textContent().catch(() => '')).includes('Kavitha'));
        await shot(page, 'phone-agent-quick-search');
      }
      if (loanId) {
        await page.goto(`${BASE}/app/loans/${loanId}`);
        await shot(page, 'phone-agent-loan-before');
        const amt = page.locator('form:has(input[name=amount]) input[name=amount]').first();
        await amt.fill('1100');
        await page.locator('form:has(input[name=amount]) fieldset.chips label', { hasText: /cash/i }).first().click().catch(() => {});
        await submitForm(page, 'form:has(input[name=amount])');
        await page.locator('.msg.ok, .msg.error').first().waitFor({ timeout: 10000 }).catch(() => {});
        const m = await msgs(page);
        ok('agent records ₹1,100 cash collection', /recorded|saved|பதிவ|success|✓/i.test(m) || (await page.locator('.msg.ok, .donebox').count()) > 0, m);
        await page.goto(`${BASE}/app/loans/${loanId}`);
        await shot(page, 'phone-agent-loan-after');
      }
      await page.goto(`${BASE}/app/settlements`);
      await shot(page, 'phone-agent-settlements');
      const boxes = page.locator('input[name=collection]');
      const n = await boxes.count();
      if (n) {
        for (let i = 0; i < n; i++) if (!(await boxes.nth(i).isChecked())) await boxes.nth(i).check().catch(() => {});
        await page.waitForTimeout(400);
        await submitForm(page, 'form:has(input[name=collection])');
        ok('agent submits cash settlement', (await page.locator('.msg.ok').count()) > 0 || !(await page.locator('.msg.error').count()), await msgs(page));
        await shot(page, 'phone-agent-settlements-after');
      } else ok('agent has unsettled collections to settle', false, 'no collection checkboxes');
      for (const p of ['/app/more', '/app/loans?due=1', '/app/borrowers', '/app/collections']) {
        const r = await page.goto(BASE + p);
        ok(`agent phone ${p} loads`, r.status() === 200 && !(await page.locator('.msg.error').count()), String(r.status()));
        await shot(page, `phone-agent${p.replace(/[/?=]/g, '-')}`);
      }
      ok('agent cannot open Settings', await page.goto(BASE + '/app/settings').then(async () => !(await page.locator('form:has(input[name=name])').count())));
      await ctx.close();
    }

    // ---------- Admin on a phone: dashboard + settlement queue ----------
    {
      const { ctx, page } = await ctxFor(browser, true);
      await login(page, 'admin');
      await shot(page, 'phone-admin-dashboard');
      await page.goto(BASE + '/app/settlements');
      await shot(page, 'phone-admin-settlements');
      await page.goto(BASE + '/app/more');
      await shot(page, 'phone-admin-more');
      await page.locator('.menu > summary').click();
      await page.waitForTimeout(300);
      await shot(page, 'phone-admin-menu');
      ok('phone menu opens with language and theme', await page.locator('.menupanel').isVisible());
      await ctx.close();
    }

    // ---------- Borrower: approve link, see loan ----------
    for (const phone of [true, false]) {
      const { ctx, page } = await ctxFor(browser, phone);
      await login(page, 'borrower');
      ok(`borrower login lands in borrower area (${phone ? 'phone' : 'desktop'})`, new URL(page.url()).pathname.startsWith('/me'), page.url());
      await page.goto(BASE + '/me/agencies');
      const approve = page.locator('form:has(input[name=decision][value=approve]) .btn, form:has(input[name=decision][value=approve]) button').first();
      if (await approve.count()) {
        await approve.click();
        await page.locator('.msg.ok, .msg.error').first().waitFor({ timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(1500);
        await page.goto(BASE + '/me/agencies');
        ok('borrower approves Demo Agency link', (await page.locator('.badge.ok').count()) > 0, await msgs(page));
      }
      await shot(page, `${phone ? 'phone' : 'desk'}-borrower-agencies`);
      await page.goto(BASE + '/me/loans');
      const txt = await page.locator('main').textContent();
      ok(`borrower sees own loan (${phone ? 'phone' : 'desktop'})`, (await page.locator('.list a[href^="/me/loans/"]').count()) > 0, txt.slice(0, 120));
      await shot(page, `${phone ? 'phone' : 'desk'}-borrower-loans`);
      const l = page.locator('.list a[href^="/me/loans/"]').first();
      if (await l.count()) { await l.click(); await page.waitForTimeout(800); await shot(page, `${phone ? 'phone' : 'desk'}-borrower-loan-detail`); }
      for (const p of ['/me', '/me/notifications']) { const r = await page.goto(BASE + p); ok(`borrower ${p} loads`, r.status() === 200, String(r.status())); await shot(page, `${phone ? 'phone' : 'desk'}-borrower${p.replace(/\//g, '-')}`); }
      ok('borrower cannot open agency area', await page.goto(BASE + '/app').then(() => !new URL(page.url()).pathname.startsWith('/app')), page.url());
      await ctx.close();
    }

    // ---------- Dark theme + Tamil ----------
    {
      const { ctx, page } = await ctxFor(browser, true);
      await login(page, 'agent');
      await page.locator('.menu > summary').click();
      await page.locator('.menupanel button[name=theme][value=dark]').click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 10000 }).catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      ok('dark theme applies', (await page.locator('html').getAttribute('data-theme')) === 'dark');
      await shot(page, 'phone-agent-dashboard-dark');
      await page.locator('.menu > summary').click();
      if (!(await page.locator('.menupanel').isVisible())) await page.locator('.menu > summary').click();
      await page.locator('.menupanel button[name=lang][value=ta]').click();
      await page.waitForFunction(() => document.documentElement.lang === 'ta', null, { timeout: 10000 }).catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      ok('Tamil switches the page language', (await page.locator('html').getAttribute('lang')) === 'ta');
      await shot(page, 'phone-agent-dashboard-tamil-dark');
      // reset for the people who log in next
      for (const [n, v] of [['lang', 'en'], ['theme', 'system']]) {
        if (!(await page.locator('.menupanel').isVisible())) await page.locator('.menu > summary').click();
        await page.locator(`.menupanel button[name=${n}][value=${v}]`).click();
        await page.waitForTimeout(1500);
        await page.waitForLoadState('networkidle').catch(() => {});
      }
      await ctx.close();
    }
  } catch (e) {
    ok('test run finished without a crash', false, e.stack);
  }
  await browser.close();
  ok('no uncaught page errors or server 5xx', errors.length === 0, errors.slice(0, 10).join(' || '));
  const passed = results.filter((r) => r.ok).length;
  fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ passed, total: results.length, loanId, borrowerId, results }, null, 1));
  console.log(`\nRESULT ${passed}/${results.length} passed`);
})();
