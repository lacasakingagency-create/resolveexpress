import type {
  BookingRecord,
  ProductOrderRecord,
  StoreState,
} from "./store";
import type { Product, SellerRecord } from "./data";

export interface AdminProfileRow {
  id: string;
  email?: string | null;
  full_name: string;
  phone?: string | null;
  role: string;
  province?: string | null;
  municipio?: string | null;
  bairro?: string | null;
  created_at?: string | null;
}

export interface AdminPartnerProfileRow {
  id: string;
  company_name: string;
  commercial_name?: string | null;
  nif?: string | null;
  phone?: string | null;
  email?: string | null;
  province?: string | null;
  municipio?: string | null;
  address?: string | null;
  commission_rate?: number | null;
  is_verified: boolean;
  created_at?: string | null;
}

export interface AdminProfessionalProfileRow {
  id: string;
  full_name: string;
  specialties?: string[];
  phone?: string | null;
  email?: string | null;
  province?: string | null;
  municipio?: string | null;
  is_available: boolean;
  is_verified: boolean;
  rating?: number | null;
  reviews_count?: number | null;
  created_at?: string | null;
}

export interface AdminCommissionRuleRow {
  id: string;
  rule_type: "contract" | "partner" | "category" | "default";
  partner_id?: string | null;
  category?: string | null;
  contract_reference?: string | null;
  rate: number;
  is_active: boolean;
  notes?: string | null;
  updated_at?: string | null;
}

export interface AdminWalletRow {
  user_id: string;
  balance_aoa: number;
  updated_at?: string | null;
}

export interface AdminOperationalSnapshot {
  bookings: BookingRecord[];
  productOrders: ProductOrderRecord[];
  products: Product[];
  profiles: AdminProfileRow[];
  partnerProfiles: AdminPartnerProfileRow[];
  professionalProfiles: AdminProfessionalProfileRow[];
  servicesCount: number;
  commissionRules: AdminCommissionRuleRow[];
  wallets: AdminWalletRow[];
  walletTransactionsCount: number;
  loadedAt: string;
}

export interface AdminDashboardMetrics {
  bookings: BookingRecord[];
  productOrders: ProductOrderRecord[];
  products: Product[];
  totalBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  activeBookings: number;
  bookingCompletionRate: string;
  totalBookingsRevenueAOA: number;
  totalOrders: number;
  deliveredOrders: number;
  orderDeliveryRate: string;
  totalProductSalesRevenueAOA: number;
  marketplaceCommissionAOA: number;
  affiliateCommissionAOA: number;
  serviceCommissionsAOA: number;
  totalPlatformCommissionsAOA: number;
  configuredServiceCommissionRate: number | null;
  activeCommissionRulesCount: number;
  ordersNeedingCommissionReview: number;
  totalContractsMonthlyAOA: number;
  activeContractsCount: number;
  totalProfilesCount: number;
  customerProfilesCount: number;
  verifiedPartnersCount: number;
  pendingPartnersCount: number;
  verifiedProfessionalsCount: number;
  pendingProfessionalsCount: number;
  servicesCount: number;
  activeProductsCount: number;
  totalProductsCount: number;
  totalWalletsBalanceAOA: number;
  walletsCount: number;
  walletTransactionsCount: number;
  openSupportTicketsCount: number;
  escalatedSupportTicketsCount: number;
  openOccurrencesCount: number;
  criticalOccurrencesCount: number;
}

export interface PracaDashboardMetrics {
  marketplaceOrders: ProductOrderRecord[];
  totalGMV: number;
  totalPlatformCommissions: number;
  totalAffiliateCommissions: number;
  totalSellerNet: number;
  ordersNeedingCommissionReview: number;
  pendingSellersCount: number;
  pracaProductsCount: number;
}

export function formatPercentOrDash(numerator: number, denominator: number): string {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return "—";
  }
  return `${Math.round((numerator / denominator) * 100)}%`;
}

export function computeAdminDashboardMetrics(
  snapshot: AdminOperationalSnapshot | null,
  store: Pick<
    StoreState,
    | "bookings"
    | "productOrders"
    | "products"
    | "contracts"
    | "partnerWallet"
    | "supportTickets"
    | "operationalOccurrences"
  >
): AdminDashboardMetrics {
  const bookings = snapshot ? snapshot.bookings : store.bookings || [];
  const productOrders = snapshot ? snapshot.productOrders : store.productOrders || [];
  const products = snapshot ? snapshot.products : store.products || [];
  const profiles = snapshot?.profiles || [];
  const partnerProfiles = snapshot?.partnerProfiles || [];
  const professionalProfiles = snapshot?.professionalProfiles || [];
  const commissionRules = snapshot?.commissionRules || [];
  const wallets = snapshot?.wallets || [];

  const totalBookings = bookings.length;
  const completedBookings = bookings.filter((b) => b.status === "Concluído").length;
  const cancelledBookings = bookings.filter((b) => b.status === "Cancelado").length;
  const activeBookings = bookings.filter(
    (b) => b.status !== "Concluído" && b.status !== "Cancelado"
  ).length;

  const totalBookingsRevenueAOA = bookings
    .filter((b) => b.status === "Concluído" && b.total !== null && Number(b.total) > 0)
    .reduce((sum, b) => sum + Number(b.total || 0), 0);

  const totalOrders = productOrders.length;
  const deliveredOrders = productOrders.filter((o) => o.orderStatus === "Entregue").length;
  const nonCancelledOrders = productOrders.filter((o) => o.orderStatus !== "Cancelada");

  const totalProductSalesRevenueAOA = nonCancelledOrders.reduce(
    (sum, o) => sum + Number(o.totalAOA || 0),
    0
  );

  // Use only real persisted commissions; never invent 10% or 15% fallbacks
  const marketplaceCommissionAOA = nonCancelledOrders.reduce(
    (sum, o) => sum + Number(o.platformCommissionAOA || 0),
    0
  );

  const affiliateCommissionAOA = nonCancelledOrders.reduce(
    (sum, o) => sum + Number(o.affiliateCommissionAOA || 0),
    0
  );

  const ordersNeedingCommissionReview = nonCancelledOrders.filter((o) =>
    Boolean(o.requiresCommissionReview)
  ).length;

  const activeRules = commissionRules.filter((r) => r.is_active);
  const activeDefaultRule = activeRules.find((r) => r.rule_type === "default");
  const explicitPartnerRate = Number(store.partnerWallet?.commissionRate || 0);

  const configuredServiceCommissionRate =
    activeDefaultRule && Number.isFinite(Number(activeDefaultRule.rate))
      ? Number(activeDefaultRule.rate)
      : explicitPartnerRate > 0
      ? explicitPartnerRate
      : null;

  const serviceCommissionsAOA =
    configuredServiceCommissionRate !== null && configuredServiceCommissionRate > 0
      ? Math.round(totalBookingsRevenueAOA * (configuredServiceCommissionRate / 100))
      : 0;

  const totalPlatformCommissionsAOA = marketplaceCommissionAOA + serviceCommissionsAOA;

  const activeContracts = (store.contracts || []).filter((c) => c.status === "Ativo");
  const totalContractsMonthlyAOA = activeContracts.reduce(
    (sum, c) => sum + Number(c.monthlyValueAOA || 0),
    0
  );

  const customerProfilesCount = profiles.filter((p) => p.role === "cliente").length;
  const verifiedPartnersCount = partnerProfiles.filter((p) => Boolean(p.is_verified)).length;
  const pendingPartnersCount = partnerProfiles.filter((p) => !p.is_verified).length;
  const verifiedProfessionalsCount = professionalProfiles.filter((p) =>
    Boolean(p.is_verified)
  ).length;
  const pendingProfessionalsCount = professionalProfiles.filter(
    (p) => !p.is_verified
  ).length;

  const totalWalletsBalanceAOA = wallets.reduce(
    (sum, w) => sum + Number(w.balance_aoa || 0),
    0
  );

  const supportTickets = store.supportTickets || [];
  const openSupportTicketsCount = supportTickets.filter(
    (t) => t.status !== "Resolvido" && t.status !== "Encerrado"
  ).length;
  const escalatedSupportTicketsCount = supportTickets.filter(
    (t) =>
      (t.escalatedTo === "ADMIN" || t.forwardTarget === "ADMIN") &&
      t.status !== "Resolvido" &&
      t.status !== "Encerrado"
  ).length;

  const occurrences = store.operationalOccurrences || [];
  const openOccurrencesCount = occurrences.filter((o) => o.status !== "RESOLVIDA").length;
  const criticalOccurrencesCount = occurrences.filter(
    (o) =>
      (o.severity === "CRITICA" || o.status === "ENCAMINHADA_ADMIN") &&
      o.status !== "RESOLVIDA"
  ).length;

  return {
    bookings,
    productOrders,
    products,
    totalBookings,
    completedBookings,
    cancelledBookings,
    activeBookings,
    bookingCompletionRate: formatPercentOrDash(completedBookings, totalBookings),
    totalBookingsRevenueAOA,
    totalOrders,
    deliveredOrders,
    orderDeliveryRate: formatPercentOrDash(deliveredOrders, totalOrders),
    totalProductSalesRevenueAOA,
    marketplaceCommissionAOA,
    affiliateCommissionAOA,
    serviceCommissionsAOA,
    totalPlatformCommissionsAOA,
    configuredServiceCommissionRate,
    activeCommissionRulesCount: activeRules.length,
    ordersNeedingCommissionReview,
    totalContractsMonthlyAOA,
    activeContractsCount: activeContracts.length,
    totalProfilesCount: profiles.length,
    customerProfilesCount,
    verifiedPartnersCount,
    pendingPartnersCount,
    verifiedProfessionalsCount,
    pendingProfessionalsCount,
    servicesCount: snapshot?.servicesCount ?? 0,
    activeProductsCount: products.filter((p) => p.available !== false).length,
    totalProductsCount: products.length,
    totalWalletsBalanceAOA,
    walletsCount: wallets.length,
    walletTransactionsCount: snapshot?.walletTransactionsCount ?? 0,
    openSupportTicketsCount,
    escalatedSupportTicketsCount,
    openOccurrencesCount,
    criticalOccurrencesCount,
  };
}

export function computePracaMetrics(
  productOrders: ProductOrderRecord[],
  sellers: SellerRecord[],
  products: Product[]
): PracaDashboardMetrics {
  const marketplaceOrders = (productOrders || []).filter(
    (o) =>
      Boolean(o.sellerId) ||
      Boolean(o.affiliateCode) ||
      Boolean(o.items?.some((it) => it.product?.isPraca || it.product?.sellerType === "PRACA_SELLER"))
  );

  const nonCancelled = marketplaceOrders.filter((o) => o.orderStatus !== "Cancelada");

  const totalGMV = nonCancelled.reduce((sum, o) => sum + Number(o.totalAOA || 0), 0);

  // Strictly real persisted commission amounts — never invent 10% fallbacks
  const totalPlatformCommissions = nonCancelled.reduce(
    (sum, o) => sum + Number(o.platformCommissionAOA || 0),
    0
  );

  const totalAffiliateCommissions = nonCancelled.reduce(
    (sum, o) => sum + Number(o.affiliateCommissionAOA || 0),
    0
  );

  const totalSellerNet = nonCancelled.reduce((sum, o) => {
    if (o.sellerNetAOA !== undefined && o.sellerNetAOA !== null) {
      return sum + Number(o.sellerNetAOA);
    }
    const plat = Number(o.platformCommissionAOA || 0);
    const aff = Number(o.affiliateCommissionAOA || 0);
    return sum + Math.max(0, Number(o.totalAOA || 0) - plat - aff);
  }, 0);

  const ordersNeedingCommissionReview = nonCancelled.filter((o) =>
    Boolean(o.requiresCommissionReview)
  ).length;

  const pendingSellersCount = (sellers || []).filter(
    (s) => s.status === "EM_ANALISE" || s.status === "REGISTO_INICIADO"
  ).length;

  const pracaProductsCount = (products || []).filter(
    (p) => p.isPraca || p.sellerType === "PRACA_SELLER"
  ).length;

  return {
    marketplaceOrders,
    totalGMV,
    totalPlatformCommissions,
    totalAffiliateCommissions,
    totalSellerNet,
    ordersNeedingCommissionReview,
    pendingSellersCount,
    pracaProductsCount,
  };
}
