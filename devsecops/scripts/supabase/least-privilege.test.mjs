import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { testLeastPrivilege } from './least-privilege-cases.mjs';
import { parse } from 'yaml';
import { hardeningRules } from '../3-2-iac-hardening/policy.mjs';

const scenarioLabels = {
  'signup-role': 'Signup dengan metadata admin — tetap menjadi student',
  'student-own-data': 'Mahasiswa membaca profil dan reservasi sendiri — diizinkan',
  'student-other-data': 'Mahasiswa membaca data orang lain — disembunyikan',
  'student-create-own': 'Mahasiswa membuat reservasi sendiri — diizinkan',
  'student-forge-owner': 'Mahasiswa membuat reservasi atas nama orang lain — ditolak',
  'student-promote': 'Mahasiswa menaikkan role sendiri — ditolak',
  'student-upsert-profile': 'Mahasiswa menyisipkan atau mengganti profil lewat upsert — ditolak',
  'student-decide': 'Mahasiswa menyetujui reservasi sendiri — ditolak',
  'student-edit-other': 'Mahasiswa mengubah reservasi orang lain — ditolak',
  'student-delete-booking': 'Mahasiswa menghapus reservasi — ditolak',
  'student-manage-room': 'Mahasiswa menambah, mengedit, atau menghapus ruangan — ditolak',
  'student-delete-unused-room': 'Mahasiswa menghapus ruangan tanpa riwayat — ditolak',
  'admin-read-decisions-only': 'Admin membaca semua reservasi dan profil sendiri — diizinkan; audit disembunyikan',
  'admin-approve': 'Admin menyetujui reservasi pending — diizinkan',
  'admin-reject': 'Admin menolak reservasi pending dengan alasan — diizinkan',
  'admin-invalid-transition': 'Admin mengubah status di luar alur keputusan — ditolak',
  'admin-no-redecision': 'Admin mengubah keputusan yang sudah diproses — ditolak',
  'admin-no-booking-edit': 'Admin mengubah tujuan/pemilik, menghapus, atau membuat reservasi — ditolak',
  'admin-no-profile-edit': 'Admin mengubah role mahasiswa — ditolak',
  'admin-add-delete-room': 'Admin menambah dan menghapus ruangan tanpa riwayat — diizinkan',
  'admin-no-room-edit': 'Admin mengedit ruangan — ditolak',
  'room-history-retained': 'Admin menghapus ruangan dengan riwayat — ditolak; riwayat tetap utuh',
  'audit-immutable': 'Admin menambah, mengubah, atau menghapus log audit — ditolak',
  'anonymous-no-access': 'Pengunjung tanpa login mengakses tabel aplikasi — tidak mendapat akses',
  'trigger-functions-private': 'Pemanggilan fungsi internal oleh pengguna — dibatasi',
};

test('Supabase least privilege rejects direct SQL bypasses and permits intended workflows', async t => {
  t.diagnostic('Database uji lokal: PGlite. Supabase live tidak diakses.');
  t.diagnostic('Menyiapkan schema, policy lama yang longgar, dan migrasi least privilege.');
  const db = new PGlite({ extensions: { btree_gist } });
  t.after(() => db.close());
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon,authenticated;`);
  await db.exec(readFileSync(new URL('../../../database/supabase/baseline/initial_schema.sql', import.meta.url), 'utf8'));
  // Simulate old permissive policies AND column grants: migration must close both.
  await db.exec(`CREATE POLICY stale_profiles_write ON public.profiles FOR ALL TO authenticated USING(true) WITH CHECK(true);
    GRANT UPDATE(role) ON public.profiles TO authenticated;`);
  await db.exec(readFileSync(new URL('../../../database/supabase/migrations/least_privilege_migration.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../../../database/supabase/tests/schema_smoke_test.sql', import.meta.url), 'utf8'));
  await db.exec('BEGIN');
  let results;
  try {
    results = await testLeastPrivilege(
      { query: (sql, params) => params ? db.query(sql, params) : db.exec(sql) },
      async result => {
        await t.test(scenarioLabels[result.name] || result.name, () => {
          assert.equal(result.status, 'passed', `Aturan tidak terpenuhi (${result.code || 'UNKNOWN'}).`);
        });
      },
    );
  } finally {
    await db.exec('ROLLBACK');
  }
  t.diagnostic(`Skenario database: ${results.filter(r => r.status === 'passed').length}/${results.length} lulus. Transaksi data uji di-rollback.`);
  assert.deepEqual(results.filter(r => r.status !== 'passed'), []);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM auth.users')).rows[0].n, 0);
});

test('all frontend deployment configurations enforce non-root and drop privileges', () => {
  for (const file of ['devsecops/infra/compose/docker-compose.yml','devsecops/infra/compose/docker-compose.staging.yml','devsecops/infra/compose/docker-compose.prod.yml']) {
    const rules = hardeningRules(parse(readFileSync(new URL('../../../' + file, import.meta.url), 'utf8')));
    for (const name of ['NON_ROOT','READ_ONLY','DROP_CAPABILITIES','NO_PRIVILEGE_ESCALATION','NO_HOST_PRIVILEGES']) assert.equal(rules[name], true, `${file}: ${name}`);
  }
  for (const file of ['apps/frontend/Dockerfile','apps/frontend/Dockerfile.slim']) {
    const runtime = readFileSync(new URL('../../../' + file, import.meta.url), 'utf8').split(/^FROM /m).at(-1);
    assert.match(runtime, /^USER 101:101\s*$/m);
  }
});
