import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const sql = await readFile(resolve(root, 'supabase.sql'), 'utf8');
export const token = () => randomBytes(32).toString('hex');
export const events = [
  { id: 'skate', title: 'Skate', start: '2026-12-31T20:00', end: '2027-01-01T00:30', place: 'Park, east gate' },
  { id: 'hike', title: 'Hike', dateOptions: ['2026-12-26', '2026-12-28'] },
];
const html = await readFile(resolve(root, 'index.html'), 'utf8');
const sdkUrl = html.match(/src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+)"/)?.[1];
let sdk;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

let db;
after(async () => { if (db) await db.close(); });

async function setupDatabase(schema) {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  await db.exec(schema);
}

export async function database(schema = sql) {
  if (!db) await setupDatabase(schema);
  await db.exec('truncate public.rsvps, private.guests');
  return {
    db,
    anon: (query, params = []) => db.transaction(async (tx) => {
      await tx.exec('set local role anon');
      return (await tx.query(query, params)).rows;
    }),
  };
}

export function saveArgs(overrides = {}) {
  const defaults = [token(), 'skate', 'Sam', 'in', '', []];
  if (Object.hasOwn(overrides, 6)) defaults.push('');
  return defaults.map((value, index) =>
    Object.hasOwn(overrides, index) ? overrides[index] : value);
}

const saveParams = 'p_token => $1, p_event_id => $2, p_name => $3, p_status => $4, p_note => $5, p_date_votes => $6';
export const saveSql = 'select * from public.save_rsvp(' + saveParams + ')';
export const saveChoiceSql = 'select * from public.save_rsvp(' + saveParams + ', p_choice => $7)';
export const claimSql = 'select public.claim_guest($1, $2, $3)';

export async function site(t, fixtures = events) {
  assert.ok(sdkUrl, 'Expected the pinned Supabase SDK in index.html');
  sdk ??= fetch(sdkUrl, { redirect: 'error', signal: AbortSignal.timeout(15000) }).then(async (res) => {
    assert.ok(res.ok, 'Could not load Supabase SDK: ' + res.status);
    return Buffer.from(await res.arrayBuffer());
  });
  const sdkBytes = await sdk;
  const { db, anon } = await database();
  const state = { failSaves: false };
  const server = createServer(async (req, res) => {
    const send = (status, payload, type = 'application/json') => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(type === 'application/json' ? JSON.stringify(payload) : payload);
    };
    try {
      const { pathname } = new URL(req.url, state.url);
      if (pathname === '/') return send(200, html.replace(sdkUrl, '/supabase-sdk.js'), types['.html']);
      if (pathname === '/supabase-sdk.js') return send(200, sdkBytes, types['.js']);
      if (pathname === '/config.js') {
        return send(200, 'window.SUPABASE_CONFIG = ' + JSON.stringify({ url: state.url, key: 'local-test-key' }), types['.js']);
      }
      if (pathname === '/events.js' && fixtures) {
        return send(200, 'window.EVENTS = ' + JSON.stringify(fixtures), types['.js']);
      }
      if (req.method === 'GET' && pathname === '/rest/v1/rsvps') {
        return send(200, await anon('select guest_id, event_id, name, status, note, date_votes, choice from public.rsvps order by guest_id, event_id'));
      }
      if (req.method === 'POST' && pathname.startsWith('/rest/v1/rpc/')) {
        let body = '';
        for await (const chunk of req) body += chunk;
        const args = JSON.parse(body);
        const { p_token, p_event_id, p_name, p_status, p_note, p_date_votes, p_guest_id } = args;
        if (pathname.endsWith('/save_rsvp')) {
          if (state.failSaves) return send(400, { message: 'Forced save failure' });
          const params = [p_token, p_event_id, p_name, p_status, p_note, p_date_votes];
          const hasChoice = Object.hasOwn(args, 'p_choice');
          if (hasChoice) params.push(args.p_choice);
          const [row] = await anon(hasChoice ? saveChoiceSql : saveSql, params);
          return send(200, row);
        }
        if (pathname.endsWith('/claim_guest')) {
          const [row] = await anon(claimSql, [p_token, p_guest_id, p_name]);
          return send(200, row.claim_guest);
        }
      }
      const base = resolve(root);
      const path = resolve(base, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
      if (!path.startsWith(base + sep) || path.toLowerCase() === resolve(base, 'config.js').toLowerCase()) {
        return send(403, 'Forbidden', 'text/plain');
      }
      const data = await readFile(path).catch(() => null);
      return data ? send(200, data, types[extname(path)] || 'application/octet-stream') : send(404, 'Not found', 'text/plain');
    } catch (error) {
      send(400, { message: error.message, code: error.code });
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  state.url = 'http://127.0.0.1:' + server.address().port;
  t.after(() => new Promise((done) => server.close(done)));
  return Object.assign(state, {
    db,
    rows: () => anon('select * from public.rsvps order by event_id, name, guest_id'),
    seed: async (overrides) => (await anon(Object.hasOwn(overrides || {}, 6) ? saveChoiceSql : saveSql, saveArgs(overrides)))[0],
  });
}

export async function page(t, browser, site, storage = {}) {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true,
    timezoneId: 'Asia/Tokyo', serviceWorkers: 'block',
  });
  const errors = [];
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'supabase.co' || url.hostname.endsWith('.supabase.co')) {
      errors.push('Unexpected Supabase request to ' + url.hostname);
      return route.abort();
    }
    if (url.origin !== site.url) {
      errors.push('Unexpected external browser request to ' + url.origin);
      return route.abort();
    }
    return route.continue();
  });
  await context.addInitScript(({ url, storage }) => {
    if (location.origin !== url || sessionStorage.testInitialized) return;
    for (const [key, value] of Object.entries(storage)) localStorage.setItem('holiday_rsvp_' + key, value);
    sessionStorage.testInitialized = 'yes';
  }, { url: site.url, storage });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

export const quick = (page, id) => page.locator('.level').filter({ has: page.locator('a[href="#' + id + '"]') }).locator('.quick');
export const choice = (page, status) => page.locator('.choice.' + status);
export const same = (page) => page.getByRole('heading', { name: 'Are you the same Sam?' });
export const submitName = async (page, name = 'Sam') => {
  await page.locator('#name-input').fill(name);
  await page.locator('#name-input').press('Enter');
};
export const loaded = async (page) => {
  await page.locator('#banner').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#banner-text').textContent(), '');
};
export async function saved(page, action) {
  const result = page.waitForResponse((res) => res.url().endsWith('/rpc/save_rsvp') && res.ok());
  await action();
  await (await result).finished();
  await page.locator('.saving').waitFor({ state: 'hidden' });
}
