import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const folder = new URL('../supabase/migrations/', import.meta.url);
const existing = '20000000-0000-4000-8000-000000000001';
const next = '20000000-0000-4000-8000-000000000002';

test('Roots registration closes for all site visitors while existing rows remain admin-readable', async () => {
  const db = new PGlite();
  const insert = id => db.query(`
    insert into public.key_roots_registrations
      (id, full_name, organisation, department, attendance, acknowledged)
    values ($1, 'Synthetic test row', 'Other / Invited Guest', 'Test', 'Yes', true)
  `, [id]);
  const rejected = { code: '42501', message: /row-level security/ };
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.jwt() returns jsonb language sql stable
        as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
    `);
    await db.exec(await readFile(new URL('20261129132224_key_roots_registrations.sql', folder), 'utf8'));
    await db.exec('set role anon');
    await insert(existing);
    await db.exec('reset role');
    const [closure] = (await readdir(folder)).filter(name => name.endsWith('_close_roots_2026_registration.sql'));
    assert.ok(closure, 'closure migration exists');
    await db.exec(await readFile(new URL(closure, folder), 'utf8'));

    await db.exec('set role anon');
    await assert.rejects(insert(next), rejected);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(insert(next), rejected);
    assert.equal((await db.query('select id from public.key_roots_registrations')).rows.length, 0);

    await db.exec(`select set_config('request.jwt.claims', '{"email":"gamesandconnectgh@gmail.com"}', false)`);
    assert.deepEqual((await db.query('select id from public.key_roots_registrations')).rows, [{ id: existing }]);
  } finally {
    await db.close();
  }
});
