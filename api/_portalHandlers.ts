import {
  verifyRequestAuth,
  getServiceSupabaseClient,
  STAFF_DB_ROLES,
  ADMIN_DB_ROLES,
  checkRateLimit,
  getClientIp,
} from "./_supabase.js";

const CLEAN_URL_RE = /^https?:\/\//i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeStr(val: unknown, maxLen = 240): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function safeImageUrl(val: unknown): string {
  const s = safeStr(val, 1000);
  if (!s) return "";
  const lower = s.toLowerCase();
  if (lower.startsWith("data:") || lower.startsWith("blob:") || lower.startsWith("javascript:")) {
    return "";
  }
  return CLEAN_URL_RE.test(s) || s.startsWith("/") ? s : "";
}

function safePositiveInt(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n);
}

function safePositiveNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

async function readGlobalSettings(supabase: any) {
  const { data, error } = await supabase
    .from("platform_settings")
    .select("settings")
    .eq("id", "global")
    .maybeSingle();

  if (error) {
    throw new Error(`Falha ao ler platform_settings no Supabase: ${error.message}`);
  }
  const settings =
    data?.settings && typeof data.settings === "object" ? { ...data.settings } : {};
  return settings;
}

async function writeGlobalSettings(
  supabase: any,
  settings: Record<string, any>,
  updatedByUserId?: string
) {
  const timestamp = new Date().toISOString();
  const payload = {
    ...settings,
    _lastUpdatedByAdmin: timestamp,
  };
  const { error } = await supabase.from("platform_settings").upsert({
    id: "global",
    settings: payload,
    is_public: true,
    updated_at: timestamp,
    ...(updatedByUserId && UUID_RE.test(updatedByUserId)
      ? { updated_by: updatedByUserId }
      : {}),
  });
  if (error) {
    throw new Error(`Falha ao gravar platform_settings no Supabase: ${error.message}`);
  }
  return { payload, timestamp };
}

function mapProductToDbRow(prod: any, now: string) {
  const cleanImage = safeImageUrl(prod.image);
  const sellerType =
    prod.sellerType === "PARTNER"
      ? "PARTNER"
      : prod.sellerType === "PRACA_SELLER" || prod.sellerType === "SELLER"
      ? "PRACA_SELLER"
      : "COMPANY";
  const isPraca = Boolean(prod.isPraca || sellerType === "PRACA_SELLER");

  return {
    id: safeStr(prod.id, 120),
    name: safeStr(prod.name, 160),
    description:
      safeStr(prod.description, 2000) ||
      "Produto disponível na plataforma Resolve Express.",
    price_aoa: Math.max(1, safePositiveNumber(prod.priceAOA, 0)),
    promotional_price_aoa:
      prod.promotionalPriceAOA && Number(prod.promotionalPriceAOA) > 0
        ? safePositiveNumber(prod.promotionalPriceAOA, 0)
        : null,
    stock: Math.max(0, safePositiveInt(prod.stock, 0)),
    available: prod.available !== false,
    seller_name: safeStr(prod.sellerName, 160) || "Parceiro Resolve Express",
    seller_id: safeStr(prod.sellerId, 120),
    seller_type: sellerType,
    category: safeStr(prod.category, 100) || "Outros",
    image: cleanImage,
    delivery_location: safeStr(prod.deliveryLocation, 200) || "Huambo (Todos os bairros)",
    estimated_delivery: safeStr(prod.estimatedDelivery, 120) || "30 a 60 minutos",
    warranty: safeStr(prod.warranty, 160) || null,
    unit: safeStr(prod.unit, 40) || "unidade",
    rating: Number(prod.rating ?? 0),
    reviews_count: Number(prod.reviewsCount ?? 0),
    badge: safeStr(prod.badge, 60) || null,
    image_fit: prod.imageFit === "contain" ? "contain" : "cover",
    is_praca: isPraca,
    praca_category_id: safeStr(prod.pracaCategoryId, 100) || null,
    subcategory: safeStr(prod.subcategory, 100) || null,
    brand: safeStr(prod.brand, 100) || null,
    sku: safeStr(prod.sku, 80) || null,
    condition: prod.condition === "USADO" ? "USADO" : "NOVO",
    images: Array.isArray(prod.images)
      ? prod.images.map((img: unknown) => safeImageUrl(img)).filter(Boolean).slice(0, 8)
      : [],
    platform_commission_rate:
      prod.platformCommissionRate !== undefined && prod.platformCommissionRate !== null
        ? safePositiveNumber(prod.platformCommissionRate, 10)
        : null,
    affiliate_commission_rate:
      prod.affiliateCommissionRate !== undefined && prod.affiliateCommissionRate !== null
        ? safePositiveNumber(prod.affiliateCommissionRate, 5)
        : null,
    delivery_option:
      prod.deliveryOption === "DELIVERY" ||
      prod.deliveryOption === "PICKUP" ||
      prod.deliveryOption === "BOTH"
        ? prod.deliveryOption
        : "BOTH",
    status:
      prod.status === "OCULTO" ||
      prod.status === "PENDENTE_APROVACAO" ||
      prod.status === "ARQUIVADO"
        ? prod.status
        : "ATIVO",
    updated_at: now,
  };
}

function findOwnedSeller(settings: Record<string, any>, auth: { userId: string; email: string }) {
  const sellers: any[] = Array.isArray(settings.sellers) ? settings.sellers : [];
  const emailLower = (auth.email || "").trim().toLowerCase();
  return sellers.find(
    (s) =>
      String(s?.userId || "") === auth.userId ||
      (emailLower && String(s?.email || "").trim().toLowerCase() === emailLower)
  );
}

function findOwnedAffiliate(settings: Record<string, any>, auth: { userId: string; email: string }) {
  const affiliates: any[] = Array.isArray(settings.affiliates) ? settings.affiliates : [];
  const emailLower = (auth.email || "").trim().toLowerCase();
  return affiliates.find(
    (a) =>
      String(a?.userId || "") === auth.userId ||
      (emailLower && String(a?.email || "").trim().toLowerCase() === emailLower)
  );
}

function findOwnedPartnerCompany(
  settings: Record<string, any>,
  auth: { userId: string; email: string }
) {
  const partners: any[] = Array.isArray(settings.registeredPartners)
    ? settings.registeredPartners
    : [];
  const emailLower = (auth.email || "").trim().toLowerCase();
  return partners.find(
    (p) =>
      String(p?.userId || "") === auth.userId ||
      (emailLower && String(p?.email || "").trim().toLowerCase() === emailLower)
  );
}

function findOwnedEmployee(settings: Record<string, any>, auth: { userId: string; email: string }) {
  const employees: any[] = Array.isArray(settings.employees) ? settings.employees : [];
  const emailLower = (auth.email || "").trim().toLowerCase();
  return employees.find(
    (e) =>
      String(e?.userId || e?.id || "") === auth.userId ||
      (emailLower && String(e?.email || "").trim().toLowerCase() === emailLower)
  );
}

async function safeRelationalWrite(promiseOrBuilder: PromiseLike<{ error?: any }> | any) {
  try {
    await promiseOrBuilder;
  } catch {
    // Non-fatal compatibility before M02 relational tables are provisioned
  }
}

async function upsertPartnerProfileCompat(
  supabase: any,
  fullPayload: Record<string, any>,
  legacyPayload: Record<string, any>
) {
  const { error } = await supabase.from("partner_profiles").upsert(fullPayload);
  if (error && /column .* does not exist/i.test(error.message || "")) {
    await supabase.from("partner_profiles").upsert(legacyPayload);
  }
}

export async function handlePortalAction(
  req: any,
  res: any,
  hooks?: { onSettingsUpdated?: (merged: Record<string, any>) => void }
) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, persisted: false, error: "Method not allowed" });
  }

  try {
    const body = req.body || {};
    const action = safeStr(body.action, 80);
    const payload =
      body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
        ? body.payload
        : {};

    if (!action) {
      return res.status(400).json({ ok: false, persisted: false, error: "Ação em falta." });
    }

    const clientIp = getClientIp(req);

    // Public/optional-auth action: rate-limited affiliate click counter
    if (action === "record_affiliate_click") {
      if (!checkRateLimit(`aff-click:${clientIp}`, 30, 60_000)) {
        return res.status(429).json({ ok: false, persisted: false, error: "Demasiados pedidos." });
      }
      const refCode = safeStr(payload.refCode, 40).toUpperCase();
      if (!refCode) {
        return res.status(400).json({ ok: false, persisted: false, error: "Código inválido." });
      }
      const supabase = getServiceSupabaseClient();
      if (!supabase) {
        return res.status(503).json({
          ok: false,
          persisted: false,
          error: "Supabase administrativo não configurado no servidor.",
        });
      }
      const settings = await readGlobalSettings(supabase);
      const affiliates: any[] = Array.isArray(settings.affiliates) ? settings.affiliates : [];
      const targetAff = affiliates.find((a) => String(a?.code || "").toUpperCase() === refCode);
      if (!targetAff) {
        return res.status(404).json({ ok: false, persisted: false, error: "Afiliado não encontrado." });
      }

      const nextAffiliates = affiliates.map((a) =>
        a.id === targetAff.id
          ? {
              ...a,
              totalClicks: Number(a.totalClicks || 0) + 1,
              uniqueClicks: Number(a.uniqueClicks || 0) + 1,
            }
          : a
      );
      const nextLinks = Array.isArray(settings.affiliateLinks)
        ? settings.affiliateLinks.map((l: any) =>
            l.affiliateId === targetAff.id && (!payload.linkId || l.id === payload.linkId)
              ? { ...l, clicks: Number(l.clicks || 0) + 1 }
              : l
          )
        : [];
      const nextSettings = {
        ...settings,
        affiliates: nextAffiliates,
        affiliateLinks: nextLinks,
      };
      const { payload: savedPayload } = await writeGlobalSettings(supabase, nextSettings);
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({ ok: true, persisted: true });
    }

    // All other portal mutations MUST be authenticated via Supabase JWT
    const auth = await verifyRequestAuth(req);
    if (!auth.ok) {
      return res.status(auth.status).json({
        ok: false,
        persisted: false,
        error: auth.error,
      });
    }

    if (!checkRateLimit(`portal:${auth.userId}`, 60, 60_000)) {
      return res.status(429).json({
        ok: false,
        persisted: false,
        error: "Limite de pedidos excedido. Aguarde alguns segundos.",
      });
    }

    const supabase = auth.supabase;
    const now = new Date().toISOString();

    // 1. Register Seller (Praça)
    if (action === "register_seller") {
      const storeName = safeStr(payload.storeName, 140);
      const ownerName = safeStr(payload.ownerName, 140);
      const phone = safeStr(payload.phone, 40);
      if (!storeName || !ownerName || !phone) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Nome da loja, responsável e telefone são obrigatórios.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const existingSeller = findOwnedSeller(settings, auth);
      if (existingSeller) {
        return res.status(200).json({
          ok: true,
          persisted: true,
          record: existingSeller,
          statePatch: {
            sellers: settings.sellers || [existingSeller],
          },
        });
      }

      const sellerId = `sel-${Date.now()}`;
      const pracaSettings = settings.pracaSettings || {};
      const autoApprove = Boolean(pracaSettings.autoApproveSellers);
      const sellerTypeRaw = safeStr(payload.sellerType, 30).toUpperCase();
      const sellerType =
        sellerTypeRaw === "COMPANY" || sellerTypeRaw === "EMPRESA"
          ? "COMPANY"
          : sellerTypeRaw === "MERCHANT" || sellerTypeRaw === "COMERCIANTE"
          ? "MERCHANT"
          : "INDIVIDUAL";

      const newSeller = {
        id: sellerId,
        userId: auth.userId,
        storeName,
        ownerName,
        sellerType,
        email: safeStr(payload.email, 160) || auth.email,
        phone,
        whatsapp: safeStr(payload.whatsapp, 40) || phone,
        province: safeStr(payload.province, 80) || "Huambo",
        municipio: safeStr(payload.municipio, 80) || "Huambo",
        address:
          safeStr(payload.address, 220) ||
          `${safeStr(payload.municipio, 80) || "Huambo"}, ${safeStr(payload.province, 80) || "Huambo"}`,
        nifOrBi: safeStr(payload.nifOrBi, 60),
        description: safeStr(payload.description, 1000),
        logo: safeImageUrl(payload.logo),
        status: autoApprove ? "APROVADO" : "EM_ANALISE",
        rating: 0,
        totalSalesCount: 0,
        totalGrossAOA: 0,
        totalPlatformCommissionAOA: 0,
        totalAffiliateCommissionAOA: 0,
        netBalanceAOA: 0,
        pendingBalanceAOA: 0,
        createdAt: now,
      };

      const nextSellers = [newSeller, ...(Array.isArray(settings.sellers) ? settings.sellers : [])];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, sellers: nextSellers },
        auth.userId
      );

      await upsertPartnerProfileCompat(
        supabase,
        {
          id: auth.userId,
          partner_type: "PRACA_SELLER",
          company_name: storeName,
          commercial_name: storeName,
          store_name: storeName,
          nif: newSeller.nifOrBi || null,
          phone: newSeller.phone,
          email: newSeller.email,
          province: newSeller.province,
          municipio: newSeller.municipio,
          address: newSeller.address,
          is_verified: autoApprove,
          is_praca_approved: autoApprove,
          legacy_code: sellerId,
          updated_at: now,
        },
        {
          id: auth.userId,
          company_name: storeName,
          commercial_name: storeName,
          nif: newSeller.nifOrBi || null,
          phone: newSeller.phone,
          email: newSeller.email,
          province: newSeller.province,
          municipio: newSeller.municipio,
          address: newSeller.address,
          is_verified: autoApprove,
          updated_at: now,
        }
      );

      if (auth.dbRole === "cliente") {
        await supabase
          .from("profiles")
          .update({ role: "vendedor", updated_at: now })
          .eq("id", auth.userId);
      }

      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: newSeller,
        upgradedRole: auth.dbRole === "cliente" ? "SELLER" : undefined,
        statePatch: { sellers: nextSellers },
      });
    }

    // 2. Register Affiliate (Praça)
    if (action === "register_affiliate") {
      const name = safeStr(payload.name, 140);
      const phone = safeStr(payload.phone, 40);
      if (!name || !phone) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Nome completo e telefone são obrigatórios.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const existingAffiliate = findOwnedAffiliate(settings, auth);
      if (existingAffiliate) {
        return res.status(200).json({
          ok: true,
          persisted: true,
          record: existingAffiliate,
          statePatch: { affiliates: settings.affiliates || [existingAffiliate] },
        });
      }

      const affiliates: any[] = Array.isArray(settings.affiliates) ? settings.affiliates : [];
      let code = safeStr(payload.desiredCode, 20)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
      if (!code || affiliates.some((a) => String(a?.code || "").toUpperCase() === code)) {
        code = `AF${Math.floor(1000 + Math.random() * 9000)}`;
      }

      const newAffiliate = {
        id: `aff-${Date.now()}`,
        userId: auth.userId,
        name,
        code,
        email: safeStr(payload.email, 160) || auth.email,
        phone,
        whatsapp: safeStr(payload.whatsapp, 40) || phone,
        status: "ATIVO",
        defaultCommissionRate: Number(settings.pracaSettings?.defaultAffiliateCommission || 5),
        totalClicks: 0,
        uniqueClicks: 0,
        totalOrdersReferred: 0,
        totalSalesVolumeAOA: 0,
        pendingCommissionAOA: 0,
        availableCommissionAOA: 0,
        paidCommissionAOA: 0,
        bankAccount: {
          bankName: safeStr(payload.bankName, 80) || "BAI",
          iban: safeStr(payload.iban, 60),
          holder: safeStr(payload.accountHolder, 140) || name,
        },
        createdAt: now,
      };

      const nextAffiliates = [newAffiliate, ...affiliates];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, affiliates: nextAffiliates },
        auth.userId
      );

      await safeRelationalWrite(
        supabase.from("affiliates").upsert({
          id: newAffiliate.id,
          user_id: auth.userId,
          name: newAffiliate.name,
          code: newAffiliate.code,
          email: newAffiliate.email,
          phone: newAffiliate.phone,
          whatsapp: newAffiliate.whatsapp,
          status: newAffiliate.status,
          default_commission_rate: newAffiliate.defaultCommissionRate,
          bank_name: newAffiliate.bankAccount.bankName,
          iban: newAffiliate.bankAccount.iban,
          account_holder: newAffiliate.bankAccount.holder,
          created_at: now,
          updated_at: now,
        })
      );

      if (auth.dbRole === "cliente") {
        await supabase
          .from("profiles")
          .update({ role: "afiliado", updated_at: now })
          .eq("id", auth.userId);
      }

      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: newAffiliate,
        upgradedRole: auth.dbRole === "cliente" ? "AFFILIATE" : undefined,
        statePatch: { affiliates: nextAffiliates },
      });
    }

    // 3. Save Affiliate Link
    if (action === "save_affiliate_link") {
      const settings = await readGlobalSettings(supabase);
      const myAff = findOwnedAffiliate(settings, auth);
      if (!myAff) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Apenas contas de afiliado registadas podem gerar links.",
        });
      }

      const targetTypeRaw = safeStr(payload.targetType, 30);
      const targetType =
        targetTypeRaw === "SERVICE" || targetTypeRaw === "CATEGORY" || targetTypeRaw === "GENERAL"
          ? targetTypeRaw
          : "PRACA_PRODUCT";

      const newLink = {
        id: `lnk-${Date.now()}`,
        affiliateId: myAff.id,
        affiliateCode: myAff.code,
        targetType,
        targetId: safeStr(payload.targetId, 120),
        targetTitle: safeStr(payload.targetTitle, 180) || "Marketplace Resolve Express",
        targetPriceAOA: safePositiveNumber(payload.targetPriceAOA, 0),
        commissionPercent: safePositiveNumber(
          payload.commissionPercent,
          Number(myAff.defaultCommissionRate || 5)
        ),
        estimatedCommissionAOA: safePositiveNumber(payload.estimatedCommissionAOA, 0),
        url: safeStr(payload.url, 300),
        clicks: 0,
        conversions: 0,
        createdAt: now,
      };

      const nextLinks = [
        newLink,
        ...(Array.isArray(settings.affiliateLinks) ? settings.affiliateLinks : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, affiliateLinks: nextLinks },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("affiliate_links").upsert({
          id: newLink.id,
          affiliate_id: newLink.affiliateId,
          affiliate_code: newLink.affiliateCode,
          target_type: newLink.targetType,
          target_id: newLink.targetId,
          target_title: newLink.targetTitle,
          target_price_aoa: newLink.targetPriceAOA,
          commission_percent: newLink.commissionPercent,
          estimated_commission_aoa: newLink.estimatedCommissionAOA,
          url: newLink.url,
          created_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: newLink,
        statePatch: { affiliateLinks: nextLinks },
      });
    }

    // 4. Request Affiliate Payout
    if (action === "request_affiliate_payout") {
      const settings = await readGlobalSettings(supabase);
      const myAff = findOwnedAffiliate(settings, auth);
      if (!myAff) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Perfil de afiliado não encontrado para esta conta.",
        });
      }
      const amount = safePositiveInt(payload.amountAOA, 0);
      const minPayout = Number(settings.pracaSettings?.minPayoutAmountAOA || 1000);
      const available = Number(myAff.availableCommissionAOA || 0);
      const iban = safeStr(payload.iban, 80);
      if (amount < minPayout || amount > available || !iban) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Montante inválido, saldo insuficiente ou IBAN/conta em falta.",
        });
      }

      const payoutReq = {
        id: `PAY-${Date.now()}`,
        requesterType: "AFFILIATE",
        requesterId: myAff.id,
        requestedByUserId: auth.userId,
        requesterName: myAff.name,
        storeOrAffiliateName: `${myAff.name} (${myAff.code})`,
        amountAOA: amount,
        method:
          payload.method === "MULTICAIXA_EXPRESS"
            ? "MULTICAIXA_EXPRESS"
            : "TRANSFERENCIA_BANCARIA",
        bankName: safeStr(payload.bankName, 80) || "BAI",
        iban,
        accountHolder: safeStr(payload.accountHolder, 140) || myAff.name,
        status: "PENDENTE",
        createdAt: now,
      };

      const nextAffiliates = (settings.affiliates || []).map((a: any) =>
        a.id === myAff.id
          ? { ...a, availableCommissionAOA: Math.max(0, available - amount) }
          : a
      );
      const nextPayouts = [
        payoutReq,
        ...(Array.isArray(settings.pracaPayoutRequests) ? settings.pracaPayoutRequests : []),
      ];

      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        {
          ...settings,
          affiliates: nextAffiliates,
          pracaPayoutRequests: nextPayouts,
        },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("payout_requests").upsert({
          id: payoutReq.id,
          requester_type: "AFFILIATE",
          requester_id: myAff.id,
          requested_by_user_id: auth.userId,
          requester_name: payoutReq.requesterName,
          account_label: payoutReq.storeOrAffiliateName,
          amount_aoa: payoutReq.amountAOA,
          method: payoutReq.method,
          bank_name: payoutReq.bankName,
          iban: payoutReq.iban,
          account_holder: payoutReq.accountHolder,
          status: "PENDENTE",
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: payoutReq,
        statePatch: {
          affiliates: nextAffiliates,
          pracaPayoutRequests: nextPayouts,
        },
      });
    }

    // 5. Request Seller Payout
    if (action === "request_seller_payout") {
      const settings = await readGlobalSettings(supabase);
      const mySeller = findOwnedSeller(settings, auth);
      if (!mySeller) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Loja de vendedor não encontrada para esta conta.",
        });
      }
      const amount = safePositiveInt(payload.amountAOA, 0);
      const minPayout = Number(settings.pracaSettings?.minPayoutAmountAOA || 1000);
      const available = Number(mySeller.netBalanceAOA || 0);
      const iban = safeStr(payload.iban, 80);
      if (amount < minPayout || amount > available || !iban) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Valor de levantamento inválido, saldo insuficiente ou IBAN/MCX em falta.",
        });
      }

      const payoutReq = {
        id: `PAY-${Date.now()}`,
        requesterType: "SELLER",
        requesterId: mySeller.id,
        requestedByUserId: auth.userId,
        requesterName: mySeller.ownerName,
        storeOrAffiliateName: mySeller.storeName,
        amountAOA: amount,
        method:
          payload.method === "MULTICAIXA_EXPRESS"
            ? "MULTICAIXA_EXPRESS"
            : "TRANSFERENCIA_BANCARIA",
        bankName: safeStr(payload.bankName, 80) || "BAI",
        iban,
        accountHolder: safeStr(payload.accountHolder, 140) || mySeller.ownerName,
        status: "PENDENTE",
        createdAt: now,
      };

      const nextSellers = (settings.sellers || []).map((s: any) =>
        s.id === mySeller.id
          ? {
              ...s,
              netBalanceAOA: Math.max(0, available - amount),
              pendingBalanceAOA: Number(s.pendingBalanceAOA || 0) + amount,
            }
          : s
      );
      const nextPayouts = [
        payoutReq,
        ...(Array.isArray(settings.pracaPayoutRequests) ? settings.pracaPayoutRequests : []),
      ];

      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        {
          ...settings,
          sellers: nextSellers,
          pracaPayoutRequests: nextPayouts,
        },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("payout_requests").upsert({
          id: payoutReq.id,
          requester_type: "SELLER",
          requester_id: mySeller.id,
          requested_by_user_id: auth.userId,
          requester_name: payoutReq.requesterName,
          account_label: payoutReq.storeOrAffiliateName,
          amount_aoa: payoutReq.amountAOA,
          method: payoutReq.method,
          bank_name: payoutReq.bankName,
          iban: payoutReq.iban,
          account_holder: payoutReq.accountHolder,
          status: "PENDENTE",
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: payoutReq,
        statePatch: {
          sellers: nextSellers,
          pracaPayoutRequests: nextPayouts,
        },
      });
    }

    // 6. Save Seller / Partner Company Product directly into public.products
    if (action === "save_seller_product") {
      const settings = await readGlobalSettings(supabase);
      const mySeller = findOwnedSeller(settings, auth);
      const myPartner = findOwnedPartnerCompany(settings, auth);
      const isAdmin = ADMIN_DB_ROLES.has(auth.dbRole);

      if (!mySeller && !myPartner && !isAdmin) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Apenas vendedores ou empresas parceiras registadas podem publicar produtos.",
        });
      }

      const ownerId = mySeller
        ? String(mySeller.id)
        : myPartner
        ? String(myPartner.id)
        : safeStr(payload.sellerId, 120) || "seller-admin";
      const ownerName = mySeller
        ? String(mySeller.storeName)
        : myPartner
        ? String(myPartner.commercialName)
        : safeStr(payload.sellerName, 140) || "Resolve Express Oficial";
      const sellerType = mySeller ? "PRACA_SELLER" : myPartner ? "PARTNER" : "COMPANY";

      const productId = safeStr(payload.id, 120) || `prod-${Date.now()}`;
      const name = safeStr(payload.name, 160);
      const priceAOA = safePositiveNumber(payload.priceAOA, 0);
      if (!name || priceAOA <= 0) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Nome do produto e preço válido (> 0 Kz) são obrigatórios.",
        });
      }

      // Check ownership on update
      const { data: existingProd } = await supabase
        .from("products")
        .select("id, seller_id")
        .eq("id", productId)
        .maybeSingle();

      if (existingProd && !isAdmin && String(existingProd.seller_id) !== ownerId) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Não tem permissão para editar produtos de outro vendedor.",
        });
      }

      const dbRow = mapProductToDbRow(
        {
          ...payload,
          id: productId,
          sellerId: ownerId,
          sellerName: ownerName,
          sellerType,
          isPraca: sellerType === "PRACA_SELLER" || Boolean(payload.isPraca),
          status:
            settings.pracaSettings?.autoApproveProducts === false && !existingProd && !isAdmin
              ? "PENDENTE_APROVACAO"
              : payload.status || "ATIVO",
        },
        now
      );

      let { data: savedRow, error: prodErr } = await supabase
        .from("products")
        .upsert(dbRow, { onConflict: "id" })
        .select("*")
        .maybeSingle();

      if (prodErr && /products_seller_type_check/i.test(prodErr.message)) {
        const compatRow = {
          ...dbRow,
          seller_type: dbRow.seller_type === "PRACA_SELLER" ? "SELLER" : dbRow.seller_type,
        };
        const retry = await supabase
          .from("products")
          .upsert(compatRow, { onConflict: "id" })
          .select("*")
          .maybeSingle();
        savedRow = retry.data;
        prodErr = retry.error;
      }

      if (prodErr) {
        return res.status(500).json({
          ok: false,
          persisted: false,
          error: `Falha ao guardar produto em public.products: ${prodErr.message}`,
        });
      }

      return res.status(200).json({
        ok: true,
        persisted: true,
        record: savedRow,
      });
    }

    // 7. Toggle / Archive / Stock Update for Seller or Partner Product
    if (
      action === "toggle_seller_product" ||
      action === "archive_seller_product" ||
      action === "update_seller_product_stock"
    ) {
      const productId = safeStr(payload.productId || payload.id, 120);
      if (!productId) {
        return res.status(400).json({ ok: false, persisted: false, error: "ID de produto inválido." });
      }
      const settings = await readGlobalSettings(supabase);
      const mySeller = findOwnedSeller(settings, auth);
      const myPartner = findOwnedPartnerCompany(settings, auth);
      const isAdmin = ADMIN_DB_ROLES.has(auth.dbRole);
      const allowedOwnerIds = new Set(
        [mySeller?.id, myPartner?.id, auth.userId].filter(Boolean).map(String)
      );

      const { data: existingProd, error: fetchErr } = await supabase
        .from("products")
        .select("id, seller_id, available, status, stock")
        .eq("id", productId)
        .maybeSingle();

      if (fetchErr || !existingProd) {
        return res.status(404).json({
          ok: false,
          persisted: false,
          error: "Produto não encontrado no Supabase.",
        });
      }

      if (!isAdmin && !allowedOwnerIds.has(String(existingProd.seller_id || ""))) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Sem permissão para alterar este produto.",
        });
      }

      const patch: Record<string, any> = { updated_at: now };
      if (action === "toggle_seller_product") {
        const nextAvail =
          typeof payload.available === "boolean" ? payload.available : !existingProd.available;
        patch.available = nextAvail;
        patch.status = nextAvail ? "ATIVO" : "OCULTO";
      } else if (action === "archive_seller_product") {
        patch.available = false;
        patch.status = "ARQUIVADO";
      } else if (action === "update_seller_product_stock") {
        const nextStock = Math.max(0, safePositiveInt(payload.stock, existingProd.stock || 0));
        patch.stock = nextStock;
      }

      const { data: updatedRow, error: updErr } = await supabase
        .from("products")
        .update(patch)
        .eq("id", productId)
        .select("*")
        .maybeSingle();

      if (updErr) {
        return res.status(500).json({
          ok: false,
          persisted: false,
          error: `Falha ao atualizar produto: ${updErr.message}`,
        });
      }

      return res.status(200).json({ ok: true, persisted: true, record: updatedRow });
    }

    // 8. Update Order Status by Seller / Partner Company
    if (action === "update_seller_order_status") {
      const orderId = safeStr(payload.orderId, 120);
      const orderStatus = safeStr(payload.orderStatus, 60);
      const VALID_SELLER_STATUSES = new Set([
        "Recebida",
        "Confirmada",
        "Confirmada pela Loja",
        "Em preparação",
        "Em Preparação",
        "Pronta para Levantamento",
        "A caminho",
        "Em Rota de Entrega",
        "Entregue",
        "Cancelada",
      ]);
      if (!orderId || !VALID_SELLER_STATUSES.has(orderStatus)) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Encomenda ou estado inválido.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const mySeller = findOwnedSeller(settings, auth);
      const myPartner = findOwnedPartnerCompany(settings, auth);
      const isStaff = STAFF_DB_ROLES.has(auth.dbRole);
      const myIds = new Set([mySeller?.id, myPartner?.id, auth.userId].filter(Boolean).map(String));

      const { data: orderRow, error: ordErr } = await supabase
        .from("product_orders")
        .select("id, items, seller_names, order_status")
        .eq("id", orderId)
        .maybeSingle();

      if (ordErr || !orderRow) {
        return res.status(404).json({
          ok: false,
          persisted: false,
          error: "Encomenda não encontrada no Supabase.",
        });
      }

      const items = Array.isArray(orderRow.items) ? orderRow.items : [];
      const sellerNames = Array.isArray(orderRow.seller_names) ? orderRow.seller_names : [];
      const ownsOrderItem =
        isStaff ||
        items.some((it: any) => myIds.has(String(it?.product?.sellerId || ""))) ||
        Boolean(myPartner && sellerNames.includes(myPartner.commercialName)) ||
        Boolean(mySeller && sellerNames.includes(mySeller.storeName));

      if (!ownsOrderItem) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Esta encomenda não pertence à sua loja ou empresa parceira.",
        });
      }

      let finalStatus = orderStatus;
      let { error: updErr } = await supabase
        .from("product_orders")
        .update({ order_status: finalStatus, updated_at: now })
        .eq("id", orderId);

      // Compatibility fallback if remote CHECK constraint precedes M01
      if (updErr && /product_orders_order_status_check|23514/i.test(updErr.message || "")) {
        const legacyMap: Record<string, string> = {
          "Confirmada pela Loja": "Confirmada",
          "Em Preparação": "Em preparação",
          "Pronta para Levantamento": "Em preparação",
          "Em Rota de Entrega": "A caminho",
        };
        const mappedStatus = legacyMap[orderStatus];
        if (mappedStatus) {
          finalStatus = mappedStatus;
          const retry = await supabase
            .from("product_orders")
            .update({ order_status: mappedStatus, updated_at: now })
            .eq("id", orderId);
          updErr = retry.error;
        }
      }

      if (updErr) {
        return res.status(500).json({
          ok: false,
          persisted: false,
          error: `Falha ao atualizar estado da encomenda: ${updErr.message}`,
        });
      }

      await safeRelationalWrite(
        supabase.from("product_order_events").insert({
          order_id: orderId,
          status: finalStatus,
          note: `Estado atualizado para "${finalStatus}" por ${auth.fullName}.`,
          actor_id: auth.userId,
          created_at: now,
        })
      );

      return res.status(200).json({ ok: true, persisted: true, orderId, orderStatus: finalStatus });
    }

    // 9. Register Partner Company
    if (action === "register_partner_company") {
      const commercialName = safeStr(payload.commercialName, 160);
      const socialReason = safeStr(payload.socialReason, 160) || commercialName;
      const nif = safeStr(payload.nif, 60);
      const manager = safeStr(payload.manager, 140);
      const phone = safeStr(payload.phone, 40);
      if (!commercialName || !nif || !manager || !phone) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Nome comercial, NIF, responsável e telefone são obrigatórios.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const existingPartner = findOwnedPartnerCompany(settings, auth);
      if (existingPartner) {
        return res.status(200).json({
          ok: true,
          persisted: true,
          record: existingPartner,
          statePatch: {
            registeredPartners: settings.registeredPartners || [existingPartner],
          },
        });
      }

      const newPartner = {
        id: `EMP-${Date.now()}`,
        userId: auth.userId,
        commercialName,
        socialReason,
        nif,
        manager,
        phone,
        email: safeStr(payload.email, 160) || auth.email,
        province: safeStr(payload.province, 80) || "Huambo",
        municipio: safeStr(payload.municipio, 80) || "Huambo",
        address: safeStr(payload.address, 220) || "Huambo, Angola",
        activityCategory: safeStr(payload.activityCategory, 100) || "Comércio & Serviços",
        description: safeStr(payload.description, 1000),
        logo: safeImageUrl(payload.logo),
        status: "Pendente",
        createdAt: now,
      };

      const nextPartners = [
        newPartner,
        ...(Array.isArray(settings.registeredPartners) ? settings.registeredPartners : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, registeredPartners: nextPartners },
        auth.userId
      );

      await upsertPartnerProfileCompat(
        supabase,
        {
          id: auth.userId,
          partner_type: "BUSINESS_PARTNER",
          company_name: socialReason,
          commercial_name: commercialName,
          store_name: commercialName,
          nif,
          phone,
          email: newPartner.email,
          province: newPartner.province,
          municipio: newPartner.municipio,
          address: newPartner.address,
          is_verified: false,
          legacy_code: newPartner.id,
          updated_at: now,
        },
        {
          id: auth.userId,
          company_name: socialReason,
          commercial_name: commercialName,
          nif,
          phone,
          email: newPartner.email,
          province: newPartner.province,
          municipio: newPartner.municipio,
          address: newPartner.address,
          is_verified: false,
          updated_at: now,
        }
      );

      if (auth.dbRole === "cliente") {
        await supabase
          .from("profiles")
          .update({ role: "empresa_parceira", updated_at: now })
          .eq("id", auth.userId);
      }

      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: newPartner,
        upgradedRole: auth.dbRole === "cliente" ? "BUSINESS_PARTNER" : undefined,
        statePatch: { registeredPartners: nextPartners },
      });
    }

    // 10. Update Partner Company Profile
    if (action === "update_partner_company_profile") {
      const settings = await readGlobalSettings(supabase);
      const existingPartner = findOwnedPartnerCompany(settings, auth);
      if (!existingPartner) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Registo de empresa parceira não encontrado para esta conta.",
        });
      }

      const updatedPartner = {
        ...existingPartner,
        phone: safeStr(payload.phone, 40) || existingPartner.phone,
        address: safeStr(payload.address, 220) || existingPartner.address,
        province: safeStr(payload.province, 80) || existingPartner.province,
        municipio: safeStr(payload.municipio, 80) || existingPartner.municipio,
        description: safeStr(payload.description, 1000) || existingPartner.description,
      };

      const nextPartners = (settings.registeredPartners || []).map((p: any) =>
        p.id === existingPartner.id ? updatedPartner : p
      );
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, registeredPartners: nextPartners },
        auth.userId
      );

      await supabase.from("partner_profiles").upsert({
        id: auth.userId,
        company_name: updatedPartner.socialReason,
        commercial_name: updatedPartner.commercialName,
        nif: updatedPartner.nif,
        phone: updatedPartner.phone,
        email: updatedPartner.email,
        province: updatedPartner.province,
        municipio: updatedPartner.municipio,
        address: updatedPartner.address,
        is_verified: updatedPartner.status === "Aprovado",
        updated_at: now,
      });

      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: updatedPartner,
        statePatch: { registeredPartners: nextPartners },
      });
    }

    // 11. Request Partner Company Payout
    if (action === "request_partner_payout") {
      const settings = await readGlobalSettings(supabase);
      const existingPartner = findOwnedPartnerCompany(settings, auth);
      if (!existingPartner) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Empresa parceira não identificada para esta conta.",
        });
      }
      const amount = safePositiveInt(payload.amountAOA, 0);
      const iban = safeStr(payload.iban, 80);
      if (amount < 1000 || !iban) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Informe um valor válido (>= 1.000 Kz) e um IBAN válido.",
        });
      }

      // Compute verified delivered net revenue for this partner from product_orders
      const { data: paidOrders } = await supabase
        .from("product_orders")
        .select("items, payment_status")
        .eq("payment_status", "Confirmado");

      let partnerGross = 0;
      for (const ord of paidOrders || []) {
        for (const it of Array.isArray(ord.items) ? ord.items : []) {
          if (
            it?.product?.sellerId === existingPartner.id ||
            it?.product?.sellerName === existingPartner.commercialName
          ) {
            partnerGross +=
              Number(it?.product?.promotionalPriceAOA || it?.product?.priceAOA || 0) *
              Number(it?.quantity || 1);
          }
        }
      }
      const { data: partnerProfileRow } = await supabase
        .from("partner_profiles")
        .select("commission_rate")
        .eq("id", auth.userId)
        .maybeSingle();
      const commissionRate = Math.min(
        90,
        Math.max(
          0,
          Number(
            partnerProfileRow?.commission_rate ??
              settings.partnerWallet?.commissionRate ??
              15
          )
        )
      );

      const alreadyRequested = (settings.pracaPayoutRequests || [])
        .filter(
          (p: any) =>
            p.requesterId === existingPartner.id && p.status !== "REJEITADO"
        )
        .reduce((s: number, p: any) => s + Number(p.amountAOA || 0), 0);

      const netFactor = 1 - commissionRate / 100;
      const estimatedNetAvailable = Math.max(
        0,
        Math.round(partnerGross * netFactor) - alreadyRequested
      );
      if (amount > estimatedNetAvailable) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: `Saldo disponível insuficiente (${estimatedNetAvailable.toLocaleString("pt-AO")} Kz).`,
        });
      }

      const payoutReq = {
        id: `PAY-${Date.now()}`,
        requesterType: "PARTNER_COMPANY",
        requesterId: existingPartner.id,
        requestedByUserId: auth.userId,
        requesterName: existingPartner.manager,
        storeOrAffiliateName: existingPartner.commercialName,
        amountAOA: amount,
        method: "TRANSFERENCIA_BANCARIA",
        bankName: safeStr(payload.bankName, 80) || "Banco Comercial Angola",
        iban,
        accountHolder: existingPartner.commercialName,
        status: "PENDENTE",
        createdAt: now,
      };

      const nextPayouts = [
        payoutReq,
        ...(Array.isArray(settings.pracaPayoutRequests) ? settings.pracaPayoutRequests : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, pracaPayoutRequests: nextPayouts },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("payout_requests").upsert({
          id: payoutReq.id,
          requester_type: "PARTNER_COMPANY",
          requester_id: existingPartner.id,
          requested_by_user_id: auth.userId,
          requester_name: payoutReq.requesterName,
          account_label: payoutReq.storeOrAffiliateName,
          amount_aoa: payoutReq.amountAOA,
          method: payoutReq.method,
          bank_name: payoutReq.bankName,
          iban: payoutReq.iban,
          account_holder: payoutReq.accountHolder,
          status: "PENDENTE",
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: payoutReq,
        statePatch: { pracaPayoutRequests: nextPayouts },
      });
    }

    // 12. Submit Independent Professional Application
    if (action === "submit_partner_application") {
      const name = safeStr(payload.name, 140);
      const phone = safeStr(payload.phone, 40);
      const email = safeStr(payload.email, 160) || auth.email;
      const skills = Array.isArray(payload.skills)
        ? payload.skills.map((s: unknown) => safeStr(s, 80)).filter(Boolean).slice(0, 15)
        : [];
      const exp = safeStr(payload.exp, 1500);
      if (!name || !phone || !skills.length || exp.length < 10) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Preencha nome, telefone, especialidades e experiência profissional.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const appRecord = {
        id: `APP-${Date.now()}`,
        userId: auth.userId,
        name,
        phone,
        email,
        city: safeStr(payload.city, 80) || "Huambo",
        skills,
        exp,
        refs: safeStr(payload.refs, 600),
        idDoc: safeImageUrl(payload.idDoc) || (safeStr(payload.idDoc, 120).startsWith("http") ? safeStr(payload.idDoc, 500) : "Anexo submetido"),
        photo: safeImageUrl(payload.photo) || "",
        certs: Array.isArray(payload.certs)
          ? payload.certs.map((c: unknown) => safeImageUrl(c)).filter(Boolean).slice(0, 6)
          : [],
        at: now,
        status: "Pendente",
      };

      const nextApps = [
        appRecord,
        ...(Array.isArray(settings.applications) ? settings.applications : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, applications: nextApps },
        auth.userId
      );

      await supabase.from("professional_profiles").upsert({
        id: auth.userId,
        full_name: name,
        specialties: skills,
        phone,
        email,
        province: appRecord.city,
        municipio: appRecord.city,
        is_available: true,
        is_verified: false,
        updated_at: now,
      });

      await safeRelationalWrite(
        supabase.from("partner_applications").upsert({
          id: appRecord.id,
          user_id: auth.userId,
          full_name: appRecord.name,
          phone: appRecord.phone,
          email: appRecord.email,
          city: appRecord.city,
          skills: appRecord.skills,
          experience_notes: appRecord.exp,
          references_notes: appRecord.refs,
          id_doc_url: appRecord.idDoc,
          photo_url: appRecord.photo || null,
          certs_urls: appRecord.certs,
          status: "Pendente",
          created_at: now,
          updated_at: now,
        })
      );

      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: appRecord,
        statePatch: { applications: nextApps },
      });
    }

    // 13. Submit Virtual Card Request (Importação)
    if (action === "submit_virtual_card_request") {
      const customerName = safeStr(payload.customerName, 140) || auth.fullName;
      const phone = safeStr(payload.phone, 40);
      if (!customerName || !phone) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Nome e telefone são obrigatórios para solicitar cartão virtual.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const reqRecord = {
        id: `VCR-${String((settings.virtualCardRequests?.length || 0) + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`,
        userId: auth.userId,
        customerName,
        phone,
        whatsapp: safeStr(payload.whatsapp, 40) || phone,
        email: safeStr(payload.email, 160) || auth.email,
        province: safeStr(payload.province, 80) || "Huambo",
        municipio: safeStr(payload.municipio, 80) || "Huambo",
        purpose: safeStr(payload.purpose, 40) || "COMPRAS_PESSOAIS",
        preferredCardProvider: safeStr(payload.preferredCardProvider, 40) || "QUALQUER_RECOMENDADO",
        notes: safeStr(payload.notes, 800) || undefined,
        status: "PENDENTE",
        createdAt: now,
      };

      const nextList = [
        reqRecord,
        ...(Array.isArray(settings.virtualCardRequests) ? settings.virtualCardRequests : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, virtualCardRequests: nextList },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("virtual_card_requests").upsert({
          id: reqRecord.id,
          user_id: auth.userId,
          customer_name: reqRecord.customerName,
          phone: reqRecord.phone,
          whatsapp: reqRecord.whatsapp,
          email: reqRecord.email,
          province: reqRecord.province,
          municipio: reqRecord.municipio,
          purpose: reqRecord.purpose,
          preferred_card_provider: reqRecord.preferredCardProvider,
          notes: reqRecord.notes || null,
          status: "PENDENTE",
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: reqRecord,
        statePatch: { virtualCardRequests: nextList },
      });
    }

    // 14. Submit Import Quote
    if (action === "submit_import_quote") {
      const customerName = safeStr(payload.customerName, 140) || auth.fullName;
      const phone = safeStr(payload.phone, 40);
      const productName = safeStr(payload.productName, 180);
      if (!customerName || !phone || !productName) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Nome, telefone e produto desejado são obrigatórios.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const quoteRecord = {
        id: `IMP-${new Date().getFullYear()}-${String((settings.importQuotes?.length || 0) + 1).padStart(4, "0")}-${Date.now().toString().slice(-3)}`,
        userId: auth.userId,
        customerName,
        phone,
        whatsapp: safeStr(payload.whatsapp, 40) || phone,
        email: safeStr(payload.email, 160) || auth.email,
        productName,
        productUrl: safeStr(payload.productUrl, 600) || undefined,
        photoUrl: safeImageUrl(payload.photoUrl) || undefined,
        quantity: Math.max(1, safePositiveInt(payload.quantity, 1)),
        originCountryOrStore: safeStr(payload.originCountryOrStore, 120) || "China / Alibaba",
        deliveryProvince: safeStr(payload.deliveryProvince, 80) || "Huambo",
        deliveryMunicipio: safeStr(payload.deliveryMunicipio, 80) || "Huambo",
        deliveryAddress: safeStr(payload.deliveryAddress, 220) || undefined,
        specifications: safeStr(payload.specifications, 1000) || undefined,
        status: "COTACAO_PENDENTE",
        createdAt: now,
      };

      const nextList = [
        quoteRecord,
        ...(Array.isArray(settings.importQuotes) ? settings.importQuotes : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, importQuotes: nextList },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("import_quotes").upsert({
          id: quoteRecord.id,
          user_id: auth.userId,
          customer_name: quoteRecord.customerName,
          phone: quoteRecord.phone,
          whatsapp: quoteRecord.whatsapp,
          email: quoteRecord.email,
          product_name: quoteRecord.productName,
          product_url: quoteRecord.productUrl || null,
          photo_url: quoteRecord.photoUrl || null,
          quantity: quoteRecord.quantity,
          origin_country_or_store: quoteRecord.originCountryOrStore,
          delivery_province: quoteRecord.deliveryProvince,
          delivery_municipio: quoteRecord.deliveryMunicipio,
          delivery_address: quoteRecord.deliveryAddress || null,
          specifications: quoteRecord.specifications || null,
          status: "COTACAO_PENDENTE",
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: quoteRecord,
        statePatch: { importQuotes: nextList },
      });
    }

    // 15. Approve Import Quote (Client confirms quote sent by admin)
    if (action === "approve_import_quote") {
      const quoteId = safeStr(payload.quoteId, 100);
      if (!quoteId) {
        return res.status(400).json({ ok: false, persisted: false, error: "Cotação inválida." });
      }
      const settings = await readGlobalSettings(supabase);
      const quotes: any[] = Array.isArray(settings.importQuotes) ? settings.importQuotes : [];
      const target = quotes.find((q) => q.id === quoteId);
      if (!target) {
        return res.status(404).json({ ok: false, persisted: false, error: "Cotação não encontrada." });
      }

      const emailLower = (auth.email || "").trim().toLowerCase();
      const isOwner =
        STAFF_DB_ROLES.has(auth.dbRole) ||
        String(target.userId || "") === auth.userId ||
        (emailLower && String(target.email || "").trim().toLowerCase() === emailLower);

      if (!isOwner) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Apenas o titular da cotação pode aprová-la.",
        });
      }

      if (target.status !== "COTACAO_ENVIADA") {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Esta cotação não se encontra em estado elegível para aprovação.",
        });
      }

      const nextQuotes = quotes.map((q) =>
        q.id === quoteId ? { ...q, status: "APROVADA_PELO_CLIENTE", approvedAt: now } : q
      );
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, importQuotes: nextQuotes },
        auth.userId
      );
      await safeRelationalWrite(
        supabase
          .from("import_quotes")
          .update({ status: "APROVADA_PELO_CLIENTE", approved_at: now, updated_at: now })
          .eq("id", quoteId)
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        statePatch: { importQuotes: nextQuotes },
      });
    }

    // 16. Publish Intermediary Listing
    if (action === "publish_intermediary_listing") {
      const title = safeStr(payload.title, 180);
      const sellerName = safeStr(payload.sellerName, 140) || auth.fullName;
      const sellerPhone = safeStr(payload.sellerPhone, 40);
      const priceAOA = safePositiveNumber(payload.priceAOA, 0);
      if (!title || !sellerName || !sellerPhone || priceAOA <= 0) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Título, preço, nome e contacto do vendedor são obrigatórios.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const cats: any[] = Array.isArray(settings.intermediaryCategories)
        ? settings.intermediaryCategories
        : [];
      const cat = cats.find((c) => c.id === payload.categoryId);

      const newListing = {
        id: `INT-${String((settings.intermediaryListings?.length || 0) + 1).padStart(4, "0")}-${Date.now().toString().slice(-3)}`,
        sellerUserId: auth.userId,
        title,
        description: safeStr(payload.description, 2000),
        categoryId: safeStr(payload.categoryId, 80) || "outros-bens",
        categoryName: cat?.name || safeStr(payload.categoryName, 120) || "Bens Materiais",
        subcategory: safeStr(payload.subcategory, 100) || undefined,
        condition: payload.condition === "NOVO" ? "NOVO" : "USADO",
        priceAOA,
        priceNegotiable: payload.priceNegotiable !== false,
        province: safeStr(payload.province, 80) || "Huambo",
        municipio: safeStr(payload.municipio, 80) || "Huambo",
        bairro: safeStr(payload.bairro, 80) || undefined,
        images: Array.isArray(payload.images)
          ? payload.images.map((u: unknown) => safeImageUrl(u)).filter(Boolean).slice(0, 6)
          : [],
        features:
          payload.features && typeof payload.features === "object" && !Array.isArray(payload.features)
            ? Object.fromEntries(
                Object.entries(payload.features)
                  .slice(0, 12)
                  .map(([k, v]) => [safeStr(k, 40), safeStr(v, 100)])
                  .filter(([k, v]) => k && v)
              )
            : {},
        sellerName,
        sellerPhone,
        sellerWhatsapp: safeStr(payload.sellerWhatsapp, 40) || sellerPhone,
        sellerEmail: safeStr(payload.sellerEmail, 160) || auth.email,
        sellerType: ["PROPRIETARIO", "EMPRESA", "COMERCIANTE", "REVENDEDOR"].includes(
          payload.sellerType
        )
          ? payload.sellerType
          : "PROPRIETARIO",
        status: "PENDENTE_APROVACAO",
        viewsCount: 0,
        intermediationRequestedCount: 0,
        createdAt: now,
      };

      const nextListings = [
        newListing,
        ...(Array.isArray(settings.intermediaryListings) ? settings.intermediaryListings : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, intermediaryListings: nextListings },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("intermediary_listings").upsert({
          id: newListing.id,
          seller_user_id: auth.userId,
          title: newListing.title,
          description: newListing.description,
          category_id: newListing.categoryId,
          category_name: newListing.categoryName,
          subcategory: newListing.subcategory || null,
          condition: newListing.condition,
          price_aoa: newListing.priceAOA,
          price_negotiable: newListing.priceNegotiable,
          province: newListing.province,
          municipio: newListing.municipio,
          bairro: newListing.bairro || null,
          images: newListing.images,
          features: newListing.features,
          seller_name: newListing.sellerName,
          seller_phone: newListing.sellerPhone,
          seller_whatsapp: newListing.sellerWhatsapp,
          seller_email: newListing.sellerEmail,
          seller_type: newListing.sellerType,
          status: "PENDENTE_APROVACAO",
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: newListing,
        statePatch: { intermediaryListings: nextListings },
      });
    }

    // 17. Submit Intermediary Negotiation
    if (action === "submit_intermediary_negotiation") {
      const listingId = safeStr(payload.listingId, 100);
      const buyerName = safeStr(payload.buyerName, 140) || auth.fullName;
      const buyerPhone = safeStr(payload.buyerPhone, 40);
      const offeredPriceAOA = safePositiveNumber(payload.offeredPriceAOA, 0);
      if (!listingId || !buyerName || !buyerPhone || offeredPriceAOA <= 0) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Proposta requer anúncio válido, nome, telefone e valor proposto.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const listings: any[] = Array.isArray(settings.intermediaryListings)
        ? settings.intermediaryListings
        : [];
      const targetListing = listings.find((l) => l.id === listingId);
      if (!targetListing) {
        return res.status(404).json({ ok: false, persisted: false, error: "Anúncio não encontrado." });
      }

      const newNeg = {
        id: `NEG-${new Date().getFullYear()}-${String((settings.intermediaryNegotiations?.length || 0) + 1).padStart(4, "0")}-${Date.now().toString().slice(-3)}`,
        buyerUserId: auth.userId,
        buyerEmail: auth.email,
        listingId: targetListing.id,
        listingTitle: targetListing.title,
        listingPriceAOA: Number(targetListing.priceAOA || 0),
        buyerName,
        buyerPhone,
        buyerWhatsapp: safeStr(payload.buyerWhatsapp, 40) || buyerPhone,
        sellerName: targetListing.sellerName,
        sellerPhone: targetListing.sellerPhone,
        offeredPriceAOA,
        inspectionRequested: Boolean(payload.inspectionRequested),
        escrowRequested: Boolean(payload.escrowRequested),
        status: "PROPOSTA_INICIADA",
        notes: safeStr(payload.notes, 800) || undefined,
        createdAt: now,
      };

      const nextListings = listings.map((l) =>
        l.id === targetListing.id
          ? {
              ...l,
              intermediationRequestedCount: Number(l.intermediationRequestedCount || 0) + 1,
            }
          : l
      );
      const nextNegs = [
        newNeg,
        ...(Array.isArray(settings.intermediaryNegotiations)
          ? settings.intermediaryNegotiations
          : []),
      ];

      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        {
          ...settings,
          intermediaryListings: nextListings,
          intermediaryNegotiations: nextNegs,
        },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("intermediary_negotiations").upsert({
          id: newNeg.id,
          buyer_user_id: auth.userId,
          buyer_email: auth.email,
          listing_id: newNeg.listingId,
          listing_title: newNeg.listingTitle,
          listing_price_aoa: newNeg.listingPriceAOA,
          buyer_name: newNeg.buyerName,
          buyer_phone: newNeg.buyerPhone,
          buyer_whatsapp: newNeg.buyerWhatsapp,
          seller_name: newNeg.sellerName,
          seller_phone: newNeg.sellerPhone,
          offered_price_aoa: newNeg.offeredPriceAOA,
          inspection_requested: newNeg.inspectionRequested,
          escrow_requested: newNeg.escrowRequested,
          status: "PROPOSTA_INICIADA",
          notes: newNeg.notes || null,
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: newNeg,
        statePatch: {
          intermediaryListings: nextListings,
          intermediaryNegotiations: nextNegs,
        },
      });
    }

    // 18. Create Client Support Ticket
    if (action === "create_client_support_ticket") {
      const subject = safeStr(payload.subject, 160);
      const message = safeStr(payload.message, 2000);
      if (!subject || !message) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Assunto e descrição do problema são obrigatórios.",
        });
      }

      const settings = await readGlobalSettings(supabase);
      const ticket = {
        id: `TKT-${Date.now().toString().slice(-6)}`,
        userId: auth.userId,
        customerName: safeStr(payload.customerName, 140) || auth.fullName,
        customerPhone: safeStr(payload.customerPhone, 40),
        customerEmail: auth.email,
        category: safeStr(payload.category, 80) || "Dúvidas gerais",
        subject,
        message,
        status: "Novo",
        priority: "Média",
        bookingId: safeStr(payload.bookingId, 80) || undefined,
        orderId: safeStr(payload.orderId, 80) || undefined,
        createdAt: now,
        messages: [
          {
            id: `msg-${Date.now()}`,
            sender: "CLIENT",
            senderName: safeStr(payload.customerName, 140) || auth.fullName,
            text: message,
            at: now,
          },
        ],
      };

      const nextTickets = [
        ticket,
        ...(Array.isArray(settings.supportTickets) ? settings.supportTickets : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, supportTickets: nextTickets },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("support_tickets").upsert({
          id: ticket.id,
          user_id: auth.userId,
          customer_name: ticket.customerName,
          customer_phone: ticket.customerPhone,
          customer_email: ticket.customerEmail,
          category: ticket.category,
          subject: ticket.subject,
          message: ticket.message,
          status: ticket.status,
          priority: ticket.priority,
          booking_id: ticket.bookingId || null,
          order_id: ticket.orderId || null,
          created_at: now,
          updated_at: now,
        })
      );
      await safeRelationalWrite(
        supabase.from("support_ticket_messages").upsert({
          id: ticket.messages[0].id,
          ticket_id: ticket.id,
          sender_type: "CLIENT",
          sender_user_id: auth.userId,
          sender_name: ticket.messages[0].senderName,
          body: ticket.messages[0].text,
          created_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: ticket,
        statePatch: { supportTickets: nextTickets },
      });
    }

    // 19. Submit Booking Review (Client rates completed booking in public.bookings)
    if (action === "submit_booking_review") {
      const bookingId = safeStr(payload.bookingId, 100);
      const rating = Math.min(5, Math.max(1, safePositiveInt(payload.rating, 5)));
      const reviewComment = safeStr(payload.reviewComment, 1000);
      if (!bookingId) {
        return res.status(400).json({ ok: false, persisted: false, error: "ID do pedido inválido." });
      }

      const { data: bookingRow, error: bErr } = await supabase
        .from("bookings")
        .select("id, user_id, payment_details")
        .eq("id", bookingId)
        .maybeSingle();

      if (bErr || !bookingRow) {
        return res.status(404).json({ ok: false, persisted: false, error: "Pedido não encontrado." });
      }
      if (!STAFF_DB_ROLES.has(auth.dbRole) && String(bookingRow.user_id) !== auth.userId) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Apenas o titular do pedido pode avaliar este serviço.",
        });
      }

      const nextDetails = {
        ...(bookingRow.payment_details && typeof bookingRow.payment_details === "object"
          ? bookingRow.payment_details
          : {}),
        rating,
        reviewComment,
        reviewedAt: now,
      };

      const { error: updErr } = await supabase
        .from("bookings")
        .update({ payment_details: nextDetails, updated_at: now })
        .eq("id", bookingId);

      if (updErr) {
        return res.status(500).json({
          ok: false,
          persisted: false,
          error: `Falha ao guardar avaliação: ${updErr.message}`,
        });
      }

      // Non-fatal update of M01 rating columns if present
      await safeRelationalWrite(
        supabase
          .from("bookings")
          .update({
            rating,
            review_comment: reviewComment || null,
            reviewed_at: now,
          })
          .eq("id", bookingId)
      );

      return res.status(200).json({
        ok: true,
        persisted: true,
        bookingId,
        rating,
        reviewComment,
      });
    }

    // 20. Update Client Profile (public.profiles)
    if (action === "update_client_profile") {
      const fullName = safeStr(payload.fullName || payload.name, 140);
      if (!fullName) {
        return res.status(400).json({ ok: false, persisted: false, error: "Nome obrigatório." });
      }

      const { error: updErr } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          phone: safeStr(payload.phone, 40) || null,
          province: safeStr(payload.province, 80) || "Huambo",
          municipio: safeStr(payload.municipio, 80) || "Huambo",
          bairro: safeStr(payload.bairro, 100) || null,
          address: safeStr(payload.address, 220) || null,
          reference: safeStr(payload.reference, 220) || null,
          updated_at: now,
        })
        .eq("id", auth.userId);

      if (updErr) {
        return res.status(500).json({
          ok: false,
          persisted: false,
          error: `Falha ao atualizar perfil no Supabase: ${updErr.message}`,
        });
      }

      return res.status(200).json({ ok: true, persisted: true });
    }

    // 20b. Save Client Delivery Address (public.user_addresses + primary profile fallback)
    if (action === "add_client_address") {
      const label = safeStr(payload.label, 80) || "Morada";
      const bairro = safeStr(payload.bairro, 100);
      const address = safeStr(payload.address, 220);
      const isDefault = Boolean(payload.isDefault);
      if (!bairro || !address) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Bairro e rua/referência são obrigatórios.",
        });
      }

      const addrRecord = {
        id: safeStr(payload.id, 80) || `addr-${Date.now()}`,
        label,
        bairro,
        address,
        isDefault,
      };

      await safeRelationalWrite(
        supabase.from("user_addresses").upsert({
          id: addrRecord.id,
          user_id: auth.userId,
          label: addrRecord.label,
          province: safeStr(payload.province, 80) || "Huambo",
          municipio: safeStr(payload.municipio, 80) || "Huambo",
          bairro: addrRecord.bairro,
          street_address: addrRecord.address,
          is_default: isDefault,
          created_at: now,
          updated_at: now,
        })
      );

      if (isDefault) {
        await supabase
          .from("profiles")
          .update({
            bairro: addrRecord.bairro,
            address: addrRecord.address,
            updated_at: now,
          })
          .eq("id", auth.userId);
      }

      return res.status(200).json({ ok: true, persisted: true, record: addrRecord });
    }

    // 21. Request Wallet Top-Up (Pending verification ticket instead of fake instant credit)
    if (action === "request_wallet_topup") {
      const amountAOA = safePositiveInt(payload.amountAOA, 0);
      const method = safeStr(payload.method, 60) || "Multicaixa Express";
      if (amountAOA < 1000) {
        return res.status(400).json({
          ok: false,
          persisted: false,
          error: "Valor mínimo de carregamento: 1.000 Kz.",
        });
      }

      const refCode = `RECARGA-${Math.floor(100000 + Math.random() * 900000)}`;
      const settings = await readGlobalSettings(supabase);
      const ticket = {
        id: `TKT-${Date.now().toString().slice(-6)}`,
        userId: auth.userId,
        customerName: auth.fullName,
        customerPhone: safeStr(payload.customerPhone, 40),
        customerEmail: auth.email,
        category: "Problemas com pagamentos",
        subject: `Pedido de Carregamento de Carteira (${refCode})`,
        message: `Solicitação de carregamento de carteira no valor de ${amountAOA.toLocaleString("pt-AO")} Kz via ${method}. Referência: ${refCode}. Aguarda confirmação financeira para crédito na carteira.`,
        status: "Novo",
        priority: "Média",
        createdAt: now,
        messages: [
          {
            id: `msg-${Date.now()}`,
            sender: "CLIENT",
            senderName: auth.fullName,
            text: `Pedido de carregamento ${refCode} de ${amountAOA.toLocaleString("pt-AO")} Kz (${method}).`,
            at: now,
          },
        ],
      };

      const nextTickets = [
        ticket,
        ...(Array.isArray(settings.supportTickets) ? settings.supportTickets : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, supportTickets: nextTickets },
        auth.userId
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        reference: refCode,
        record: ticket,
        statePatch: { supportTickets: nextTickets },
      });
    }

    // 22. Partner / Employee Update Booking Status or Register Incident
    if (action === "partner_update_booking_status" || action === "record_booking_incident") {
      const bookingId = safeStr(payload.bookingId, 100);
      if (!bookingId) {
        return res.status(400).json({ ok: false, persisted: false, error: "Pedido inválido." });
      }
      const allowedRoles = new Set([
        "profissional",
        "funcionario",
        "empresa_parceira",
        "operacao",
        "apoio",
        "admin",
        "super_admin",
      ]);
      if (!allowedRoles.has(auth.dbRole)) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Apenas técnicos, parceiros ou operadores autorizados podem atualizar pedidos.",
        });
      }

      const { data: bookingRow, error: bErr } = await supabase
        .from("bookings")
        .select("*")
        .eq("id", bookingId)
        .maybeSingle();

      if (bErr || !bookingRow) {
        return res.status(404).json({ ok: false, persisted: false, error: "Agendamento não encontrado." });
      }

      // Multi-tenant ownership check for field partners, employees, and partner companies
      const isStaff = STAFF_DB_ROLES.has(auth.dbRole);
      if (!isStaff) {
        const settingsForAuth = await readGlobalSettings(supabase);
        const settingsEmp = findOwnedEmployee(settingsForAuth, auth);
        const ownedPartnerCompany = findOwnedPartnerCompany(settingsForAuth, auth);
        const normName = (v?: string | null) => String(v || "").trim().toLowerCase();
        const myNames = new Set(
          [auth.fullName, settingsEmp?.name, ownedPartnerCompany?.commercialName]
            .map(normName)
            .filter(Boolean)
        );
        const assignedPartnerId = bookingRow.partner_id ? String(bookingRow.partner_id) : "";
        const assignedToNorm = normName(bookingRow.assigned_to);
        const isOwnedPartner =
          Boolean(assignedPartnerId && (assignedPartnerId === auth.userId || assignedPartnerId === ownedPartnerCompany?.id));
        const isOwnedAssignee = Boolean(assignedToNorm && myNames.has(assignedToNorm));
        const isUnclaimedOpenPool =
          !assignedPartnerId &&
          !assignedToNorm &&
          bookingRow.status === "Recebido" &&
          action === "partner_update_booking_status";

        if (!isOwnedPartner && !isOwnedAssignee && !isUnclaimedOpenPool) {
          return res.status(403).json({
            ok: false,
            persisted: false,
            error: "Acesso negado: este serviço está atribuído a outro profissional ou técnico.",
          });
        }
      }

      const existingDetails =
        bookingRow.payment_details && typeof bookingRow.payment_details === "object"
          ? bookingRow.payment_details
          : {};
      const existingHistory = Array.isArray(existingDetails.history) ? existingDetails.history : [];

      if (action === "partner_update_booking_status") {
        const nextStatus = safeStr(payload.status, 40);
        const VALID_BOOKING_STATUS = new Set([
          "Recebido",
          "Confirmado",
          "Em curso",
          "Concluído",
          "Cancelado",
        ]);
        if (!VALID_BOOKING_STATUS.has(nextStatus)) {
          return res.status(400).json({ ok: false, persisted: false, error: "Estado inválido." });
        }
        const assignedTo = safeStr(payload.assignedTo, 140) || bookingRow.assigned_to || auth.fullName;
        const note = safeStr(payload.note, 300);
        const nextHistory = [
          ...existingHistory,
          { at: now, status: nextStatus, ...(note ? { note } : {}) },
        ];
        const nextDetails = {
          ...existingDetails,
          assignedType:
            auth.dbRole === "funcionario"
              ? "EMPLOYEE"
              : auth.dbRole === "profissional"
              ? "PARTNER"
              : existingDetails.assignedType,
          history: nextHistory,
        };

        const resolvedPartnerId = payload.reject
          ? null
          : payload.assignPartnerId && UUID_RE.test(payload.assignPartnerId)
          ? payload.assignPartnerId
          : bookingRow.partner_id || (auth.dbRole === "profissional" ? auth.userId : null);

        const { error: updErr } = await supabase
          .from("bookings")
          .update({
            status: nextStatus,
            assigned_to: payload.reject ? null : assignedTo,
            partner_id: resolvedPartnerId,
            payment_details: nextDetails,
            updated_at: now,
          })
          .eq("id", bookingId);

        if (updErr) {
          return res.status(500).json({
            ok: false,
            persisted: false,
            error: `Falha ao atualizar agendamento: ${updErr.message}`,
          });
        }

        await safeRelationalWrite(
          supabase.from("bookings").update({ history: nextHistory }).eq("id", bookingId)
        );
        await safeRelationalWrite(
          supabase.from("booking_events").insert({
            booking_id: bookingId,
            status: nextStatus,
            note: note || `Atualizado por ${auth.fullName}.`,
            actor_id: auth.userId,
            created_at: now,
          })
        );

        return res.status(200).json({ ok: true, persisted: true, bookingId, status: nextStatus });
      }

      // record_booking_incident
      const incidentText = safeStr(payload.description, 1000);
      if (!incidentText) {
        return res.status(400).json({ ok: false, persisted: false, error: "Descrição obrigatória." });
      }
      const nextDetails = {
        ...existingDetails,
        history: [
          ...existingHistory,
          {
            at: now,
            status: bookingRow.status,
            note: `Ocorrência registada por ${auth.fullName}: ${incidentText}`,
          },
        ],
      };
      const { error: updErr } = await supabase
        .from("bookings")
        .update({ payment_details: nextDetails, updated_at: now })
        .eq("id", bookingId);

      if (updErr) {
        return res.status(500).json({
          ok: false,
          persisted: false,
          error: `Falha ao gravar ocorrência no agendamento: ${updErr.message}`,
        });
      }

      const settings = await readGlobalSettings(supabase);
      const settingsEmp = findOwnedEmployee(settings, auth);
      const occurrence = {
        id: `OC-${Date.now().toString().slice(-5)}`,
        type: "RECLAMACAO_CAMPO",
        title: `Ocorrência de campo (${bookingId})`,
        description: incidentText,
        relatedType: "BOOKING",
        relatedId: bookingId,
        severity: "MEDIA",
        status: "ABERTA",
        driverOrTechName: settingsEmp?.name || auth.fullName,
        createdAt: now,
      };
      const nextOccurrences = [
        occurrence,
        ...(Array.isArray(settings.operationalOccurrences) ? settings.operationalOccurrences : []),
      ];
      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        { ...settings, operationalOccurrences: nextOccurrences },
        auth.userId
      );
      await safeRelationalWrite(
        supabase.from("operational_occurrences").upsert({
          id: occurrence.id,
          type: occurrence.type,
          title: occurrence.title,
          description: occurrence.description,
          related_type: occurrence.relatedType,
          related_id: occurrence.relatedId,
          severity: occurrence.severity,
          status: occurrence.status,
          driver_or_tech_name: occurrence.driverOrTechName,
          reported_by: auth.userId,
          created_at: now,
          updated_at: now,
        })
      );
      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        record: occurrence,
        statePatch: { operationalOccurrences: nextOccurrences },
      });
    }

    // 23. Server-verified marketplace seller & affiliate commission persistence for confirmed order
    if (action === "record_order_marketplace_effects") {
      const orderId = safeStr(payload.orderId, 120);
      if (!orderId) {
        return res.status(400).json({ ok: false, persisted: false, error: "Encomenda inválida." });
      }

      const { data: orderRow, error: ordErr } = await supabase
        .from("product_orders")
        .select("*")
        .eq("id", orderId)
        .maybeSingle();

      if (ordErr || !orderRow) {
        return res.status(404).json({ ok: false, persisted: false, error: "Encomenda não encontrada." });
      }
      if (!STAFF_DB_ROLES.has(auth.dbRole) && String(orderRow.user_id) !== auth.userId) {
        return res.status(403).json({
          ok: false,
          persisted: false,
          error: "Sem permissão para processar efeitos desta encomenda.",
        });
      }

      const paymentDetails =
        orderRow.payment_details && typeof orderRow.payment_details === "object"
          ? { ...orderRow.payment_details }
          : {};

      if (paymentDetails.marketplaceEffectsApplied) {
        return res.status(200).json({ ok: true, persisted: true, alreadyApplied: true });
      }

      const settings = await readGlobalSettings(supabase);
      const pracaSettings = settings.pracaSettings || {};
      const sellers: any[] = Array.isArray(settings.sellers) ? [...settings.sellers] : [];
      const affiliates: any[] = Array.isArray(settings.affiliates) ? [...settings.affiliates] : [];
      const conversions: any[] = Array.isArray(settings.affiliateConversions)
        ? [...settings.affiliateConversions]
        : [];
      const affiliateCode = safeStr(payload.affiliateCode || paymentDetails.affiliateCode, 40).toUpperCase();
      const matchedAff = affiliateCode
        ? affiliates.find((a) => String(a?.code || "").toUpperCase() === affiliateCode)
        : null;

      const items = Array.isArray(orderRow.items) ? orderRow.items : [];
      const isPaid =
        orderRow.payment_status === "Confirmado" ||
        paymentDetails?.uiPaymentStatus === "Pago" ||
        paymentDetails?.uiPaymentStatus === "Confirmado";

      for (const item of items) {
        const prod = item?.product || {};
        const qty = Math.max(1, Number(item?.quantity || 1));
        const unitPrice = Number(prod.promotionalPriceAOA ?? prod.priceAOA ?? 0);
        const lineTotal = unitPrice * qty;
        if (lineTotal <= 0) continue;

        const platPct = Number(
          prod.platformCommissionRate ?? pracaSettings.defaultPlatformCommission ?? 10
        );
        const affPct = matchedAff
          ? Number(
              prod.affiliateCommissionRate ??
                matchedAff.defaultCommissionRate ??
                pracaSettings.defaultAffiliateCommission ??
                5
            )
          : 0;
        const platFee = Math.round((lineTotal * platPct) / 100);
        const affFee = matchedAff ? Math.round((lineTotal * affPct) / 100) : 0;
        const sellerNet = Math.max(0, lineTotal - platFee - affFee);

        const sIdx = sellers.findIndex((s) => s.id === prod.sellerId);
        if (sIdx !== -1) {
          sellers[sIdx] = {
            ...sellers[sIdx],
            totalSalesCount: Number(sellers[sIdx].totalSalesCount || 0) + qty,
            totalGrossAOA: Number(sellers[sIdx].totalGrossAOA || 0) + lineTotal,
            totalPlatformCommissionAOA:
              Number(sellers[sIdx].totalPlatformCommissionAOA || 0) + platFee,
            totalAffiliateCommissionAOA:
              Number(sellers[sIdx].totalAffiliateCommissionAOA || 0) + affFee,
            netBalanceAOA: Number(sellers[sIdx].netBalanceAOA || 0) + (isPaid ? sellerNet : 0),
            pendingBalanceAOA:
              Number(sellers[sIdx].pendingBalanceAOA || 0) + (isPaid ? 0 : sellerNet),
          };
        }

        if (matchedAff && affFee > 0) {
          conversions.unshift({
            id: `CONV-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
            affiliateId: matchedAff.id,
            affiliateCode: matchedAff.code,
            orderId,
            itemType: "PRODUCT",
            itemId: String(prod.id || ""),
            itemName: String(prod.name || "Produto"),
            saleAmountAOA: lineTotal,
            affiliateCommissionPercent: affPct,
            commissionAmountAOA: affFee,
            platformCommissionAOA: platFee,
            sellerId: prod.sellerId ? String(prod.sellerId) : undefined,
            sellerNetAOA: sellerNet,
            status: isPaid ? "APROVADO" : "PENDENTE",
            createdAt: now,
          });
          const aIdx = affiliates.findIndex((a) => a.id === matchedAff.id);
          if (aIdx !== -1) {
            affiliates[aIdx] = {
              ...affiliates[aIdx],
              totalOrdersReferred: Number(affiliates[aIdx].totalOrdersReferred || 0) + 1,
              totalSalesVolumeAOA: Number(affiliates[aIdx].totalSalesVolumeAOA || 0) + lineTotal,
              availableCommissionAOA:
                Number(affiliates[aIdx].availableCommissionAOA || 0) + (isPaid ? affFee : 0),
              pendingCommissionAOA:
                Number(affiliates[aIdx].pendingCommissionAOA || 0) + (isPaid ? 0 : affFee),
            };
          }
        }
      }

      const { payload: savedPayload } = await writeGlobalSettings(
        supabase,
        {
          ...settings,
          sellers,
          affiliates,
          affiliateConversions: conversions.slice(0, 500),
        },
        auth.userId
      );

      await supabase
        .from("product_orders")
        .update({
          payment_details: {
            ...paymentDetails,
            marketplaceEffectsApplied: true,
          },
          updated_at: now,
        })
        .eq("id", orderId);

      hooks?.onSettingsUpdated?.(savedPayload);
      return res.status(200).json({
        ok: true,
        persisted: true,
        statePatch: {
          sellers,
          affiliates,
          affiliateConversions: conversions.slice(0, 500),
        },
      });
    }

    return res.status(400).json({
      ok: false,
      persisted: false,
      error: `Ação desconhecida: ${action}`,
    });
  } catch (err: any) {
    console.error("[/api/portal-action] error:", err);
    return res.status(500).json({
      ok: false,
      persisted: false,
      error: err?.message || "Erro interno ao gravar ação no Supabase.",
    });
  }
}

export async function handleAdminReset(
  req: any,
  res: any,
  hooks?: { onSettingsUpdated?: (merged: Record<string, any>) => void }
) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, persisted: false, error: "Method not allowed" });
  }

  try {
    const auth = await verifyRequestAuth(req);
    if (!auth.ok) {
      return res.status(auth.status).json({
        ok: false,
        persisted: false,
        error: auth.error,
      });
    }

    if (!ADMIN_DB_ROLES.has(auth.dbRole)) {
      return res.status(403).json({
        ok: false,
        persisted: false,
        error: "Acesso negado: apenas administradores autorizados podem zerar módulos no Supabase.",
      });
    }

    if (!checkRateLimit(`admin-reset:${auth.userId}`, 5, 60_000)) {
      return res.status(429).json({
        ok: false,
        persisted: false,
        error: "Demasiadas tentativas de reinicialização. Aguarde 1 minuto.",
      });
    }

    const { confirm } = req.body || {};
    const isDemoOnly = confirm === "ZERAR_DEMONSTRACAO";
    const isFullOperational = confirm === "ZERAR_TUDO_SUPABASE";
    if (!isDemoOnly && !isFullOperational) {
      return res.status(400).json({
        ok: false,
        persisted: false,
        error: "Confirmação explícita obrigatória ('ZERAR_DEMONSTRACAO' ou 'ZERAR_TUDO_SUPABASE').",
      });
    }

    const supabase = auth.supabase;
    const now = new Date().toISOString();

    const demoTablesToPurge = [
      "commission_ledger",
      "payout_requests",
      "coupon_redemptions",
      "coupons",
      "support_ticket_internal_notes",
      "support_ticket_messages",
      "support_tickets",
      "operational_occurrences",
      "partner_applications",
      "b2b_contracts",
      "import_quotes",
      "virtual_card_requests",
      "intermediary_negotiations",
      "intermediary_listings",
      "affiliate_links",
      "affiliates",
      "employees",
      "partner_profiles",
      "professional_profiles",
      "admin_audit_logs",
    ];

    const fullExtraTables = [
      "payments",
      "booking_events",
      "product_order_events",
      "product_order_items",
      "user_addresses",
      "wallet_transactions",
      "wallets",
      "stock_audit_logs",
      "product_orders",
      "bookings",
      "products",
    ];

    const tablesToPurge = isFullOperational
      ? [...demoTablesToPurge, ...fullExtraTables]
      : demoTablesToPurge;

    const purgedTables: Record<string, number> = {};

    for (const tbl of tablesToPurge) {
      const { count } = await supabase
        .from(tbl)
        .select("*", { count: "exact", head: true });

      const { error } = await supabase.from(tbl).delete().neq("id", "__never_match__");
      if (error) {
        if (/column .*id.* does not exist/i.test(error.message)) {
          const { error: altErr } = await supabase
            .from(tbl)
            .delete()
            .neq("user_id", "00000000-0000-0000-0000-000000000000");
          if (altErr && !/does not exist|PGRST205|42P01/i.test(altErr.message)) {
            return res.status(500).json({
              ok: false,
              persisted: false,
              error: `Falha ao limpar tabela '${tbl}': ${altErr.message}`,
            });
          }
          purgedTables[tbl] = typeof count === "number" ? count : 0;
          continue;
        }

        if (!/does not exist|PGRST205|42P01/i.test(error.message)) {
          return res.status(500).json({
            ok: false,
            persisted: false,
            error: `Falha ao limpar tabela '${tbl}': ${error.message}`,
          });
        }
      }
      purgedTables[tbl] = typeof count === "number" ? count : 0;
    }

    const existingSettings = await readGlobalSettings(supabase);
    const demoPatch: Record<string, any> = {
      employees: [],
      registeredPartners: [],
      operationalOccurrences: [],
      coupons: [],
      supportTickets: [],
      contracts: [],
      applications: [],
      sellers: [],
      intermediaryListings: [],
      intermediaryNegotiations: [],
      importQuotes: [],
      virtualCardRequests: [],
      affiliates: [],
      affiliateLinks: [],
      affiliateConversions: [],
      pracaPayoutRequests: [],
      auditLogs: [],
      partnerWallet: {
        balanceAOA: 0,
        pendingPayoutAOA: 0,
        commissionRate: 0,
        payoutHistory: [],
      },
    };

    const fullOperationalPatch: Record<string, any> = isFullOperational
      ? {
          bookings: [],
          productOrders: [],
          products: [],
          featuredProducts: [],
          featured: [],
          featuredHomeProducts: [],
        }
      : {};

    const resetSettingsPatch = {
      ...demoPatch,
      ...fullOperationalPatch,
    };

    const resetSettings = {
      ...existingSettings,
      ...resetSettingsPatch,
      defaultCommissionRate: 0,
      ...(isFullOperational ? { seq: 1, orderSeq: 1 } : {}),
      _lastResetAt: now,
    };

    const { payload: savedPayload } = await writeGlobalSettings(
      supabase,
      resetSettings,
      auth.userId
    );
    hooks?.onSettingsUpdated?.(savedPayload);

    return res.status(200).json({
      ok: true,
      persisted: true,
      scope: isFullOperational ? "all_operational" : "demo_screens",
      purgedTables,
      resetSettingsPatch,
      timestamp: now,
      message: isFullOperational
        ? "Todos os módulos, produtos de teste, pedidos e tabelas operacionais foram zerados no Supabase."
        : "Todos os dados de demonstração dos painéis administrativos e de atendimento foram zerados no Supabase.",
    });
  } catch (err: any) {
    console.error("[/api/admin-reset] error:", err);
    return res.status(500).json({
      ok: false,
      persisted: false,
      error: err?.message || "Erro interno ao zerar módulos no Supabase.",
    });
  }
}
