-- ==============================================================================
-- RESOLVE EXPRESS — CORREÇÃO INCREMENTAL DE RLS DA TABELA PUBLIC.BOOKINGS
-- Ficheiro: supabase/migrations/20261130000000_fix_bookings_rls.sql
-- Objetivos:
--   1. Garantir user_id com default auth.uid() e compatibilidade de colunas em public.bookings.
--   2. Preencher new.user_id := auth.uid() em validate_booking_insert() apenas quando omitido/nulo
--      por utilizador autenticado (preservando rejeição RLS caso tente falsificar outro UUID).
--   3. Substituir políticas antigas/conflitantes de public.bookings por políticas explícitas
--      e estritas de INSERT, SELECT e UPDATE para utilizadores autenticados e equipa autorizada.
-- ==============================================================================

-- 1. Compatibilidade incremental de colunas e default seguro
alter table public.bookings
  add column if not exists updated_at timestamptz default timezone('utc'::text, now()) not null;

alter table public.bookings
  alter column user_id set default auth.uid();

-- 2. Trigger de validação em INSERT: vincula new.user_id a auth.uid() se vier nulo numa sessão válida
create or replace function public.validate_booking_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_db_service_price numeric;
  v_db_service_active boolean;
begin
  if auth.uid() is not null and new.user_id is null then
    new.user_id := auth.uid();
  end if;

  if not (public.is_staff() or public.is_service_role()) then
    new.status := 'Recebido';
    new.payment_status := 'Pendente';
    new.assigned_to := null;
    new.partner_id := null;

    if new.service_id is null or length(trim(new.service_id)) = 0 then
      raise exception 'O identificador do serviço (service_id) é estritamente obrigatório.';
    end if;

    select price_aoa, is_active
    into v_db_service_price, v_db_service_active
    from public.services
    where id = new.service_id;

    if not found then
      raise exception 'Serviço inexistente no catálogo oficial: %', new.service_id;
    end if;

    if not v_db_service_active then
      raise exception 'O serviço % encontra-se inativo no momento.', new.service_id;
    end if;

    if v_db_service_price is not null and v_db_service_price > 0 then
      new.total_aoa := v_db_service_price;
    else
      new.total_aoa := 0;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_booking_insert on public.bookings;
create trigger trg_validate_booking_insert
  before insert on public.bookings
  for each row execute procedure public.validate_booking_insert();

-- 3. Ativar RLS e limpar políticas antigas ou conflitantes
alter table public.bookings enable row level security;

drop policy if exists "Clientes criam agendamentos" on public.bookings;
drop policy if exists "Clientes visualizam os seus agendamentos ou via telefone/id" on public.bookings;
drop policy if exists "Admins e equipa atualizam agendamentos" on public.bookings;
drop policy if exists "Qualquer pessoa pode criar agendamento próprio" on public.bookings;
drop policy if exists "Clientes veem os seus agendamentos e parceiros os seus" on public.bookings;
drop policy if exists "Staff e parceiros atualizam agendamentos" on public.bookings;
drop policy if exists "bookings_insert_policy" on public.bookings;
drop policy if exists "bookings_select_policy" on public.bookings;
drop policy if exists "bookings_update_policy" on public.bookings;
drop policy if exists "bookings_delete_policy" on public.bookings;

-- 4. Políticas estritas de Row Level Security para public.bookings
create policy "bookings_insert_policy"
  on public.bookings for insert
  to authenticated, service_role
  with check (
    auth.uid() is not null
    and (
      user_id = auth.uid()
      or public.is_staff()
      or public.is_service_role()
    )
  );

create policy "bookings_select_policy"
  on public.bookings for select
  to authenticated, service_role
  using (
    auth.uid() = user_id
    or (partner_id is not null and auth.uid()::text = partner_id::text)
    or public.is_staff()
    or public.is_service_role()
  );

create policy "bookings_update_policy"
  on public.bookings for update
  to authenticated, service_role
  using (
    auth.uid() = user_id
    or (partner_id is not null and auth.uid()::text = partner_id::text)
    or public.is_staff()
    or public.is_service_role()
  )
  with check (
    auth.uid() = user_id
    or (partner_id is not null and auth.uid()::text = partner_id::text)
    or public.is_staff()
    or public.is_service_role()
  );

-- 5. Permissões SQL explícitas (bloqueia anon em public.bookings)
revoke all on table public.bookings from public, anon;
grant select, insert, update on table public.bookings to authenticated;
grant all on table public.bookings to service_role;
