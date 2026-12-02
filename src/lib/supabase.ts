import { createClient, SupabaseClient, type EmailOtpType } from "@supabase/supabase-js";
import type { Product, Service } from "./data";
import type { BookingRecord, ProductOrderRecord } from "./store";
import type {
  AdminCommissionRuleRow,
  AdminOperationalSnapshot,
  AdminPartnerProfileRow,
  AdminProfessionalProfileRow,
  AdminProfileRow,
  AdminWalletRow,
} from "./adminMetrics";

// VITE client environment variables (static import.meta.env access so Vite inlines identically in dev and prod)
const RAW_ENV_SUPABASE_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_SUPABASE_URL
    : "") || "";
const RAW_ENV_ANON_KEY_PRIMARY: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_SUPABASE_ANON_KEY
    : "") || "";
const RAW_ENV_PUBLISHABLE_KEY: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    : "") || "";
const RAW_ENV_PUBLISHABLE_DEFAULT_KEY: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY
    : "") || "";

const RAW_ENV_SUPABASE_ANON_KEY: string =
  RAW_ENV_ANON_KEY_PRIMARY ||
  RAW_ENV_PUBLISHABLE_KEY ||
  RAW_ENV_PUBLISHABLE_DEFAULT_KEY ||
  "";

const RAW_ENV_VITE_SITE_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_SITE_URL
    : "") || "";
const RAW_ENV_VITE_PUBLIC_SITE_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_PUBLIC_SITE_URL
    : "") || "";
const RAW_ENV_VITE_APP_URL: string =
  (typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env.VITE_APP_URL
    : "") || "";
const IS_PROD_BUILD: boolean = Boolean(
  typeof import.meta !== "undefined" && import.meta.env && import.meta.env.PROD
);

export const OFFICIAL_PRODUCTION_URL = "https://resolveexpress.vercel.app";

export interface SupabaseUrlValidationResult {
  valid: boolean;
  present: boolean;
  normalizedUrl: string;
  error: string | null;
}

export type SupabaseKeyFormat =
  | "sb_publishable"
  | "jwt_anon"
  | "custom"
  | "missing"
  | "invalid";

export interface SupabaseConfigDiagnostics {
  configured: boolean;
  urlPresent: boolean;
  anonKeyPresent: boolean;
  resolvedUrl: string;
  urlValid: boolean;
  keyValid: boolean;
  keyFormat: SupabaseKeyFormat;
  error: string | null;
}

function stripOuterQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Validates that VITE_SUPABASE_URL is exclusively the base Supabase project URL:
 * e.g. https://PROJECT_REF.supabase.co
 * Rejects spaces, control chars, query/hash fragments, and paths like /auth/v1, /rest/v1, /storage/v1.
 */
export function validateAndNormalizeSupabaseUrl(rawUrl: string): SupabaseUrlValidationResult {
  const raw = typeof rawUrl === "string" ? rawUrl : "";
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned) {
    return {
      valid: false,
      present: false,
      normalizedUrl: "",
      error: "VITE_SUPABASE_URL está ausente no bundle de produção.",
    };
  }

  if (/\s/.test(cleaned) || /[\u0000-\u001F\u007F]/.test(cleaned)) {
    return {
      valid: false,
      present: true,
      normalizedUrl: "",
      error: "VITE_SUPABASE_URL contém espaços ou caracteres inválidos.",
    };
  }

  if (
    cleaned.includes("your-project") ||
    cleaned.includes("placeholder-project")
  ) {
    return {
      valid: false,
      present: false,
      normalizedUrl: "",
      error: "VITE_SUPABASE_URL contém um valor placeholder.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      valid: false,
      present: true,
      normalizedUrl: "",
      error: "VITE_SUPABASE_URL não é uma URL válida. Formato esperado: https://PROJECT_REF.supabase.co",
    };
  }

  const isLocalHost =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(isLocalHost && parsed.protocol === "http:")) {
    return {
      valid: false,
      present: true,
      normalizedUrl: "",
      error: "VITE_SUPABASE_URL deve usar HTTPS (ex.: https://PROJECT_REF.supabase.co).",
    };
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return {
      valid: false,
      present: true,
      normalizedUrl: "",
      error: "VITE_SUPABASE_URL deve conter apenas a URL base sem credenciais, query string ou fragmento.",
    };
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, "");
  if (normalizedPath !== "") {
    return {
      valid: false,
      present: true,
      normalizedUrl: "",
      error: `VITE_SUPABASE_URL contém caminho indevido ('${parsed.pathname}'). Deve ser apenas a URL base (ex.: ${parsed.origin}).`,
    };
  }

  return {
    valid: true,
    present: true,
    normalizedUrl: parsed.origin,
    error: null,
  };
}

/**
 * Validates public Supabase client keys (both modern `sb_publishable_...` and legacy JWT `anon` keys).
 * Explicitly blocks secret/service-role keys (`sb_secret_...`) from browser initialization.
 */
export function normalizeAnonKey(rawKey: string): {
  valid: boolean;
  present: boolean;
  cleanedKey: string;
  keyFormat: SupabaseKeyFormat;
  error: string | null;
} {
  const cleaned = stripOuterQuotes(typeof rawKey === "string" ? rawKey : "");
  if (!cleaned) {
    return {
      valid: false,
      present: false,
      cleanedKey: "",
      keyFormat: "missing",
      error: "VITE_SUPABASE_ANON_KEY está ausente no bundle de produção.",
    };
  }
  if (/\s/.test(cleaned) || /[\u0000-\u001F\u007F]/.test(cleaned)) {
    return {
      valid: false,
      present: true,
      cleanedKey: "",
      keyFormat: "invalid",
      error: "VITE_SUPABASE_ANON_KEY contém espaços ou quebras de linha inválidas.",
    };
  }
  if (cleaned.includes("your-anon-key") || cleaned.includes("placeholder")) {
    return {
      valid: false,
      present: false,
      cleanedKey: "",
      keyFormat: "missing",
      error: "VITE_SUPABASE_ANON_KEY contém um valor placeholder.",
    };
  }
  if (cleaned.startsWith("sb_secret_")) {
    return {
      valid: false,
      present: true,
      cleanedKey: "",
      keyFormat: "invalid",
      error: "Foi fornecida uma Secret Key (sb_secret_...) em VITE_SUPABASE_ANON_KEY. Use a Publishable Key (sb_publishable_...) ou a chave pública anon.",
    };
  }
  const keyFormat: SupabaseKeyFormat = cleaned.startsWith("sb_publishable_")
    ? "sb_publishable"
    : cleaned.startsWith("eyJ")
    ? "jwt_anon"
    : "custom";
  return { valid: true, present: true, cleanedKey: cleaned, keyFormat, error: null };
}

const urlValidation = validateAndNormalizeSupabaseUrl(RAW_ENV_SUPABASE_URL);
const keyValidation = normalizeAnonKey(RAW_ENV_SUPABASE_ANON_KEY);

const supabaseUrl: string = urlValidation.valid ? urlValidation.normalizedUrl : "";
const supabaseAnonKey: string = keyValidation.valid ? keyValidation.cleanedKey : "";

/**
 * Returns non-secret configuration diagnostics for Supabase client initialization.
 * Never exposes keys or tokens.
 */
export function getSupabaseConfigDiagnostics(): SupabaseConfigDiagnostics {
  const configured = Boolean(urlValidation.valid && keyValidation.valid);
  const error = !configured
    ? [urlValidation.error, keyValidation.error].filter(Boolean).join(" ") ||
      "Supabase não está configurado."
    : null;
  return {
    configured,
    urlPresent: urlValidation.present,
    anonKeyPresent: keyValidation.present,
    resolvedUrl: supabaseUrl,
    urlValid: urlValidation.valid,
    keyValid: keyValidation.valid,
    keyFormat: keyValidation.keyFormat,
    error,
  };
}

/**
 * Returns the exact base URL used by the browser Supabase client (or "" if not validly configured).
 */
export function getSupabaseClientUrl(): string {
  return supabaseUrl;
}

/**
 * Checks if Supabase credentials have been configured validly in .env or Vercel/build environment.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(urlValidation.valid && keyValidation.valid);
}

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower.endsWith(".local")
  );
}

function normalizeHttpOrigin(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const cleaned = stripOuterQuotes(rawUrl);
  if (!cleaned || /placeholder|my_app_url/i.test(cleaned)) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the environment-appropriate redirect URL for Supabase Auth confirmation emails.
 * - Production: always https://resolveexpress.vercel.app (or valid non-localhost HTTPS VITE_SITE_URL)
 * - Development: actual local browser origin (e.g. http://localhost:3000)
 */
export function resolveAuthEmailRedirectUrl(opts?: {
  isProd?: boolean;
  windowOrigin?: string | null;
  windowHostname?: string | null;
  envSiteUrl?: string | null;
}): string {
  const isProd = opts?.isProd ?? IS_PROD_BUILD;
  const hostname =
    opts?.windowHostname ??
    (typeof window !== "undefined" ? window.location?.hostname : null) ??
    "";
  const origin =
    opts?.windowOrigin ??
    (typeof window !== "undefined" && window.location?.origin !== "null"
      ? window.location?.origin
      : null) ??
    "";
  const candidateEnv = normalizeHttpOrigin(
    opts?.envSiteUrl ??
      (RAW_ENV_VITE_SITE_URL || RAW_ENV_VITE_PUBLIC_SITE_URL || RAW_ENV_VITE_APP_URL)
  );

  const isOfficialProdHost =
    hostname.toLowerCase() === "resolveexpress.vercel.app" ||
    hostname.toLowerCase().endsWith(".vercel.app");

  if (isProd || isOfficialProdHost) {
    if (candidateEnv) {
      try {
        const envParsed = new URL(candidateEnv);
        if (envParsed.protocol === "https:" && !isLocalHostname(envParsed.hostname)) {
          return candidateEnv;
        }
      } catch {
        // Fallback to official production domain
      }
    }
    return OFFICIAL_PRODUCTION_URL;
  }

  const normalizedBrowserOrigin = normalizeHttpOrigin(origin);
  if (normalizedBrowserOrigin) {
    return normalizedBrowserOrigin;
  }
  if (candidateEnv) {
    return candidateEnv;
  }
  return "http://localhost:3000";
}

export function getAuthRedirectUrl(path = ""): string {
  const base = resolveAuthEmailRedirectUrl().replace(/\/+$/, "");
  const cleanPath = path.trim();
  if (!cleanPath || cleanPath === "/") return base;
  return `${base}${cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`}`;
}

const VALID_EMAIL_OTP_TYPES: ReadonlySet<string> = new Set([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export interface AuthCallbackParseResult {
  isCallback: boolean;
  isCallbackPath: boolean;
  code: string | null;
  tokenHash: string | null;
  otpType: EmailOtpType | null;
  accessToken: string | null;
  refreshToken: string | null;
  authType: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export function parseAuthCallbackFromLocation(loc?: {
  pathname?: string;
  search?: string;
  hash?: string;
}): AuthCallbackParseResult {
  const pathname =
    loc?.pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const search =
    loc?.search ?? (typeof window !== "undefined" ? window.location.search : "");
  const rawHash =
    loc?.hash ?? (typeof window !== "undefined" ? window.location.hash : "");

  const searchParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const trimmedHash = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;
  const isRouteHash = trimmedHash.startsWith("/");
  const hashParams = new URLSearchParams(!isRouteHash && trimmedHash.includes("=") ? trimmedHash : "");

  const getParam = (key: string): string | null => {
    const fromSearch = searchParams.get(key);
    if (fromSearch && fromSearch.trim()) return fromSearch.trim();
    const fromHash = hashParams.get(key);
    if (fromHash && fromHash.trim()) return fromHash.trim();
    return null;
  };

  const code = getParam("code");
  const tokenHash = getParam("token_hash");
  const rawType = getParam("type");
  const otpType = rawType && VALID_EMAIL_OTP_TYPES.has(rawType) ? (rawType as EmailOtpType) : null;
  const accessToken = hashParams.get("access_token")?.trim() || null;
  const refreshToken = hashParams.get("refresh_token")?.trim() || null;
  const error = getParam("error");
  const errorCode = getParam("error_code");
  const errorDescription = getParam("error_description");
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const isCallbackPath =
    normalizedPath === "/auth/callback" || trimmedHash.startsWith("/auth/callback");

  const isCallback = Boolean(
    code ||
      (tokenHash && otpType) ||
      accessToken ||
      error ||
      errorDescription ||
      isCallbackPath
  );

  return {
    isCallback,
    isCallbackPath,
    code,
    tokenHash,
    otpType,
    accessToken,
    refreshToken,
    authType: rawType,
    error,
    errorCode,
    errorDescription,
  };
}

// Capture the initial browser URL callback parameters synchronously BEFORE Supabase Auth
// asynchronously mutates window.location.hash during detectSessionInUrl initialization.
const INITIAL_AUTH_CALLBACK_SNAPSHOT: AuthCallbackParseResult | null =
  typeof window !== "undefined" ? parseAuthCallbackFromLocation() : null;

export function getInitialAuthCallbackSnapshot(): AuthCallbackParseResult | null {
  return INITIAL_AUTH_CALLBACK_SNAPSHOT;
}

/**
 * Official Supabase Client
 * Initialized strictly with base project URL (https://PROJECT_REF.supabase.co) and anon key
 * for browser-safe operations with Row-Level-Security (RLS).
 */
export const supabase: SupabaseClient = createClient(
  supabaseUrl || "https://placeholder-project.supabase.co",
  supabaseAnonKey || "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export async function getAuthAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function toValidUuidOrNull(value?: string | null): string | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

export interface AuthenticatedSessionResolution {
  ok: boolean;
  userId: string | null;
  hasSession: boolean;
  error?: string;
}

/**
 * Verifies an active Supabase Auth session and server-confirmed user UUID (`auth.uid()`),
 * attempting one automatic token refresh if the access token expired while a refresh token exists.
 * Never returns a local/memory UUID as authoritative.
 */
export async function resolveAuthenticatedUserStrict(): Promise<AuthenticatedSessionResolution> {
  if (!isSupabaseConfigured()) {
    return { ok: false, userId: null, hasSession: false, error: "Supabase não está configurado." };
  }

  try {
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    let activeSession = sessionData?.session ?? null;

    if (sessionErr) {
      console.warn("[AuthSession] getSession warning:", sessionErr.message);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const isNearExpiry = Boolean(
      activeSession?.expires_at && activeSession.expires_at <= nowSec + 30
    );

    if (activeSession?.refresh_token && (!activeSession.access_token || isNearExpiry)) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed?.session) {
        activeSession = refreshed.session;
      }
    }

    if (!activeSession?.access_token) {
      return {
        ok: false,
        userId: null,
        hasSession: false,
        error: "Sessão expirada ou inexistente. Inicie sessão novamente.",
      };
    }

    let { data: userData, error: userErr } = await supabase.auth.getUser();

    if ((userErr || !userData?.user?.id) && activeSession.refresh_token) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed?.session?.access_token) {
        activeSession = refreshed.session;
        const retry = await supabase.auth.getUser();
        userData = retry.data;
        userErr = retry.error;
      }
    }

    const confirmedUserId = toValidUuidOrNull(userData?.user?.id);
    if (userErr || !confirmedUserId || !activeSession?.access_token) {
      return {
        ok: false,
        userId: null,
        hasSession: false,
        error:
          userErr?.message ||
          "Não foi possível confirmar a sua sessão autenticada no servidor. Inicie sessão novamente.",
      };
    }

    return {
      ok: true,
      userId: confirmedUserId,
      hasSession: true,
    };
  } catch (err: any) {
    return {
      ok: false,
      userId: null,
      hasSession: false,
      error: err?.message || "Erro ao validar sessão autenticada no Supabase.",
    };
  }
}

function mapOrderPaymentStatusForDb(
  status?: string
): "Pendente" | "Confirmado" | "Reembolsado" | "Cancelado" {
  if (!status) return "Pendente";
  const normalized = status.trim();
  if (normalized === "Confirmado" || normalized === "Pago") return "Confirmado";
  if (normalized === "Reembolsado") return "Reembolsado";
  if (normalized === "Cancelado") return "Cancelado";
  return "Pendente";
}

function mapBookingPaymentStatusForDb(status?: string): string {
  if (!status) return "Pendente";
  const normalized = status.trim();
  if (normalized === "Pago" || normalized === "Confirmado") return "Confirmado";
  if (normalized === "Reembolsado") return "Reembolsado";
  if (normalized === "Cancelado") return "Cancelado";
  return "Pendente";
}

/* ==============================================================================
   SUPABASE DATA ACCESS HELPERS
   Works seamlessly alongside store.ts (with strict persistence error reporting)
   ============================================================================== */

function mapDbProductRowToProduct(row: any): Product {
  const rawSellerType = String(row.seller_type || "COMPANY").toUpperCase();
  const isPraca = Boolean(
    row.is_praca || rawSellerType === "PRACA_SELLER" || rawSellerType === "SELLER"
  );
  const sellerType: Product["sellerType"] =
    rawSellerType === "PARTNER"
      ? "PARTNER"
      : rawSellerType === "PRACA_SELLER" || rawSellerType === "SELLER"
      ? "PRACA_SELLER"
      : "COMPANY";

  return {
    id: String(row.id),
    name: String(row.name || ""),
    description: String(row.description || ""),
    priceAOA: Number(row.price_aoa || 0),
    promotionalPriceAOA:
      row.promotional_price_aoa !== null && row.promotional_price_aoa !== undefined
        ? Number(row.promotional_price_aoa)
        : undefined,
    available: row.available !== false,
    stock: Number(row.stock ?? 0),
    sellerName: String(row.seller_name || "Resolve Express Oficial"),
    sellerId: String(row.seller_id || "seller-admin"),
    sellerType,
    category: String(row.category || "Outros"),
    image: String(row.image || ""),
    imageFit: row.image_fit === "contain" ? "contain" : "cover",
    deliveryLocation: row.delivery_location || "Huambo (Todos os bairros)",
    estimatedDelivery: row.estimated_delivery || "30 a 60 minutos",
    warranty: row.warranty || undefined,
    unit: row.unit || "unidade",
    rating: Number(row.rating ?? 0),
    reviewsCount: Number(row.reviews_count ?? 0),
    badge: row.badge || undefined,
    isPraca,
    pracaCategoryId: row.praca_category_id || undefined,
    subcategory: row.subcategory || undefined,
    brand: row.brand || undefined,
    sku: row.sku || undefined,
    condition: row.condition === "USADO" ? "USADO" : "NOVO",
    images: Array.isArray(row.images) ? row.images : undefined,
    platformCommissionRate:
      row.platform_commission_rate !== null && row.platform_commission_rate !== undefined
        ? Number(row.platform_commission_rate)
        : undefined,
    affiliateCommissionRate:
      row.affiliate_commission_rate !== null && row.affiliate_commission_rate !== undefined
        ? Number(row.affiliate_commission_rate)
        : undefined,
    deliveryOption:
      row.delivery_option === "DELIVERY" ||
      row.delivery_option === "PICKUP" ||
      row.delivery_option === "BOTH"
        ? row.delivery_option
        : undefined,
    status:
      row.status === "OCULTO" ||
      row.status === "PENDENTE_APROVACAO" ||
      row.status === "ARQUIVADO"
        ? row.status
        : "ATIVO",
  };
}

/**
 * Fetches products from Supabase with detailed status
 */
export async function getSupabaseProductsDetailed(options?: {
  includeUnavailable?: boolean;
}): Promise<{ ok: boolean; products: Product[]; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, products: [], error: "Supabase não está configurado." };
  }
  try {
    let query = supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (!options?.includeUnavailable) {
      query = query.eq("available", true);
    }

    const { data, error } = await query;

    if (error) {
      console.warn("Supabase fetch products warning:", error.message);
      return { ok: false, products: [], error: error.message };
    }

    return {
      ok: true,
      products: (data || []).map(mapDbProductRowToProduct),
    };
  } catch (err: any) {
    console.warn("Failed to reach Supabase products table:", err);
    return {
      ok: false,
      products: [],
      error: err?.message || "Erro ao consultar public.products.",
    };
  }
}

/**
 * Fetches all active products from Supabase
 */
export async function getSupabaseProducts(): Promise<Product[] | null> {
  const res = await getSupabaseProductsDetailed({ includeUnavailable: false });
  if (!res.ok || res.products.length === 0) return null;
  return res.products;
}

/**
 * Saves or updates a product in Supabase with structured error reporting
 */
export async function saveSupabaseProductStrict(
  prod: Product
): Promise<{ ok: boolean; product?: Product; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const cleanImage =
      prod.image && !prod.image.trim().toLowerCase().startsWith("data:")
        ? prod.image.trim()
        : "";
    const now = new Date().toISOString();

    const corePayload = {
      id: prod.id,
      name: prod.name.trim(),
      description:
        prod.description?.trim() ||
        "Produto disponível no catálogo oficial Resolve Express.",
      price_aoa: Number(prod.priceAOA),
      promotional_price_aoa:
        prod.promotionalPriceAOA && Number(prod.promotionalPriceAOA) > 0
          ? Number(prod.promotionalPriceAOA)
          : null,
      stock: Math.max(0, Math.floor(Number(prod.stock || 0))),
      available: prod.available !== false,
      seller_name: prod.sellerName?.trim() || "Resolve Express Oficial",
      seller_id: prod.sellerId?.trim() || "seller-admin",
      seller_type: prod.sellerType === "PRACA_SELLER" ? "PRACA_SELLER" : prod.sellerType,
      category: prod.category,
      image: cleanImage || "",
      delivery_location: prod.deliveryLocation || "Huambo (Todos os bairros)",
      estimated_delivery: prod.estimatedDelivery || "30 a 60 minutos",
      warranty: prod.warranty || null,
      unit: prod.unit || "unidade",
      rating: prod.rating ?? 0,
      reviews_count: prod.reviewsCount ?? 0,
      badge: prod.badge || null,
      updated_at: now,
    };

    const extendedPayload = {
      ...corePayload,
      image_fit: prod.imageFit || "cover",
      is_praca: Boolean(prod.isPraca || prod.sellerType === "PRACA_SELLER"),
      praca_category_id: prod.pracaCategoryId || null,
      subcategory: prod.subcategory || null,
      brand: prod.brand || null,
      sku: prod.sku || null,
      condition: prod.condition || "NOVO",
      images: Array.isArray(prod.images) ? prod.images : [],
      platform_commission_rate:
        prod.platformCommissionRate !== undefined ? Number(prod.platformCommissionRate) : null,
      affiliate_commission_rate:
        prod.affiliateCommissionRate !== undefined ? Number(prod.affiliateCommissionRate) : null,
      delivery_option: prod.deliveryOption || "BOTH",
      status: prod.status || (prod.available === false ? "OCULTO" : "ATIVO"),
    };

    let { data, error } = await supabase
      .from("products")
      .upsert(extendedPayload, { onConflict: "id" })
      .select("*")
      .maybeSingle();

    // Compatibility fallback if incremental migration columns/constraint aren't applied yet on remote DB
    const errCode = (error as any)?.code || "";
    const errMsg = error?.message || "";
    if (
      error &&
      (errCode === "42703" ||
        errCode === "PGRST204" ||
        errCode === "23514" ||
        /column .* does not exist|schema cache|products_seller_type_check/i.test(errMsg))
    ) {
      const legacyPayload = {
        ...corePayload,
        seller_type:
          prod.sellerType === "PRACA_SELLER" ? ("SELLER" as const) : prod.sellerType,
      };
      const fallbackRes = await supabase
        .from("products")
        .upsert(legacyPayload, { onConflict: "id" })
        .select("*")
        .maybeSingle();
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) {
      console.warn("Supabase save product error:", error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true, product: data ? mapDbProductRowToProduct(data) : prod };
  } catch (err: any) {
    console.warn("Supabase save product exception:", err);
    return { ok: false, error: err?.message || "Erro ao gravar produto no Supabase." };
  }
}

export async function updateSupabaseProductPatch(
  id: string,
  patch: Partial<{
    available: boolean;
    stock: number;
    status: Product["status"];
  }>
): Promise<{ ok: boolean; notFound?: boolean; product?: Product; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const dbPatch: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.available !== undefined) dbPatch.available = patch.available;
    if (patch.stock !== undefined) dbPatch.stock = Math.max(0, Math.floor(Number(patch.stock)));
    if (patch.status !== undefined) dbPatch.status = patch.status;

    let { data, error } = await supabase
      .from("products")
      .update(dbPatch)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    const errCode = (error as any)?.code || "";
    if (
      error &&
      patch.status !== undefined &&
      (errCode === "42703" || errCode === "PGRST204" || /status/i.test(error.message))
    ) {
      const { status: _ignored, ...corePatch } = dbPatch;
      const retryRes = await supabase
        .from("products")
        .update(corePatch)
        .eq("id", id)
        .select("*")
        .maybeSingle();
      data = retryRes.data;
      error = retryRes.error;
    }

    if (error) {
      return { ok: false, error: error.message };
    }
    if (!data) {
      return { ok: false, notFound: true, error: "Produto não encontrado em public.products." };
    }
    return { ok: true, product: mapDbProductRowToProduct(data) };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao atualizar produto no Supabase." };
  }
}

export async function deleteSupabaseProductStrict(
  id: string
): Promise<{ ok: boolean; referencedInOrders?: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) {
      const errCode = (error as any)?.code || "";
      const isFk =
        errCode === "23503" || /foreign key constraint|violates foreign key/i.test(error.message);
      return {
        ok: false,
        referencedInOrders: isFk,
        error: isFk
          ? "Este produto está associado a registos/encomendas na base de dados. Desative o produto em vez de eliminar para preservar o histórico."
          : error.message,
      };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao eliminar produto no Supabase." };
  }
}

export async function saveSupabaseProduct(prod: Product): Promise<boolean> {
  const res = await saveSupabaseProductStrict(prod);
  return res.ok;
}

/**
 * Saves or updates a Booking in Supabase with strict error reporting
 */
export async function syncBookingToSupabaseStrict(
  booking: BookingRecord,
  mode: "insert" | "update" = "insert"
): Promise<{ ok: boolean; data?: any; error?: string; requiresAuth?: boolean }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const authState = await resolveAuthenticatedUserStrict();
    if (!authState.ok || !authState.userId) {
      return {
        ok: false,
        requiresAuth: true,
        error:
          "A sua sessão expirou ou não está autenticada no servidor. Inicie sessão novamente para confirmar o pedido.",
      };
    }

    const requestedUserId = toValidUuidOrNull(booking.userId || (booking as any).user_id);
    const resolvedUserId = authState.userId;
    const validPartnerId = toValidUuidOrNull(booking.partnerId);

    const paymentDetailsPayload = {
      ...(booking.paymentDetails || {}),
      uiPaymentStatus: booking.paymentStatus,
      selectedPaymentMethod: booking.payment,
      selectedPaymentReference: booking.paymentReference || null,
    };

    if (mode === "update") {
      const { data, error } = await supabase
        .from("bookings")
        .update({
          proof_of_payment: booking.proofOfPayment || null,
          payment_details: paymentDetailsPayload,
        })
        .eq("id", booking.id)
        .select()
        .single();

      if (error) {
        const errCode = (error as any)?.code ?? null;
        console.warn("Supabase update booking payment error:", {
          code: errCode,
          message: error.message,
          details: (error as any)?.details ?? null,
          hint: (error as any)?.hint ?? null,
          hasSession: authState.hasSession,
          userMatched: !requestedUserId || requestedUserId === resolvedUserId,
        });
        return { ok: false, error: error.message };
      }
      return { ok: true, data };
    }

    const { data, error } = await supabase
      .from("bookings")
      .insert({
        id: booking.id,
        user_id: resolvedUserId,
        service_id: booking.serviceId,
        service_name: booking.service,
        category: booking.category,
        customer_name: booking.customer,
        customer_phone: booking.phone,
        date: booking.date,
        time: booking.slot,
        location: booking.address,
        province: booking.province || "Huambo",
        municipio: booking.municipio || "Huambo",
        bairro: booking.bairro || null,
        details: booking.details || null,
        status: booking.status,
        payment_status: mapBookingPaymentStatusForDb(booking.paymentStatus),
        payment_method: booking.payment,
        payment_reference: booking.paymentReference || null,
        payment_details: paymentDetailsPayload,
        proof_of_payment: booking.proofOfPayment || null,
        total_aoa: booking.total,
        assigned_to: booking.assignedTo || null,
        partner_id: validPartnerId,
      })
      .select()
      .single();

    if (error) {
      const errCode = (error as any)?.code ?? null;
      const isRlsError =
        errCode === "42501" || /row-level security/i.test(error.message || "");
      console.warn("Supabase insert booking error:", {
        code: errCode,
        message: error.message,
        details: (error as any)?.details ?? null,
        hint: (error as any)?.hint ?? null,
        hasSession: authState.hasSession,
        userMatched: !requestedUserId || requestedUserId === resolvedUserId,
      });
      return {
        ok: false,
        error: isRlsError
          ? `Permissão bloqueada pela política RLS da tabela "bookings" (${error.message}). Confirme a sessão ou aplique a migração supabase/migrations/20261130000000_fix_bookings_rls.sql no Supabase.`
          : error.message,
      };
    }
    return { ok: true, data };
  } catch (err: any) {
    console.warn("Supabase sync booking exception:", err);
    return { ok: false, error: err?.message || "Erro ao sincronizar agendamento no Supabase." };
  }
}

export async function syncBookingToSupabase(booking: BookingRecord): Promise<boolean> {
  const res = await syncBookingToSupabaseStrict(booking, "insert");
  return res.ok;
}

export async function updateSupabaseBookingStatus(
  id: string,
  patch: {
    status?: BookingRecord["status"];
    assignedTo?: string | null;
    partnerId?: string | null;
    paymentStatus?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.status !== undefined) updatePayload.status = patch.status;
    if (patch.assignedTo !== undefined) updatePayload.assigned_to = patch.assignedTo;
    if (patch.partnerId !== undefined) {
      updatePayload.partner_id = toValidUuidOrNull(patch.partnerId);
    }
    if (patch.paymentStatus !== undefined) {
      updatePayload.payment_status = mapBookingPaymentStatusForDb(patch.paymentStatus);
    }

    const { error } = await supabase.from("bookings").update(updatePayload).eq("id", id);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao atualizar agendamento no Supabase." };
  }
}

/**
 * Saves or updates a Product Order in Supabase with strict error reporting
 */
export async function syncOrderToSupabaseStrict(
  order: ProductOrderRecord,
  mode: "insert" | "update_payment" = "insert"
): Promise<{ ok: boolean; data?: any; error?: string; requiresAuth?: boolean }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const authState = await resolveAuthenticatedUserStrict();
    const resolvedUserId = authState.userId;

    if (!authState.ok || !resolvedUserId) {
      return {
        ok: false,
        requiresAuth: true,
        error: "Sessão autenticada obrigatória no Supabase para registar encomendas. Inicie sessão novamente.",
      };
    }

    const paymentDetailsPayload = {
      ...(order.paymentDetails || {}),
      uiPaymentStatus: order.paymentStatus,
    };

    if (mode === "update_payment") {
      const { data, error } = await supabase
        .from("product_orders")
        .update({
          payment_method: order.paymentMethod,
          payment_reference: order.paymentReference || null,
          proof_of_payment: order.proofOfPayment || null,
          payment_details: paymentDetailsPayload,
        })
        .eq("id", order.id)
        .select()
        .single();

      if (error) {
        console.warn("Supabase update order payment error:", error.message);
        return { ok: false, error: error.message };
      }
      return { ok: true, data };
    }

    const { data, error } = await supabase
      .from("product_orders")
      .insert({
        id: order.id,
        user_id: resolvedUserId,
        customer_name: order.customerName,
        customer_phone: order.customerPhone,
        items: order.items,
        subtotal_aoa: order.subtotalAOA,
        delivery_fee_aoa: order.deliveryFeeAOA,
        discount_aoa: order.discountAOA,
        total_aoa: order.totalAOA,
        delivery_address: order.deliveryAddress,
        delivery_bairro: order.deliveryBairro,
        delivery_province: order.deliveryProvince || "Huambo",
        delivery_municipio: order.deliveryMunicipio || "Huambo",
        payment_method: order.paymentMethod,
        payment_status: mapOrderPaymentStatusForDb(order.paymentStatus),
        payment_reference: order.paymentReference || null,
        payment_details: paymentDetailsPayload,
        proof_of_payment: order.proofOfPayment || null,
        order_status: order.orderStatus,
        seller_names: order.sellerNames || [],
      })
      .select()
      .single();

    if (error) {
      console.warn("Supabase insert order error:", error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true, data };
  } catch (err: any) {
    console.warn("Supabase sync order exception:", err);
    return { ok: false, error: err?.message || "Erro ao sincronizar encomenda no Supabase." };
  }
}

export async function syncOrderToSupabase(order: ProductOrderRecord): Promise<boolean> {
  const res = await syncOrderToSupabaseStrict(order, "insert");
  return res.ok;
}

export async function updateSupabaseOrderStatus(
  id: string,
  patch: {
    orderStatus?: ProductOrderRecord["orderStatus"];
    paymentStatus?: string;
    assignedDriver?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.orderStatus !== undefined) updatePayload.order_status = patch.orderStatus;
    if (patch.paymentStatus !== undefined) {
      updatePayload.payment_status = mapOrderPaymentStatusForDb(patch.paymentStatus);
    }
    if (patch.assignedDriver !== undefined) {
      const { data: existingRow } = await supabase
        .from("product_orders")
        .select("payment_details")
        .eq("id", id)
        .maybeSingle();
      const existingDetails =
        existingRow?.payment_details && typeof existingRow.payment_details === "object"
          ? existingRow.payment_details
          : {};
      updatePayload.payment_details = {
        ...existingDetails,
        assignedDriver: patch.assignedDriver,
      };
    }

    const { error } = await supabase.from("product_orders").update(updatePayload).eq("id", id);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao atualizar encomenda no Supabase." };
  }
}

export async function getSupabaseWallet(userId: string): Promise<{
  ok: boolean;
  balanceAOA: number;
  transactions: Array<{
    id: string;
    date: string;
    amountAOA: number;
    type: "credit" | "debit";
    description: string;
  }>;
  error?: string;
}> {
  if (!isSupabaseConfigured() || !userId) {
    return { ok: false, balanceAOA: 0, transactions: [], error: "Supabase não configurado." };
  }
  try {
    const { data: walletRow, error: walletErr } = await supabase
      .from("wallets")
      .select("balance_aoa")
      .eq("user_id", userId)
      .maybeSingle();

    if (walletErr) {
      return { ok: false, balanceAOA: 0, transactions: [], error: walletErr.message };
    }

    const { data: txRows } = await supabase
      .from("wallet_transactions")
      .select("id, type, amount_aoa, description, reference, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);

    return {
      ok: true,
      balanceAOA: Number(walletRow?.balance_aoa ?? 0),
      transactions: (txRows || []).map((t: any) => ({
        id: String(t.reference || t.id),
        date: String(t.created_at || "").slice(0, 16).replace("T", " "),
        amountAOA: Number(t.amount_aoa || 0),
        type: t.type === "credit" ? "credit" : "debit",
        description: String(t.description || ""),
      })),
    };
  } catch (err: any) {
    return {
      ok: false,
      balanceAOA: 0,
      transactions: [],
      error: err?.message || "Erro ao consultar carteira.",
    };
  }
}

/**
 * Executes a wallet movement strictly via transactional RPC (NO direct table upsert fallback)
 */
export async function executeWalletMovementStrict(params: {
  userId: string;
  type: "credit" | "debit";
  amountAOA: number;
  description: string;
  reference: string;
}): Promise<{ ok: boolean; balanceAOA?: number; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  if (!params.userId || !toValidUuidOrNull(params.userId)) {
    return { ok: false, error: "Utilizador autenticado válido é obrigatório para movimentar a carteira." };
  }
  if (!params.reference || !params.reference.trim()) {
    return { ok: false, error: "Referência única de transação é obrigatória." };
  }
  try {
    const { data, error } = await supabase.rpc("execute_wallet_movement", {
      p_user_id: params.userId,
      p_type: params.type,
      p_amount: params.amountAOA,
      p_description: params.description,
      p_reference: params.reference.trim(),
    });

    if (error) {
      console.warn("Wallet RPC execution error:", error.message);
      return { ok: false, error: error.message };
    }

    const nextBal = Number(data?.new_balance ?? data?.balance_aoa ?? 0);
    return { ok: true, balanceAOA: nextBal };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Erro ao executar movimento na carteira.",
    };
  }
}

export async function syncWalletToSupabase(
  userId: string,
  _balanceAOA: number,
  transaction?: {
    type: "credit" | "debit";
    amountAOA: number;
    description: string;
    reference?: string;
  }
): Promise<boolean> {
  if (!transaction || !transaction.reference) return false;
  const res = await executeWalletMovementStrict({
    userId,
    type: transaction.type,
    amountAOA: transaction.amountAOA,
    description: transaction.description,
    reference: transaction.reference,
  });
  return res.ok;
}

/**
 * Atomic, client-authorized wallet debit via SECURITY DEFINER SQL RPC (debit_client_wallet_atomic).
 * Replaces direct execute_wallet_movement calls for end users during checkout.
 */
export async function debitClientWalletAtomicStrict(params: {
  amountAOA: number;
  description: string;
  reference: string;
}): Promise<{ ok: boolean; balanceAOA?: number; reference?: string; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  const authState = await resolveAuthenticatedUserStrict();
  if (!authState.ok || !authState.userId) {
    return {
      ok: false,
      error: "Inicie sessão com uma conta autenticada para pagar com a Carteira.",
    };
  }
  const cleanRef = (params.reference || "").trim();
  if (!cleanRef) {
    return { ok: false, error: "Referência única de pagamento obrigatória." };
  }
  try {
    const { data, error } = await supabase.rpc("debit_client_wallet_atomic", {
      p_amount: Math.round(params.amountAOA),
      p_description: params.description,
      p_reference: cleanRef,
    });

    if (error) {
      const missingRpc =
        /could not find the function|does not exist|PGRST202/i.test(error.message || "");
      return {
        ok: false,
        error: missingRpc
          ? "Função de débito seguro da carteira ainda não aplicada no Supabase. Execute a migração M01 no SQL Editor."
          : error.message,
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    const nextBal = Number(row?.new_balance ?? row?.balance_aoa ?? 0);
    return {
      ok: true,
      balanceAOA: nextBal,
      reference: String(row?.reference || cleanRef),
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Erro ao debitar a carteira no servidor.",
    };
  }
}

/**
 * Links an already-executed WAL-* debit transaction to a booking or product_order and marks it paid on the server.
 */
export async function confirmWalletPaidTargetStrict(params: {
  itemType: "booking" | "order";
  itemId: string;
  reference: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const { error } = await supabase.rpc("confirm_wallet_paid_target", {
      p_target_type: params.itemType === "order" ? "product_order" : "booking",
      p_target_id: params.itemId,
      p_tx_reference: params.reference.trim(),
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao confirmar pagamento por carteira." };
  }
}

/* ==============================================================================
   AUTHENTICATION & PROFILE SERVICES (SUPABASE AUTH + PROFILES)
   ============================================================================== */

export function mapDbRoleToUserRoleStrict(
  dbRole?: string | null
): import("./store").UserRole | null {
  if (typeof dbRole !== "string") return null;
  switch (dbRole.trim().toLowerCase()) {
    case "super_admin":
      return "SUPER_ADMIN";
    case "admin":
      return "ADMIN";
    case "operacao":
      return "OPERATIONS";
    case "apoio":
      return "CUSTOMER_SUPPORT";
    case "empresa_parceira":
      return "BUSINESS_PARTNER";
    case "profissional":
      return "PROFESSIONAL";
    case "funcionario":
      return "EMPLOYEE";
    case "vendedor":
      return "SELLER";
    case "afiliado":
      return "AFFILIATE";
    case "cliente":
      return "CUSTOMER";
    default:
      return null;
  }
}

export function mapDbRoleToUserRole(dbRole: string): import("./store").UserRole {
  return mapDbRoleToUserRoleStrict(dbRole) || "CUSTOMER";
}

export function mapUserRoleToDbRole(role: import("./store").UserRole): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "super_admin";
    case "ADMIN":
      return "admin";
    case "OPERATIONS":
      return "operacao";
    case "CUSTOMER_SUPPORT":
      return "apoio";
    case "BUSINESS_PARTNER":
    case "PARTNER":
      return "empresa_parceira";
    case "PROFESSIONAL":
      return "profissional";
    case "EMPLOYEE":
      return "funcionario";
    case "SELLER":
      return "vendedor";
    case "AFFILIATE":
      return "afiliado";
    case "CUSTOMER":
    default:
      return "cliente";
  }
}

/**
 * Real Supabase sign in with password
 */
export async function signInWithSupabase(email: string, pass: string) {
  const diag = getSupabaseConfigDiagnostics();
  if (!diag.configured) {
    return {
      data: null,
      error: new Error(diag.error || "Supabase não está configurado."),
    };
  }
  return await supabase.auth.signInWithPassword({
    email: email.trim(),
    password: pass,
  });
}

/**
 * Real Supabase sign up with metadata and environment-aware emailRedirectTo
 */
export async function signUpWithSupabase(params: {
  email: string;
  pass: string;
  fullName: string;
  phone?: string;
  role?: string;
  province?: string;
  municipio?: string;
  bairro?: string;
  address?: string;
  reference?: string;
}) {
  const diag = getSupabaseConfigDiagnostics();
  if (!diag.configured) {
    return {
      data: null,
      error: new Error(diag.error || "Supabase não está configurado."),
    };
  }
  const emailRedirectTo = getAuthRedirectUrl();
  return await supabase.auth.signUp({
    email: params.email.trim(),
    password: params.pass,
    options: {
      emailRedirectTo,
      data: {
        full_name: params.fullName.trim(),
        phone: params.phone?.trim() || "",
        // Security: Public signups can NEVER request administrative roles
        role: "cliente",
        province: params.province || "Huambo",
        municipio: params.municipio || "Huambo",
        bairro: params.bairro?.trim() || "",
        address: params.address?.trim() || "",
        reference: params.reference?.trim() || "",
      },
    },
  });
}

/**
 * Resends the signup confirmation email using the environment-aware redirect URL.
 */
export async function resendSignupConfirmationEmail(email: string) {
  const diag = getSupabaseConfigDiagnostics();
  if (!diag.configured) {
    return {
      data: null,
      error: new Error(diag.error || "Supabase não está configurado."),
    };
  }
  const trimmed = email.trim();
  if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
    return {
      data: null,
      error: new Error("Introduza um endereço de email válido para reenviar a confirmação."),
    };
  }
  return await supabase.auth.resend({
    type: "signup",
    email: trimmed,
    options: {
      emailRedirectTo: getAuthRedirectUrl(),
    },
  });
}

export interface AuthCallbackCompletionResult {
  handled: boolean;
  ok: boolean;
  session: import("@supabase/supabase-js").Session | null;
  user: import("@supabase/supabase-js").User | null;
  authType: string | null;
  error: string | null;
}

let inFlightAuthCallbackPromise: Promise<AuthCallbackCompletionResult> | null = null;
let cachedAuthCallbackResult: AuthCallbackCompletionResult | null = null;

function formatCallbackUrlError(parsed: AuthCallbackParseResult): string {
  const rawDesc = (parsed.errorDescription || parsed.error || "").replace(/\+/g, " ").trim();
  const code = (parsed.errorCode || "").toLowerCase();
  if (code === "otp_expired" || /expired|invalid/i.test(rawDesc)) {
    return "O link de confirmação expirou ou já foi utilizado. Solicite um novo email de confirmação ou tente iniciar sessão.";
  }
  if (/access_denied/i.test(parsed.error || "") && !rawDesc) {
    return "A confirmação do email foi cancelada ou recusada. Solicite um novo link de confirmação.";
  }
  return rawDesc || "Não foi possível validar o link de confirmação de email.";
}

export function cleanAuthCallbackUrl(targetHashRoute?: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleanHash = targetHashRoute
      ? `#${targetHashRoute.startsWith("/") ? targetHashRoute : `/${targetHashRoute}`}`
      : window.location.hash.startsWith("#/") && !window.location.hash.startsWith("#/auth/callback")
      ? window.location.hash
      : "";
    window.history.replaceState({}, document.title, `/${cleanHash}`);
  } catch {
    // Ignore history API restrictions
  }
}

/**
 * Completes Supabase Auth confirmation callbacks (PKCE ?code=, OTP ?token_hash=&type=,
 * or implicit #access_token=...) and validates the resulting session via getUser().
 * Safe against React StrictMode double-invocation and single-use code replay.
 */
export async function completeAuthCallbackFromUrl(): Promise<AuthCallbackCompletionResult> {
  if (cachedAuthCallbackResult) return cachedAuthCallbackResult;
  if (inFlightAuthCallbackPromise) return inFlightAuthCallbackPromise;

  const liveParsed = typeof window !== "undefined" ? parseAuthCallbackFromLocation() : null;
  const parsed: AuthCallbackParseResult =
    liveParsed?.isCallback
      ? liveParsed
      : INITIAL_AUTH_CALLBACK_SNAPSHOT || {
          isCallback: false,
          isCallbackPath: false,
          code: null,
          tokenHash: null,
          otpType: null,
          accessToken: null,
          refreshToken: null,
          authType: null,
          error: null,
          errorCode: null,
          errorDescription: null,
        };

  if (!parsed.isCallback) {
    return {
      handled: false,
      ok: true,
      session: null,
      user: null,
      authType: null,
      error: null,
    };
  }

  inFlightAuthCallbackPromise = (async (): Promise<AuthCallbackCompletionResult> => {
    if (!isSupabaseConfigured()) {
      return {
        handled: true,
        ok: false,
        session: null,
        user: null,
        authType: parsed.authType,
        error: "Supabase não está configurado para concluir a confirmação de email.",
      };
    }

    if (parsed.error || parsed.errorDescription) {
      return {
        handled: true,
        ok: false,
        session: null,
        user: null,
        authType: parsed.authType,
        error: formatCallbackUrlError(parsed),
      };
    }

    try {
      // 1. Let Supabase finish its built-in detectSessionInUrl / storage initialization first
      const { data: initialSessData, error: initialSessErr } = await supabase.auth.getSession();
      let activeSession = initialSessData?.session ?? null;

      if (initialSessErr && !activeSession) {
        console.warn("[AuthCallback] getSession error during callback:", initialSessErr.message);
      }

      // 2. PKCE code exchange (only if detectSessionInUrl did not already exchange the code)
      if (!activeSession && parsed.code) {
        const { data: exData, error: exErr } = await supabase.auth.exchangeCodeForSession(parsed.code);
        if (exErr) {
          return {
            handled: true,
            ok: false,
            session: null,
            user: null,
            authType: parsed.authType,
            error:
              /expired|invalid/i.test(exErr.message)
                ? "O link de confirmação expirou ou já foi utilizado. Solicite um novo email de confirmação."
                : `Erro ao validar código de confirmação: ${exErr.message}`,
          };
        }
        activeSession = exData.session ?? null;
      }

      // 3. Token-hash OTP verification (for custom email templates using token_hash)
      if (!activeSession && parsed.tokenHash && parsed.otpType) {
        const { data: otpData, error: otpErr } = await supabase.auth.verifyOtp({
          token_hash: parsed.tokenHash,
          type: parsed.otpType,
        });
        if (otpErr) {
          return {
            handled: true,
            ok: false,
            session: null,
            user: null,
            authType: parsed.authType,
            error:
              /expired|invalid/i.test(otpErr.message)
                ? "O link de confirmação expirou ou já foi utilizado. Solicite um novo email de confirmação."
                : `Erro ao confirmar token de verificação: ${otpErr.message}`,
          };
        }
        activeSession = otpData.session ?? null;
      }

      // 4. Implicit hash tokens fallback (if detectSessionInUrl didn't persist them yet)
      if (!activeSession && parsed.accessToken && parsed.refreshToken) {
        const { data: setSessData, error: setSessErr } = await supabase.auth.setSession({
          access_token: parsed.accessToken,
          refresh_token: parsed.refreshToken,
        });
        if (setSessErr) {
          return {
            handled: true,
            ok: false,
            session: null,
            user: null,
            authType: parsed.authType,
            error: `Erro ao iniciar sessão após confirmação: ${setSessErr.message}`,
          };
        }
        activeSession = setSessData.session ?? null;
      }

      // 5. Server-side JWT / user validation via Supabase Auth
      if (!activeSession) {
        const { data: postSess } = await supabase.auth.getSession();
        activeSession = postSess?.session ?? null;
      }

      if (!activeSession) {
        return {
          handled: true,
          ok: false,
          session: null,
          user: null,
          authType: parsed.authType,
          error:
            "Confirmação processada, mas nenhuma sessão ativa foi recebida. Inicie sessão com o seu email e palavra-passe.",
        };
      }

      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userData?.user) {
        return {
          handled: true,
          ok: false,
          session: null,
          user: null,
          authType: parsed.authType,
          error: "A sessão de confirmação é inválida ou expirou. Tente iniciar sessão novamente.",
        };
      }

      return {
        handled: true,
        ok: true,
        session: activeSession,
        user: userData.user,
        authType: parsed.authType,
        error: null,
      };
    } catch (err: any) {
      return {
        handled: true,
        ok: false,
        session: null,
        user: null,
        authType: parsed.authType,
        error: err?.message || "Erro inesperado ao confirmar a sua conta.",
      };
    }
  })();

  try {
    const result = await inFlightAuthCallbackPromise;
    cachedAuthCallbackResult = result;
    return result;
  } finally {
    inFlightAuthCallbackPromise = null;
  }
}

/**
 * Sign out from Supabase and ensure all persisted auth tokens are purged locally
 * so reloading or revisiting the app never auto-logs in without credentials.
 */
export async function signOutSupabase() {
  let signOutErr: any = null;
  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) signOutErr = error;
    } catch (err) {
      signOutErr = err;
    }
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Ignore secondary local clear errors
    }
  }

  if (typeof window !== "undefined") {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      if (!storage) continue;
      try {
        for (let i = storage.length - 1; i >= 0; i--) {
          const key = storage.key(i);
          if (key && (/^sb-.*-auth-token/i.test(key) || /^supabase\.auth\./i.test(key))) {
            storage.removeItem(key);
          }
        }
      } catch {
        // Ignore storage errors
      }
    }
  }

  return { error: signOutErr };
}

export function maskUuid(value?: string | null): string | null {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < 12) return "***";
  return `${trimmed.slice(0, 8)}...${trimmed.slice(-4)}`;
}

export interface SupabaseProfileDiagnostics {
  maskedUserId: string | null;
  sessionPresent: boolean;
  sessionUserMatches: boolean;
  getUserConfirmed: boolean;
  getUserError: string | null;
  projectUrl: string;
  queryStatus: number | null;
  queryState: "idle" | "success" | "empty" | "error" | "no_session";
  errorCode: string | null;
  errorMessage: string | null;
  errorDetails: string | null;
  errorHint: string | null;
  dbRole: string | null;
  mappedRole: import("./store").UserRole | null;
  finalState: "ready" | "missing" | "error" | "no_session";
  checkedAt: string;
}

export interface SupabaseProfileFetchResult {
  ok: boolean;
  profile: any | null;
  error?: string | null;
  status?: number | null;
  errorCode?: string | null;
  errorDetails?: string | null;
  errorHint?: string | null;
  diagnostics: SupabaseProfileDiagnostics;
}

/**
 * Fetch user profile from public.profiles with explicit session/auth verification and error reporting.
 * Uses the active Supabase client session (never localStorage UUIDs) and distinguishes HTTP/RLS errors
 * from genuine missing rows. Never logs or exposes access tokens.
 */
export async function getSupabaseProfileDetailed(
  expectedUserId?: string
): Promise<SupabaseProfileFetchResult> {
  const checkedAt = new Date().toISOString();
  const baseDiag: SupabaseProfileDiagnostics = {
    maskedUserId: maskUuid(expectedUserId),
    sessionPresent: false,
    sessionUserMatches: false,
    getUserConfirmed: false,
    getUserError: null,
    projectUrl: getSupabaseClientUrl(),
    queryStatus: null,
    queryState: "idle",
    errorCode: null,
    errorMessage: null,
    errorDetails: null,
    errorHint: null,
    dbRole: null,
    mappedRole: null,
    finalState: "error",
    checkedAt,
  };

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      profile: null,
      error: "Supabase não está configurado.",
      diagnostics: {
        ...baseDiag,
        errorMessage: "Supabase não está configurado.",
        queryState: "error",
        finalState: "error",
      },
    };
  }

  try {
    // 1. Verify active session & authenticated user on the SAME Supabase client instance
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    const activeSession = sessionData?.session ?? null;
    const sessionUserId = activeSession?.user?.id ?? null;
    const hasAccessToken = Boolean(activeSession?.access_token);

    let authApiUserId: string | null = null;
    let getUserError: string | null = null;
    if (hasAccessToken) {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      authApiUserId = userData?.user?.id ?? null;
      if (userErr) {
        getUserError = `${userErr.status ? `HTTP ${userErr.status}: ` : ""}${userErr.message}`;
      }
    } else if (sessionErr) {
      getUserError = sessionErr.message;
    }

    const authoritativeUserId = authApiUserId || sessionUserId;
    const maskedId = maskUuid(authoritativeUserId || expectedUserId);
    const sessionUserMatches = Boolean(
      authoritativeUserId && (!expectedUserId || authoritativeUserId === expectedUserId)
    );

    if (!hasAccessToken || !authoritativeUserId) {
      const noSessionMsg =
        "Sessão autenticada ausente no cliente Supabase (sem access_token ativo para validar auth.uid()).";
      console.warn("[AuthProfileDiagnostics] No active Supabase session", {
        maskedUserId: maskedId,
        projectUrl: baseDiag.projectUrl,
        getUserError,
      });
      return {
        ok: false,
        profile: null,
        error: noSessionMsg,
        diagnostics: {
          ...baseDiag,
          maskedUserId: maskedId,
          sessionPresent: Boolean(activeSession),
          sessionUserMatches: false,
          getUserConfirmed: Boolean(authApiUserId),
          getUserError,
          queryState: "no_session",
          errorMessage: noSessionMsg,
          finalState: "no_session",
        },
      };
    }

    if (expectedUserId && authoritativeUserId !== expectedUserId) {
      const mismatchMsg =
        "Divergência entre o UUID da sessão autenticada e o identificador esperado.";
      console.error("[AuthProfileDiagnostics] Auth UUID mismatch", {
        expectedMasked: maskUuid(expectedUserId),
        actualMasked: maskUuid(authoritativeUserId),
      });
      return {
        ok: false,
        profile: null,
        error: mismatchMsg,
        diagnostics: {
          ...baseDiag,
          maskedUserId: maskedId,
          sessionPresent: true,
          sessionUserMatches: false,
          getUserConfirmed: Boolean(authApiUserId),
          getUserError,
          queryState: "error",
          errorMessage: mismatchMsg,
          finalState: "error",
        },
      };
    }

    // 2. Query public.profiles with .eq("id", authoritativeUserId).maybeSingle()
    // Select "*" avoids HTTP 400 / 42703 failures if optional columns differ across deployments.
    const { data, error, status } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", authoritativeUserId)
      .maybeSingle();

    if (error) {
      const errCode = (error as any)?.code ?? null;
      const errDetails = (error as any)?.details ?? null;
      const errHint = (error as any)?.hint ?? null;
      console.error("[AuthProfileDiagnostics] Error querying public.profiles", {
        maskedUserId: maskedId,
        status,
        code: errCode,
        message: error.message,
        details: errDetails,
        hint: errHint,
      });
      return {
        ok: false,
        profile: null,
        status,
        errorCode: errCode,
        errorDetails: errDetails,
        errorHint: errHint,
        error: `Erro ao consultar public.profiles${errCode ? ` [${errCode}]` : ""}: ${error.message}`,
        diagnostics: {
          ...baseDiag,
          maskedUserId: maskedId,
          sessionPresent: true,
          sessionUserMatches,
          getUserConfirmed: Boolean(authApiUserId),
          getUserError,
          queryStatus: status ?? null,
          queryState: "error",
          errorCode: errCode,
          errorMessage: error.message,
          errorDetails: errDetails,
          errorHint: errHint,
          finalState: "error",
        },
      };
    }

    if (!data) {
      const emptyMsg =
        "Perfil não encontrado em public.profiles para o utilizador autenticado (auth.uid()).";
      console.warn("[AuthProfileDiagnostics] Empty result from public.profiles", {
        maskedUserId: maskedId,
        status,
        getUserConfirmed: Boolean(authApiUserId),
      });
      return {
        ok: true,
        profile: null,
        status,
        error: emptyMsg,
        diagnostics: {
          ...baseDiag,
          maskedUserId: maskedId,
          sessionPresent: true,
          sessionUserMatches,
          getUserConfirmed: Boolean(authApiUserId),
          getUserError,
          queryStatus: status ?? null,
          queryState: "empty",
          errorMessage: emptyMsg,
          finalState: "missing",
        },
      };
    }

    const mappedRole = mapDbRoleToUserRoleStrict(data.role);
    const roleErrMsg = !mappedRole
      ? `Papel '${String(data.role ?? "")}' em public.profiles não é reconhecido.`
      : null;

    console.info("[AuthProfileDiagnostics] Profile resolved", {
      maskedUserId: maskedId,
      status,
      dbRole: data.role ?? null,
      mappedRole,
      getUserConfirmed: Boolean(authApiUserId),
    });

    return {
      ok: true,
      profile: data,
      status,
      error: roleErrMsg,
      diagnostics: {
        ...baseDiag,
        maskedUserId: maskedId,
        sessionPresent: true,
        sessionUserMatches,
        getUserConfirmed: Boolean(authApiUserId),
        getUserError,
        queryStatus: status ?? null,
        queryState: "success",
        errorMessage: roleErrMsg,
        dbRole: data.role ?? null,
        mappedRole,
        finalState: mappedRole ? "ready" : "error",
      },
    };
  } catch (err: any) {
    const errMsg = err?.message || "Exceção de rede ao consultar public.profiles.";
    console.error("[AuthProfileDiagnostics] Exception querying public.profiles", {
      maskedUserId: maskUuid(expectedUserId),
      message: errMsg,
    });
    return {
      ok: false,
      profile: null,
      error: errMsg,
      diagnostics: {
        ...baseDiag,
        queryState: "error",
        errorMessage: errMsg,
        finalState: "error",
      },
    };
  }
}

/**
 * Fetch user profile from public.profiles
 */
export async function getSupabaseProfile(userId: string) {
  const res = await getSupabaseProfileDetailed(userId);
  return res.ok ? res.profile : null;
}

export async function upsertSupabaseProfileDetailed(profile: {
  id: string;
  email?: string;
  full_name: string;
  phone?: string;
  role?: string;
  province?: string;
  municipio?: string;
  bairro?: string;
  address?: string;
  reference?: string;
  avatar_url?: string;
}): Promise<{ ok: boolean; error?: string; errorCode?: string | null }> {
  if (!isSupabaseConfigured() || !profile.id) {
    return { ok: false, error: "Supabase não está configurado ou UUID em falta." };
  }
  try {
    const now = new Date().toISOString();
    const coreProfile: Record<string, any> = {
      id: profile.id,
      email: profile.email || null,
      full_name: profile.full_name,
      phone: profile.phone || null,
      role: profile.role || "cliente",
      province: profile.province || "Huambo",
      municipio: profile.municipio || "Huambo",
      bairro: profile.bairro || null,
      avatar_url: profile.avatar_url || null,
      updated_at: now,
    };

    const fullProfile: Record<string, any> = {
      ...coreProfile,
      ...(profile.address !== undefined ? { address: profile.address || null } : {}),
      ...(profile.reference !== undefined ? { reference: profile.reference || null } : {}),
    };

    let { error } = await supabase.from("profiles").upsert(fullProfile, { onConflict: "id" });

    const errCode = (error as any)?.code ?? null;
    if (
      error &&
      (errCode === "42703" ||
        errCode === "PGRST204" ||
        /address|reference|does not exist|schema cache/i.test(error.message))
    ) {
      const retry = await supabase.from("profiles").upsert(coreProfile, { onConflict: "id" });
      error = retry.error;
    }

    if (error) {
      const finalCode = (error as any)?.code ?? null;
      console.warn("Error upserting profile:", { code: finalCode, message: error.message });
      return { ok: false, error: error.message, errorCode: finalCode };
    }
    return { ok: true };
  } catch (err: any) {
    console.warn("Exception upserting profile:", err);
    return { ok: false, error: err?.message || "Exceção ao gravar perfil em public.profiles." };
  }
}

export async function upsertSupabaseProfile(profile: {
  id: string;
  email?: string;
  full_name: string;
  phone?: string;
  role?: string;
  province?: string;
  municipio?: string;
  bairro?: string;
  address?: string;
  reference?: string;
  avatar_url?: string;
}) {
  const res = await upsertSupabaseProfileDetailed(profile);
  return res.ok;
}

/**
 * Ensures an authenticated newly signed-up or first-login client user has an authoritative
 * row in public.profiles linked to auth.uid(). Waits briefly for DB trigger on_auth_user_created,
 * performs an authenticated client upsert ONLY if genuinely missing (never overwriting admin roles),
 * and re-verifies with getSupabaseProfileDetailed().
 */
export async function ensureClientProfileStrict(
  authUser: { id: string; email?: string | null; user_metadata?: Record<string, any> },
  overrideMeta?: {
    fullName?: string;
    phone?: string;
    province?: string;
    municipio?: string;
    bairro?: string;
    address?: string;
    reference?: string;
  }
): Promise<SupabaseProfileFetchResult> {
  // 1. Check immediately + short retry loop for DB trigger commit timing
  let result = await getSupabaseProfileDetailed(authUser.id);
  for (const delayMs of [200, 400]) {
    if ((result.ok && result.profile) || result.diagnostics.finalState === "no_session") {
      break;
    }
    // Stop retrying early on hard RLS/SQL errors
    if (!result.ok && result.errorCode && result.errorCode !== "PGRST116") {
      break;
    }
    await new Promise((r) => setTimeout(r, delayMs));
    result = await getSupabaseProfileDetailed(authUser.id);
  }

  if (result.ok && result.profile) {
    return result;
  }

  // Only attempt client-side insert/upsert recovery when there is an active session AND row is genuinely missing
  if (!result.ok || result.profile !== null) {
    return result;
  }

  const normalizedEmail = (authUser.email || "").trim().toLowerCase();
  const isOfficialAdmin = normalizedEmail === "admin@resolvemcx.ao";
  const meta = authUser.user_metadata || {};

  const fullName =
    overrideMeta?.fullName?.trim() ||
    String(meta.full_name || meta.name || "").trim() ||
    normalizedEmail.split("@")[0] ||
    "Cliente Resolve Express";

  const upsertRes = await upsertSupabaseProfileDetailed({
    id: authUser.id,
    email: authUser.email || undefined,
    full_name: fullName,
    phone: overrideMeta?.phone?.trim() || String(meta.phone || "").trim() || undefined,
    role: isOfficialAdmin ? "super_admin" : "cliente",
    province: overrideMeta?.province || String(meta.province || "Huambo"),
    municipio: overrideMeta?.municipio || String(meta.municipio || "Huambo"),
    bairro: overrideMeta?.bairro?.trim() || String(meta.bairro || "").trim() || undefined,
    address: overrideMeta?.address?.trim() || String(meta.address || "").trim() || undefined,
    reference: overrideMeta?.reference?.trim() || String(meta.reference || "").trim() || undefined,
  });

  if (!upsertRes.ok) {
    return {
      ok: false,
      profile: null,
      errorCode: upsertRes.errorCode ?? null,
      error: `Conta criada no Auth, mas falhou ao registar o perfil em public.profiles: ${
        upsertRes.error || "Erro desconhecido"
      }`,
      diagnostics: {
        ...result.diagnostics,
        queryState: "error",
        errorCode: upsertRes.errorCode ?? null,
        errorMessage: upsertRes.error || result.diagnostics.errorMessage,
        finalState: "error",
      },
    };
  }

  // 3. Re-read from public.profiles to confirm real persistence under RLS
  return await getSupabaseProfileDetailed(authUser.id);
}

/* ==============================================================================
   PLATFORM SETTINGS (GLOBAL PERSISTENCE)
   ============================================================================== */

export async function getSupabasePlatformSettingsResult(): Promise<{
  ok: boolean;
  exists: boolean;
  settings: any | null;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      exists: false,
      settings: null,
      error: "Supabase não configurado (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes).",
    };
  }
  try {
    const { data, error } = await supabase
      .from("platform_settings")
      .select("settings, updated_at")
      .eq("id", "global")
      .maybeSingle();

    if (error) {
      console.warn("Could not read platform_settings from Supabase:", error.message);
      return {
        ok: false,
        exists: false,
        settings: null,
        error: error.message,
      };
    }
    return {
      ok: true,
      exists: Boolean(data),
      settings: data?.settings || null,
    };
  } catch (err: any) {
    console.warn("Exception reading platform_settings:", err);
    return {
      ok: false,
      exists: false,
      settings: null,
      error: err?.message || "Erro de rede ao consultar platform_settings.",
    };
  }
}

export async function getSupabasePlatformSettings(): Promise<any | null> {
  const res = await getSupabasePlatformSettingsResult();
  return res.ok ? res.settings : null;
}

export async function getSupabasePublicPlatformConfig(): Promise<{
  ok: boolean;
  settings: Record<string, any> | null;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { ok: false, settings: null, error: "Supabase não configurado." };
  }
  try {
    const { data, error } = await supabase.rpc("get_public_platform_config");
    if (error) {
      return { ok: false, settings: null, error: error.message };
    }
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return { ok: true, settings: data as Record<string, any> };
    }
    return { ok: true, settings: {} };
  } catch (err: any) {
    return {
      ok: false,
      settings: null,
      error: err?.message || "Erro ao ler configuração pública no Supabase.",
    };
  }
}

function stripTransientDataUrls<T>(input: T, depth = 0): T {
  if (depth > 8 || input === null || input === undefined) return input;
  if (typeof input === "string") {
    const t = input.trim().toLowerCase();
    return (t.startsWith("data:") || t.startsWith("blob:") ? "" : input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => stripTransientDataUrls(item, depth + 1)) as unknown as T;
  }
  if (typeof input === "object") {
    const out: Record<string, any> = {};
    for (const k of Object.keys(input as Record<string, any>)) {
      out[k] = stripTransientDataUrls((input as Record<string, any>)[k], depth + 1);
    }
    return out as T;
  }
  return input;
}

export async function saveSupabasePlatformSettingsDetailed(
  settings: any
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      error: "Supabase não configurado (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes).",
    };
  }
  try {
    const now = new Date().toISOString();
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData?.user) {
      return {
        ok: false,
        error: "Sessão autenticada no Supabase obrigatória para gravar em platform_settings.",
      };
    }

    const { data: existingRow, error: readErr } = await supabase
      .from("platform_settings")
      .select("settings")
      .eq("id", "global")
      .maybeSingle();

    if (readErr) {
      return {
        ok: false,
        error: `Falha ao ler platform_settings no Supabase: ${readErr.message}`,
      };
    }

    const existingSettings =
      existingRow?.settings && typeof existingRow.settings === "object"
        ? existingRow.settings
        : {};

    const cleanIncoming =
      settings && typeof settings === "object" ? stripTransientDataUrls(settings) : {};

    const mergedSettings = {
      ...existingSettings,
      ...cleanIncoming,
      _lastUpdatedByAdmin: now,
    };

    const { error } = await supabase.from("platform_settings").upsert({
      id: "global",
      settings: mergedSettings,
      is_public: true,
      updated_at: now,
      updated_by: authData.user.id,
    });
    if (error) {
      console.warn("Could not save platform_settings to Supabase:", error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err: any) {
    console.warn("Exception saving platform_settings:", err);
    return {
      ok: false,
      error: err?.message || "Erro inesperado ao gravar platform_settings.",
    };
  }
}

export async function saveSupabasePlatformSettings(settings: any): Promise<boolean> {
  const res = await saveSupabasePlatformSettingsDetailed(settings);
  return res.ok;
}

export function subscribePlatformSettingsRealtime(
  onUpdate: (settings: Record<string, any>) => void
): () => void {
  if (!isSupabaseConfigured() || typeof window === "undefined") {
    return () => {};
  }

  try {
    const channel = supabase
      .channel(`resolve-platform-settings-${Date.now()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "platform_settings",
          filter: "id=eq.global",
        },
        (payload: any) => {
          const nextSettings = payload?.new?.settings;
          if (nextSettings && typeof nextSettings === "object") {
            onUpdate(nextSettings);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    };
  } catch {
    return () => {};
  }
}

/* ==============================================================================
   PARTNER & PROFESSIONAL DATA ISOLATION (MULTI-TENANT)
   ============================================================================== */

export async function getSupabasePartnerProfile(userId: string) {
  if (!isSupabaseConfigured() || !userId) return null;
  try {
    const { data, error } = await supabase
      .from("partner_profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

export async function saveSupabasePartnerProfile(userId: string, data: any) {
  if (!isSupabaseConfigured() || !userId) return false;
  try {
    const { error } = await supabase.from("partner_profiles").upsert({
      id: userId,
      ...data,
      updated_at: new Date().toISOString(),
    });
    return !error;
  } catch {
    return false;
  }
}

export async function getSupabaseProfessionalProfile(userId: string) {
  if (!isSupabaseConfigured() || !userId) return null;
  try {
    const { data, error } = await supabase
      .from("professional_profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

export async function saveSupabaseProfessionalProfile(userId: string, data: any) {
  if (!isSupabaseConfigured() || !userId) return false;
  try {
    const { error } = await supabase.from("professional_profiles").upsert({
      id: userId,
      ...data,
      updated_at: new Date().toISOString(),
    });
    return !error;
  } catch {
    return false;
  }
}

/* ==============================================================================
   SUPABASE STORAGE (PUBLIC-ASSETS & PARTNER-DOCUMENTS)
   ============================================================================== */

export type StorageBucketName =
  | "public-assets"
  | "admin-documents"
  | "partner-documents"
  | "payment-proofs";

export async function uploadToSupabaseStorageStrict(
  bucket: StorageBucketName,
  filePath: string,
  fileOrBlob: Blob | File,
  explicitContentType?: string
): Promise<{ ok: boolean; path?: string; url?: string; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  try {
    const contentType =
      explicitContentType ||
      (fileOrBlob.type && fileOrBlob.type.trim() ? fileOrBlob.type.trim() : undefined);

    const { error } = await supabase.storage
      .from(bucket)
      .upload(filePath, fileOrBlob, {
        upsert: true,
        cacheControl: "3600",
        ...(contentType ? { contentType } : {}),
      });

    if (error) {
      console.warn(`Supabase Storage upload error (${bucket}):`, error.message);
      return { ok: false, error: error.message };
    }

    if (bucket === "public-assets") {
      const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
      return { ok: true, path: filePath, url: data?.publicUrl || undefined };
    }

    const { data } = await supabase.storage.from(bucket).createSignedUrl(filePath, 3600);
    return { ok: true, path: filePath, url: data?.signedUrl || filePath };
  } catch (err: any) {
    console.warn(`Exception uploading to Supabase Storage (${bucket}):`, err);
    return { ok: false, error: err?.message || "Erro ao carregar ficheiro no Supabase Storage." };
  }
}

export async function uploadToSupabaseStorage(
  bucket: StorageBucketName,
  filePath: string,
  fileOrBlob: Blob | File,
  explicitContentType?: string
): Promise<string | null> {
  const res = await uploadToSupabaseStorageStrict(
    bucket,
    filePath,
    fileOrBlob,
    explicitContentType
  );
  return res.ok ? res.url || res.path || null : null;
}

export async function uploadPublicDocumentToStorage(
  file: File
): Promise<{
  ok: boolean;
  path?: string;
  url?: string;
  bucket?: string;
  mimeType?: string;
  size?: number;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  const safeBase = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 40) || "documento";
  const extFromMime =
    file.type === "application/pdf"
      ? "pdf"
      : file.type === "image/png"
      ? "png"
      : file.type === "image/jpeg"
      ? "jpg"
      : file.type === "image/webp"
      ? "webp"
      : file.type === "image/gif"
      ? "gif"
      : file.type === "image/svg+xml"
      ? "svg"
      : (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");

  const rand = Math.random().toString(36).slice(2, 7);
  const filePath = `documents/${Date.now()}_${rand}_${safeBase}.${extFromMime}`;
  const res = await uploadToSupabaseStorageStrict("public-assets", filePath, file, file.type);
  if (!res.ok) return res;
  return {
    ...res,
    bucket: "public-assets",
    mimeType: file.type,
    size: file.size,
  };
}

export async function uploadPaymentProofToStorage(
  file: File,
  userId: string,
  referenceId: string
): Promise<{ ok: boolean; path?: string; url?: string; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não está configurado." };
  }
  const safeUser = (userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeRef = (referenceId || "order").replace(/[^a-zA-Z0-9_-]/g, "_");
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const filePath = `${safeUser}/${safeRef}-${Date.now()}.${ext}`;
  return uploadToSupabaseStorageStrict("payment-proofs", filePath, file, file.type);
}

/**
 * Safely delete a file from Supabase Storage bucket
 */
export async function deleteSupabaseStorageFile(
  bucket: StorageBucketName,
  filePath: string
): Promise<boolean> {
  if (!isSupabaseConfigured() || !filePath) return false;
  try {
    const { error } = await supabase.storage.from(bucket).remove([filePath]);
    if (error) {
      console.warn(`Supabase Storage remove error (${bucket}/${filePath}):`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`Exception deleting file from Supabase Storage (${bucket}):`, err);
    return false;
  }
}

/* ==============================================================================
   ADMIN & STAFF REAL SUPABASE OPERATIONAL QUERIES (NO MOCK FALLBACKS)
   ============================================================================== */

export function mapDbBookingRowToRecord(row: any): BookingRecord {
  const paymentDetails =
    row?.payment_details && typeof row.payment_details === "object"
      ? row.payment_details
      : {};
  const createdAt = String(row?.created_at || new Date().toISOString());
  const status = (row?.status || "Recebido") as BookingRecord["status"];
  return {
    id: String(row?.id || ""),
    userId: row?.user_id ? String(row.user_id) : undefined,
    serviceId: String(row?.service_id || ""),
    service: String(row?.service_name || ""),
    category: String(row?.category || ""),
    provider: (paymentDetails.provider || "COMPANY_OWNED") as BookingRecord["provider"],
    qty: Number(paymentDetails.qty ?? 1),
    unit: String(paymentDetails.unit || "unidade"),
    details: String(row?.details || ""),
    photos: Array.isArray(paymentDetails.photos) ? paymentDetails.photos : [],
    address: String(row?.location || ""),
    province: row?.province ? String(row.province) : "Huambo",
    municipio: row?.municipio ? String(row.municipio) : "Huambo",
    bairro: row?.bairro ? String(row.bairro) : undefined,
    ref: String(paymentDetails.ref || ""),
    date: String(row?.date || ""),
    slot: String(row?.time || ""),
    recurrence: String(paymentDetails.recurrence || "Única"),
    payment: String(row?.payment_method || paymentDetails.selectedPaymentMethod || ""),
    total:
      row?.total_aoa !== null && row?.total_aoa !== undefined
        ? Number(row.total_aoa)
        : null,
    status,
    paymentStatus: String(
      paymentDetails.uiPaymentStatus || row?.payment_status || "Pendente"
    ),
    paymentReference:
      row?.payment_reference || paymentDetails.selectedPaymentReference || undefined,
    proofOfPayment: row?.proof_of_payment || undefined,
    paymentDetails,
    customer: String(row?.customer_name || ""),
    phone: String(row?.customer_phone || ""),
    assignedTo: row?.assigned_to ? String(row.assigned_to) : undefined,
    partnerId: row?.partner_id ? String(row.partner_id) : undefined,
    rating:
      typeof paymentDetails.rating === "number" ? Number(paymentDetails.rating) : undefined,
    reviewComment:
      typeof paymentDetails.reviewComment === "string" ? paymentDetails.reviewComment : undefined,
    createdAt,
    history: Array.isArray(paymentDetails.history)
      ? paymentDetails.history
      : [{ at: createdAt, status }],
  };
}

export function mapDbOrderRowToRecord(row: any): ProductOrderRecord {
  const paymentDetails =
    row?.payment_details && typeof row.payment_details === "object"
      ? row.payment_details
      : {};
  const items = Array.isArray(row?.items) ? row.items : [];
  const sellerIds: string[] = Array.from(
    new Set(
      items
        .map((it: any) => it?.product?.sellerId)
        .filter((v: any): v is string => typeof v === "string" && v.length > 0)
    )
  );
  const createdAt = String(row?.created_at || new Date().toISOString());

  return {
    id: String(row?.id || ""),
    userId: row?.user_id ? String(row.user_id) : undefined,
    customerName: String(row?.customer_name || ""),
    customerPhone: String(row?.customer_phone || ""),
    items,
    subtotalAOA: Number(row?.subtotal_aoa ?? 0),
    deliveryFeeAOA: Number(row?.delivery_fee_aoa ?? 0),
    discountAOA: Number(row?.discount_aoa ?? 0),
    totalAOA: Number(row?.total_aoa ?? 0),
    deliveryAddress: String(row?.delivery_address || ""),
    deliveryBairro: String(row?.delivery_bairro || ""),
    deliveryProvince: row?.delivery_province ? String(row.delivery_province) : "Huambo",
    deliveryMunicipio: row?.delivery_municipio ? String(row.delivery_municipio) : "Huambo",
    paymentMethod: String(row?.payment_method || ""),
    paymentStatus: String(
      paymentDetails.uiPaymentStatus || row?.payment_status || "Pendente"
    ),
    paymentReference: row?.payment_reference ? String(row.payment_reference) : undefined,
    proofOfPayment: row?.proof_of_payment ? String(row.proof_of_payment) : undefined,
    paymentDetails,
    orderStatus: (row?.order_status || "Recebida") as ProductOrderRecord["orderStatus"],
    createdAt,
    estimatedDelivery: String(paymentDetails.estimatedDelivery || "A confirmar"),
    sellerNames: Array.isArray(row?.seller_names) ? row.seller_names : [],
    sellerIds,
    assignedDriver: paymentDetails.assignedDriver
      ? String(paymentDetails.assignedDriver)
      : undefined,
    stockConfirmed: Boolean(row?.stock_confirmed),
    reservationExpiresAt: row?.reservation_expires_at
      ? String(row.reservation_expires_at)
      : undefined,
    sellerId: sellerIds[0],
    affiliateCode: paymentDetails.affiliateCode
      ? String(paymentDetails.affiliateCode)
      : undefined,
    affiliateCommissionAOA:
      paymentDetails.affiliateCommissionAOA !== undefined
        ? Number(paymentDetails.affiliateCommissionAOA)
        : 0,
    platformCommissionAOA: Number(row?.commission_amount_aoa ?? 0),
    sellerNetAOA: Number(row?.seller_payout_amount_aoa ?? 0),
    commissionRateApplied:
      row?.commission_rate_applied !== null && row?.commission_rate_applied !== undefined
        ? Number(row.commission_rate_applied)
        : null,
    requiresCommissionReview: Boolean(row?.requires_commission_review),
    commissionBreakdown: Array.isArray(row?.commission_breakdown)
      ? row.commission_breakdown
      : [],
  };
}

export interface FetchAdminOperationalDataResult {
  configured: boolean;
  ok: boolean;
  error?: string;
  partialErrors: string[];
  snapshot: AdminOperationalSnapshot | null;
}

/**
 * Fetches real operational and financial records directly from Supabase SQL tables.
 * Never returns mock or fallback values on query errors.
 */
export async function fetchAdminOperationalData(options?: {
  includeFinancials?: boolean;
}): Promise<FetchAdminOperationalDataResult> {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      ok: false,
      error: "Supabase não configurado neste ambiente.",
      partialErrors: [],
      snapshot: null,
    };
  }

  const includeFinancials = options?.includeFinancials !== false;

  try {
    const [
      bookingsRes,
      ordersRes,
      productsRes,
      profilesRes,
      partnersRes,
      professionalsRes,
      servicesRes,
      commissionRulesRes,
      walletsRes,
      walletTxRes,
    ] = await Promise.all([
      supabase.from("bookings").select("*").order("created_at", { ascending: false }),
      supabase.from("product_orders").select("*").order("created_at", { ascending: false }),
      getSupabaseProductsDetailed({ includeUnavailable: true }),
      supabase
        .from("profiles")
        .select("id, email, full_name, phone, role, province, municipio, bairro, created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("partner_profiles")
        .select(
          "id, company_name, commercial_name, nif, phone, email, province, municipio, address, commission_rate, is_verified, created_at"
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("professional_profiles")
        .select(
          "id, full_name, specialties, phone, email, province, municipio, is_available, is_verified, rating, reviews_count, created_at"
        )
        .order("created_at", { ascending: false }),
      supabase.from("services").select("id", { count: "exact", head: true }),
      includeFinancials
        ? supabase
            .from("commission_rules")
            .select("*")
            .order("updated_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      includeFinancials
        ? supabase.from("wallets").select("user_id, balance_aoa, updated_at")
        : Promise.resolve({ data: [], error: null }),
      includeFinancials
        ? supabase
            .from("wallet_transactions")
            .select("id", { count: "exact", head: true })
        : Promise.resolve({ count: 0, error: null }),
    ]);

    const partialErrors: string[] = [];
    if (bookingsRes.error) partialErrors.push(`bookings: ${bookingsRes.error.message}`);
    if (ordersRes.error) partialErrors.push(`product_orders: ${ordersRes.error.message}`);
    if (!productsRes.ok && productsRes.error) {
      partialErrors.push(`products: ${productsRes.error}`);
    }
    if (profilesRes.error) partialErrors.push(`profiles: ${profilesRes.error.message}`);
    if (partnersRes.error) partialErrors.push(`partner_profiles: ${partnersRes.error.message}`);
    if (professionalsRes.error) {
      partialErrors.push(`professional_profiles: ${professionalsRes.error.message}`);
    }
    if (servicesRes.error) partialErrors.push(`services: ${servicesRes.error.message}`);
    if (includeFinancials) {
      if (commissionRulesRes.error) {
        partialErrors.push(`commission_rules: ${commissionRulesRes.error.message}`);
      }
      if (walletsRes.error) partialErrors.push(`wallets: ${walletsRes.error.message}`);
      if (walletTxRes.error) {
        partialErrors.push(`wallet_transactions: ${walletTxRes.error.message}`);
      }
    }

    // If core operational tables both failed, treat as explicit query failure
    if (bookingsRes.error && ordersRes.error && profilesRes.error) {
      return {
        configured: true,
        ok: false,
        error: `Falha ao consultar tabelas operacionais no Supabase: ${partialErrors.join(" | ")}`,
        partialErrors,
        snapshot: null,
      };
    }

    const snapshot: AdminOperationalSnapshot = {
      bookings: Array.isArray(bookingsRes.data)
        ? bookingsRes.data.map(mapDbBookingRowToRecord)
        : [],
      productOrders: Array.isArray(ordersRes.data)
        ? ordersRes.data.map(mapDbOrderRowToRecord)
        : [],
      products: productsRes.ok ? productsRes.products : [],
      profiles: Array.isArray(profilesRes.data)
        ? (profilesRes.data as AdminProfileRow[])
        : [],
      partnerProfiles: Array.isArray(partnersRes.data)
        ? (partnersRes.data as AdminPartnerProfileRow[])
        : [],
      professionalProfiles: Array.isArray(professionalsRes.data)
        ? (professionalsRes.data as AdminProfessionalProfileRow[])
        : [],
      servicesCount: typeof servicesRes.count === "number" ? servicesRes.count : 0,
      commissionRules: Array.isArray(commissionRulesRes.data)
        ? (commissionRulesRes.data as AdminCommissionRuleRow[])
        : [],
      wallets: Array.isArray(walletsRes.data)
        ? (walletsRes.data as AdminWalletRow[]).map((w) => ({
            user_id: String(w.user_id),
            balance_aoa: Number(w.balance_aoa ?? 0),
            updated_at: w.updated_at,
          }))
        : [],
      walletTransactionsCount:
        typeof (walletTxRes as any)?.count === "number" ? (walletTxRes as any).count : 0,
      loadedAt: new Date().toISOString(),
    };

    return {
      configured: true,
      ok: true,
      partialErrors,
      snapshot,
    };
  } catch (err: any) {
    return {
      configured: true,
      ok: false,
      error: err?.message || "Erro inesperado ao carregar dados reais do Supabase.",
      partialErrors: [],
      snapshot: null,
    };
  }
}

/**
 * Fetches bookings & product_orders permitted under RLS for the currently signed-in portal user.
 */
export async function fetchPortalUserBookingsAndOrders(): Promise<{
  ok: boolean;
  bookings: BookingRecord[];
  productOrders: ProductOrderRecord[];
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { ok: false, bookings: [], productOrders: [], error: "Supabase não está configurado." };
  }
  try {
    const authState = await resolveAuthenticatedUserStrict();
    if (!authState.ok || !authState.userId) {
      return { ok: false, bookings: [], productOrders: [], error: authState.error };
    }

    const [bookingsRes, ordersRes] = await Promise.all([
      supabase.from("bookings").select("*").order("created_at", { ascending: false }),
      supabase.from("product_orders").select("*").order("created_at", { ascending: false }),
    ]);

    return {
      ok: !bookingsRes.error || !ordersRes.error,
      bookings: Array.isArray(bookingsRes.data)
        ? bookingsRes.data.map(mapDbBookingRowToRecord)
        : [],
      productOrders: Array.isArray(ordersRes.data)
        ? ordersRes.data.map(mapDbOrderRowToRecord)
        : [],
      error: bookingsRes.error?.message || ordersRes.error?.message,
    };
  } catch (err: any) {
    return {
      ok: false,
      bookings: [],
      productOrders: [],
      error: err?.message || "Erro ao carregar pedidos do Supabase.",
    };
  }
}
