-- ==============================================================================
-- RESOLVE EXPRESS — M03: LIMPEZA COMPLETA DE DADOS DE DEMONSTRAÇÃO DAS TELAS
-- Ficheiro: supabase/migrations/20261202020000_m03_clear_demo_data_only_preserve_team.sql
--
-- Objetivo:
--   Zerar todos os registos de demonstração presentes nas telas administrativas,
--   de apoio ao cliente, operação, importação & cartões, parceiros,
--   candidaturas, funcionários, contratos B2B, cupons, intermediação e Praça,
--   tanto nas tabelas relacionais (se já criadas pela M02) como em
--   public.platform_settings (id = 'global'), deixando o sistema a aguardar
--   exclusivamente dados adicionados pela equipa e clientes reais.
--
-- Nota sobre produtos/pedidos:
--   - Preserva contas de utilizadores (auth.users, public.profiles), serviços e
--     identidade visual (customLogo, heroBanners, sectionHeroes, publicDocuments).
--   - Preserva public.products por defeito caso a equipa já tenha registado
--     produtos reais. Caso os produtos atuais na tabela SQL também sejam de
--     demonstração, utilize a opção "Zerar Tudo no Supabase" no painel
--     Admin -> Configurações (ou execute delete from public.products; manualmente).
-- ==============================================================================

begin;

-- 1. Limpar todas as tabelas relacionais de demonstração / módulos operacionais
do $$
declare
  v_tables text[] := array[
    'commission_ledger',
    'payout_requests',
    'coupon_redemptions',
    'coupons',
    'support_ticket_internal_notes',
    'support_ticket_messages',
    'support_tickets',
    'operational_occurrences',
    'partner_applications',
    'b2b_contracts',
    'import_quotes',
    'virtual_card_requests',
    'intermediary_negotiations',
    'intermediary_listings',
    'affiliate_links',
    'affiliates',
    'employees',
    'partner_profiles',
    'professional_profiles',
    'admin_audit_logs'
  ];
  v_tbl text;
begin
  foreach v_tbl in array v_tables loop
    if to_regclass('public.' || v_tbl) is not null then
      execute format('delete from public.%I', v_tbl);
      raise notice '[M03 CLEANUP] Tabela public.% limpa.', v_tbl;
    end if;
  end loop;
end $$;

-- 2. Zerar todas as chaves de demonstração em public.platform_settings (id = 'global')
do $$
declare
  v_exists boolean;
begin
  select exists (
    select 1 from public.platform_settings where id = 'global'
  ) into v_exists;

  if v_exists then
    update public.platform_settings
    set
      settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object(
        'employees', '[]'::jsonb,
        'registeredPartners', '[]'::jsonb,
        'operationalOccurrences', '[]'::jsonb,
        'coupons', '[]'::jsonb,
        'supportTickets', '[]'::jsonb,
        'contracts', '[]'::jsonb,
        'applications', '[]'::jsonb,
        'sellers', '[]'::jsonb,
        'intermediaryListings', '[]'::jsonb,
        'intermediaryNegotiations', '[]'::jsonb,
        'importQuotes', '[]'::jsonb,
        'virtualCardRequests', '[]'::jsonb,
        'affiliates', '[]'::jsonb,
        'affiliateLinks', '[]'::jsonb,
        'affiliateConversions', '[]'::jsonb,
        'pracaPayoutRequests', '[]'::jsonb,
        'auditLogs', '[]'::jsonb,
        'defaultCommissionRate', 0,
        'partnerWallet', jsonb_build_object(
          'balanceAOA', 0,
          'pendingPayoutAOA', 0,
          'commissionRate', 0,
          'payoutHistory', '[]'::jsonb
        ),
        '_lastResetAt', timezone('utc'::text, now())
      ),
      updated_at = timezone('utc'::text, now())
    where id = 'global';
    raise notice '[M03 CLEANUP] Chaves de demonstração em platform_settings zeradas.';
  end if;
end $$;

commit;
