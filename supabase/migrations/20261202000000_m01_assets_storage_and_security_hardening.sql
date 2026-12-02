-- ==============================================================================
-- RESOLVE EXPRESS — MIGRAÇÃO M01 + M02 + M04/M06 BASELINE DE SEGURANÇA
-- Projeto: eqpgzfmtwuaimiuzaotd.supabase.co
-- Objetivo:
--   1. Formalizar public.platform_assets e buckets/políticas de Storage
--      (incluindo payment-proofs e admin-documents).
--   2. Estancar vazamento de PII/notas internas em public.platform_settings
--      (RLS restrita a staff/admin + projeção pública segura + remoção Realtime).
--   3. Alinhar CHECK de product_orders.order_status e trigger protect_product_fields()
--      para suportar vendedores da Praça (PRACA_SELLER) sem falhas 23514/RLS.
--   4. Restaurar colunas estruturais de avaliação/histórico em public.bookings.
--   5. Criar RPCs atómicas seguras para pagamento com carteira pelo cliente
--      (debit_client_wallet_atomic e confirm_wallet_paid_target).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. FORMALIZAÇÃO DE public.platform_assets
-- ------------------------------------------------------------------------------
create table if not exists public.platform_assets (
  id uuid primary key default gen_random_uuid(),
  title text,
  description text,
  bucket_id text not null default 'public-assets'
    check (bucket_id in ('public-assets', 'admin-documents', 'partner-documents', 'payment-proofs')),
  storage_path text not null,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  file_size bigint not null default 0 check (file_size >= 0),
  category text not null default 'general',
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint uq_platform_assets_bucket_path unique (bucket_id, storage_path)
);

create index if not exists idx_platform_assets_bucket_cat
  on public.platform_assets (bucket_id, category, created_at desc);

alter table public.platform_assets enable row level security;

drop policy if exists "Assets públicos visíveis para todos" on public.platform_assets;
drop policy if exists "Staff autorizado gere platform_assets" on public.platform_assets;

create policy "Assets públicos visíveis para todos"
  on public.platform_assets for select
  using (
    (visibility = 'public' and bucket_id = 'public-assets')
    or uploaded_by = auth.uid()
    or public.is_staff()
    or public.is_service_role()
  );

create policy "Staff autorizado gere platform_assets"
  on public.platform_assets for all
  using (public.is_staff() or public.is_service_role())
  with check (public.is_staff() or public.is_service_role());

-- Publicar platform_assets no Realtime (apenas registos públicos são entregues via RLS)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'platform_assets'
  ) then
    alter publication supabase_realtime add table public.platform_assets;
  end if;
exception when others then
  null;
end $$;

-- ------------------------------------------------------------------------------
-- 2. BUCKETS E POLÍTICAS DE STORAGE (INCLUINDO payment-proofs E admin-documents)
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('public-assets', 'public-assets', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'application/pdf']),
  ('partner-documents', 'partner-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('admin-documents', 'admin-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('payment-proofs', 'payment-proofs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Policies: admin-documents (apenas Admin / Service Role)
drop policy if exists "Admin gera e acede a admin-documents" on storage.objects;
create policy "Admin gera e acede a admin-documents"
  on storage.objects for all
  using (bucket_id = 'admin-documents' and (public.is_admin() or public.is_service_role()))
  with check (bucket_id = 'admin-documents' and (public.is_admin() or public.is_service_role()));

-- Policies: payment-proofs (apenas o próprio titular da pasta user_id/... ou Staff/Admin)
drop policy if exists "Cliente e staff leem payment-proofs" on storage.objects;
drop policy if exists "Cliente envia payment-proofs para a sua pasta" on storage.objects;
drop policy if exists "Staff gere payment-proofs" on storage.objects;

create policy "Cliente e staff leem payment-proofs"
  on storage.objects for select
  using (
    bucket_id = 'payment-proofs'
    and (
      (auth.uid() is not null and auth.uid()::text = (storage.foldername(name))[1])
      or public.is_staff()
      or public.is_service_role()
    )
  );

create policy "Cliente envia payment-proofs para a sua pasta"
  on storage.objects for insert
  with check (
    bucket_id = 'payment-proofs'
    and auth.uid() is not null
    and (
      auth.uid()::text = (storage.foldername(name))[1]
      or public.is_staff()
      or public.is_service_role()
    )
  );

create policy "Staff gere payment-proofs"
  on storage.objects for delete
  using (
    bucket_id = 'payment-proofs'
    and (public.is_admin() or public.is_service_role())
  );

-- ------------------------------------------------------------------------------
-- 3. QUARENTENA DE SEGURANÇA EM public.platform_settings (M02)
-- Remove acesso direto anónimo/não-staff a chaves PII/financeiras/notas internas
-- e fornece função/view segura apenas com chaves públicas de interface.
-- ------------------------------------------------------------------------------
drop policy if exists "Configuracoes visiveis publicamente" on public.platform_settings;
drop policy if exists "Apenas staff autorizado le platform_settings" on public.platform_settings;
create policy "Apenas staff autorizado le platform_settings"
  on public.platform_settings for select
  using (public.is_staff() or public.is_service_role());

-- Remover platform_settings da publicação Realtime pública para evitar fuga por WebSocket
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'platform_settings'
  ) then
    alter publication supabase_realtime drop table public.platform_settings;
  end if;
exception when others then
  null;
end $$;

-- Função RPC segura para leitura de configurações estritamente públicas (sem PII)
create or replace function public.get_public_platform_config()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_raw jsonb;
  v_keys text[] := array[
    'platformName','location','currency','language','theme','marketplace',
    'customLogo','assetRefs','heroBanners','sectionHeroes','categoryOverrides',
    'serviceOverrides','customServices','deletedServices','featuredProducts',
    'featured','featuredHomeProducts','disabledCats','overrides','whatsapp',
    'whatsappDefault','supportPhone','supportEmail','supportDays','supportHours',
    'pracaCategories','pracaSettings','intermediaryCategories','publicDocuments',
    '_lastUpdatedByAdmin'
  ];
  v_k text;
  v_out jsonb := '{}'::jsonb;
begin
  select settings into v_raw from public.platform_settings where id = 'global';
  if v_raw is null then
    return '{}'::jsonb;
  end if;

  foreach v_k in array v_keys loop
    if v_raw ? v_k then
      v_out := v_out || jsonb_build_object(v_k, v_raw -> v_k);
    end if;
  end loop;

  return v_out;
end;
$$;

revoke execute on function public.get_public_platform_config() from public;
grant execute on function public.get_public_platform_config() to anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. ALINHAMENTO DE public.product_orders, public.products E public.bookings
-- ------------------------------------------------------------------------------

-- 4.1. Alinhar CHECK constraint de order_status para suportar fluxos da Praça + canónicos
alter table public.product_orders
  drop constraint if exists product_orders_order_status_check;

alter table public.product_orders
  add constraint product_orders_order_status_check
  check (
    order_status in (
      'Recebida',
      'Confirmada',
      'Confirmada pela Loja',
      'Em preparação',
      'Em Preparação',
      'Pronta para Levantamento',
      'A caminho',
      'Em Rota de Entrega',
      'Entregue',
      'Cancelada'
    )
  );

-- 4.2. Corrigir public.products: adicionar partner_id referencial + seller_type consistente
alter table public.products
  add column if not exists partner_id uuid references public.partner_profiles(id) on delete set null;

alter table public.products
  drop constraint if exists products_seller_type_check;

alter table public.products
  add constraint products_seller_type_check
  check (seller_type in ('COMPANY', 'PARTNER', 'PRACA_SELLER', 'SELLER'));

create index if not exists idx_products_partner_id on public.products (partner_id);

-- Corrigir protect_product_fields() para respeitar PRACA_SELLER quando o parceiro tem perfil verificado
create or replace function public.protect_product_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if not (public.is_admin() or public.is_service_role()) then
      new.seller_id := coalesce(nullif(trim(new.seller_id), ''), auth.uid()::text);
      new.partner_id := coalesce(new.partner_id, auth.uid());
      if new.seller_type not in ('PARTNER', 'PRACA_SELLER', 'SELLER') then
        new.seller_type := 'PARTNER';
      end if;
      new.rating := 0;
      new.reviews_count := 0;
      new.reserved_stock := 0;
    end if;
  elsif tg_op = 'UPDATE' then
    if not (public.is_admin() or public.is_service_role()) then
      new.seller_id := old.seller_id;
      new.partner_id := old.partner_id;
      new.seller_type := old.seller_type;
      new.rating := old.rating;
      new.reviews_count := old.reviews_count;
      if coalesce(current_setting('app.internal_stock_operation', true), 'false') <> 'true' then
        new.reserved_stock := old.reserved_stock;
      end if;
    end if;
  end if;
  new.updated_at := timezone('utc'::text, now());
  return new;
end;
$$;

-- 4.3. Restaurar colunas estruturais de histórico e avaliações em public.bookings
alter table public.bookings
  add column if not exists history jsonb not null default '[]'::jsonb,
  add column if not exists rating smallint check (rating is null or (rating >= 1 and rating <= 5)),
  add column if not exists review_comment text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists discount_aoa numeric(14,2) not null default 0 check (discount_aoa >= 0),
  add column if not exists coupon_code text;

-- ------------------------------------------------------------------------------
-- 5. RPCS ATÓMICAS PARA PAGAMENTO COM CARTEIRA PELO CLIENTE (M06)
-- ------------------------------------------------------------------------------

-- 5.1. Débito seguro exclusivo da carteira do próprio utilizador autenticado
create or replace function public.debit_client_wallet_atomic(
  p_amount numeric,
  p_description text,
  p_reference text,
  p_target_type text default null,
  p_target_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_current_balance numeric := 0;
  v_new_balance numeric := 0;
  v_existing_tx record;
  v_tx_id uuid;
begin
  if v_uid is null then
    raise exception 'Sessão autenticada obrigatória para pagar com a carteira.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'O montante a debitar deve ser estritamente positivo.';
  end if;

  if p_reference is null or length(trim(p_reference)) < 4 then
    raise exception 'Referência única da operação é obrigatória.';
  end if;

  -- Idempotência estrita por referência
  select id, user_id, amount_aoa, type
  into v_existing_tx
  from public.wallet_transactions
  where reference = trim(p_reference);

  if found then
    if v_existing_tx.user_id <> v_uid
       or v_existing_tx.amount_aoa <> p_amount
       or v_existing_tx.type <> 'debit' then
      raise exception 'Conflito de idempotência na referência de pagamento %.', p_reference;
    end if;

    select balance_aoa into v_current_balance from public.wallets where user_id = v_uid;
    return jsonb_build_object(
      'success', true,
      'transaction_id', v_existing_tx.id,
      'new_balance', coalesce(v_current_balance, 0),
      'balance_aoa', coalesce(v_current_balance, 0),
      'reference', trim(p_reference),
      'idempotent_replay', true
    );
  end if;

  insert into public.wallets (user_id, balance_aoa, updated_at)
  values (v_uid, 0, timezone('utc'::text, now()))
  on conflict (user_id) do nothing;

  select balance_aoa into v_current_balance
  from public.wallets
  where user_id = v_uid
  for update;

  if v_current_balance < p_amount then
    raise exception 'Saldo insuficiente na carteira (Saldo: % AOA, Necessário: % AOA).',
      v_current_balance, p_amount;
  end if;

  v_new_balance := v_current_balance - p_amount;

  update public.wallets
  set balance_aoa = v_new_balance,
      updated_at = timezone('utc'::text, now())
  where user_id = v_uid;

  insert into public.wallet_transactions (user_id, type, amount_aoa, description, reference, created_at)
  values (
    v_uid,
    'debit',
    p_amount,
    coalesce(nullif(trim(p_description), ''), 'Pagamento na plataforma Resolve Express'),
    trim(p_reference),
    timezone('utc'::text, now())
  )
  returning id into v_tx_id;

  return jsonb_build_object(
    'success', true,
    'transaction_id', v_tx_id,
    'previous_balance', v_current_balance,
    'new_balance', v_new_balance,
    'balance_aoa', v_new_balance,
    'reference', trim(p_reference),
    'idempotent_replay', false
  );
end;
$$;

revoke execute on function public.debit_client_wallet_atomic(numeric, text, text, text, text) from public, anon;
grant execute on function public.debit_client_wallet_atomic(numeric, text, text, text, text) to authenticated, service_role;

-- 5.2. Confirmação atómica de encomenda ou reserva paga via débito comprovado de carteira
create or replace function public.confirm_wallet_paid_target(
  p_target_type text,
  p_target_id text,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_tx record;
  v_order public.product_orders%rowtype;
  v_booking public.bookings%rowtype;
  v_item jsonb;
  v_prod_id text;
  v_qty numeric;
  v_curr_stock integer;
  v_curr_reserved integer;
begin
  if v_uid is null then
    raise exception 'Autenticação obrigatória.';
  end if;

  select * into v_tx
  from public.wallet_transactions
  where reference = trim(p_reference)
    and user_id = v_uid
    and type = 'debit';

  if not found then
    raise exception 'Transação de débito na carteira não encontrada para confirmação.';
  end if;

  if p_target_type = 'order' then
    select * into v_order
    from public.product_orders
    where id = p_target_id and user_id = v_uid
    for update;

    if not found then
      raise exception 'Encomenda não encontrada para confirmação.';
    end if;

    if v_tx.amount_aoa < v_order.total_aoa then
      raise exception 'Valor debitado (% AOA) é inferior ao total da encomenda (% AOA).',
        v_tx.amount_aoa, v_order.total_aoa;
    end if;

    if v_order.stock_confirmed = false then
      for v_item in select * from jsonb_array_elements(v_order.items)
      loop
        v_prod_id := coalesce(v_item->'product'->>'id', v_item->>'productId', v_item->>'id');
        v_qty := coalesce((v_item->>'quantity')::numeric, 1);

        if v_prod_id is not null and v_qty > 0 then
          select stock, reserved_stock into v_curr_stock, v_curr_reserved
          from public.products where id = v_prod_id for update;

          if found then
            perform set_config('app.internal_stock_operation', 'true', true);
            update public.products
            set stock = greatest(0, stock - v_qty::integer),
                reserved_stock = greatest(0, reserved_stock - v_qty::integer),
                updated_at = timezone('utc'::text, now())
            where id = v_prod_id;

            insert into public.stock_audit_logs (
              product_id, order_id, action, quantity,
              stock_before, stock_after, reserved_before, reserved_after,
              details, performed_by
            ) values (
              v_prod_id, p_target_id, 'CONFIRM', v_qty::integer,
              v_curr_stock, greatest(0, v_curr_stock - v_qty::integer),
              v_curr_reserved, greatest(0, v_curr_reserved - v_qty::integer),
              'Dedução definitiva por pagamento com Carteira Resolve Express',
              v_uid
            );
          end if;
        end if;
      end loop;
    end if;

    update public.product_orders
    set payment_status = 'Confirmado',
        payment_method = 'Carteira Resolve Express',
        payment_reference = trim(p_reference),
        order_status = case when order_status = 'Recebida' then 'Confirmada' else order_status end,
        stock_confirmed = true,
        updated_at = timezone('utc'::text, now())
    where id = p_target_id;

    return jsonb_build_object('success', true, 'target_type', 'order', 'target_id', p_target_id);
  elsif p_target_type = 'booking' then
    select * into v_booking
    from public.bookings
    where id = p_target_id and user_id = v_uid
    for update;

    if not found then
      raise exception 'Agendamento não encontrado para confirmação.';
    end if;

    if v_booking.total_aoa > 0 and v_tx.amount_aoa < v_booking.total_aoa then
      raise exception 'Valor debitado (% AOA) é inferior ao total do serviço (% AOA).',
        v_tx.amount_aoa, v_booking.total_aoa;
    end if;

    update public.bookings
    set payment_status = 'Pago',
        payment_method = 'Carteira Resolve Express',
        payment_reference = trim(p_reference),
        updated_at = timezone('utc'::text, now())
    where id = p_target_id;

    return jsonb_build_object('success', true, 'target_type', 'booking', 'target_id', p_target_id);
  else
    raise exception 'Tipo de destino inválido: %', p_target_type;
  end if;
end;
$$;

revoke execute on function public.confirm_wallet_paid_target(text, text, text) from public, anon;
grant execute on function public.confirm_wallet_paid_target(text, text, text) to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. CORREÇÃO DE FORMATO DO partnerWallet EM platform_settings (se legado)
-- ------------------------------------------------------------------------------
do $$
declare
  v_settings jsonb;
  v_pw jsonb;
begin
  select settings into v_settings from public.platform_settings where id = 'global';
  if v_settings is not null and (v_settings ? 'partnerWallet') then
    v_pw := v_settings -> 'partnerWallet';
    if not (v_pw ? 'balanceAOA') then
      update public.platform_settings
      set settings = jsonb_set(
        v_settings,
        '{partnerWallet}',
        jsonb_build_object(
          'balanceAOA', coalesce((v_pw->>'balance')::numeric, 0),
          'pendingPayoutAOA', 0,
          'commissionRate', 15,
          'payoutHistory', coalesce(v_pw->'history', '[]'::jsonb)
        )
      )
      where id = 'global';
    end if;
  end if;
end $$;
