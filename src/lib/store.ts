import { useState, useEffect, useCallback } from "react";
import {
  DEFAULT_FEATURED,
  INITIAL_PRODUCTS,
  CATEGORIES,
  allServices as baseAllServices,
  type Category,
  type Service,
  type Product,
  type HeroBanner,
  DEFAULT_HERO_BANNERS,
  type PracaCategory,
  INITIAL_PRACA_CATEGORIES,
  type SellerRecord,
  INITIAL_SELLERS,
  type AffiliateRecord,
  INITIAL_AFFILIATES,
  type AffiliateLinkRecord,
  INITIAL_AFFILIATE_LINKS,
  type AffiliateConversionRecord,
  INITIAL_AFFILIATE_CONVERSIONS,
  type PracaPayoutRequest,
  INITIAL_PRACA_PAYOUTS,
  type PracaSettings,
  INITIAL_PRACA_SETTINGS,
  INITIAL_PRACA_PRODUCTS,
  type VirtualCardRequest,
  INITIAL_VIRTUAL_CARD_REQUESTS,
  type ImportQuoteRequest,
  INITIAL_IMPORT_QUOTES,
  type IntermediaryCategory,
  INITIAL_INTERMEDIARY_CATEGORIES,
  type IntermediaryListing,
  INITIAL_INTERMEDIARY_LISTINGS,
  type IntermediaryNegotiation,
  INITIAL_INTERMEDIARY_NEGOTIATIONS,
} from "./data";
import {
  isSupabaseConfigured,
  getSupabasePlatformSettingsResult,
  getSupabasePublicPlatformConfig,
  saveSupabasePlatformSettingsDetailed,
  getSupabaseProductsDetailed,
  getAuthAccessToken,
} from "./supabase";
import {
  getPublicAssetUrl,
  isTransientLocalUrl,
  type PlatformAsset,
  type AssetReference,
} from "./supabase/storage";
import {
  subscribeToPlatformAssets,
  subscribeToPlatformSettings,
  subscribeToProducts,
  type RealtimeStatus,
} from "./supabase/realtime";

export type { ImportQuoteRequest, IntermediaryListing, IntermediaryNegotiation, VirtualCardRequest };

export type SectionHeroKey = "servicos" | "praca" | "importacao" | "intermediario" | "loja";

export interface SectionHeroConfig {
  image: string;
  imageFit?: "cover" | "contain";
  active?: boolean;
}

export type UserRole =
  | "CUSTOMER"
  | "EMPLOYEE"
  | "PARTNER"
  | "BUSINESS_PARTNER"
  | "PROFESSIONAL"
  | "ADMIN"
  | "SUPER_ADMIN"
  | "SELLER"
  | "AFFILIATE"
  | "OPERATIONS"
  | "CUSTOMER_SUPPORT";
export type CurrencyCode = "AOA" | "USD" | "EUR";
export type LanguageCode = "PT" | "EN" | "ES" | "FR";

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  province: string;
  municipio: string;
  bairro?: string;
  address?: string;
  reference?: string;
  companyName?: string;
  nif?: string;
  specialty?: string;
  active: boolean;
  avatar?: string;
  walletBalanceAOA?: number;
  createdAt?: string;
  lastLogin?: string;
  // Praça Extensions
  isSeller?: boolean;
  sellerId?: string;
  isAffiliate?: boolean;
  affiliateCode?: string;
}

export interface BookingRecord {
  id: string;
  userId?: string;
  serviceId: string;
  service: string;
  category: string;
  provider: "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER";
  qty: number;
  unit: string;
  details: string;
  photos: string[];
  address: string;
  province?: string;
  municipio?: string;
  bairro?: string;
  ref: string;
  date: string;
  slot: string;
  recurrence: string;
  payment: string;
  total: number | null;
  status: "Recebido" | "Confirmado" | "Em curso" | "Concluído" | "Cancelado";
  paymentStatus: string;
  paymentReference?: string;
  proofOfPayment?: string;
  paymentDetails?: Record<string, any>;
  customer: string;
  phone: string;
  assignedTo?: string;
  assignedStaffId?: string;
  assignedType?: "EMPLOYEE" | "PARTNER";
  partnerId?: string;
  createdAt: string;
  history: Array<{ at: string; status: string; note?: string }>;
  rating?: number;
  reviewComment?: string;
  // Affiliate Tracking
  affiliateCode?: string;
  affiliateCommissionAOA?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface ProductOrderRecord {
  id: string; // e.g. ENC-2026-000001
  userId?: string;
  customerName: string;
  customerPhone: string;
  items: CartItem[];
  subtotalAOA: number;
  deliveryFeeAOA: number;
  discountAOA: number;
  totalAOA: number;
  deliveryAddress: string;
  deliveryBairro: string;
  deliveryProvince?: string;
  deliveryMunicipio?: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference?: string;
  proofOfPayment?: string;
  paymentDetails?: Record<string, any>;
  orderStatus:
    | "Recebida"
    | "Confirmada"
    | "Em preparação"
    | "A caminho"
    | "Entregue"
    | "Cancelada";
  createdAt: string;
  estimatedDelivery: string;
  sellerNames: string[];
  sellerIds?: string[];
  assignedDriver?: string;
  stockConfirmed?: boolean;
  reservationExpiresAt?: string;
  // Praça & Affiliate Tracking
  sellerId?: string;
  affiliateCode?: string;
  affiliateCommissionAOA?: number;
  platformCommissionAOA?: number;
  sellerNetAOA?: number;
  commissionRateApplied?: number | null;
  requiresCommissionReview?: boolean;
  commissionBreakdown?: any[];
}

export interface PartnerCompanyRecord {
  id: string;
  commercialName: string;
  socialReason: string;
  nif: string;
  manager: string;
  phone: string;
  email: string;
  province: string;
  municipio: string;
  address: string;
  activityCategory: string;
  description: string;
  logo?: string;
  status: "Pendente" | "Aprovado" | "Rejeitado";
  createdAt: string;
}

export interface ApplicationRecord {
  id?: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  skills: string[];
  exp: string;
  refs: string;
  idDoc?: string;
  photo: string;
  certs: string[];
  at: string;
  status: "Pendente" | "Aprovado" | "Rejeitado";
}

export interface EmployeeRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: string;
  department: string;
  city: string;
  professionalId: string;
  admissionDate: string;
  active: boolean;
}

export type SupportTicketCategory =
  | "Dúvidas gerais"
  | "Problemas com pedidos"
  | "Problemas com pagamentos"
  | "Atrasos nas entregas"
  | "Reclamações de serviços"
  | "Problemas com produtos"
  | "Importação"
  | "Intermediário"
  | "Problemas com vendedores"
  | "Problemas com profissionais"
  | "Acesso à conta"
  | "Cancelamentos"
  | "Reembolsos"
  | "Outros";

export type SupportTicketStatus =
  | "Novo"
  | "Em atendimento"
  | "A aguardar cliente"
  | "Encaminhado para operação"
  | "Encaminhado para administração"
  | "Resolvido"
  | "Encerrado"
  | "Aberto"
  | "Em análise";

export type SupportTicketPriority = "Baixa" | "Média" | "Alta" | "Urgente";

export interface TicketMessage {
  id: string;
  sender: "CLIENT" | "SUPPORT" | "OPERATIONS" | "ADMIN";
  senderName: string;
  text: string;
  at: string;
  isInternal?: boolean;
}

export interface TicketInternalNote {
  id: string;
  author: string;
  note: string;
  at: string;
}

export interface SupportTicket {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  category?: SupportTicketCategory;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  priority?: SupportTicketPriority;
  assignedTo?: string;
  bookingId?: string;
  orderId?: string;
  quoteId?: string;
  listingId?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  response?: string;
  messages?: TicketMessage[];
  internalNotes?: TicketInternalNote[];
  forwardReason?: string;
  forwardTarget?: "OPERATIONS" | "ADMIN";
  escalatedTo?: "OPERATIONS" | "ADMIN";
  resolutionSummary?: string;
}

export type OperationalOccurrenceType =
  | "ATRASO_ENTREGA"
  | "AVARIA_TECNICA"
  | "CLIENTE_AUSENTE"
  | "MORADA_INCORRETA"
  | "DIVERGENCIA_STOCK"
  | "FALHA_PARCEIRO"
  | "RECLAMACAO_CAMPO"
  | "VISTORIA_IRREGULAR"
  | "OUTRO";

export interface OperationalOccurrence {
  id: string; // ex: "OC-101"
  type: OperationalOccurrenceType;
  title: string;
  description: string;
  relatedType: "BOOKING" | "ORDER" | "IMPORT" | "INTERMEDIARY" | "FLEET";
  relatedId: string;
  severity: "BAIXA" | "MEDIA" | "ALTA" | "CRITICA";
  status: "ABERTA" | "EM_RESOLUCAO" | "RESOLVIDA" | "ENCAMINHADA_ADMIN" | "ENCAMINHADA_APOIO";
  assignedStaff?: string;
  driverOrTechName?: string;
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface Coupon {
  code: string;
  discountPercent?: number;
  discountAOA?: number;
  description: string;
  active: boolean;
}

export interface BusinessContract {
  id: string;
  companyName: string;
  nif: string;
  contactName: string;
  phone: string;
  services: string[];
  monthlyValueAOA: number;
  status: "Ativo" | "Em Negociação" | "Encerrado";
  startDate: string;
}

export interface AuditLog {
  id: string;
  action: string;
  user: string;
  role: string;
  timestamp: string;
  details: string;
}

export interface PublicDocumentRecord {
  id: string;
  assetId?: string;
  title: string;
  category: string;
  description?: string;
  fileUrl: string;
  fileName: string;
  fileType: string;
  fileSize?: number;
  bucket?: string;
  storagePath?: string;
  visibility?: "public" | "private";
  active: boolean;
  uploadedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StoreState {
  currentUser: UserAccount | null;
  customLogo?: string;
  assetRefs?: Record<string, AssetReference>;
  platformAssets: PlatformAsset[];
  realtimeStatus: RealtimeStatus;
  cloudSyncConfirmed: boolean;
  cloudSyncError: string | null;
  publicDocuments: PublicDocumentRecord[];
  currency: CurrencyCode;
  language: LanguageCode;
  whatsapp: string;
  whatsappDefault: string;
  supportPhone: string;
  supportEmail: string;
  supportDays: string;
  supportHours: string;
  location: string;
  subscriptionPlan: "free" | "family" | "premium" | "business";

  // Catalog & Products
  products: Product[];
  featuredProducts: string[];
  cart: CartItem[];
  productOrders: ProductOrderRecord[];

  // Dynamic Services CRUD
  customServices: Service[];
  deletedServices: string[];
  serviceOverrides: Record<
    string,
    {
      name?: string;
      description?: string;
      image?: string;
      imageFit?: "cover" | "contain";
      price?: number | null;
      unit?: string;
      available?: boolean;
      provider?: "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER";
    }
  >;
  categoryOverrides: Record<
    string,
    {
      name?: string;
      short?: string;
      image?: string;
      icon?: string;
      imageFit?: "cover" | "contain";
    }
  >;
  overrides: Record<
    string,
    {
      price?: number | null;
      available?: boolean;
      provider?: "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER";
    }
  >;
  disabledCats: Record<string, boolean>;
  featured: string[];
  heroBanners?: HeroBanner[];
  sectionHeroes?: Partial<Record<SectionHeroKey, SectionHeroConfig>>;

  // Entities
  bookings: BookingRecord[];
  applications: ApplicationRecord[];
  registeredPartners: PartnerCompanyRecord[];
  employees: EmployeeRecord[];
  supportTickets: SupportTicket[];
  coupons: Coupon[];
  contracts: BusinessContract[];
  auditLogs: AuditLog[];

  // Partner Finances
  partnerWallet: {
    balanceAOA: number;
    pendingPayoutAOA: number;
    commissionRate: number; // e.g. 15%
    payoutHistory: Array<{ date: string; amountAOA: number; status: string; iban: string }>;
  };

  // Client Wallet
  clientWallet: {
    balanceAOA: number;
    history: Array<{
      id: string;
      date: string;
      amountAOA: number;
      type: "credit" | "debit";
      description: string;
    }>;
  };

  clientFavorites: string[];
  clientFavoriteProducts: string[];
  clientAddresses: Array<{ id: string; label: string; address: string; bairro: string; isDefault: boolean }>;
  seq: number;
  orderSeq: number;

  // PRAÇA MARKETPLACE & AFFILIATES
  pracaCategories: PracaCategory[];
  sellers: SellerRecord[];
  affiliates: AffiliateRecord[];
  affiliateLinks: AffiliateLinkRecord[];
  affiliateConversions: AffiliateConversionRecord[];
  pracaPayoutRequests: PracaPayoutRequest[];
  pracaSettings: PracaSettings;
  activeAffiliateRef?: string;
  featuredHomeProducts: string[]; // Specific IDs of Praça products displayed on Home page

  // IMPORTAÇÃO
  virtualCardRequests: VirtualCardRequest[];
  importQuotes: ImportQuoteRequest[];

  // INTERMEDIÁRIO DE BENS MATERIAIS
  intermediaryCategories: IntermediaryCategory[];
  intermediaryListings: IntermediaryListing[];
  intermediaryNegotiations: IntermediaryNegotiation[];

  // OPERAÇÃO & QUALIDADE
  operationalOccurrences: OperationalOccurrence[];
}

const KEY = "rex:v2";

const initial: StoreState = {
  currentUser: null,
  customLogo: "",
  assetRefs: {},
  platformAssets: [],
  realtimeStatus: "idle",
  cloudSyncConfirmed: false,
  cloudSyncError: isSupabaseConfigured() ? null : "Supabase não configurado",
  publicDocuments: [],
  currency: "AOA",
  language: "PT",
  whatsapp: "",
  whatsappDefault: "",
  supportPhone: "",
  supportEmail: "",
  supportDays: "",
  supportHours: "",
  location: "huambo",
  subscriptionPlan: "free",

  products: [],
  featuredProducts: [],
  cart: [],
  productOrders: [],

  overrides: {},
  disabledCats: {},
  featured: DEFAULT_FEATURED,
  heroBanners: DEFAULT_HERO_BANNERS,
  sectionHeroes: {},
  customServices: [],
  deletedServices: [],
  serviceOverrides: {},
  categoryOverrides: {},

  bookings: [],
  applications: [],
  registeredPartners: [],
  employees: [],
  supportTickets: [],
  operationalOccurrences: [],
  coupons: [],
  contracts: [],
  auditLogs: [],

  partnerWallet: {
    balanceAOA: 0,
    pendingPayoutAOA: 0,
    commissionRate: 0,
    payoutHistory: [],
  },

  clientWallet: {
    balanceAOA: 0,
    history: [],
  },

  clientFavorites: [],
  clientFavoriteProducts: [],
  clientAddresses: [],

  seq: 0,
  orderSeq: 0,

  pracaCategories: INITIAL_PRACA_CATEGORIES,
  sellers: INITIAL_SELLERS,
  affiliates: INITIAL_AFFILIATES,
  affiliateLinks: INITIAL_AFFILIATE_LINKS,
  affiliateConversions: INITIAL_AFFILIATE_CONVERSIONS,
  pracaPayoutRequests: INITIAL_PRACA_PAYOUTS,
  pracaSettings: INITIAL_PRACA_SETTINGS,
  activeAffiliateRef: "",
  featuredHomeProducts: [],

  virtualCardRequests: INITIAL_VIRTUAL_CARD_REQUESTS,
  importQuotes: INITIAL_IMPORT_QUOTES,

  intermediaryCategories: INITIAL_INTERMEDIARY_CATEGORIES,
  intermediaryListings: INITIAL_INTERMEDIARY_LISTINGS,
  intermediaryNegotiations: INITIAL_INTERMEDIARY_NEGOTIATIONS,
};

const read = (): StoreState => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw);

    // When Supabase is active, localStorage only hydrates local user preferences & cart—never
    // shared admin catalogs, banners, logos, documents, or media assets.
    if (isSupabaseConfigured()) {
      return {
        ...initial,
        currency: parsed.currency || initial.currency,
        language: parsed.language || initial.language,
        location: parsed.location || initial.location,
        subscriptionPlan: parsed.subscriptionPlan || initial.subscriptionPlan,
        cart: Array.isArray(parsed.cart) ? parsed.cart : initial.cart,
        clientFavorites: Array.isArray(parsed.clientFavorites) ? parsed.clientFavorites : initial.clientFavorites,
        clientFavoriteProducts: Array.isArray(parsed.clientFavoriteProducts)
          ? parsed.clientFavoriteProducts
          : initial.clientFavoriteProducts,
        clientAddresses: Array.isArray(parsed.clientAddresses) ? parsed.clientAddresses : initial.clientAddresses,
        activeAffiliateRef: parsed.activeAffiliateRef || "",
      };
    }

    return {
      ...initial,
      ...parsed,
      products: Array.isArray(parsed.products) ? parsed.products : initial.products,
      featuredProducts: Array.isArray(parsed.featuredProducts) ? parsed.featuredProducts : initial.featuredProducts,
      customServices: Array.isArray(parsed.customServices) ? parsed.customServices : [],
      deletedServices: Array.isArray(parsed.deletedServices) ? parsed.deletedServices : [],
      serviceOverrides: parsed.serviceOverrides || {},
      categoryOverrides: parsed.categoryOverrides || {},
      heroBanners: Array.isArray(parsed.heroBanners) ? parsed.heroBanners : initial.heroBanners,
      publicDocuments: Array.isArray(parsed.publicDocuments) ? parsed.publicDocuments : [],
      clientWallet: parsed.clientWallet || initial.clientWallet,
      pracaCategories: Array.isArray(parsed.pracaCategories) ? parsed.pracaCategories : INITIAL_PRACA_CATEGORIES,
      sellers: Array.isArray(parsed.sellers) ? parsed.sellers : initial.sellers,
      affiliates: Array.isArray(parsed.affiliates) ? parsed.affiliates : initial.affiliates,
      affiliateLinks: Array.isArray(parsed.affiliateLinks) ? parsed.affiliateLinks : initial.affiliateLinks,
      affiliateConversions: Array.isArray(parsed.affiliateConversions) ? parsed.affiliateConversions : initial.affiliateConversions,
      pracaPayoutRequests: Array.isArray(parsed.pracaPayoutRequests) ? parsed.pracaPayoutRequests : initial.pracaPayoutRequests,
      pracaSettings: parsed.pracaSettings || INITIAL_PRACA_SETTINGS,
      activeAffiliateRef: parsed.activeAffiliateRef || "",
      featuredHomeProducts: Array.isArray(parsed.featuredHomeProducts) ? parsed.featuredHomeProducts : initial.featuredHomeProducts,
      virtualCardRequests: Array.isArray(parsed.virtualCardRequests) ? parsed.virtualCardRequests : initial.virtualCardRequests,
      importQuotes: Array.isArray(parsed.importQuotes) ? parsed.importQuotes : initial.importQuotes,
      intermediaryCategories: Array.isArray(parsed.intermediaryCategories) ? parsed.intermediaryCategories : INITIAL_INTERMEDIARY_CATEGORIES,
      intermediaryListings: Array.isArray(parsed.intermediaryListings) ? parsed.intermediaryListings : initial.intermediaryListings,
      intermediaryNegotiations: Array.isArray(parsed.intermediaryNegotiations) ? parsed.intermediaryNegotiations : initial.intermediaryNegotiations,
      operationalOccurrences: Array.isArray(parsed.operationalOccurrences) ? parsed.operationalOccurrences : initial.operationalOccurrences,
      supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : initial.supportTickets,
    };
  } catch {
    return initial;
  }
};

let state: StoreState = read();
const listeners = new Set<(s: StoreState) => void>();

// List of state keys that are shared globally from admin to all users across the platform
const SHARED_KEYS = [
  "customLogo",
  "assetRefs",
  "heroBanners",
  "sectionHeroes",
  "categoryOverrides",
  "serviceOverrides",
  "customServices",
  "deletedServices",
  "products",
  "featuredProducts",
  "featured",
  "featuredHomeProducts",
  "disabledCats",
  "overrides",
  "whatsapp",
  "whatsappDefault",
  "supportPhone",
  "supportEmail",
  "supportDays",
  "supportHours",
  "coupons",
  "contracts",
  "registeredPartners",
  "employees",
  "applications",
  "supportTickets",
  "operationalOccurrences",
  "auditLogs",
  "partnerWallet",
  "bookings",
  "productOrders",
  "pracaCategories",
  "sellers",
  "affiliates",
  "affiliateLinks",
  "affiliateConversions",
  "pracaPayoutRequests",
  "pracaSettings",
  "virtualCardRequests",
  "importQuotes",
  "intermediaryCategories",
  "intermediaryListings",
  "intermediaryNegotiations",
  "publicDocuments",
] as const;

function sanitizeForStorage(obj: any, depth = 0): any {
  if (depth > 6 || obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForStorage(item, depth + 1));
  }
  const res: Record<string, any> = {};
  for (const k of Object.keys(obj)) {
    const val = obj[k];
    if (typeof val === "string" && val.startsWith("data:image/") && val.length > 8192) {
      // Exclude large data URLs from localStorage copy; memory and server retain full image
      res[k] = "";
    } else {
      res[k] = sanitizeForStorage(val, depth + 1);
    }
  }
  return res;
}

export const saveToLocalStorageSafely = (s: StoreState) => {
  if (typeof window === "undefined" || !window.localStorage) return;

  // When Supabase is active, localStorage must NOT act as permanent store for admin catalogs,
  // images, documents, or Base64 blobs—only keep lightweight user preferences & cart locally.
  const payloadToPersist: Partial<StoreState> = isSupabaseConfigured()
    ? {
        currency: s.currency,
        language: s.language,
        location: s.location,
        subscriptionPlan: s.subscriptionPlan,
        cart: s.cart,
        clientFavorites: s.clientFavorites,
        clientFavoriteProducts: s.clientFavoriteProducts,
        clientAddresses: s.clientAddresses,
        activeAffiliateRef: s.activeAffiliateRef,
      }
    : (() => {
        const { platformAssets: _pa, realtimeStatus: _rs, ...rest } = s;
        return rest;
      })();

  try {
    localStorage.setItem(KEY, JSON.stringify(payloadToPersist));
  } catch (firstErr) {
    console.warn("Storage quota exceeded or write failed; pruning heavy local cache:", firstErr);
    try {
      const sanitized = sanitizeForStorage(payloadToPersist);
      localStorage.setItem(KEY, JSON.stringify(sanitized));
    } catch (secondErr) {
      console.warn("Could not save to localStorage even after sanitizing. Clearing obsolete keys...", secondErr);
      try {
        localStorage.removeItem(KEY);
        const minimal: Partial<StoreState> = {
          currency: s.currency,
          language: s.language,
          location: s.location,
          cart: s.cart,
        };
        localStorage.setItem(KEY, JSON.stringify(minimal));
      } catch (finalErr) {
        console.warn("localStorage write disabled for this session:", finalErr);
      }
    }
  }
};

const STAFF_APP_ROLES = new Set<UserRole>([
  "ADMIN",
  "SUPER_ADMIN",
  "OPERATIONS",
  "CUSTOMER_SUPPORT",
]);

function isStaffAccount(user: UserAccount | null): boolean {
  return Boolean(user && user.active && STAFF_APP_ROLES.has(user.role));
}

let syncTimeout: any = null;
export const syncSharedStateToServer = (s: StoreState) => {
  if (typeof window === "undefined") return;
  if (!isStaffAccount(s.currentUser)) return;
  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = setTimeout(async () => {
    try {
      const token = await getAuthAccessToken();
      if (isSupabaseConfigured() && !token) return;

      const payload: Record<string, any> = {};
      SHARED_KEYS.forEach((key) => {
        if ((s as any)[key] !== undefined) {
          payload[key] = (s as any)[key];
        }
      });
      await fetch("/api/shared-state", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ state: payload }),
      });
    } catch {
      // Quiet fail if offline
    }
  }, 100);
};

const applyPlatformAssetsUpdate = (nextAssets: PlatformAsset[]) => {
  const prevJson = JSON.stringify(state.platformAssets || []);
  const nextJson = JSON.stringify(nextAssets || []);
  if (prevJson === nextJson) return;
  state = { ...state, platformAssets: nextAssets };
  listeners.forEach((fn) => fn(state));
};

const upsertPlatformAssetInStore = (asset: PlatformAsset) => {
  const current = state.platformAssets || [];
  const exists = current.some((a) => a.id === asset.id);
  const next = exists
    ? current.map((a) => (a.id === asset.id ? asset : a))
    : [asset, ...current];
  state = { ...state, platformAssets: next };
  listeners.forEach((fn) => fn(state));
};

const removePlatformAssetFromStore = (oldRow: Partial<PlatformAsset>) => {
  if (!oldRow?.id) return;
  const current = state.platformAssets || [];
  const next = current.filter((a) => a.id !== oldRow.id);
  if (next.length !== current.length) {
    state = { ...state, platformAssets: next };
    listeners.forEach((fn) => fn(state));
  }
};

const updateRealtimeStatusInStore = (status: RealtimeStatus) => {
  if (state.realtimeStatus === status) return;
  state = { ...state, realtimeStatus: status };
  listeners.forEach((fn) => fn(state));
};

const updateCloudSyncStateInStore = (confirmed: boolean, error?: string | null) => {
  const nextErr = error ?? null;
  if (state.cloudSyncConfirmed === confirmed && state.cloudSyncError === nextErr) return;
  state = {
    ...state,
    cloudSyncConfirmed: confirmed,
    cloudSyncError: nextErr,
  };
  listeners.forEach((fn) => fn(state));
};

function resolvePublicRefUrl(
  refs: Record<string, AssetReference> | undefined,
  key: string,
  currentUrl?: string
): string | undefined {
  const ref = refs?.[key];
  if (
    ref?.bucket_id === "public-assets" &&
    ref?.storage_path &&
    (!currentUrl || isTransientLocalUrl(currentUrl))
  ) {
    return getPublicAssetUrl(ref.storage_path, "public-assets") || ref.url || currentUrl;
  }
  return currentUrl;
}

// Apply remote server state updates atomically
export const applyServerStateUpdates = (serverState: any) => {
  if (!serverState || typeof serverState !== "object") return;
  let hasChanges = false;
  const nextState: StoreState = { ...state };

  SHARED_KEYS.forEach((key) => {
    if (serverState[key] !== undefined) {
      const currentVal = JSON.stringify((nextState as any)[key]);
      const serverVal = JSON.stringify(serverState[key]);
      if (currentVal !== serverVal) {
        (nextState as any)[key] = serverState[key];
        hasChanges = true;
      }
    }
  });

  // Resolve public asset URLs from persistent assetRefs when missing or transient
  if (isSupabaseConfigured() && nextState.assetRefs) {
    const refs = nextState.assetRefs;

    const resolvedLogo = resolvePublicRefUrl(refs, "customLogo", nextState.customLogo);
    if (resolvedLogo && resolvedLogo !== nextState.customLogo) {
      nextState.customLogo = resolvedLogo;
      hasChanges = true;
    }

    if (Array.isArray(nextState.heroBanners)) {
      let bannersChanged = false;
      const resolvedBanners = nextState.heroBanners.map((b) => {
        const resolvedDesktop = resolvePublicRefUrl(refs, `heroBanner:${b.id}`, b.image);
        const resolvedMobile = resolvePublicRefUrl(refs, `heroBanner:${b.id}:mobile`, b.mobileImage);
        const nextImage = resolvedDesktop && resolvedDesktop !== b.image ? resolvedDesktop : b.image;
        const nextMobileImage =
          resolvedMobile && resolvedMobile !== b.mobileImage ? resolvedMobile : b.mobileImage;
        if (nextImage !== b.image || nextMobileImage !== b.mobileImage) {
          bannersChanged = true;
          return {
            ...b,
            image: nextImage,
            ...(nextMobileImage ? { mobileImage: nextMobileImage } : {}),
          };
        }
        return b;
      });
      if (bannersChanged) {
        nextState.heroBanners = resolvedBanners;
        hasChanges = true;
      }
    }

    if (Array.isArray(nextState.products)) {
      let prodsChanged = false;
      const resolvedProducts = nextState.products.map((p) => {
        const resolved = resolvePublicRefUrl(refs, `product:${p.id}`, p.image);
        if (resolved && resolved !== p.image) {
          prodsChanged = true;
          return { ...p, image: resolved };
        }
        return p;
      });
      if (prodsChanged) {
        nextState.products = resolvedProducts;
        hasChanges = true;
      }
    }

    if (nextState.serviceOverrides && typeof nextState.serviceOverrides === "object") {
      const updatedSvcOverrides = { ...nextState.serviceOverrides };
      let svcOverChanged = false;
      for (const sId of Object.keys(updatedSvcOverrides)) {
        const resolved = resolvePublicRefUrl(refs, `service:${sId}`, updatedSvcOverrides[sId]?.image);
        if (resolved && resolved !== updatedSvcOverrides[sId]?.image) {
          updatedSvcOverrides[sId] = { ...updatedSvcOverrides[sId], image: resolved };
          svcOverChanged = true;
        }
      }
      if (svcOverChanged) {
        nextState.serviceOverrides = updatedSvcOverrides;
        hasChanges = true;
      }
    }

    if (nextState.categoryOverrides && typeof nextState.categoryOverrides === "object") {
      const updatedCatOverrides = { ...nextState.categoryOverrides };
      let catOverChanged = false;
      for (const cId of Object.keys(updatedCatOverrides)) {
        const resolved = resolvePublicRefUrl(refs, `category:${cId}`, updatedCatOverrides[cId]?.image);
        if (resolved && resolved !== updatedCatOverrides[cId]?.image) {
          updatedCatOverrides[cId] = { ...updatedCatOverrides[cId], image: resolved };
          catOverChanged = true;
        }
      }
      if (catOverChanged) {
        nextState.categoryOverrides = updatedCatOverrides;
        hasChanges = true;
      }
    }

    if (nextState.sectionHeroes && typeof nextState.sectionHeroes === "object") {
      const updatedHeroes = { ...nextState.sectionHeroes };
      let heroesChanged = false;
      (["servicos", "praca", "importacao", "intermediario", "loja"] as SectionHeroKey[]).forEach((heroKey) => {
        const currentHero = updatedHeroes[heroKey];
        const resolved = resolvePublicRefUrl(refs, `sectionHero:${heroKey}`, currentHero?.image);
        if (resolved && resolved !== currentHero?.image) {
          updatedHeroes[heroKey] = {
            ...(currentHero || {}),
            image: resolved,
          };
          heroesChanged = true;
        }
      });
      if (heroesChanged) {
        nextState.sectionHeroes = updatedHeroes;
        hasChanges = true;
      }
    }

    if (Array.isArray(nextState.pracaCategories)) {
      let pracaCatsChanged = false;
      const resolvedPracaCats = nextState.pracaCategories.map((c) => {
        const resolved = resolvePublicRefUrl(refs, `pracaCat:${c.id}`, c.image);
        if (resolved && resolved !== c.image) {
          pracaCatsChanged = true;
          return { ...c, image: resolved };
        }
        return c;
      });
      if (pracaCatsChanged) {
        nextState.pracaCategories = resolvedPracaCats;
        hasChanges = true;
      }
    }

    if (Array.isArray(nextState.publicDocuments)) {
      let docsChanged = false;
      const resolvedDocs = nextState.publicDocuments.map((d) => {
        const resolved = resolvePublicRefUrl(refs, `publicDoc:${d.id}`, d.fileUrl);
        if (resolved && resolved !== d.fileUrl) {
          docsChanged = true;
          return { ...d, fileUrl: resolved };
        }
        return d;
      });
      if (docsChanged) {
        nextState.publicDocuments = resolvedDocs;
        hasChanges = true;
      }
    }
  }

  if (hasChanges) {
    state = nextState;
    saveToLocalStorageSafely(state);
    listeners.forEach((fn) => fn(state));
  }
};

export const hydrateProductsFromSupabase = async () => {
  if (!isSupabaseConfigured()) return;
  try {
    const dbRes = await getSupabaseProductsDetailed({ includeUnavailable: true });
    if (!dbRes.ok || dbRes.products.length === 0) return;

    const dbById = new Map(dbRes.products.map((p) => [p.id, p]));
    const existingIds = new Set<string>();
    const mergedProducts: Product[] = [];

    // Keep DB items first if new, and update matching catalog items with authoritative DB state
    for (const currentProd of state.products || []) {
      existingIds.add(currentProd.id);
      const dbProd = dbById.get(currentProd.id);
      if (dbProd) {
        mergedProducts.push({
          ...currentProd,
          ...dbProd,
          imageFit: dbProd.imageFit || currentProd.imageFit,
          isPraca: dbProd.isPraca ?? currentProd.isPraca,
          pracaCategoryId: dbProd.pracaCategoryId ?? currentProd.pracaCategoryId,
          platformCommissionRate:
            dbProd.platformCommissionRate ?? currentProd.platformCommissionRate,
          affiliateCommissionRate:
            dbProd.affiliateCommissionRate ?? currentProd.affiliateCommissionRate,
        });
      } else {
        mergedProducts.push(currentProd);
      }
    }

    for (const dbProd of dbRes.products) {
      if (!existingIds.has(dbProd.id)) {
        mergedProducts.unshift(dbProd);
      }
    }

    if (JSON.stringify(mergedProducts) !== JSON.stringify(state.products)) {
      state = { ...state, products: mergedProducts };
      saveToLocalStorageSafely(state);
      listeners.forEach((fn) => fn(state));
    }
  } catch (err) {
    console.warn("hydrateProductsFromSupabase warning:", err);
  }
};

export const applyPortalStatePatch = (patch: Record<string, any>) => {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return;
  let changed = false;
  const nextState: StoreState = { ...state };
  SHARED_KEYS.forEach((key) => {
    if (patch[key] !== undefined) {
      if (JSON.stringify((nextState as any)[key]) !== JSON.stringify(patch[key])) {
        (nextState as any)[key] = patch[key];
        changed = true;
      }
    }
  });
  if (changed) {
    state = nextState;
    saveToLocalStorageSafely(state);
    listeners.forEach((fn) => fn(state));
  }
};

export const resetDemoStoreState = (includeAllOperational = false) => {
  const demoReset: Partial<StoreState> = {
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

  const fullReset: Partial<StoreState> = includeAllOperational
    ? {
        bookings: [],
        productOrders: [],
        products: [],
        featuredProducts: [],
        featured: [],
        featuredHomeProducts: [],
        seq: 1,
        orderSeq: 1,
      }
    : {};

  state = {
    ...state,
    ...demoReset,
    ...fullReset,
  };
  saveToLocalStorageSafely(state);
  listeners.forEach((fn) => fn(state));
};

export const fetchSharedStateFromServer = async () => {
  if (typeof window === "undefined") return;
  try {
    const token = await getAuthAccessToken();
    if (isSupabaseConfigured()) {
      // Only staff accounts query raw platform_settings directly; all other users receive scoped/filtered state
      if (isStaffAccount(state.currentUser)) {
        const sbRes = await getSupabasePlatformSettingsResult();
        if (sbRes.ok) {
          updateCloudSyncStateInStore(true, null);
          if (sbRes.settings && typeof sbRes.settings === "object" && Object.keys(sbRes.settings).length > 0) {
            applyServerStateUpdates(sbRes.settings);
          }
          await hydrateProductsFromSupabase();
          return;
        }
      }

      // Scoped server API endpoint (filters public vs authenticated user-owned data)
      try {
        const res = await fetch(`/api/shared-state?_t=${Date.now()}`, {
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache, no-store, must-revalidate",
            Pragma: "no-cache",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.state && typeof data.state === "object") {
            updateCloudSyncStateInStore(true, null);
            applyServerStateUpdates(data.state);
            await hydrateProductsFromSupabase();
            return;
          }
        }
      } catch {
        // Fall through to safe public RPC fallback
      }

      const pubRes = await getSupabasePublicPlatformConfig();
      if (pubRes.ok) {
        updateCloudSyncStateInStore(true, null);
        if (pubRes.settings && Object.keys(pubRes.settings).length > 0) {
          applyServerStateUpdates(pubRes.settings);
        }
        await hydrateProductsFromSupabase();
        return;
      }

      updateCloudSyncStateInStore(
        false,
        pubRes.error || "Falha ao sincronizar configuração pública com o servidor"
      );
      await hydrateProductsFromSupabase();
      return;
    }

    updateCloudSyncStateInStore(false, "Supabase não configurado");
    const res = await fetch(`/api/shared-state?_t=${Date.now()}`, {
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        Pragma: "no-cache",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.state && typeof data.state === "object") {
        applyServerStateUpdates(data.state);
      }
    }
  } catch (err: any) {
    if (isSupabaseConfigured()) {
      updateCloudSyncStateInStore(false, err?.message || "Erro de ligação ao Supabase");
    }
  }
};

// Real-Time Server-Sent Events (SSE) setup for local preview mode
let sseConnection: EventSource | null = null;
const initRealtimeSSE = () => {
  if (typeof window === "undefined" || typeof EventSource === "undefined") return;
  if (isSupabaseConfigured()) return; // Supabase Realtime WebSockets handle real-time sync in production
  if (sseConnection) {
    try {
      sseConnection.close();
    } catch {}
  }

  try {
    sseConnection = new EventSource("/api/shared-state/stream");
    sseConnection.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload && payload.state) {
          applyServerStateUpdates(payload.state);
        }
      } catch (err) {
        console.warn("Error parsing SSE shared state payload:", err);
      }
    };

    sseConnection.onerror = () => {
      try {
        sseConnection?.close();
      } catch {}
      sseConnection = null;
      setTimeout(initRealtimeSSE, 5000);
    };
  } catch {
    // Fallback solely to fast polling if SSE is unsupported
  }
};

let staffSettingsUnsub: (() => void) | null = null;
const ensureStaffSettingsSubscription = () => {
  if (typeof window === "undefined" || !isSupabaseConfigured()) return;
  if (isStaffAccount(state.currentUser)) {
    if (!staffSettingsUnsub) {
      staffSettingsUnsub = subscribeToPlatformSettings({
        onInitial: (settings) => applyServerStateUpdates(settings),
        onChange: (settings) => applyServerStateUpdates(settings),
        onStatus: (status) => updateRealtimeStatusInStore(status),
        onSyncState: (confirmed, err) => updateCloudSyncStateInStore(confirmed, err),
      });
    }
  } else if (staffSettingsUnsub) {
    staffSettingsUnsub();
    staffSettingsUnsub = null;
  }
};

// Initial sync and centralized Supabase Realtime subscriptions
if (typeof window !== "undefined") {
  // 1. Initial fetch
  fetchSharedStateFromServer();

  // 2. Start centralized real-time push channels
  if (isSupabaseConfigured()) {
    ensureStaffSettingsSubscription();

    subscribeToPlatformAssets({
      onInitial: (assets) => applyPlatformAssetsUpdate(assets),
      onInsert: (asset) => upsertPlatformAssetInStore(asset),
      onUpdate: (asset) => upsertPlatformAssetInStore(asset),
      onDelete: (oldRow) => removePlatformAssetFromStore(oldRow),
      onStatus: (status) => updateRealtimeStatusInStore(status),
    });

    subscribeToProducts(() => {
      hydrateProductsFromSupabase();
    });
  } else {
    initRealtimeSSE();
    // Polling fallback in unconfigured local preview mode
    setInterval(fetchSharedStateFromServer, 3000);
  }

  // 4. Instant sync on focus / app switch (switching between apps on smartphones)
  window.addEventListener("focus", fetchSharedStateFromServer);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      fetchSharedStateFromServer();
    }
  });

  // 5. Flush pending changes before page unloads only in offline/non-Supabase dev mode for staff
  window.addEventListener("beforeunload", () => {
    try {
      if (!isStaffAccount(state.currentUser) || isSupabaseConfigured()) return;
      const payload: Record<string, any> = {};
      SHARED_KEYS.forEach((key) => {
        if ((state as any)[key] !== undefined) {
          payload[key] = (state as any)[key];
        }
      });
      navigator.sendBeacon?.(
        "/api/shared-state",
        new Blob([JSON.stringify({ state: payload })], { type: "application/json" })
      );
    } catch {}
  });

  // 6. Immediate resynchronization when coming back online after network drop
  window.addEventListener("online", () => {
    fetchSharedStateFromServer();
    if (!isSupabaseConfigured()) {
      initRealtimeSSE();
    }
  });
}

const syncDocumentLang = (lang?: LanguageCode) => {
  if (typeof document === "undefined") return;
  const code = (lang || "PT").toLowerCase();
  if (document.documentElement.lang !== code) {
    document.documentElement.lang = code;
  }
};

if (typeof document !== "undefined") {
  syncDocumentLang(state.language);
}

const emit = () => {
  ensureStaffSettingsSubscription();
  syncDocumentLang(state.language);
  saveToLocalStorageSafely(state);
  listeners.forEach((fn) => fn(state));
  syncSharedStateToServer(state);
};

/**
 * Dedicated atomic persistence function for administrative operations.
 * Sends immediately to /api/admin-save with Bearer auth, awaits server confirmation,
 * updates memory & local storage, and logs audit record.
 */
export async function saveAdminStateAsync(
  updater: (s: StoreState) => Partial<StoreState>,
  actionName?: string,
  details?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!isStaffAccount(state.currentUser)) {
      return { ok: false, error: "Acesso negado: operação restrita à equipa autorizada." };
    }

    const token = await getAuthAccessToken();
    if (isSupabaseConfigured() && !token) {
      return {
        ok: false,
        error: "Sessão Supabase expirada ou ausente. Inicie sessão novamente.",
      };
    }

    const nextState = { ...state, ...updater(state) };
    const payload: Record<string, any> = {};
    SHARED_KEYS.forEach((key) => {
      if ((nextState as any)[key] !== undefined) {
        payload[key] = (nextState as any)[key];
      }
    });

    const res = await fetch("/api/admin-save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        state: payload,
        action: actionName || "Alteração Administrativa",
        details: details || "Atualização confirmada e guardada no servidor.",
      }),
    });

    const resJson = await res.json().catch(() => ({}));
    if (!res.ok || resJson.persisted === false) {
      if (
        isSupabaseConfigured() &&
        (state.currentUser?.role === "ADMIN" || state.currentUser?.role === "SUPER_ADMIN")
      ) {
        const directRes = await saveSupabasePlatformSettingsDetailed(payload);
        if (!directRes.ok) {
          const errMsg =
            directRes.error || resJson.error || `Servidor retornou erro HTTP ${res.status}`;
          updateCloudSyncStateInStore(false, errMsg);
          throw new Error(errMsg);
        }
      } else {
        const errMsg = resJson.error || `Servidor retornou erro HTTP ${res.status}`;
        if (isSupabaseConfigured()) {
          updateCloudSyncStateInStore(false, errMsg);
        }
        throw new Error(errMsg);
      }
    }

    state = {
      ...nextState,
      cloudSyncConfirmed: isSupabaseConfigured(),
      cloudSyncError: isSupabaseConfigured() ? null : "Supabase não configurado",
    };
    saveToLocalStorageSafely(state);
    listeners.forEach((fn) => fn(state));
    return { ok: true };
  } catch (err: any) {
    console.error("Erro na gravação administrativa:", err);
    if (isSupabaseConfigured()) {
      updateCloudSyncStateInStore(false, err?.message || "Falha de ligação ao Supabase");
    }
    return { ok: false, error: err.message || "Falha de rede ao gravar dados" };
  }
}

export function useStore(): [StoreState, (fn: (s: StoreState) => Partial<StoreState>) => void] {
  const [s, setS] = useState<StoreState>(state);
  useEffect(() => {
    listeners.add(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);

  const update = useCallback((fn: (s: StoreState) => Partial<StoreState>) => {
    state = { ...state, ...fn(state) };
    emit();
  }, []);

  return [s, update];
}

// Service helper
export const svcConfig = (store: StoreState, svc: Service) => {
  const o = store.overrides[svc.id] || {};
  const so = store.serviceOverrides?.[svc.id] || {};
  return {
    price: o.price !== undefined ? o.price : (so.price !== undefined ? so.price : null),
    available: o.available !== undefined ? o.available : (so.available !== undefined ? so.available : true),
    provider: o.provider || so.provider || svc.provider,
  };
};

export const getStoreServices = (store: StoreState): Service[] => {
  const deleted = new Set(store.deletedServices || []);
  const base = baseAllServices().filter((s) => !deleted.has(s.id));
  const custom = (store.customServices || []).filter((s) => !deleted.has(s.id));
  const all = [...base, ...custom];
  return all.map((s) => {
    const so = store.serviceOverrides?.[s.id];
    if (!so) return s;
    return {
      ...s,
      name: so.name || s.name,
      description: so.description || s.description,
      image: so.image || s.image,
      imageFit: so.imageFit || s.imageFit,
      unit: so.unit || s.unit,
      provider: so.provider || s.provider,
    };
  });
};

export const getStoreCategories = (store: StoreState): Category[] => {
  const svcs = getStoreServices(store);
  return CATEGORIES.map((cat) => {
    const co = store.categoryOverrides?.[cat.id];
    return {
      ...cat,
      name: co?.name || cat.name,
      short: co?.short || cat.short,
      image: co?.image || cat.image,
      icon: co?.icon || cat.icon,
      imageFit: co?.imageFit || cat.imageFit,
      services: svcs.filter((s) => s.categoryId === cat.id),
    };
  });
};

export const findStoreService = (store: StoreState, id: string): Service | undefined => {
  return getStoreServices(store).find((s) => s.id === id);
};

export const findStoreCategory = (store: StoreState, id: string): Category | undefined => {
  return getStoreCategories(store).find((c) => c.id === id);
};

export const catActive = (store: StoreState, cat?: Category) =>
  cat ? !store.disabledCats[cat.id] : false;

export const countAvailable = (store: StoreState, cat: Category) =>
  cat.services.filter((s) => svcConfig(store, s).available).length;

export const nextBookingId = (seq: number) =>
  `REX-${new Date().getFullYear()}-${String(seq).padStart(6, "0")}`;

export const nextOrderId = (seq: number) =>
  `ENC-${new Date().getFullYear()}-${String(seq).padStart(6, "0")}`;

const CURRENCY_RATES: Record<CurrencyCode, { symbol: string; rate: number }> = {
  AOA: { symbol: "Kz", rate: 1 },
  USD: { symbol: "$", rate: 0.0011 },
  EUR: { symbol: "€", rate: 0.001 },
};

export const formatCurrency = (valAOA: number, currency: CurrencyCode = "AOA"): string => {
  const safeVal = Number.isFinite(Number(valAOA)) ? Number(valAOA) : 0;
  const c = CURRENCY_RATES[currency] || CURRENCY_RATES.AOA;
  const converted = safeVal * c.rate;
  if (currency === "AOA") {
    return new Intl.NumberFormat("pt-AO", { maximumFractionDigits: 0 }).format(converted) + " Kz";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(converted);
};

export const kz = (v: number) => formatCurrency(v, state.currency || "AOA");

export const getSupportContactInfo = (s: Pick<StoreState, "whatsapp" | "whatsappDefault" | "supportPhone" | "supportEmail" | "supportDays" | "supportHours">) => {
  const rawWhatsapp = (s.whatsapp || "").replace(/\D/g, "");
  const rawSupportDigits = (s.supportPhone || "").replace(/\D/g, "");
  const phone =
    (s.supportPhone && s.supportPhone.trim()) ||
    (rawWhatsapp ? `+${rawWhatsapp}` : "");
  const whatsapp = rawWhatsapp || rawSupportDigits || "";
  const email = (s.supportEmail && s.supportEmail.trim()) || "";
  const days = (s.supportDays && s.supportDays.trim()) || "";
  const hours = (s.supportHours && s.supportHours.trim()) || "";
  const whatsappDefault = (s.whatsappDefault && s.whatsappDefault.trim()) || "";
  return { phone, whatsapp, email, days, hours, whatsappDefault };
};

export const waLink = (phone: string, text: string) =>
  phone
    ? `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`
    : null;
