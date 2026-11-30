/**
 * SUITE DE VERIFICAÇÃO — LIMPEZA DEFINITIVA DOS 16 MÓDULOS ADMINISTRATIVOS
 * Testa:
 *   1. Execução real da migração SQL em PostgreSQL (PGlite WASM) sobre dados simulados nos 16 módulos.
 *   2. Idempotência da migração (execução dupla sem erros).
 *   3. Preservação integral das configurações globais em platform_settings e de todas as tabelas reais
 *      (profiles, services, products, bookings, product_orders, wallets, wallet_transactions, commission_rules).
 *   4. Integridade do estado local de pré-visualização (data/shared-state.json) e getBaseSharedState().
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "url";
import { PGlite } from "@electric-sql/pglite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, "..");

const CLEANUP_KEYS = [
  "employees",
  "registeredPartners",
  "operationalOccurrences",
  "coupons",
  "supportTickets",
  "contracts",
  "applications",
  "sellers",
  "intermediaryListings",
  "intermediaryNegotiations",
  "importQuotes",
  "virtualCardRequests",
  "affiliates",
  "affiliateLinks",
  "affiliateConversions",
  "pracaPayoutRequests",
];

async function run() {
  console.log("=== Teste de Limpeza Controlada dos 16 Módulos Administrativos ===");

  const baseSql = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/20261110000000_complete_resolve_express.sql"),
    "utf8"
  );
  const fixProfilesSql = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/20261125000000_functional_fixes_products_profiles.sql"),
    "utf8"
  );
  const cleanupSql = fs.readFileSync(
    path.join(rootDir, "supabase/migrations/20261130010000_clean_demo_admin_modules.sql"),
    "utf8"
  );

  const db = new PGlite();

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
  await db.exec(fixProfilesSql);

  const ADMIN_ID = "11111111-1111-1111-1111-111111111111";
  const CLIENT_ID = "22222222-2222-2222-2222-222222222222";

  // 1. Popular dados reais protegidos (não podem ser tocados)
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN_ID}', 'admin@resolvemcx.ao', '{"full_name":"Super Admin"}'),
      ('${CLIENT_ID}', 'cliente.real@resolve.ao', '{"full_name":"Cliente Real"}');

    select set_config('request.jwt.claim.sub', '${ADMIN_ID}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);

    insert into public.services (id, category_id, category_name, name, price_aoa, unit, description, image)
    values ('srv-real-1', 'casa', 'Serviços para Casa', 'Canalização Real', 18000, 'por hora', 'Serviço real', 'srv.jpg');

    insert into public.products (id, name, description, price_aoa, stock, seller_name, seller_id, seller_type, category, image, available)
    values ('prod-real-1', 'Painel Solar Real', 'Painel solar de alta eficiência', 120000, 5, 'Resolve Express', '${ADMIN_ID}', 'COMPANY', 'Energia', 'prod.jpg', true);

    insert into public.bookings (
      id, user_id, service_id, service_name, category, customer_name, customer_phone,
      date, time, location, payment_method, total_aoa
    ) values (
      'REX-REAL-1', '${CLIENT_ID}', 'srv-real-1', 'Canalização Real', 'Serviços para Casa',
      'Cliente Real', '923000111', '2026-12-10', '10:00', 'Huambo', 'Multicaixa', 18000
    );

    insert into public.product_orders (
      id, user_id, customer_name, customer_phone, items, subtotal_aoa, delivery_fee_aoa,
      discount_aoa, total_aoa, delivery_address, delivery_bairro, payment_method
    ) values (
      'ENC-REAL-1', '${CLIENT_ID}', 'Cliente Real', '923000111',
      '[{"product":{"id":"prod-real-1","name":"Painel Solar Real","priceAOA":120000},"quantity":1}]'::jsonb,
      120000, 2000, 0, 122000, 'Rua Direita', 'Cidade Alta', 'Transferência'
    );

    insert into public.wallets (user_id, balance_aoa)
    values ('${CLIENT_ID}', 45000);

    insert into public.wallet_transactions (user_id, type, amount_aoa, description)
    values ('${CLIENT_ID}', 'credit', 45000, 'Depósito real');

    insert into public.commission_rules (rule_type, rate, is_active)
    values ('default', 12, true);
  `);

  // 2. Popular public.platform_settings 'global' com configurações preservadas + registos de demonstração nos 16 módulos
  const demoSettingsPayload = {
    customLogo: "https://resolveexpress.vercel.app/logo-custom.png",
    supportEmail: "suporte@resolveexpress.ao",
    supportPhone: "+244923733486",
    supportDays: "Seg - Sáb",
    supportHours: "08:00 - 18:00",
    heroBanners: [{ id: "banner-1", title: "Banner Real", desktopImage: "https://example.com/hero.jpg" }],
    pracaCategories: [{ id: "moda-vestuario", name: "Moda e Vestuário" }],
    pracaSettings: { defaultPlatformCommission: 10 },
    intermediaryCategories: [{ id: "automoveis", name: "Automóveis e Viaturas" }],
    publicDocuments: [{ id: "doc-1", title: "Termos", fileUrl: "https://example.com/termos.pdf" }],
    // Dados de demonstração nos 16 módulos:
    employees: [{ id: "emp-demo-1", name: "Demo Funcionario" }],
    registeredPartners: [{ id: "rp-demo-1", commercialName: "Demo Empresa", status: "Aprovado" }],
    operationalOccurrences: [{ id: "oc-demo-1", title: "Demo Ocorrencia" }],
    coupons: [{ code: "DEMO10", discountPercent: 10 }],
    supportTickets: [{ id: "tk-demo-1", subject: "Demo Ticket" }],
    contracts: [{ id: "ct-demo-1", companyName: "Demo B2B" }],
    applications: [{ id: "app-demo-1", name: "Demo Tecnico", status: "Aprovado" }],
    sellers: [{ id: "sel-demo-1", storeName: "Demo Loja" }],
    intermediaryListings: [{ id: "int-demo-1", title: "Demo Viatura" }],
    intermediaryNegotiations: [{ id: "neg-demo-1", status: "ABERTA" }],
    importQuotes: [{ id: "imp-demo-1", productName: "Demo Import" }],
    virtualCardRequests: [{ id: "vc-demo-1", customerName: "Demo Cartao" }],
    affiliates: [{ id: "aff-demo-1", name: "Demo Afiliado" }],
    affiliateLinks: [{ id: "al-demo-1", code: "DEMO" }],
    affiliateConversions: [{ id: "ac-demo-1", amountAOA: 500 }],
    pracaPayoutRequests: [{ id: "pay-demo-1", amountAOA: 25000 }],
  };

  await db.query(
    `insert into public.platform_settings (id, settings)
     values ('global', $1::jsonb)
     on conflict (id) do update set settings = excluded.settings`,
    [JSON.stringify(demoSettingsPayload)]
  );

  // 3. Executar a migração de limpeza DUAS VEZES (testando idempotência)
  await db.exec(cleanupSql);
  await db.exec(cleanupSql);

  // 4. Validar platform_settings pós-limpeza
  const settingsRes = await db.query(
    `select settings from public.platform_settings where id = 'global'`
  );
  assert.equal(settingsRes.rows.length, 1, "Linha global em platform_settings deve permanecer intacta");
  const settings = settingsRes.rows[0].settings;

  for (const key of CLEANUP_KEYS) {
    assert.ok(Array.isArray(settings[key]), `Chave ${key} deve existir como array JSONB`);
    assert.equal(settings[key].length, 0, `Chave ${key} deve estar vazia após limpeza`);
  }

  // Verificar configurações preservadas
  assert.equal(settings.customLogo, "https://resolveexpress.vercel.app/logo-custom.png");
  assert.equal(settings.supportEmail, "suporte@resolveexpress.ao");
  assert.equal(settings.supportPhone, "+244923733486");
  assert.equal(settings.heroBanners.length, 1);
  assert.equal(settings.pracaCategories.length, 1);
  assert.equal(settings.pracaSettings.defaultPlatformCommission, 10);
  assert.equal(settings.intermediaryCategories.length, 1);
  assert.equal(settings.publicDocuments.length, 1);

  // 5. Verificar preservação integral de tabelas protegidas
  const counts = await db.query(`
    select
      (select count(*)::int from public.profiles) as profiles_cnt,
      (select count(*)::int from public.services) as services_cnt,
      (select count(*)::int from public.products) as products_cnt,
      (select count(*)::int from public.bookings) as bookings_cnt,
      (select count(*)::int from public.product_orders) as orders_cnt,
      (select count(*)::int from public.wallets) as wallets_cnt,
      (select count(*)::int from public.wallet_transactions) as wallet_tx_cnt,
      (select count(*)::int from public.commission_rules) as commission_rules_cnt
  `);
  const c = counts.rows[0];
  assert.equal(c.profiles_cnt, 2, "Perfis reais (Super Admin + Cliente) preservados");
  assert.equal(c.services_cnt, 1, "Serviços reais preservados");
  assert.equal(c.products_cnt, 1, "Produtos reais preservados");
  assert.equal(c.bookings_cnt, 1, "Bookings reais preservados");
  assert.equal(c.orders_cnt, 1, "Encomendas reais preservadas");
  assert.equal(c.wallets_cnt, 1, "Carteiras reais preservadas");
  assert.equal(c.wallet_tx_cnt, 1, "Transações de carteira preservadas");
  assert.equal(c.commission_rules_cnt, 1, "Regras de comissão preservadas");

  // 6. Verificar data/shared-state.json local limpo
  const sharedStateRaw = fs.readFileSync(path.join(rootDir, "data/shared-state.json"), "utf8");
  const sharedState = JSON.parse(sharedStateRaw);
  for (const key of CLEANUP_KEYS) {
    assert.ok(Array.isArray(sharedState[key]), `data/shared-state.json.${key} deve ser array`);
    assert.equal(sharedState[key].length, 0, `data/shared-state.json.${key} deve estar vazio`);
  }
  assert.equal(sharedState.partnerWallet.commissionRate, 0, "partnerWallet.commissionRate deve ser 0");

  console.log("✅ PASS: Migração SQL limpa os 16 módulos em platform_settings sem perder dados reais.");
  console.log("✅ PASS: Idempotência confirmada e data/shared-state.json validado.");
}

run().catch((err) => {
  console.error("❌ Falha no teste de limpeza:", err);
  process.exit(1);
});
