-- ==============================================================================
-- RESOLVE EXPRESS — LIMPEZA DEFINITIVA E CONTROLADA DE DADOS DE DEMONSTRAÇÃO
-- Ficheiro: supabase/migrations/20261130010000_clean_demo_admin_modules.sql
--
-- Âmbito estritamente autorizado (16 módulos administrativos em platform_settings):
--   1.  employees                  (Funcionários próprios)
--   2.  registeredPartners         (Empresas parceiras registadas & aprovadas)
--   3.  operationalOccurrences     (Controlo Operacional & Frotas/Execução Técnica)
--   4.  coupons                    (Cupons promocionais)
--   5.  supportTickets             (Tickets de Suporte)
--   6.  contracts                  (Contratos B2B)
--   7.  applications               (Candidaturas & profissionais aprovados)
--   8.  sellers                    (Vendedores registados)
--   9.  intermediaryListings       (Intermediários e anúncios)
--   10. intermediaryNegotiations   (Negociações de intermediação)
--   11. importQuotes               (Cotações de importação)
--   12. virtualCardRequests        (Solicitações de cartões virtuais)
--   13. affiliates                 (Afiliados)
--   14. affiliateLinks             (Links de afiliados)
--   15. affiliateConversions       (Conversões de afiliados)
--   16. pracaPayoutRequests        (Solicitações de pagamento da Praça)
--
-- Garantias de integridade e preservação:
--   - Operação transacional (BEGIN/COMMIT) e idempotente.
--   - Preserva integralmente a linha id = 'global' e todas as configurações
--     estruturais em platform_settings.settings (customLogo, heroBanners,
--     sectionHeroes, contactos de suporte, pracaCategories, pracaSettings,
--     intermediaryCategories, publicDocuments, catálogos de serviços/produtos, etc.).
--   - NÃO altera nem elimina: profiles, auth.users, partner_profiles,
--     professional_profiles, products, services, bookings, product_orders,
--     wallets, wallet_transactions, commission_rules, políticas RLS ou storage.
-- ==============================================================================

begin;

do $$
declare
  v_exists boolean;
  v_before jsonb;
  v_after jsonb;
  v_keys text[] := array[
    'employees',
    'registeredPartners',
    'operationalOccurrences',
    'coupons',
    'supportTickets',
    'contracts',
    'applications',
    'sellers',
    'intermediaryListings',
    'intermediaryNegotiations',
    'importQuotes',
    'virtualCardRequests',
    'affiliates',
    'affiliateLinks',
    'affiliateConversions',
    'pracaPayoutRequests'
  ];
  v_key text;
  v_count_before int;
  v_count_after int;
begin
  select exists (
    select 1 from public.platform_settings where id = 'global'
  ) into v_exists;

  if not v_exists then
    raise notice '[CLEANUP] Registo public.platform_settings (id = global) não existe ainda. Nenhuma alteração necessária.';
    return;
  end if;

  select coalesce(settings, '{}'::jsonb)
  into v_before
  from public.platform_settings
  where id = 'global'
  for update;

  -- Auditoria pré-limpeza (contagem por módulo)
  foreach v_key in array v_keys loop
    if jsonb_typeof(v_before -> v_key) = 'array' then
      v_count_before := jsonb_array_length(v_before -> v_key);
    else
      v_count_before := 0;
    end if;
    raise notice '[CLEANUP BEFORE] % = % registos', v_key, v_count_before;
  end loop;

  -- Substitui apenas as 16 chaves autorizadas por arrays vazios [], mantendo todo o resto intacto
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
      'pracaPayoutRequests', '[]'::jsonb
    ),
    updated_at = timezone('utc'::text, now())
  where id = 'global';

  select settings
  into v_after
  from public.platform_settings
  where id = 'global';

  -- Verificação pós-limpeza (garante 0 registos em todas as 16 chaves)
  foreach v_key in array v_keys loop
    if jsonb_typeof(v_after -> v_key) <> 'array' then
      raise exception '[CLEANUP VERIFY FAIL] Chave % não ficou como array JSONB após limpeza.', v_key;
    end if;
    v_count_after := jsonb_array_length(v_after -> v_key);
    if v_count_after <> 0 then
      raise exception '[CLEANUP VERIFY FAIL] Chave % ainda possui % registos.', v_key, v_count_after;
    end if;
    raise notice '[CLEANUP AFTER] % = % registos', v_key, v_count_after;
  end loop;
end $$;

commit;
