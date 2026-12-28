import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, after, test } from 'node:test';
import { transpileModule, ModuleKind, JsxEmit } from 'typescript';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server.js';
import { renderToStaticMarkup } from 'react-dom/server';

const root = new URL('../', import.meta.url);
const source = await readFile(new URL('lib/analytics.ts', root), 'utf8');
const helperUrl = 'data:text/javascript;base64,' + Buffer.from(transpileModule(source, {
  compilerOptions: { module: ModuleKind.ESNext },
}).outputText).toString('base64');
const helpers = await import(helperUrl);
const db = new PGlite();
const admin = JSON.stringify({ email: 'admin@example.com' });
const migration = await readFile(new URL('supabase/migration_analytics.sql', root), 'utf8');

async function asRole(role, claims, operation) {
  await db.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
  await db.exec(`SET ROLE ${role}`);
  try { return await operation(); } finally { await db.exec('RESET ROLE'); }
}

async function report(category = 'projects') {
  return asRole('authenticated', JSON.parse(admin), async () => {
    const result = await db.query('SELECT analytics_report($1, $2, $3) AS report', [
      '2026-12-27T15:00:00Z', '2026-12-28T14:00:00Z', category,
    ]);
    return result.rows[0].report;
  });
}

before(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS
      $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE AS
      $$ SELECT coalesce(auth.jwt()->>'email', '') = 'admin@example.com' $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    CREATE TABLE projects (id UUID PRIMARY KEY, project_key TEXT UNIQUE, title TEXT);
    CREATE TABLE logs (slug TEXT PRIMARY KEY, title TEXT);
    CREATE TABLE site_settings (key TEXT PRIMARY KEY, value JSONB);
    GRANT SELECT ON projects, logs, site_settings TO authenticated;
    -- Reproduce the old serial-id table, including one anonymous historical row.
    CREATE TABLE page_views (id BIGSERIAL PRIMARY KEY, path TEXT NOT NULL, referrer TEXT, created_at TIMESTAMPTZ DEFAULT now());
    INSERT INTO page_views(path, created_at) VALUES ('/portfolio/old', '2026-12-28T01:00:00Z');
  `);
  await db.exec(migration);
});

after(async () => { await db.close(); });

test('calendar ranges use Korean midnight across UTC date and year boundaries', () => {
  const now = new Date('2026-12-31T15:05:00Z');
  assert.equal(helpers.getAnalyticsRange('day', now).start, '2026-12-31T15:00:00.000Z');
  assert.equal(helpers.getAnalyticsRange('week', now).start, '2026-12-25T15:00:00.000Z');
  assert.equal(helpers.getAnalyticsRange('month', now).start, '2026-12-02T15:00:00.000Z');
  assert.equal(helpers.getAnalyticsRange('year', new Date('2024-02-29T03:00:00Z')).start, '2023-02-28T15:00:00.000Z');
  assert.equal(helpers.getAnalyticsRange('half-year', new Date('2026-08-31T03:00:00Z')).start, '2026-02-28T15:00:00.000Z');
  assert.equal(helpers.getAnalyticsPeriod(['year']), 'month');
  assert.equal(helpers.getAnalyticsCategory('invalid'), 'projects');
});

test('tracking normalizes Korean paths and strips queries while excluding unsafe routes', () => {
  assert.equal(helpers.normalizeAnalyticsPath('/portfolio/%EA%B8%80%EB%B0%A9/?utm_source=test'), '/portfolio/글방');
  for (const value of ['/admin', '/admin/login', '/%61dmin/login', '/api/track', '//evil.test', '/\\evil.test', '/log/%2Fadmin', '/log/%00', '/log/%E0', null]) {
    assert.equal(helpers.normalizeAnalyticsPath(value), null, String(value));
  }
  assert.equal(helpers.externalAnalyticsReferrer('https://google.com/search?q=private#token', 'https://site.test'), 'https://google.com');
  assert.equal(helpers.externalAnalyticsReferrer('https://site.test/about', 'https://site.test'), null);
  assert.equal(helpers.externalAnalyticsReferrer('javascript:alert(1)', 'https://site.test'), null);
});

test('migration keeps historical rows unassigned and can be reapplied without changing the start date', async () => {
  const first = (await db.query("SELECT value FROM site_settings WHERE key = 'analytics_tracking'")).rows[0].value;
  await db.exec(migration);
  const row = (await db.query('SELECT visitor_id FROM page_views')).rows[0];
  assert.equal(row.visitor_id, null);
  assert.deepEqual((await db.query("SELECT value FROM site_settings WHERE key = 'analytics_tracking'")).rows[0].value, first);
});

test('database aggregation deduplicates visitors, merges encoded/legacy links, and separates rankings', async () => {
  await db.exec(`
    TRUNCATE page_views;
    INSERT INTO projects VALUES ('11111111-1111-4111-8111-111111111111', '글방', '글방 프로젝트');
    INSERT INTO logs VALUES ('first-post', '첫 개발일지');
    INSERT INTO page_views(path, visitor_id, referrer, created_at) VALUES
      ('/portfolio/11111111-1111-4111-8111-111111111111', NULL, NULL, '2026-12-28T01:00:00Z'),
      ('/portfolio/%EA%B8%80%EB%B0%A9', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://google.com/search?q=old', '2026-12-28T02:00:00Z'),
      ('/portfolio/글방/', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'https://google.com', '2026-12-28T03:00:00Z'),
      ('/log/first-post', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL, '2026-12-28T04:00:00Z'),
      ('/portfolio', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', NULL, '2026-12-28T05:00:00Z'),
      ('/', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', NULL, '2026-12-27T15:00:00Z'),
      ('/about', NULL, NULL, '2026-12-27T14:59:59Z'),
      ('/contact', NULL, NULL, '2026-12-28T14:00:00Z'),
      ('/admin/login', NULL, NULL, '2026-12-28T02:00:00Z');
  `);
  const projects = await report();
  assert.equal(projects.views, 6);
  assert.equal(projects.visitors, 2);
  assert.equal(projects.tracked_views, 5);
  assert.deepEqual(projects.ranking, [{ path: '/portfolio/글방', title: '글방 프로젝트', views: 3, visitors: 1 }]);
  assert.equal(projects.sources.find(item => item.source === 'google.com').views, 2);
  const logs = await report('logs');
  assert.equal(logs.visitors, 2, 'category only changes ranking, not the site-wide totals');
  assert.equal(logs.ranking[0].title, '첫 개발일지');
  assert.equal(logs.ranking.length, 1);
  const all = await report('all');
  assert.equal(all.ranking.length, 4);
  assert.equal(all.ranking[0].views, 3);
});

test('aggregation counts beyond the old 10,000-row limit and returns only ten ranked pages', async () => {
  await db.exec(`
    TRUNCATE page_views;
    INSERT INTO page_views(path, visitor_id, created_at)
      SELECT '/portfolio/item-' || (n % 12), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, '2026-12-28T01:00:00Z'::timestamptz
      FROM generate_series(1, 10005) n;
  `);
  const result = await report();
  assert.equal(result.views, 10005);
  assert.equal(result.visitors, 1);
  assert.equal(result.ranking.length, 10);
  assert.equal(result.ranking[0].views, 834);
});

test('anonymous and non-admin users cannot read analytics; anonymous inserts support old serial ids', async () => {
  await asRole('anon', {}, async () => {
    await assert.rejects(db.query('SELECT * FROM page_views'), /permission denied/);
    await assert.rejects(db.query("SELECT analytics_report(now() - interval '1 day', now(), 'all')"), /permission denied/);
    await db.query('INSERT INTO page_views(path, visitor_id) VALUES ($1, $2)', ['/', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc']);
    await assert.rejects(db.query("INSERT INTO page_views(path, visitor_id) VALUES ('/admin/login', gen_random_uuid())"), /row-level security/);
    // The old app must continue collecting unassigned views between SQL and app deployment.
    await db.query("INSERT INTO page_views(path) VALUES ('/')");
  });
  await asRole('authenticated', { email: 'stranger@example.com' }, async () => {
    assert.equal((await db.query('SELECT * FROM page_views')).rows.length, 0);
    await assert.rejects(db.query("SELECT analytics_report(now() - interval '1 day', now(), 'all')"), /Admin access required/);
  });
  await asRole('authenticated', JSON.parse(admin), async () => {
    await assert.rejects(db.query("INSERT INTO page_views(path, visitor_id) VALUES ('/', gen_random_uuid())"), /row-level security/);
    await assert.rejects(db.query("SELECT analytics_report(now() - interval '400 days', now(), 'all')"), /Invalid analytics/);
  });
});

test('empty periods return zeros and empty lists rather than errors or invented visitor counts', async () => {
  await db.exec('TRUNCATE page_views');
  const result = await report();
  assert.equal(result.visitors, 0);
  assert.equal(result.views, 0);
  assert.deepEqual(result.ranking, []);
  assert.deepEqual(result.sources, []);
});

async function importAppModule(path, replacements = []) {
  let text = await readFile(new URL(path, root), 'utf8');
  text = text.replace("import './analytics.css';", '');
  text = text.replace("import { createClient } from '@/lib/supabase/server';", 'const createClient = async () => globalThis.__analyticsSupabase;');
  text = text.replace("import { isAdminUser } from '@/lib/isAdminUser';", "const isAdminUser = email => email === 'admin@example.com';");
  text = text.replaceAll("from '@/lib/analytics'", `from '${helperUrl}'`);
  for (const [from, to] of replacements) text = text.replace(from, to);
  const compiled = transpileModule(text, { compilerOptions: { module: ModuleKind.ESNext, jsx: JsxEmit.ReactJSX } }).outputText
    .replaceAll('from "react/jsx-runtime"', `from '${import.meta.resolve('react/jsx-runtime')}'`)
    .replaceAll("from 'next/server'", `from '${import.meta.resolve('next/server.js')}'`)
    .replaceAll("from 'lucide-react'", `from '${import.meta.resolve('lucide-react')}'`);
  return import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
}

test('tracking endpoint reuses the visitor cookie, excludes admins, and reports invalid requests and storage failures', async () => {
  const inserted = [];
  let email = null;
  let storeError = null;
  globalThis.__analyticsSupabase = {
    auth: { getUser: async () => ({ data: { user: email ? { email } : null } }) },
    from: () => ({ insert: async row => { inserted.push(row); return { error: storeError }; } }),
  };
  const { POST } = await importAppModule('app/api/track/route.ts');
  const request = (body, headers = {}) => new NextRequest('https://site.test/api/track', {
    method: 'POST', body: JSON.stringify(body), headers: { origin: 'https://site.test', ...headers },
  });
  const first = await POST(request({ path: '/portfolio/test', referrer: 'https://google.com?q=private' }));
  assert.equal(first.status, 200);
  const cookie = first.cookies.get('huni-visitor');
  assert.ok(cookie.value);
  assert.match(first.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(first.headers.get('set-cookie'), /Secure/i);
  assert.equal(inserted[0].referrer, 'https://google.com');
  await POST(request({ path: '/about' }, { cookie: `huni-visitor=${cookie.value}` }));
  assert.equal(inserted[0].visitor_id, inserted[1].visitor_id);
  email = 'admin@example.com';
  await POST(request({ path: '/' }));
  assert.equal(inserted.length, 2);
  email = null;
  assert.equal((await POST(request({ path: '/admin/login' }))).status, 400);
  assert.equal((await POST(request({ path: '/' }, { origin: 'https://evil.test' }))).status, 403);
  assert.equal((await POST(request(null))).status, 400);
  storeError = { code: 'TEST_STORAGE_ERROR' };
  assert.equal((await POST(request({ path: '/' }))).status, 503);
  delete globalThis.__analyticsSupabase;
});

test('dashboard renders the shared filters, real content titles, and honest states for historical data and errors', async () => {
  let data = {
    views: 17, visitors: 2, tracked_views: 7, tracking_started_at: '2026-12-28T00:00:00Z',
    ranking: [{ path: '/portfolio/test', title: '테스트 프로젝트', views: 12, visitors: 2 }], sources: [],
  };
  let error = null;
  let email = 'admin@example.com';
  let args;
  globalThis.__analyticsSupabase = {
    auth: { getUser: async () => ({ data: { user: { email } } }) },
    rpc: async (_, input) => { args = input; return { data, error }; },
  };
  const { default: Page } = await importAppModule('app/admin/analytics/page.tsx', [
    ["import { redirect } from 'next/navigation';", 'const redirect = path => { throw new Error(`redirect:${path}`); };'],
    ["import Link from 'next/link';", `import { createElement } from '${import.meta.resolve('react')}'; const Link = props => createElement('a', props, props.children);`],
  ]);
  let html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  assert.equal(args.category, 'projects');
  assert.match(html, /訪問者|방문자 수/);
  assert.match(html, /많이 본 콘텐츠/);
  assert.match(html, /테스트 프로젝트/);
  assert.match(html, /방문자를 구분할 수 없는 과거 기록/);
  assert.match(html, /period=year/);
  assert.match(html, /category=logs/);
  assert.match(html, /최근 30일/);
  data = { ...data, visitors: 0, tracked_views: 0 };
  html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ period: 'week', category: 'logs' }) }));
  assert.match(html, /—/);
  assert.equal(args.category, 'logs');
  assert.match(html, /최근 7일/);
  data = null;
  error = { code: 'PGRST202' };
  html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve({}) }));
  assert.match(html, /방문자 통계 설정이 필요/);
  email = 'stranger@example.com';
  await assert.rejects(Page({ searchParams: Promise.resolve({}) }), /redirect:\/admin\/login/);
  delete globalThis.__analyticsSupabase;
});
