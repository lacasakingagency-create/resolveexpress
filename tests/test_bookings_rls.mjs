/**
 * REAL POSTGRESQL RLS TEST SUITE FOR public.bookings (PGlite WASM)
 * Tests non-superuser roles (`authenticated`, `anon`) with real RLS policies,
 * triggers, and `INSERT ... RETURNING *` semantics.
 */
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const baseSqlPath = path.join(
  __dirname,
  "../supabase/migrations/20261110000000_complete_resolve_express.sql"
);
const fixSqlPath = path.join(
  __dirname,
  "../supabase/migrations/20261130000000_fix_bookings_rls.sql"
);

const baseSql = fs.readFileSync(baseSqlPath, "utf8");
const fixSql = fs.readFileSync(fixSqlPath, "utf8");

const db = new PGlite();

const results = [];
function record(name, passed, details) {
  results.push({ name, passed, details });
  console.log(`${passed ? "✅ PASS" : "❌ FAIL"}: ${name}${details ? ` — ${details}` : ""}`);
}

async function runAsRole(role, subUuid, jwtRole, fn) {
  await db.exec("begin;");
  try {
    if (subUuid) {
      await db.exec(`select set_config('request.jwt.claim.sub', '${subUuid}', true);`);
    } else {
      await db.exec(`select set_config('request.jwt.claim.sub', '', true);`);
    }
    await db.exec(`select set_config('request.jwt.claim.role', '${jwtRole}', true);`);
    await db.exec(`set local role ${role};`);
    const out = await fn();
    await db.exec("commit;");
    return out;
  } catch (err) {
    await db.exec("rollback;");
    throw err;
  }
}

async function main() {
  // Setup auth & storage schemas matching Supabase
  await db.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (
      id uuid primary key default gen_random_uuid(),
      email text unique,
      raw_user_meta_data jsonb default '{}'::jsonb,
      created_at timestamptz default now()
    );
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object(
        'sub', nullif(current_setting('request.jwt.claim.sub', true), ''),
        'role', nullif(current_setting('request.jwt.claim.role', true), '')
      );
    $$;

    create schema if not exists storage;
    create table if not exists storage.buckets (
      id text primary key,
      name text,
      public boolean default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table if not exists storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text,
      owner uuid,
      created_at timestamptz default now()
    );
    create or replace function storage.foldername(name text) returns text[] language plpgsql as $$
    begin
      return string_to_array(name, '/');
    end;
    $$;
    create publication supabase_realtime;
  `);

  await db.exec(baseSql);
  await db.exec(fixSql);

  // Supabase grants schema usage to anon and authenticated by default
  await db.exec(`
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
  `);

  const ADMIN_ID = "11111111-1111-1111-1111-111111111111";
  const USER_A = "22222222-2222-2222-2222-222222222222";
  const USER_B = "33333333-3333-3333-3333-333333333333";

  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN_ID}', 'admin@resolvemcx.ao', '{"full_name":"Admin"}'),
      ('${USER_A}', 'clienteA@resolve.ao', '{"full_name":"Cliente A"}'),
      ('${USER_B}', 'clienteB@resolve.ao', '{"full_name":"Cliente B"}');

    insert into public.services (id, category_id, category_name, name, price_aoa, unit, description, image)
    values ('limp-casa', 'casa', 'Serviços para Casa', 'Limpeza Doméstica', 15000, 'por serviço', 'Limpeza completa', 'img.jpg');
  `);

  // Test 1: Authenticated user inserting with matching user_id + RETURNING *
  try {
    const res = await runAsRole("authenticated", USER_A, "authenticated", () =>
      db.query(
        `insert into public.bookings (
          id, user_id, service_id, service_name, category, customer_name, customer_phone,
          date, time, location, payment_method, total_aoa
        ) values (
          'REX-2026-000101', $1, 'limp-casa', 'Limpeza Doméstica', 'Serviços para Casa',
          'Cliente A', '923000111', '2026-12-01', '09:00', 'Huambo', 'Dinheiro', 999999
        ) returning id, user_id, status, payment_status, total_aoa;`,
        [USER_A]
      )
    );
    const row = res.rows[0];
    record(
      "Authenticated INSERT with matching user_id + RETURNING *",
      row?.id === "REX-2026-000101" && row?.user_id === USER_A && Number(row?.total_aoa) === 15000,
      `total_aoa enforced to ${row?.total_aoa}`
    );
  } catch (err) {
    record("Authenticated INSERT with matching user_id + RETURNING *", false, err.message);
  }

  // Test 2: Authenticated user omitting/passing NULL user_id + RETURNING *
  try {
    const res = await runAsRole("authenticated", USER_A, "authenticated", () =>
      db.query(
        `insert into public.bookings (
          id, user_id, service_id, service_name, category, customer_name, customer_phone,
          date, time, location, payment_method, total_aoa
        ) values (
          'REX-2026-000102', null, 'limp-casa', 'Limpeza Doméstica', 'Serviços para Casa',
          'Cliente A', '923000111', '2026-12-01', '10:00', 'Huambo', 'Dinheiro', 15000
        ) returning id, user_id;`
      )
    );
    const row = res.rows[0];
    record(
      "Authenticated INSERT with NULL user_id auto-bound to auth.uid() + RETURNING *",
      row?.id === "REX-2026-000102" && row?.user_id === USER_A,
      `user_id=${row?.user_id}`
    );
  } catch (err) {
    record("Authenticated INSERT with NULL user_id auto-bound to auth.uid() + RETURNING *", false, err.message);
  }

  // Test 3: Authenticated user spoofing another user's user_id MUST be blocked by RLS
  let spoofBlocked = false;
  let spoofMsg = "";
  try {
    await runAsRole("authenticated", USER_A, "authenticated", () =>
      db.query(
        `insert into public.bookings (
          id, user_id, service_id, service_name, category, customer_name, customer_phone,
          date, time, location, payment_method, total_aoa
        ) values (
          'REX-2026-SPOOF', $1, 'limp-casa', 'Limpeza Doméstica', 'Serviços para Casa',
          'Impostor', '923000111', '2026-12-01', '11:00', 'Huambo', 'Dinheiro', 15000
        ) returning id;`,
        [USER_B]
      )
    );
  } catch (err) {
    spoofBlocked = /row-level security/i.test(err.message);
    spoofMsg = err.message;
  }
  record("Authenticated INSERT spoofing another user_id blocked by RLS", spoofBlocked, spoofMsg);

  // Test 4: Unauthenticated anon INSERT MUST be blocked (even with NULL or valid UUID)
  let anonBlocked = false;
  let anonMsg = "";
  try {
    await runAsRole("anon", null, "anon", () =>
      db.query(
        `insert into public.bookings (
          id, user_id, service_id, service_name, category, customer_name, customer_phone,
          date, time, location, payment_method, total_aoa
        ) values (
          'REX-2026-ANON', $1, 'limp-casa', 'Limpeza Doméstica', 'Serviços para Casa',
          'Anon', '923000000', '2026-12-01', '12:00', 'Huambo', 'Dinheiro', 15000
        ) returning id;`,
        [USER_A]
      )
    );
  } catch (err) {
    anonBlocked = /permission denied|row-level security/i.test(err.message);
    anonMsg = err.message;
  }
  record("Anon unauthenticated INSERT blocked", anonBlocked, anonMsg);

  // Test 5: Cross-user SELECT isolation (USER_B cannot read USER_A's bookings)
  try {
    const resB = await runAsRole("authenticated", USER_B, "authenticated", () =>
      db.query(`select id from public.bookings;`)
    );
    const resA = await runAsRole("authenticated", USER_A, "authenticated", () =>
      db.query(`select id from public.bookings order by id;`)
    );
    record(
      "Cross-user SELECT isolation on bookings",
      resB.rows.length === 0 && resA.rows.length === 2,
      `USER_B rows=${resB.rows.length}, USER_A rows=${resA.rows.length}`
    );
  } catch (err) {
    record("Cross-user SELECT isolation on bookings", false, err.message);
  }

  // Test 6: Authenticated customer owns update on their booking + proof_of_payment
  try {
    const upd = await runAsRole("authenticated", USER_A, "authenticated", () =>
      db.query(
        `update public.bookings
         set payment_details = '{"uiPaymentStatus":"Pago"}'::jsonb
         where id = 'REX-2026-000101'
         returning id, user_id, payment_status;`
      )
    );
    record(
      "Authenticated owner UPDATE payment_details + RETURNING *",
      upd.rows[0]?.id === "REX-2026-000101" && upd.rows[0]?.payment_status === "Pendente",
      "tampering trigger preserved payment_status='Pendente'"
    );
  } catch (err) {
    record("Authenticated owner UPDATE payment_details + RETURNING *", false, err.message);
  }

  // Test 7: Super Admin can SELECT & INSERT booking for customer
  try {
    const adminSel = await runAsRole("authenticated", ADMIN_ID, "authenticated", () =>
      db.query(`select id from public.bookings order by id;`)
    );
    const adminIns = await runAsRole("authenticated", ADMIN_ID, "authenticated", () =>
      db.query(
        `insert into public.bookings (
          id, user_id, service_id, service_name, category, customer_name, customer_phone,
          date, time, location, payment_method, total_aoa
        ) values (
          'REX-2026-ADMIN', $1, 'limp-casa', 'Limpeza Doméstica', 'Serviços para Casa',
          'Cliente A', '923000111', '2026-12-02', '14:00', 'Huambo', 'Dinheiro', 15000
        ) returning id, user_id;`,
        [USER_A]
      )
    );
    record(
      "Super Admin SELECT all and INSERT booking for customer",
      adminSel.rows.length === 2 && adminIns.rows[0]?.user_id === USER_A,
      `visible bookings=${adminSel.rows.length}`
    );
  } catch (err) {
    record("Super Admin SELECT all and INSERT booking for customer", false, err.message);
  }

  const passed = results.filter((r) => r.passed).length;
  console.log(`\nBookings RLS Suite: ${passed}/${results.length} passed`);
  if (passed !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal test error:", err);
  process.exit(1);
});
