import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computeAdminDashboardMetrics,
  computePracaMetrics,
  formatPercentOrDash,
  type AdminOperationalSnapshot,
} from "../src/lib/adminMetrics";
import { getBaseSharedState } from "../src/lib/defaultSharedState";
import {
  fetchAdminOperationalData,
  mapDbBookingRowToRecord,
  mapDbOrderRowToRecord,
} from "../src/lib/supabase";

async function run() {
  console.log("=== Testes de Dados Reais do Painel Administrativo — Resolve Express ===");

  // 1. Estado base partilhado sem dados fictícios ou comissão arbitrária
  const baseState = getBaseSharedState();
  assert.equal(baseState.partnerWallet.commissionRate, 0, "partnerWallet.commissionRate inicial deve ser 0");
  assert.equal(baseState.bookings.length, 0, "bookings iniciais devem estar vazios");
  assert.equal(baseState.productOrders.length, 0, "productOrders iniciais devem estar vazios");
  assert.equal(baseState.sellers.length, 0, "sellers iniciais devem estar vazios");
  assert.equal(baseState.applications.length, 0, "applications iniciais devem estar vazias");

  // 2. formatPercentOrDash sem denominadores inventados
  assert.equal(formatPercentOrDash(0, 0), "—");
  assert.equal(formatPercentOrDash(5, 0), "—");
  assert.equal(formatPercentOrDash(1, 4), "25%");

  // 3. Base de dados vazia -> todos os contadores = 0, receitas = 0, percentagens = "—"
  const emptySnapshot: AdminOperationalSnapshot = {
    bookings: [],
    productOrders: [],
    products: [],
    profiles: [],
    partnerProfiles: [],
    professionalProfiles: [],
    servicesCount: 0,
    commissionRules: [],
    wallets: [],
    walletTransactionsCount: 0,
    loadedAt: new Date().toISOString(),
  };

  const emptyMetrics = computeAdminDashboardMetrics(emptySnapshot, {
    bookings: [],
    productOrders: [],
    products: [],
    contracts: [],
    partnerWallet: { balanceAOA: 0, pendingPayoutAOA: 0, commissionRate: 0, payoutHistory: [] },
    supportTickets: [],
    operationalOccurrences: [],
  });

  assert.equal(emptyMetrics.totalBookings, 0);
  assert.equal(emptyMetrics.completedBookings, 0);
  assert.equal(emptyMetrics.totalBookingsRevenueAOA, 0);
  assert.equal(emptyMetrics.bookingCompletionRate, "—");
  assert.equal(emptyMetrics.totalOrders, 0);
  assert.equal(emptyMetrics.deliveredOrders, 0);
  assert.equal(emptyMetrics.orderDeliveryRate, "—");
  assert.equal(emptyMetrics.totalProductSalesRevenueAOA, 0);
  assert.equal(emptyMetrics.totalPlatformCommissionsAOA, 0);
  assert.equal(emptyMetrics.configuredServiceCommissionRate, null);
  assert.equal(emptyMetrics.totalContractsMonthlyAOA, 0);
  assert.equal(emptyMetrics.totalProfilesCount, 0);
  assert.equal(emptyMetrics.totalWalletsBalanceAOA, 0);
  assert.equal(emptyMetrics.openSupportTicketsCount, 0);

  const emptyPraca = computePracaMetrics([], [], []);
  assert.equal(emptyPraca.marketplaceOrders.length, 0);
  assert.equal(emptyPraca.totalGMV, 0);
  assert.equal(emptyPraca.totalPlatformCommissions, 0);
  assert.equal(emptyPraca.totalAffiliateCommissions, 0);
  assert.equal(emptyPraca.totalSellerNet, 0);

  // 4. Mapeadores reais de bookings e product_orders (sem inventar 10% nem 15%)
  const mappedBooking = mapDbBookingRowToRecord({
    id: "AGD-2026-0001",
    user_id: "u-1",
    service_id: "limpeza-geral",
    service_name: "Limpeza Geral",
    category: "Casa",
    customer_name: "Ana Silva",
    customer_phone: "923000111",
    date: "2026-12-01",
    time: "09:00",
    location: "Centro, Huambo",
    status: "Concluído",
    payment_status: "Confirmado",
    payment_method: "Multicaixa",
    total_aoa: 25000,
    created_at: "2026-11-30T10:00:00Z",
  });
  assert.equal(mappedBooking.id, "AGD-2026-0001");
  assert.equal(mappedBooking.total, 25000);
  assert.equal(mappedBooking.status, "Concluído");

  const mappedOrderNoCommission = mapDbOrderRowToRecord({
    id: "ENC-2026-0001",
    user_id: "u-1",
    customer_name: "João Mendes",
    customer_phone: "923000222",
    items: [
      {
        product: {
          id: "prod-1",
          name: "Bateria Solar",
          isPraca: true,
          sellerId: "seller-1",
          sellerType: "PRACA_SELLER",
          priceAOA: 100000,
        },
        quantity: 1,
      },
    ],
    subtotal_aoa: 100000,
    delivery_fee_aoa: 2000,
    discount_aoa: 0,
    total_aoa: 102000,
    delivery_address: "Cidade Alta",
    delivery_bairro: "Cidade Alta",
    payment_method: "Transferência",
    payment_status: "Pendente",
    order_status: "Recebida",
    commission_amount_aoa: 0,
    seller_payout_amount_aoa: 102000,
    requires_commission_review: true,
    created_at: "2026-11-30T11:00:00Z",
  });

  // Deve preservar comissão real 0 e flag requiresCommissionReview=true (nunca inventar 10% = 10200)
  assert.equal(mappedOrderNoCommission.platformCommissionAOA, 0);
  assert.equal(mappedOrderNoCommission.requiresCommissionReview, true);

  // 5. Cálculo com registos reais + regra cancelada ignorada + sem regra de serviço (sem 15%)
  const cancelledOrder = mapDbOrderRowToRecord({
    id: "ENC-2026-0002",
    user_id: "u-2",
    customer_name: "Cancelado Teste",
    customer_phone: "923000333",
    items: [{ product: { id: "prod-1", isPraca: true, sellerId: "seller-1" }, quantity: 1 }],
    total_aoa: 50000,
    order_status: "Cancelada",
    commission_amount_aoa: 5000,
    seller_payout_amount_aoa: 45000,
  });

  const deliveredOrderWithRealCommission = mapDbOrderRowToRecord({
    id: "ENC-2026-0003",
    user_id: "u-3",
    customer_name: "Maria José",
    customer_phone: "923000444",
    items: [{ product: { id: "prod-1", isPraca: true, sellerId: "seller-1" }, quantity: 1 }],
    total_aoa: 80000,
    order_status: "Entregue",
    commission_rate_applied: 8,
    commission_amount_aoa: 6400,
    seller_payout_amount_aoa: 73600,
    requires_commission_review: false,
  });

  const realSnapshot: AdminOperationalSnapshot = {
    bookings: [
      mappedBooking,
      { ...mappedBooking, id: "AGD-2026-0002", status: "Cancelado", total: 90000 },
    ],
    productOrders: [mappedOrderNoCommission, cancelledOrder, deliveredOrderWithRealCommission],
    products: [],
    profiles: [
      { id: "p-1", full_name: "Cliente 1", role: "cliente" },
      { id: "p-2", full_name: "Admin", role: "super_admin" },
    ],
    partnerProfiles: [
      { id: "pt-1", company_name: "Parceiro A", is_verified: true },
      { id: "pt-2", company_name: "Parceiro B", is_verified: false },
    ],
    professionalProfiles: [
      { id: "pr-1", full_name: "Técnico 1", is_available: true, is_verified: true },
    ],
    servicesCount: 12,
    commissionRules: [], // Sem regra de serviço configurada
    wallets: [{ user_id: "u-1", balance_aoa: 15000 }],
    walletTransactionsCount: 3,
    loadedAt: "2026-11-30T12:00:00Z",
  };

  const realMetrics = computeAdminDashboardMetrics(realSnapshot, {
    bookings: [],
    productOrders: [],
    products: [],
    contracts: [],
    partnerWallet: { balanceAOA: 0, pendingPayoutAOA: 0, commissionRate: 0, payoutHistory: [] },
    supportTickets: [
      {
        id: "TK-1",
        customerName: "C1",
        customerPhone: "923",
        subject: "A",
        message: "M",
        status: "Encerrado",
        createdAt: "2026-11-30T10:00:00Z",
      },
      {
        id: "TK-2",
        customerName: "C2",
        customerPhone: "924",
        subject: "B",
        message: "M2",
        status: "Novo",
        createdAt: "2026-11-30T10:00:00Z",
      },
    ],
    operationalOccurrences: [],
  });

  assert.equal(realMetrics.totalBookings, 2);
  assert.equal(realMetrics.completedBookings, 1);
  assert.equal(realMetrics.bookingCompletionRate, "50%");
  assert.equal(realMetrics.totalBookingsRevenueAOA, 25000, "Cancelados não entram na receita");
  assert.equal(realMetrics.configuredServiceCommissionRate, null, "Sem regra SQL, taxa é null");
  assert.equal(realMetrics.serviceCommissionsAOA, 0, "Sem regra ativa, não inventa 15%");
  assert.equal(realMetrics.totalProductSalesRevenueAOA, 182000, "Soma 102000 + 80000 excluindo Cancelada");
  assert.equal(realMetrics.marketplaceCommissionAOA, 6400, "Apenas comissão real persistida");
  assert.equal(realMetrics.totalPlatformCommissionsAOA, 6400);
  assert.equal(realMetrics.ordersNeedingCommissionReview, 1);
  assert.equal(realMetrics.openSupportTicketsCount, 1, "Encerrado não conta como aberto");
  assert.equal(realMetrics.verifiedPartnersCount, 1);
  assert.equal(realMetrics.pendingPartnersCount, 1);
  assert.equal(realMetrics.totalWalletsBalanceAOA, 15000);

  const pracaReal = computePracaMetrics(realSnapshot.productOrders, [], []);
  assert.equal(pracaReal.totalGMV, 182000);
  assert.equal(pracaReal.totalPlatformCommissions, 6400, "Nunca aplica 10% inventado");
  assert.equal(pracaReal.totalSellerNet, 175600);
  assert.equal(pracaReal.ordersNeedingCommissionReview, 1);

  // 6. Quando Supabase não está configurado, fetchAdminOperationalData falha explicitamente sem mocks
  const unconfiguredFetch = await fetchAdminOperationalData();
  assert.equal(unconfiguredFetch.ok, false);
  assert.equal(unconfiguredFetch.snapshot, null);
  assert.ok(unconfiguredFetch.error && unconfiguredFetch.error.length > 0);

  // 7. Auditoria estática de remoção de strings/fallbacks fictícios
  const filesToCheck = [
    "src/pages/Admin.tsx",
    "src/pages/PracaAdminSection.tsx",
    "src/pages/OperationsPanel.tsx",
    "src/pages/CustomerSupportPanel.tsx",
    "src/pages/PartnerCompanyPortal.tsx",
    "src/lib/supabase.ts",
    "src/lib/store.ts",
    "src/lib/defaultSharedState.ts",
  ];
  const forbiddenPatterns = [
    "BI_submetido.pdf",
    "photo.jpg",
    "Rede 100% Operacional",
    "Após comissão de 15%",
    "1ª Resposta Média",
    "Índice Satisfação (CSAT)",
    "o.totalAOA * 0.1",
    "ord.totalAOA * 0.1",
    "row.rating || 5",
    "row.reviews_count || 1",
    "commissionRate: 15",
  ];

  for (const relPath of filesToCheck) {
    const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
    for (const pattern of forbiddenPatterns) {
      assert.equal(
        content.includes(pattern),
        false,
        `Padrão fictício "${pattern}" encontrado em ${relPath}`
      );
    }
  }

  console.log("✅ Todos os testes de remoção de dados fictícios e ligação real ao Supabase passaram!");
}

run().catch((err) => {
  console.error("❌ Falha nos testes:", err);
  process.exit(1);
});
