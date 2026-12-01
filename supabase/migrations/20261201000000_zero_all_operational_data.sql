-- ==============================================================================
-- RESOLVE EXPRESS — ZERAR INTEGRALMENTE DADOS OPERACIONAIS E DE DEMONSTRAÇÃO
-- Ficheiro: supabase/migrations/20261201000000_zero_all_operational_data.sql
--
-- Objetivo:
--   Limpar e zerar integralmente todos os registos operacionais, financeiros,
--   comerciais e de demonstração em todas as tabelas relacionais e em
--   public.platform_settings (id = 'global'), deixando a plataforma pronta para
--   operação real 100% alimentada pelo Supabase.
--
-- Módulos zerados:
--   - Dashboard Super Admin, Portal de Apoio ao Cliente (/apoio) e Portal de
--     Operação & Produção (/operacao): pedidos, reservas, encomendas, carteiras,
--     ocorrências operacionais, tickets de suporte, registos de auditoria.
--   - Praça (Produtos, Vendedores, Afiliados, Links, Conversões, Saques).
--   - Gestão de Importações & Cartões Internacionais.
--   - Plataforma de Intermediário (Anúncios & Negociações).
--   - Empresas Parceiras, Candidaturas de Profissionais Parceiros e Funcionários.
--   - Contratos Empresariais B2B e Cupons / Campanhas Promocionais.
--
-- Preservados intactos:
--   - Contas e acessos: auth.users, public.profiles
--   - Catálogo base e regras: public.services, public.commission_rules
--   - Identidade visual e configurações estruturais em platform_settings:
--     customLogo, assetRefs, heroBanners, sectionHeroes, categoryOverrides,
--     serviceOverrides, customServices, deletedServices, disabledCats, overrides,
--     contactos de suporte, pracaCategories, pracaSettings, intermediaryCategories,
--     publicDocuments.
-- ==============================================================================

begin;

-- 1. Limpar tabelas relacionais operacionais e de catálogo de produtos
do $$
begin
  if to_regclass('public.wallet_transactions') is not null then
    delete from public.wallet_transactions;
  end if;

  if to_regclass('public.wallets') is not null then
    delete from public.wallets;
  end if;

  if to_regclass('public.stock_audit_logs') is not null then
    delete from public.stock_audit_logs;
  end if;

  if to_regclass('public.product_orders') is not null then
    delete from public.product_orders;
  end if;

  if to_regclass('public.bookings') is not null then
    delete from public.bookings;
  end if;

  if to_regclass('public.partner_profiles') is not null then
    delete from public.partner_profiles;
  end if;

  if to_regclass('public.professional_profiles') is not null then
    delete from public.professional_profiles;
  end if;

  if to_regclass('public.products') is not null then
    delete from public.products;
  end if;
end $$;

-- 2. Zerar todas as chaves operacionais e de módulos em public.platform_settings (id = 'global')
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
        'bookings', '[]'::jsonb,
        'productOrders', '[]'::jsonb,
        'products', '[]'::jsonb,
        'featuredProducts', '[]'::jsonb,
        'featured', '[]'::jsonb,
        'featuredHomeProducts', '[]'::jsonb,
        'auditLogs', '[]'::jsonb,
        'partnerWallet', jsonb_build_object('balance', 0, 'history', '[]'::jsonb),
        'seq', 1,
        'orderSeq', 1,
        '_lastResetAt', timezone('utc'::text, now())
      ),
      updated_at = timezone('utc'::text, now())
    where id = 'global';
  end if;
end $$;

commit;
