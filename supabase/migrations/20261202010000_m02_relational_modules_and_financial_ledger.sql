-- ==============================================================================
-- RESOLVE EXPRESS — MIGRAÇÃO M03–M09 MODELO RELACIONAL DEFINITIVO & LEDGER
-- Projeto: eqpgzfmtwuaimiuzaotd.supabase.co
-- Objetivo:
--   Criar a estrutura relacional normalizada para eliminar dependência operacional
--   do JSONB em platform_settings sem duplicar perfis existentes:
--   - Catálogo e moradas: service_categories, user_addresses
--   - Encomendas e histórico: product_order_items, product_order_events, booking_events
--   - Financeiro, cupões e comissões: payments, coupons, coupon_redemptions,
--     affiliates, affiliate_links, commission_ledger, payout_requests
--   - Parceiros/RH/B2B: extensão de partner_profiles, employees,
--     partner_applications, b2b_contracts
--   - Suporte & Operação: support_tickets, support_ticket_messages,
--     support_ticket_internal_notes (RLS isolada), operational_occurrences
--   - Importação, Cartões & Intermediação: import_quotes, virtual_card_requests,
--     intermediary_listings, intermediary_negotiations
--   - Auditoria imutável: admin_audit_logs
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. CATEGORIAS DE SERVIÇOS E MORADAS DE UTILIZADOR
-- ------------------------------------------------------------------------------
create table if not exists public.service_categories (
  id text primary key,
  name text not null,
  slug text unique,
  short_description text,
  icon text default 'Wrench',
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.service_categories enable row level security;
drop policy if exists "Categorias ativas visíveis para todos" on public.service_categories;
drop policy if exists "Admins gerem service_categories" on public.service_categories;

create policy "Categorias ativas visíveis para todos"
  on public.service_categories for select
  using (is_active = true or public.is_staff() or public.is_service_role());

create policy "Admins gerem service_categories"
  on public.service_categories for all
  using (public.is_admin() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

create table if not exists public.user_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Casa',
  province text not null default 'Huambo',
  municipio text not null default 'Huambo',
  bairro text not null,
  address text not null,
  reference text,
  is_default boolean not null default false,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_user_addresses_user on public.user_addresses (user_id);
alter table public.user_addresses enable row level security;
drop policy if exists "Utilizador gere as próprias moradas" on public.user_addresses;

create policy "Utilizador gere as próprias moradas"
  on public.user_addresses for all
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role())
  with check (auth.uid() = user_id or public.is_staff() or public.is_service_role());

-- ------------------------------------------------------------------------------
-- 2. EXTENSÃO DE partner_profiles (UNIFICAÇÃO PARCEIROS + VENDEDORES PRAÇA)
--    Evita tabela separada duplicada "sellers".
-- ------------------------------------------------------------------------------
alter table public.partner_profiles
  add column if not exists partner_type text not null default 'BUSINESS_PARTNER'
    check (partner_type in ('BUSINESS_PARTNER', 'PRACA_SELLER', 'SERVICE_PARTNER')),
  add column if not exists store_name text,
  add column if not exists store_slug text,
  add column if not exists bank_name text,
  add column if not exists iban text,
  add column if not exists pickup_address text,
  add column if not exists is_praca_approved boolean not null default false,
  add column if not exists legacy_code text;

create index if not exists idx_partner_profiles_type_verified
  on public.partner_profiles (partner_type, is_verified);

-- ------------------------------------------------------------------------------
-- 3. NORMALIZAÇÃO DE ITENS DE ENCOMENDA E EVENTOS DE AUDITORIA OPERACIONAL
-- ------------------------------------------------------------------------------
create table if not exists public.product_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.product_orders(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  partner_id uuid references public.partner_profiles(id) on delete set null,
  seller_code text,
  seller_name text,
  quantity integer not null check (quantity > 0),
  unit_price_aoa numeric(14,2) not null check (unit_price_aoa >= 0),
  line_total_aoa numeric(14,2) not null check (line_total_aoa >= 0),
  product_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_order_items_order on public.product_order_items (order_id);
create index if not exists idx_order_items_partner on public.product_order_items (partner_id);
create index if not exists idx_order_items_product on public.product_order_items (product_id);

alter table public.product_order_items enable row level security;
drop policy if exists "Cliente vendedor e staff veem itens da encomenda" on public.product_order_items;
drop policy if exists "Sistema insere product_order_items" on public.product_order_items;

create policy "Cliente vendedor e staff veem itens da encomenda"
  on public.product_order_items for select
  using (
    public.is_staff()
    or public.is_service_role()
    or partner_id = auth.uid()
    or exists (
      select 1 from public.product_orders o
      where o.id = order_id and o.user_id = auth.uid()
    )
  );

create policy "Sistema insere product_order_items"
  on public.product_order_items for insert
  with check (
    public.is_staff()
    or public.is_service_role()
    or exists (
      select 1 from public.product_orders o
      where o.id = order_id and o.user_id = auth.uid()
    )
  );

create table if not exists public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id text not null references public.bookings(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null default 'STATUS_CHANGE',
  from_status text,
  to_status text,
  note text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_booking_events_booking on public.booking_events (booking_id, created_at desc);
alter table public.booking_events enable row level security;
drop policy if exists "Envolvidos consultam booking_events" on public.booking_events;
drop policy if exists "Staff e envolvidos inserem booking_events" on public.booking_events;

create policy "Envolvidos consultam booking_events"
  on public.booking_events for select
  using (
    public.is_staff()
    or public.is_service_role()
    or exists (
      select 1 from public.bookings b
      where b.id = booking_id and (b.user_id = auth.uid() or b.partner_id = auth.uid())
    )
  );

create policy "Staff e envolvidos inserem booking_events"
  on public.booking_events for insert
  with check (
    public.is_staff()
    or public.is_service_role()
    or exists (
      select 1 from public.bookings b
      where b.id = booking_id and (b.user_id = auth.uid() or b.partner_id = auth.uid())
    )
  );

create table if not exists public.product_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.product_orders(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  from_status text,
  to_status text not null,
  note text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_product_order_events_order on public.product_order_events (order_id, created_at desc);
alter table public.product_order_events enable row level security;
drop policy if exists "Envolvidos consultam product_order_events" on public.product_order_events;
drop policy if exists "Staff e sistema inserem product_order_events" on public.product_order_events;

create policy "Envolvidos consultam product_order_events"
  on public.product_order_events for select
  using (
    public.is_staff()
    or public.is_service_role()
    or exists (
      select 1 from public.product_orders o
      where o.id = order_id and o.user_id = auth.uid()
    )
    or exists (
      select 1 from public.product_order_items i
      where i.order_id = order_id and i.partner_id = auth.uid()
    )
  );

create policy "Staff e sistema inserem product_order_events"
  on public.product_order_events for insert
  with check (public.is_staff() or public.is_service_role());

-- ------------------------------------------------------------------------------
-- 4. PAGAMENTOS, CUPÕES, AFILIADOS, LEDGER DE COMISSÕES E LEVANTAMENTOS
-- ------------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  target_type text not null check (target_type in ('BOOKING', 'PRODUCT_ORDER', 'WALLET_TOPUP', 'B2B_INVOICE')),
  target_id text not null,
  method text not null,
  amount_aoa numeric(14,2) not null check (amount_aoa > 0),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'UNDER_REVIEW', 'CONFIRMED', 'REJECTED', 'REFUNDED')),
  external_reference text,
  proof_path text,
  idempotency_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_payments_target on public.payments (target_type, target_id);
create index if not exists idx_payments_user_status on public.payments (user_id, status, created_at desc);

alter table public.payments enable row level security;
drop policy if exists "Cliente ve e inicia os seus pagamentos" on public.payments;
drop policy if exists "Cliente submete pagamento pendente" on public.payments;
drop policy if exists "Apenas admin confirma ou rejeita pagamentos" on public.payments;

create policy "Cliente ve e inicia os seus pagamentos"
  on public.payments for select
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Cliente submete pagamento pendente"
  on public.payments for insert
  with check (
    (auth.uid() = user_id and status in ('PENDING', 'UNDER_REVIEW'))
    or public.is_admin()
    or public.is_service_role()
  );

create policy "Apenas admin confirma ou rejeita pagamentos"
  on public.payments for update
  using (public.is_admin() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text,
  discount_type text not null check (discount_type in ('PERCENT', 'FIXED_AOA')),
  discount_value numeric(14,2) not null check (discount_value > 0),
  min_order_aoa numeric(14,2) not null default 0 check (min_order_aoa >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  applies_to text not null default 'ALL' check (applies_to in ('ALL', 'SERVICES', 'PRODUCTS')),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint chk_coupons_usage check (max_uses is null or used_count <= max_uses)
);

create index if not exists idx_coupons_code_upper on public.coupons (upper(code));
alter table public.coupons enable row level security;
drop policy if exists "Staff e admin gerem coupons" on public.coupons;
create policy "Staff e admin gerem coupons"
  on public.coupons for all
  using (public.is_staff() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('BOOKING', 'PRODUCT_ORDER')),
  target_id text not null,
  discount_aoa numeric(14,2) not null check (discount_aoa >= 0),
  created_at timestamptz not null default timezone('utc'::text, now()),
  constraint uq_coupon_target unique (coupon_id, target_type, target_id)
);

alter table public.coupon_redemptions enable row level security;
drop policy if exists "Utilizador consulta seus resgates de cupão" on public.coupon_redemptions;
drop policy if exists "Apenas sistema regista coupon_redemptions" on public.coupon_redemptions;

create policy "Utilizador consulta seus resgates de cupão"
  on public.coupon_redemptions for select
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Apenas sistema regista coupon_redemptions"
  on public.coupon_redemptions for insert
  with check (public.is_admin() or public.is_service_role());

-- RPC segura de validação de cupão para clientes sem expor toda a tabela coupons
create or replace function public.validate_coupon_code(
  p_code text,
  p_target_scope text default 'ALL',
  p_order_subtotal numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c public.coupons%rowtype;
  v_discount numeric := 0;
begin
  if p_code is null or length(trim(p_code)) = 0 then
    return jsonb_build_object('valid', false, 'error', 'Código de cupão em falta.');
  end if;

  select * into v_c
  from public.coupons
  where upper(code) = upper(trim(p_code))
  limit 1;

  if not found or not v_c.is_active then
    return jsonb_build_object('valid', false, 'error', 'Cupão inválido ou inativo.');
  end if;

  if v_c.starts_at is not null and v_c.starts_at > timezone('utc'::text, now()) then
    return jsonb_build_object('valid', false, 'error', 'Este cupão ainda não iniciou validade.');
  end if;

  if v_c.expires_at is not null and v_c.expires_at < timezone('utc'::text, now()) then
    return jsonb_build_object('valid', false, 'error', 'Este cupão já expirou.');
  end if;

  if v_c.max_uses is not null and v_c.used_count >= v_c.max_uses then
    return jsonb_build_object('valid', false, 'error', 'Limite de utilizações do cupão atingido.');
  end if;

  if v_c.applies_to <> 'ALL' and v_c.applies_to <> upper(coalesce(p_target_scope, 'ALL')) then
    return jsonb_build_object('valid', false, 'error', 'Este cupão não se aplica a este tipo de pedido.');
  end if;

  if coalesce(p_order_subtotal, 0) < v_c.min_order_aoa then
    return jsonb_build_object('valid', false, 'error', 'Valor mínimo do pedido não atingido para este cupão.');
  end if;

  if v_c.discount_type = 'PERCENT' then
    v_discount := round((coalesce(p_order_subtotal, 0) * least(100, v_c.discount_value)) / 100.0, 2);
  else
    v_discount := least(coalesce(p_order_subtotal, 0), v_c.discount_value);
  end if;

  return jsonb_build_object(
    'valid', true,
    'coupon_id', v_c.id,
    'code', v_c.code,
    'discount_type', v_c.discount_type,
    'discount_value', v_c.discount_value,
    'discount_aoa', greatest(0, v_discount)
  );
end;
$$;

revoke execute on function public.validate_coupon_code(text, text, numeric) from public;
grant execute on function public.validate_coupon_code(text, text, numeric) to anon, authenticated, service_role;

-- Afiliados e Links
create table if not exists public.affiliates (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  affiliate_code text not null unique,
  display_name text not null,
  phone text,
  commission_rate numeric(5,2) not null default 5.00 check (commission_rate >= 0 and commission_rate <= 50),
  bank_name text,
  payout_iban text,
  account_holder text,
  status text not null default 'ACTIVE' check (status in ('PENDING', 'ACTIVE', 'SUSPENDED')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.affiliates enable row level security;
drop policy if exists "Afiliado consulta o proprio perfil e staff ve todos" on public.affiliates;
drop policy if exists "Afiliado cria ou atualiza dados bancarios proprios" on public.affiliates;

create policy "Afiliado consulta o proprio perfil e staff ve todos"
  on public.affiliates for select
  using (auth.uid() = profile_id or public.is_staff() or public.is_service_role());

create policy "Afiliado cria ou atualiza dados bancarios proprios"
  on public.affiliates for all
  using (auth.uid() = profile_id or public.is_admin() or public.is_service_role())
  with check (auth.uid() = profile_id or public.is_admin() or public.is_service_role());

create table if not exists public.affiliate_links (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  target_type text not null check (target_type in ('PRACA_PRODUCT', 'SERVICE', 'CATEGORY', 'GENERAL')),
  target_id text,
  target_title text,
  slug text not null unique,
  target_url text,
  clicks_count integer not null default 0 check (clicks_count >= 0),
  conversions_count integer not null default 0 check (conversions_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_affiliate_links_affiliate on public.affiliate_links (affiliate_id);
alter table public.affiliate_links enable row level security;
drop policy if exists "Afiliado gere os seus links" on public.affiliate_links;
create policy "Afiliado gere os seus links"
  on public.affiliate_links for all
  using (
    public.is_staff()
    or public.is_service_role()
    or exists (select 1 from public.affiliates a where a.id = affiliate_id and a.profile_id = auth.uid())
  )
  with check (
    public.is_admin()
    or public.is_service_role()
    or exists (select 1 from public.affiliates a where a.id = affiliate_id and a.profile_id = auth.uid())
  );

-- Ledger de Comissões (Append-only)
create table if not exists public.commission_ledger (
  id uuid primary key default gen_random_uuid(),
  beneficiary_user_id uuid not null references public.profiles(id) on delete restrict,
  beneficiary_type text not null check (beneficiary_type in ('SELLER', 'AFFILIATE', 'PARTNER', 'PLATFORM')),
  source_type text not null check (source_type in ('PRODUCT_ORDER', 'BOOKING', 'IMPORT', 'INTERMEDIARY')),
  source_id text not null,
  gross_amount_aoa numeric(14,2) not null check (gross_amount_aoa >= 0),
  rate_pct numeric(5,2) not null check (rate_pct >= 0 and rate_pct <= 100),
  commission_aoa numeric(14,2) not null check (commission_aoa >= 0),
  net_amount_aoa numeric(14,2) not null check (net_amount_aoa >= 0),
  entry_type text not null check (entry_type in ('CREDIT', 'REVERSAL', 'PAYOUT_LOCK', 'PAYOUT_SETTLED')),
  status text not null default 'PENDING' check (status in ('PENDING', 'AVAILABLE', 'REVERSED', 'PAID')),
  idempotency_key text not null unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_commission_ledger_beneficiary on public.commission_ledger (beneficiary_user_id, status, created_at desc);
create index if not exists idx_commission_ledger_source on public.commission_ledger (source_type, source_id);

alter table public.commission_ledger enable row level security;
drop policy if exists "Beneficiario ve o seu commission_ledger" on public.commission_ledger;
drop policy if exists "Apenas sistema insere commission_ledger" on public.commission_ledger;

create policy "Beneficiario ve o seu commission_ledger"
  on public.commission_ledger for select
  using (auth.uid() = beneficiary_user_id or public.is_staff() or public.is_service_role());

create policy "Apenas sistema insere commission_ledger"
  on public.commission_ledger for insert
  with check (public.is_admin() or public.is_service_role());

-- Pedidos de Levantamento (Unificado para Seller / Affiliate / Partner)
create table if not exists public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  request_code text not null unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  requester_type text not null check (requester_type in ('SELLER', 'AFFILIATE', 'PARTNER_COMPANY', 'PROFESSIONAL')),
  amount_aoa numeric(14,2) not null check (amount_aoa > 0),
  method text not null default 'TRANSFERENCIA_BANCARIA',
  bank_name text,
  iban text not null,
  account_holder text,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED')),
  processed_by uuid references public.profiles(id) on delete set null,
  processed_at timestamptz,
  proof_path text,
  rejection_reason text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_payout_requests_user_status on public.payout_requests (user_id, status, created_at desc);
alter table public.payout_requests enable row level security;
drop policy if exists "Titular consulta seus levantamentos e admin gere todos" on public.payout_requests;
drop policy if exists "Titular submete pedido pendente" on public.payout_requests;
drop policy if exists "Apenas admin processa payout_requests" on public.payout_requests;

create policy "Titular consulta seus levantamentos e admin gere todos"
  on public.payout_requests for select
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Titular submete pedido pendente"
  on public.payout_requests for insert
  with check (
    (auth.uid() = user_id and status = 'PENDING')
    or public.is_admin()
    or public.is_service_role()
  );

create policy "Apenas admin processa payout_requests"
  on public.payout_requests for update
  using (public.is_admin() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

-- ------------------------------------------------------------------------------
-- 5. RECURSOS HUMANOS, CANDIDATURAS E CONTRATOS B2B
-- ------------------------------------------------------------------------------
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  employee_code text unique,
  full_name text not null,
  email text,
  phone text,
  department text,
  role_title text not null,
  city text default 'Huambo',
  nif text,
  hire_date date,
  base_salary_aoa numeric(14,2) check (base_salary_aoa is null or base_salary_aoa >= 0),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'TERMINATED')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.employees enable row level security;
drop policy if exists "Funcionario ve os proprios dados e admin gere todos" on public.employees;
drop policy if exists "Admin gere employees" on public.employees;

create policy "Funcionario ve os proprios dados e admin gere todos"
  on public.employees for select
  using (auth.uid() = profile_id or public.is_staff() or public.is_service_role());

create policy "Admin gere employees"
  on public.employees for all
  using (public.is_admin() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

create table if not exists public.partner_applications (
  id uuid primary key default gen_random_uuid(),
  application_code text not null unique,
  applicant_user_id uuid not null references public.profiles(id) on delete cascade,
  application_type text not null check (application_type in ('PROFESSIONAL', 'BUSINESS_PARTNER', 'PRACA_SELLER', 'AFFILIATE')),
  full_name text not null,
  company_name text,
  nif text,
  phone text not null,
  email text,
  city text default 'Huambo',
  skills jsonb not null default '[]'::jsonb,
  experience_summary text,
  documents jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING' check (status in ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_partner_applications_user_status on public.partner_applications (applicant_user_id, status);
alter table public.partner_applications enable row level security;
drop policy if exists "Candidato ve proprias candidaturas e staff ve todas" on public.partner_applications;
drop policy if exists "Candidato submete candidatura" on public.partner_applications;
drop policy if exists "Apenas admin decide candidaturas" on public.partner_applications;

create policy "Candidato ve proprias candidaturas e staff ve todas"
  on public.partner_applications for select
  using (auth.uid() = applicant_user_id or public.is_staff() or public.is_service_role());

create policy "Candidato submete candidatura"
  on public.partner_applications for insert
  with check (
    (auth.uid() = applicant_user_id and status = 'PENDING')
    or public.is_admin()
    or public.is_service_role()
  );

create policy "Apenas admin decide candidaturas"
  on public.partner_applications for update
  using (public.is_admin() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

create table if not exists public.b2b_contracts (
  id uuid primary key default gen_random_uuid(),
  contract_code text not null unique,
  company_partner_id uuid references public.partner_profiles(id) on delete set null,
  client_name text not null,
  client_nif text,
  contact_email text,
  contact_phone text,
  monthly_value_aoa numeric(14,2) not null default 0 check (monthly_value_aoa >= 0),
  start_date date,
  end_date date,
  sla_terms jsonb not null default '{}'::jsonb,
  status text not null default 'ACTIVE' check (status in ('DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED', 'CANCELLED')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.b2b_contracts enable row level security;
drop policy if exists "Admin e empresa titular consultam b2b_contracts" on public.b2b_contracts;
drop policy if exists "Admin gere b2b_contracts" on public.b2b_contracts;

create policy "Admin e empresa titular consultam b2b_contracts"
  on public.b2b_contracts for select
  using (auth.uid() = company_partner_id or public.is_staff() or public.is_service_role());

create policy "Admin gere b2b_contracts"
  on public.b2b_contracts for all
  using (public.is_admin() or public.is_service_role())
  with check (public.is_admin() or public.is_service_role());

-- ------------------------------------------------------------------------------
-- 6. SUPORTE AO CLIENTE (COM ISOLAMENTO FÍSICO DE NOTAS INTERNAS) & OPERAÇÃO
-- ------------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  assigned_to uuid references public.profiles(id) on delete set null,
  related_type text,
  related_id text,
  category text not null default 'Dúvidas gerais',
  subject text not null,
  priority text not null default 'NORMAL' check (priority in ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  status text not null default 'OPEN' check (status in ('OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_support_tickets_user_status on public.support_tickets (user_id, status, created_at desc);
alter table public.support_tickets enable row level security;
drop policy if exists "Cliente ve e abre seus tickets" on public.support_tickets;
drop policy if exists "Cliente cria ticket proprio" on public.support_tickets;
drop policy if exists "Staff gere support_tickets" on public.support_tickets;

create policy "Cliente ve e abre seus tickets"
  on public.support_tickets for select
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Cliente cria ticket proprio"
  on public.support_tickets for insert
  with check (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Staff gere support_tickets"
  on public.support_tickets for update
  using (public.is_staff() or public.is_service_role())
  with check (public.is_staff() or public.is_service_role());

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  sender_role text not null default 'CLIENT',
  body text not null,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_support_messages_ticket on public.support_ticket_messages (ticket_id, created_at asc);
alter table public.support_ticket_messages enable row level security;
drop policy if exists "Dono do ticket e staff leem mensagens" on public.support_ticket_messages;
drop policy if exists "Dono do ticket e staff enviam mensagens" on public.support_ticket_messages;

create policy "Dono do ticket e staff leem mensagens"
  on public.support_ticket_messages for select
  using (
    public.is_staff()
    or public.is_service_role()
    or exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid())
  );

create policy "Dono do ticket e staff enviam mensagens"
  on public.support_ticket_messages for insert
  with check (
    public.is_staff()
    or public.is_service_role()
    or exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid())
  );

-- ISOLAMENTO FÍSICO DE NOTAS INTERNAS DE SUPORTE (NUNCA VISÍVEL AO CLIENTE)
create table if not exists public.support_ticket_internal_notes (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  note text not null,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_support_internal_notes_ticket on public.support_ticket_internal_notes (ticket_id, created_at desc);
alter table public.support_ticket_internal_notes enable row level security;
drop policy if exists "Apenas staff autorizado acede a notas internas" on public.support_ticket_internal_notes;

create policy "Apenas staff autorizado acede a notas internas"
  on public.support_ticket_internal_notes for all
  using (public.is_staff() or public.is_service_role())
  with check (public.is_staff() or public.is_service_role());

create table if not exists public.operational_occurrences (
  id uuid primary key default gen_random_uuid(),
  occurrence_code text not null unique,
  booking_id text references public.bookings(id) on delete set null,
  reported_by uuid references public.profiles(id) on delete set null,
  assigned_to uuid references public.profiles(id) on delete set null,
  category text not null default 'RECLAMACAO_CAMPO',
  severity text not null default 'MEDIUM' check (severity in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  title text not null,
  description text not null,
  fleet_unit text,
  status text not null default 'OPEN' check (status in ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED')),
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.operational_occurrences enable row level security;
drop policy if exists "Staff operacional gere ocorrencias" on public.operational_occurrences;
drop policy if exists "Funcionario atribuido reporta ocorrencia" on public.operational_occurrences;

create policy "Staff operacional gere ocorrencias"
  on public.operational_occurrences for all
  using (public.is_staff() or public.is_service_role() or auth.uid() = reported_by)
  with check (public.is_staff() or public.is_service_role() or auth.uid() = reported_by);

-- ------------------------------------------------------------------------------
-- 7. IMPORTAÇÃO, CARTÕES VIRTUAIS E INTERMEDIAÇÃO
-- ------------------------------------------------------------------------------
create table if not exists public.import_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_code text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_name text not null,
  product_url text,
  photo_url text,
  quantity integer not null default 1 check (quantity > 0),
  origin_country text default 'China / Alibaba',
  delivery_province text default 'Huambo',
  delivery_municipio text default 'Huambo',
  delivery_address text,
  specifications text,
  estimated_cif_aoa numeric(14,2) check (estimated_cif_aoa is null or estimated_cif_aoa >= 0),
  service_fee_aoa numeric(14,2) check (service_fee_aoa is null or service_fee_aoa >= 0),
  total_quote_aoa numeric(14,2) check (total_quote_aoa is null or total_quote_aoa >= 0),
  status text not null default 'REQUESTED'
    check (status in ('REQUESTED', 'QUOTED', 'APPROVED', 'PAID', 'SHIPPING', 'DELIVERED', 'REJECTED', 'CANCELLED')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_import_quotes_user_status on public.import_quotes (user_id, status, created_at desc);
alter table public.import_quotes enable row level security;
drop policy if exists "Cliente gere suas cotacoes e staff ve todas" on public.import_quotes;
drop policy if exists "Cliente cria cotacao" on public.import_quotes;
drop policy if exists "Cliente aprova ou staff atualiza cotacao" on public.import_quotes;

create policy "Cliente gere suas cotacoes e staff ve todas"
  on public.import_quotes for select
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Cliente cria cotacao"
  on public.import_quotes for insert
  with check ((auth.uid() = user_id and status = 'REQUESTED') or public.is_staff() or public.is_service_role());

create policy "Cliente aprova ou staff atualiza cotacao"
  on public.import_quotes for update
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role())
  with check (
    public.is_staff()
    or public.is_service_role()
    or (auth.uid() = user_id and status in ('APPROVED', 'CANCELLED'))
  );

create table if not exists public.virtual_card_requests (
  id uuid primary key default gen_random_uuid(),
  request_code text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  customer_name text not null,
  phone text not null,
  purpose text default 'COMPRAS_PESSOAIS',
  preferred_provider text default 'QUALQUER_RECOMENDADO',
  requested_limit_usd numeric(12,2) check (requested_limit_usd is null or requested_limit_usd >= 0),
  fee_aoa numeric(14,2) check (fee_aoa is null or fee_aoa >= 0),
  kyc_document_path text,
  notes text,
  status text not null default 'PENDING'
    check (status in ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'ISSUED', 'REJECTED', 'FROZEN')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_virtual_card_requests_user on public.virtual_card_requests (user_id, status, created_at desc);
alter table public.virtual_card_requests enable row level security;
drop policy if exists "Cliente ve seus pedidos de cartao e staff ve todos" on public.virtual_card_requests;
drop policy if exists "Cliente cria pedido de cartao pendente" on public.virtual_card_requests;
drop policy if exists "Staff decide pedido de cartao" on public.virtual_card_requests;

create policy "Cliente ve seus pedidos de cartao e staff ve todos"
  on public.virtual_card_requests for select
  using (auth.uid() = user_id or public.is_staff() or public.is_service_role());

create policy "Cliente cria pedido de cartao pendente"
  on public.virtual_card_requests for insert
  with check ((auth.uid() = user_id and status = 'PENDING') or public.is_staff() or public.is_service_role());

create policy "Staff decide pedido de cartao"
  on public.virtual_card_requests for update
  using (public.is_staff() or public.is_service_role())
  with check (public.is_staff() or public.is_service_role());

create table if not exists public.intermediary_listings (
  id uuid primary key default gen_random_uuid(),
  listing_code text not null unique,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category_id text,
  category_name text,
  description text,
  condition text not null default 'USADO' check (condition in ('NOVO', 'USADO')),
  asking_price_aoa numeric(14,2) not null check (asking_price_aoa > 0),
  price_negotiable boolean not null default true,
  province text default 'Huambo',
  municipio text default 'Huambo',
  images jsonb not null default '[]'::jsonb,
  features jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING_REVIEW'
    check (status in ('PENDING_REVIEW', 'PUBLISHED', 'IN_NEGOTIATION', 'SOLD', 'ARCHIVED', 'REJECTED')),
  approved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_intermediary_listings_status on public.intermediary_listings (status, created_at desc);
alter table public.intermediary_listings enable row level security;
drop policy if exists "Anuncios publicados visiveis e dono ve os seus" on public.intermediary_listings;
drop policy if exists "Utilizador submete anuncio para moderacao" on public.intermediary_listings;
drop policy if exists "Staff modera anuncios ou dono arquiva" on public.intermediary_listings;

create policy "Anuncios publicados visiveis e dono ve os seus"
  on public.intermediary_listings for select
  using (status = 'PUBLISHED' or auth.uid() = owner_id or public.is_staff() or public.is_service_role());

create policy "Utilizador submete anuncio para moderacao"
  on public.intermediary_listings for insert
  with check ((auth.uid() = owner_id and status = 'PENDING_REVIEW') or public.is_staff() or public.is_service_role());

create policy "Staff modera anuncios ou dono arquiva"
  on public.intermediary_listings for update
  using (auth.uid() = owner_id or public.is_staff() or public.is_service_role())
  with check (
    public.is_staff()
    or public.is_service_role()
    or (auth.uid() = owner_id and status in ('PENDING_REVIEW', 'ARCHIVED'))
  );

create table if not exists public.intermediary_negotiations (
  id uuid primary key default gen_random_uuid(),
  negotiation_code text not null unique,
  listing_id uuid not null references public.intermediary_listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  offered_price_aoa numeric(14,2) not null check (offered_price_aoa > 0),
  broker_fee_aoa numeric(14,2) not null default 0 check (broker_fee_aoa >= 0),
  inspection_requested boolean not null default true,
  escrow_requested boolean not null default true,
  status text not null default 'OPEN'
    check (status in ('OPEN', 'COUNTERED', 'ACCEPTED', 'ESCROW_PAID', 'COMPLETED', 'CANCELLED')),
  assigned_broker_id uuid references public.profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_intermediary_neg_listing on public.intermediary_negotiations (listing_id, status);
alter table public.intermediary_negotiations enable row level security;
drop policy if exists "Envolvidos consultam negociacoes" on public.intermediary_negotiations;
drop policy if exists "Comprador inicia negociacao" on public.intermediary_negotiations;
drop policy if exists "Staff gere negociacoes" on public.intermediary_negotiations;

create policy "Envolvidos consultam negociacoes"
  on public.intermediary_negotiations for select
  using (
    auth.uid() = buyer_id
    or public.is_staff()
    or public.is_service_role()
    or exists (select 1 from public.intermediary_listings l where l.id = listing_id and l.owner_id = auth.uid())
  );

create policy "Comprador inicia negociacao"
  on public.intermediary_negotiations for insert
  with check ((auth.uid() = buyer_id and status = 'OPEN') or public.is_staff() or public.is_service_role());

create policy "Staff gere negociacoes"
  on public.intermediary_negotiations for update
  using (public.is_staff() or public.is_service_role())
  with check (public.is_staff() or public.is_service_role());

-- ------------------------------------------------------------------------------
-- 8. LOG DE AUDITORIA ADMINISTRATIVA IMUTÁVEL (APPEND-ONLY)
-- ------------------------------------------------------------------------------
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text,
  entity_id text,
  before_state jsonb,
  after_state jsonb,
  details text,
  created_at timestamptz not null default timezone('utc'::text, now())
);

create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs (created_at desc);
create index if not exists idx_admin_audit_logs_entity on public.admin_audit_logs (entity_type, entity_id);

alter table public.admin_audit_logs enable row level security;
drop policy if exists "Apenas administradores leem admin_audit_logs" on public.admin_audit_logs;
drop policy if exists "Staff e sistema inserem admin_audit_logs" on public.admin_audit_logs;

create policy "Apenas administradores leem admin_audit_logs"
  on public.admin_audit_logs for select
  using (public.is_admin() or public.is_service_role());

create policy "Staff e sistema inserem admin_audit_logs"
  on public.admin_audit_logs for insert
  with check (public.is_staff() or public.is_service_role());

-- Impedir UPDATE/DELETE em tabelas de ledger/auditoria mesmo por engano aplicacional
revoke update, delete on public.admin_audit_logs from authenticated, anon;
revoke update, delete on public.commission_ledger from authenticated, anon;
revoke update, delete on public.wallet_transactions from authenticated, anon;

-- ------------------------------------------------------------------------------
-- 9. BACKFILL SEGURO E IDEMPOTENTE A PARTIR DE DADOS EXISTENTES
-- ------------------------------------------------------------------------------
do $$
declare
  v_settings jsonb;
  v_item jsonb;
begin
  select settings into v_settings from public.platform_settings where id = 'global';
  if v_settings is not null then
    -- Migrar customServices para public.services se ainda não existirem
    if jsonb_typeof(v_settings->'customServices') = 'array' then
      for v_item in select * from jsonb_array_elements(v_settings->'customServices') loop
        insert into public.services (id, name, category_id, description, price_aoa, provider_type, is_active)
        values (
          coalesce(v_item->>'id', 'svc-' || substr(md5(v_item::text), 1, 8)),
          coalesce(v_item->>'name', 'Serviço Resolve Express'),
          coalesce(v_item->>'categoryId', 'geral'),
          v_item->>'description',
          greatest(0, coalesce((v_item->>'price')::numeric, 0)),
          coalesce(v_item->>'provider', 'COMPANY_OWNED'),
          true
        )
        on conflict (id) do nothing;
      end loop;
    end if;

    -- Migrar cupões reais de JSONB para public.coupons (ignorando códigos de demonstração)
    if jsonb_typeof(v_settings->'coupons') = 'array' then
      for v_item in select * from jsonb_array_elements(v_settings->'coupons') loop
        if nullif(trim(v_item->>'code'), '') is not null
           and upper(trim(v_item->>'code')) not in ('BEMVINDO10', 'HUAMBO2026') then
          insert into public.coupons (code, discount_type, discount_value, is_active)
          values (
            upper(trim(v_item->>'code')),
            case when lower(coalesce(v_item->>'type', 'percent')) like '%fixed%' then 'FIXED_AOA' else 'PERCENT' end,
            greatest(1, coalesce((v_item->>'discountPercent')::numeric, (v_item->>'discount')::numeric, (v_item->>'value')::numeric, 5)),
            coalesce((v_item->>'active')::boolean, true)
          )
          on conflict (code) do nothing;
        end if;
      end loop;
    end if;
  end if;

  -- Backfill de product_order_items para encomendas existentes ainda sem linhas normalizadas
  insert into public.product_order_items (
    order_id, product_id, seller_code, seller_name, quantity, unit_price_aoa, line_total_aoa, product_snapshot
  )
  select
    po.id,
    p.id,
    coalesce(it->'product'->>'sellerId', it->>'sellerId'),
    coalesce(it->'product'->>'sellerName', it->>'sellerName'),
    greatest(1, coalesce((it->>'quantity')::integer, 1)),
    greatest(0, coalesce((it->'product'->>'promotionalPriceAOA')::numeric, (it->'product'->>'priceAOA')::numeric, 0)),
    greatest(0, coalesce((it->'product'->>'promotionalPriceAOA')::numeric, (it->'product'->>'priceAOA')::numeric, 0))
      * greatest(1, coalesce((it->>'quantity')::integer, 1)),
    it
  from public.product_orders po
  cross join lateral jsonb_array_elements(po.items) as it
  left join public.products p on p.id = coalesce(it->'product'->>'id', it->>'productId', it->>'id')
  where jsonb_typeof(po.items) = 'array'
    and not exists (select 1 from public.product_order_items poi where poi.order_id = po.id);
end $$;
