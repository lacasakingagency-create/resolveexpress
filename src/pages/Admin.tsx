import { useState, useEffect } from "react";
import { Icon, Btn, Field, inputCls, Empty, go } from "../ui/kit";
import {
  PROVIDERS,
  CATEGORIES,
  PRODUCT_CATEGORIES,
  DEFAULT_HERO_BANNERS,
  LEGAL_DOCS,
  type Service,
  type Product,
  type Category,
  type HeroBanner,
} from "../lib/data";
import {
  useStore,
  svcConfig,
  kz,
  waLink,
  formatCurrency,
  getStoreCategories,
  getStoreServices,
  saveAdminStateAsync,
  type PublicDocumentRecord,
  type SectionHeroKey,
  type SectionHeroConfig,
} from "../lib/store";
import { StatusPill } from "./Other";
import {
  deleteSupabaseProductStrict,
  getAuthAccessToken,
  getSupabaseConfigDiagnostics,
  isSupabaseConfigured,
  saveSupabaseProductStrict,
  updateSupabaseBookingStatus,
  updateSupabaseOrderStatus,
  updateSupabaseProductPatch,
} from "../lib/supabase";
import {
  buildAssetReference,
  deletePlatformAsset,
  getPrivateAssetSignedUrl,
  type AdminDocCategory,
  type AssetReference,
  type PlatformAsset,
} from "../lib/supabase/storage";
import {
  inspectLocalLegacyAdminState,
  migrateLocalAdminDataToSupabase,
  type LocalMigrationResult,
} from "../lib/supabase/migration";
import { refreshPlatformAssetsSnapshot } from "../lib/supabase/realtime";
import { ImageUploader } from "../ui/ImageUploader";
import {
  DocumentUploader,
  type UploadedDocumentMeta,
  formatBytes,
} from "../ui/DocumentUploader";
import { PracaAdminSection } from "./PracaAdminSection";
import { ImportAdminSection } from "./ImportAdminSection";
import { IntermediarioAdminSection } from "./IntermediarioAdminSection";
import { computeAdminDashboardMetrics } from "../lib/adminMetrics";
import { useAdminOperationalData } from "../lib/useAdminOperationalData";
import { callAdminReset } from "../lib/portalApi";

const STATUSES: Array<"Recebido" | "Confirmado" | "Em curso" | "Concluído" | "Cancelado"> = [
  "Recebido",
  "Confirmado",
  "Em curso",
  "Concluído",
  "Cancelado",
];

export function Admin({ initialTab }: { initialTab?: string }) {
  const [store, setStore] = useStore();
  const isAuthorizedAdminCheck = Boolean(
    store.currentUser &&
      (store.currentUser.role === "ADMIN" || store.currentUser.role === "SUPER_ADMIN") &&
      store.currentUser.active
  );
  const {
    loading: adminDataLoading,
    error: adminDataError,
    partialErrors: adminPartialErrors,
    snapshot: adminSnapshot,
    refresh: refreshAdminData,
  } = useAdminOperationalData({ enabled: isAuthorizedAdminCheck });

  const [tab, setTab] = useState<
    | "dashboard"
    | "banners"
    | "config"
    | "catalog"
    | "orders"
    | "productOrders"
    | "products"
    | "partners"
    | "apps"
    | "employees"
    | "contracts"
    | "coupons"
    | "support"
    | "praca"
    | "importacao"
    | "intermediario"
  >(
    initialTab === "praca" || initialTab === "marketplace" || initialTab === "vendedores" || initialTab === "afiliados"
      ? "praca"
      : initialTab === "importacao" || initialTab === "cartoes"
      ? "importacao"
      : initialTab === "intermediario" || initialTab === "intermediacao"
      ? "intermediario"
      : initialTab === "banners" || initialTab === "hero"
      ? "banners"
      : initialTab === "utilizadores" || initialTab === "users"
      ? "partners"
      : initialTab === "operacional"
      ? "orders"
      : initialTab === "financeiro"
      ? "dashboard"
      : initialTab === "configuracoes" || initialTab === "config"
      ? "config"
      : (initialTab as any) || "dashboard"
  );

  // Administrative asynchronous save status (PARTE 1)
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{ message: string; ok: boolean } | null>(null);

  const executeAdminSave = async (
    updater: (st: any) => any,
    actionName: string,
    details?: string
  ): Promise<boolean> => {
    setIsSaving(true);
    setSaveStatus(null);
    try {
      const result = await saveAdminStateAsync(updater, actionName, details);
      setIsSaving(false);
      if (result.ok) {
        setSaveStatus({
          message: `${actionName} gravado e sincronizado com sucesso com todos os utilizadores!`,
          ok: true,
        });
        setTimeout(() => setSaveStatus(null), 4000);
        return true;
      } else {
        setSaveStatus({
          message: `Falha ao gravar alterações: ${result.error || "Erro desconhecido"}`,
          ok: false,
        });
        return false;
      }
    } catch (e: any) {
      setIsSaving(false);
      setSaveStatus({
        message: `Erro inesperado na gravação: ${e.message}`,
        ok: false,
      });
      return false;
    }
  };

  const executePersistentSave = executeAdminSave;

  const safeReplaceImage = async (oldUrl: string, newUrl: string) => {
    if (!oldUrl) return;
    try {
      const token = await getAuthAccessToken();
      await fetch("/api/storage/safe-replace-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ oldUrl, newUrl }),
      });
    } catch (err) {
      console.warn("Safe replace warning:", err);
    }
  };

  // RBAC Access Control
  const isAuthorizedAdmin =
    store.currentUser &&
    (store.currentUser.role === "ADMIN" || store.currentUser.role === "SUPER_ADMIN") &&
    store.currentUser.active;

  if (!isAuthorizedAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-neutral-900 text-white shadow-xl">
          <Icon name="ShieldAlert" className="size-8 text-action" />
        </div>
        <span className="inline-block rounded-full bg-red-100 text-red-700 px-3 py-1 text-xs font-bold uppercase tracking-wider mb-2">
          Acesso Restrito
        </span>
        <h1 className="font-display text-2xl sm:text-3xl font-black text-primary">
          Painel Administrativo Executivo
        </h1>
        <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
          Esta área é estritamente reservada aos gestores e administradores autorizados da RESOLVE EXPRESS em Huambo.
        </p>
        <div className="mt-8 flex flex-col gap-3">
          <Btn kind="action" onClick={() => (window.location.hash = "/entrar/admin")}>
            <Icon name="KeyRound" className="size-4" /> Desbloquear com PIN Administrativo
          </Btn>
          <Btn kind="ghost" onClick={() => (window.location.hash = "/ambientes")}>
            Ver Todos os Ambientes
          </Btn>
        </div>
      </div>
    );
  }

  const [phone, setPhone] = useState(store.whatsapp || "");
  const [msg, setMsg] = useState(store.whatsappDefault || "");
  const [supportPhoneInput, setSupportPhoneInput] = useState(
    store.supportPhone || ""
  );
  const [supportEmailInput, setSupportEmailInput] = useState(
    store.supportEmail || ""
  );
  const [supportDaysInput, setSupportDaysInput] = useState(
    store.supportDays || ""
  );
  const [supportHoursInput, setSupportHoursInput] = useState(
    store.supportHours || ""
  );
  const [configDirty, setConfigDirty] = useState(false);
  const [commissionInput, setCommissionInput] = useState(store.partnerWallet.commissionRate);
  const [saved, setSaved] = useState(false);
  const [logoInput, setLogoInput] = useState(store.customLogo || "");
  const [logoAssetRef, setLogoAssetRef] = useState<AssetReference | null>(null);
  const [logoDirty, setLogoDirty] = useState(false);
  const [logoSaved, setLogoSaved] = useState(false);
  const [logoDeleting, setLogoDeleting] = useState(false);

  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState("catalogo");
  const [docDescription, setDocDescription] = useState("");
  const [docUploadMeta, setDocUploadMeta] = useState<UploadedDocumentMeta | null>(null);
  const [docSaved, setDocSaved] = useState(false);

  // Private Admin Documents & Central platform_assets Registry state
  const [privDocTitle, setPrivDocTitle] = useState("");
  const [privDocCategory, setPrivDocCategory] = useState<AdminDocCategory>("contracts");
  const [privDocDescription, setPrivDocDescription] = useState("");
  const [privDocMeta, setPrivDocMeta] = useState<UploadedDocumentMeta | null>(null);
  const [assetFilterBucket, setAssetFilterBucket] = useState<
    "all" | "public-assets" | "admin-documents" | "partner-documents"
  >("all");
  const [assetActionBusyId, setAssetActionBusyId] = useState<string | null>(null);
  const [assetActionFeedback, setAssetActionFeedback] = useState<{
    message: string;
    ok: boolean;
  } | null>(null);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [migrationResult, setMigrationResult] = useState<LocalMigrationResult | null>(null);
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<string | null>(null);
  const [activeSignedPreview, setActiveSignedPreview] = useState<{
    id: string;
    title: string;
    url: string;
    mimeType: string;
    isPrivate: boolean;
  } | null>(null);
  const [resetModalMode, setResetModalMode] = useState<
    null | "ZERAR_DEMONSTRACAO" | "ZERAR_TUDO_SUPABASE"
  >(null);
  const [resetConfirmInput, setResetConfirmInput] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!logoDirty) {
      setLogoInput(store.customLogo || "");
    }
  }, [store.customLogo, logoDirty]);

  useEffect(() => {
    if (!configDirty) {
      setPhone(store.whatsapp || "");
      setMsg(store.whatsappDefault || "");
      setSupportPhoneInput(store.supportPhone || "");
      setSupportEmailInput(store.supportEmail || "");
      setSupportDaysInput(store.supportDays || "");
      setSupportHoursInput(store.supportHours || "");
      setCommissionInput(store.partnerWallet.commissionRate);
    }
  }, [
    store.whatsapp,
    store.whatsappDefault,
    store.supportPhone,
    store.supportEmail,
    store.supportDays,
    store.supportHours,
    store.partnerWallet.commissionRate,
    configDirty,
  ]);

  const [catId, setCatId] = useState(CATEGORIES[0].id);

  // Marketplace filter, add & edit state
  const [productCatFilter, setProductCatFilter] = useState("Todos");
  const [productSearch, setProductSearch] = useState("");
  const [productStatusFilter, setProductStatusFilter] = useState<"ALL" | "ATIVO" | "OCULTO">("ALL");
  const [productOriginFilter, setProductOriginFilter] = useState<"ALL" | "LOJA" | "PRACA">("ALL");
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newProdName, setNewProdName] = useState("");
  const [newProdCategory, setNewProdCategory] = useState("Mercearia e Despensa");
  const [newProdPrice, setNewProdPrice] = useState(2500);
  const [newProdPromo, setNewProdPromo] = useState<number | undefined>(undefined);
  const [newProdStock, setNewProdStock] = useState(25);
  const [newProdUnit, setNewProdUnit] = useState("unid.");
  const [newProdSeller, setNewProdSeller] = useState("Resolve Express Oficial");
  const [newProdDesc, setNewProdDesc] = useState("");
  const [newProdImg, setNewProdImg] = useState("");
  const [newProdAssetRef, setNewProdAssetRef] = useState<AssetReference | null>(null);
  const [editProdAssetRef, setEditProdAssetRef] = useState<AssetReference | null>(null);
  const [newProdImgFit, setNewProdImgFit] = useState<"cover" | "contain">("cover");
  const [newProdBadge, setNewProdBadge] = useState("");
  const [newProdFeatured, setNewProdFeatured] = useState(false);
  const [newProdIsPraca, setNewProdIsPraca] = useState(false);
  const [newProdPracaCategoryId, setNewProdPracaCategoryId] = useState("");
  const [newProdCondition, setNewProdCondition] = useState<"NOVO" | "USADO">("NOVO");
  const [newProdSku, setNewProdSku] = useState("");
  const [newProdDeliveryLocation, setNewProdDeliveryLocation] = useState("Huambo (Todos os bairros)");
  const [newProdEstimatedDelivery, setNewProdEstimatedDelivery] = useState("30 a 60 minutos");
  const [newProdWarranty, setNewProdWarranty] = useState("");
  const [newProdAvailable, setNewProdAvailable] = useState(true);
  const [productFormError, setProductFormError] = useState<string | null>(null);
  const [heroFormError, setHeroFormError] = useState<string | null>(null);

  // Section Heroes (Areas B & C) editor modal state
  const [editingSectionHero, setEditingSectionHero] = useState<{
    key: SectionHeroKey;
    label: string;
    subtitle: string;
    image: string;
    imageFit: "cover" | "contain";
    active: boolean;
  } | null>(null);
  const [sectionHeroAssetRef, setSectionHeroAssetRef] = useState<AssetReference | null>(null);

  // Hero Banners Management state (Super Admin)
  const currentHeroBanners: HeroBanner[] =
    store.heroBanners && store.heroBanners.length > 0 ? store.heroBanners : DEFAULT_HERO_BANNERS;
  const [editingHeroBanner, setEditingHeroBanner] = useState<HeroBanner | null>(null);
  const [showAddHeroBanner, setShowAddHeroBanner] = useState(false);
  const [heroFormEyebrow, setHeroFormEyebrow] = useState("");
  const [heroFormBadge, setHeroFormBadge] = useState("");
  const [heroFormTitleStart, setHeroFormTitleStart] = useState("");
  const [heroFormTitleHighlight, setHeroFormTitleHighlight] = useState("");
  const [heroFormDesc, setHeroFormDesc] = useState("");
  const [heroFormPrimaryBtn, setHeroFormPrimaryBtn] = useState("");
  const [heroFormPrimaryTo, setHeroFormPrimaryTo] = useState("");
  const [heroFormSecondaryBtn, setHeroFormSecondaryBtn] = useState("");
  const [heroFormSecondaryTo, setHeroFormSecondaryTo] = useState("");
  const [heroFormImage, setHeroFormImage] = useState("");
  const [heroFormAssetRef, setHeroFormAssetRef] = useState<AssetReference | null>(null);
  const [heroFormImageFit, setHeroFormImageFit] = useState<"cover" | "contain">("cover");
  const [heroFormMobileImage, setHeroFormMobileImage] = useState("");
  const [heroFormMobileAssetRef, setHeroFormMobileAssetRef] = useState<AssetReference | null>(null);
  const [heroFormMobileImageFit, setHeroFormMobileImageFit] = useState<"cover" | "contain">("cover");
  const [heroCardPreviewMode, setHeroCardPreviewMode] = useState<Record<string, "desktop" | "mobile">>({});
  const [newSvcAssetRef, setNewSvcAssetRef] = useState<AssetReference | null>(null);
  const [editSvcAssetRef, setEditSvcAssetRef] = useState<AssetReference | null>(null);
  const [deptAssetRef, setDeptAssetRef] = useState<AssetReference | null>(null);
  const [heroFormActive, setHeroFormActive] = useState(true);
  const [heroFormFooterText, setHeroFormFooterText] = useState("");
  const [heroFormShowEyebrow, setHeroFormShowEyebrow] = useState(true);
  const [heroFormShowBadge, setHeroFormShowBadge] = useState(true);
  const [heroFormShowTitle, setHeroFormShowTitle] = useState(true);
  const [heroFormShowDesc, setHeroFormShowDesc] = useState(true);
  const [heroFormShowButtons, setHeroFormShowButtons] = useState(true);
  const [heroFormShowPrimaryBtn, setHeroFormShowPrimaryBtn] = useState(true);
  const [heroFormShowSecondaryBtn, setHeroFormShowSecondaryBtn] = useState(true);
  const [heroFormShowFooterText, setHeroFormShowFooterText] = useState(true);

  const openAddHeroBanner = () => {
    setEditingHeroBanner(null);
    setHeroFormError(null);
    setHeroFormEyebrow("Serviços ao Domicílio");
    setHeroFormBadge("Huambo · Equipa Verificada");
    setHeroFormTitleStart("Cuidamos de tudo para ");
    setHeroFormTitleHighlight("a sua casa e família!");
    setHeroFormDesc("Serviços profissionais e produtos essenciais com rapidez e segurança no Huambo.");
    setHeroFormPrimaryBtn("Explorar Serviços");
    setHeroFormPrimaryTo("/servicos");
    setHeroFormSecondaryBtn("Comprar Produtos");
    setHeroFormSecondaryTo("/produtos");
    setHeroFormFooterText("Atendimento rápido ao domicílio em toda a província do Huambo");
    setHeroFormImage("");
    setHeroFormAssetRef(null);
    setHeroFormImageFit("cover");
    setHeroFormMobileImage("");
    setHeroFormMobileAssetRef(null);
    setHeroFormMobileImageFit("cover");
    setHeroFormActive(true);
    setHeroFormShowEyebrow(true);
    setHeroFormShowBadge(true);
    setHeroFormShowTitle(true);
    setHeroFormShowDesc(true);
    setHeroFormShowButtons(true);
    setHeroFormShowPrimaryBtn(true);
    setHeroFormShowSecondaryBtn(true);
    setHeroFormShowFooterText(true);
    setShowAddHeroBanner(true);
  };

  const openEditHeroBanner = (b: HeroBanner) => {
    setEditingHeroBanner(b);
    setHeroFormError(null);
    setHeroFormEyebrow(b.eyebrow || "");
    setHeroFormBadge(b.badge || "");
    setHeroFormTitleStart(b.titleStart || "");
    setHeroFormTitleHighlight(b.titleHighlight || "");
    setHeroFormDesc(b.description || "");
    setHeroFormPrimaryBtn(b.primaryBtn || "");
    setHeroFormPrimaryTo(b.primaryTo || "");
    setHeroFormSecondaryBtn(b.secondaryBtn || "");
    setHeroFormSecondaryTo(b.secondaryTo || "");
    setHeroFormFooterText(b.footerText || "");
    setHeroFormImage(b.image || "");
    setHeroFormAssetRef(null);
    setHeroFormImageFit(b.imageFit || "cover");
    setHeroFormMobileImage(b.mobileImage || "");
    setHeroFormMobileAssetRef(null);
    setHeroFormMobileImageFit(b.mobileImageFit || "cover");
    setHeroFormActive(b.active !== false);
    setHeroFormShowEyebrow(b.showEyebrow !== false);
    setHeroFormShowBadge(b.showBadge !== false);
    setHeroFormShowTitle(b.showTitle !== false);
    setHeroFormShowDesc(b.showDescription !== false);
    setHeroFormShowButtons(b.showButtons !== false);
    setHeroFormShowPrimaryBtn(b.showPrimaryBtn !== false);
    setHeroFormShowSecondaryBtn(b.showSecondaryBtn !== false);
    setHeroFormShowFooterText(b.showFooterText !== false);
    setShowAddHeroBanner(true);
  };

  const handleSaveHeroBanner = async () => {
    setHeroFormError(null);
    const desktopImg = heroFormImage.trim();
    const mobileImg = heroFormMobileImage.trim();
    if (!desktopImg && !mobileImg) {
      setHeroFormError("Por favor, carregue ou insira o link de uma imagem (computador ou celular) antes de gravar.");
      return;
    }

    const bannerPayload = {
      eyebrow: heroFormEyebrow.trim(),
      badge: heroFormBadge.trim(),
      titleStart: heroFormTitleStart.trim(),
      titleHighlight: heroFormTitleHighlight.trim(),
      description: heroFormDesc.trim(),
      primaryBtn: heroFormPrimaryBtn.trim() || "Ver mais",
      primaryTo: heroFormPrimaryTo.trim() || "/servicos",
      secondaryBtn: heroFormSecondaryBtn.trim() || "Contactar",
      secondaryTo: heroFormSecondaryTo.trim() || "/contactos",
      footerText: heroFormFooterText.trim(),
      image: desktopImg || mobileImg,
      imageFit: heroFormImageFit,
      mobileImage: mobileImg,
      mobileImageFit: heroFormMobileImageFit,
      active: heroFormActive,
      showEyebrow: heroFormShowEyebrow,
      showBadge: heroFormShowBadge,
      showTitle: heroFormShowTitle,
      showDescription: heroFormShowDesc,
      showButtons: heroFormShowButtons,
      showPrimaryBtn: heroFormShowPrimaryBtn,
      showSecondaryBtn: heroFormShowSecondaryBtn,
      showFooterText: heroFormShowFooterText,
    };

    let ok = false;
    if (editingHeroBanner) {
      const oldImage = editingHeroBanner.image;
      const oldMobileImage = editingHeroBanner.mobileImage;
      ok = await executeAdminSave(
        (st) => {
          const list = st.heroBanners && st.heroBanners.length > 0 ? st.heroBanners : DEFAULT_HERO_BANNERS;
          const nextRefs = { ...(st.assetRefs || {}) };
          if (heroFormAssetRef) {
            nextRefs[`heroBanner:${editingHeroBanner.id}`] = heroFormAssetRef;
          } else if (!desktopImg) {
            delete nextRefs[`heroBanner:${editingHeroBanner.id}`];
          }
          if (heroFormMobileAssetRef) {
            nextRefs[`heroBanner:${editingHeroBanner.id}:mobile`] = heroFormMobileAssetRef;
          } else if (!mobileImg) {
            delete nextRefs[`heroBanner:${editingHeroBanner.id}:mobile`];
          }
          return {
            heroBanners: list.map((b: HeroBanner) =>
              b.id === editingHeroBanner.id
                ? {
                    ...b,
                    ...bannerPayload,
                  }
                : b
            ),
            assetRefs: nextRefs,
          };
        },
        "Atualização de Banner da Hero",
        `Banner modificado: ${bannerPayload.titleStart} ${bannerPayload.titleHighlight}`
      );
      if (ok && oldImage && oldImage !== bannerPayload.image && oldImage !== bannerPayload.mobileImage) {
        await safeReplaceImage(oldImage, bannerPayload.image);
      }
      if (ok && oldMobileImage && oldMobileImage !== bannerPayload.mobileImage && oldMobileImage !== bannerPayload.image) {
        await safeReplaceImage(oldMobileImage, bannerPayload.mobileImage || "");
      }
    } else {
      const newId = `hero-${Date.now()}`;
      const newBanner: HeroBanner = {
        id: newId,
        ...bannerPayload,
      };
      ok = await executeAdminSave(
        (st) => {
          const list = st.heroBanners && st.heroBanners.length > 0 ? st.heroBanners : DEFAULT_HERO_BANNERS;
          const nextRefs = { ...(st.assetRefs || {}) };
          if (heroFormAssetRef) {
            nextRefs[`heroBanner:${newId}`] = heroFormAssetRef;
          }
          if (heroFormMobileAssetRef) {
            nextRefs[`heroBanner:${newId}:mobile`] = heroFormMobileAssetRef;
          }
          return { heroBanners: [...list, newBanner], assetRefs: nextRefs };
        },
        "Criação de Novo Banner da Hero",
        `Banner adicionado: ${bannerPayload.titleStart} ${bannerPayload.titleHighlight}`
      );
    }

    if (ok) {
      setHeroFormAssetRef(null);
      setHeroFormMobileAssetRef(null);
      setHeroFormError(null);
      setShowAddHeroBanner(false);
      setEditingHeroBanner(null);
    }
  };

  const handleDeleteHeroBanner = async (id: string) => {
    const list = store.heroBanners && store.heroBanners.length > 0 ? store.heroBanners : DEFAULT_HERO_BANNERS;
    const targetBanner = list.find((b: HeroBanner) => b.id === id);
    if (confirm("Tem certeza que deseja remover este banner do Hero?")) {
      const ok = await executeAdminSave(
        (st) => {
          const l = st.heroBanners && st.heroBanners.length > 0 ? st.heroBanners : DEFAULT_HERO_BANNERS;
          const filtered = l.filter((b: HeroBanner) => b.id !== id);
          const nextRefs = { ...(st.assetRefs || {}) };
          delete nextRefs[`heroBanner:${id}`];
          delete nextRefs[`heroBanner:${id}:mobile`];
          return {
            heroBanners: filtered.length > 0 ? filtered : DEFAULT_HERO_BANNERS,
            assetRefs: nextRefs,
          };
        },
        "Remoção de Banner da Hero",
        `Banner removido ID: ${id}`
      );
      if (ok && targetBanner?.image) {
        await safeReplaceImage(targetBanner.image, "");
      }
      if (ok && targetBanner?.mobileImage && targetBanner.mobileImage !== targetBanner.image) {
        await safeReplaceImage(targetBanner.mobileImage, "");
      }
    }
  };

  const handleToggleHeroBannerActive = async (id: string) => {
    await executeAdminSave(
      (st) => {
        const list = st.heroBanners && st.heroBanners.length > 0 ? st.heroBanners : DEFAULT_HERO_BANNERS;
        return {
          heroBanners: list.map((b: HeroBanner) =>
            b.id === id ? { ...b, active: b.active === false ? true : false } : b
          ),
        };
      },
      "Alteração de Visibilidade do Banner Hero",
      `Banner ID: ${id}`
    );
  };

  const handleToggleHeroTexts = async (id: string) => {
    await executeAdminSave(
      (st) => {
        const list = st.heroBanners && st.heroBanners.length > 0 ? st.heroBanners : DEFAULT_HERO_BANNERS;
        return {
          heroBanners: list.map((b: HeroBanner) => {
            if (b.id !== id) return b;
            const currentlyVisible = b.showTitle !== false || b.showDescription !== false;
            const nextVal = !currentlyVisible;
            return {
              ...b,
              showTitle: nextVal,
              showDescription: nextVal,
              showEyebrow: nextVal,
              showBadge: nextVal,
              showFooterText: nextVal,
            };
          }),
        };
      },
      "Alternar Textos do Banner Hero",
      `Banner ID: ${id}`
    );
  };

  const handleToggleHeroButtons = async (id: string) => {
    await executeAdminSave(
      (st) => {
        const list = st.heroBanners && st.heroBanners.length > 0 ? st.heroBanners : DEFAULT_HERO_BANNERS;
        return {
          heroBanners: list.map((b: HeroBanner) => {
            if (b.id !== id) return b;
            const currentlyVisible = b.showButtons !== false;
            return {
              ...b,
              showButtons: !currentlyVisible,
              showPrimaryBtn: !currentlyVisible,
              showSecondaryBtn: !currentlyVisible,
            };
          }),
        };
      },
      "Alternar Botões do Banner Hero",
      `Banner ID: ${id}`
    );
  };

  const handleMoveHeroBanner = async (index: number, direction: "up" | "down") => {
    const list = [...(store.heroBanners && store.heroBanners.length > 0 ? store.heroBanners : DEFAULT_HERO_BANNERS)];
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;
    await executeAdminSave(
      () => ({ heroBanners: list }),
      "Reordenação de Banners Hero",
      `Movido índice ${index} para ${targetIndex}`
    );
  };

  const handleResetHeroBanners = async () => {
    if (confirm("Deseja restaurar os banners padrão do sistema?")) {
      await executeAdminSave(
        () => ({ heroBanners: DEFAULT_HERO_BANNERS }),
        "Restauro de Banners Padrão da Hero"
      );
    }
  };

  // Area B & C Section Heroes Handlers
  const SECTION_HERO_META: Array<{
    key: SectionHeroKey;
    areaBadge: string;
    label: string;
    subtitle: string;
    route: string;
  }> = [
    {
      key: "servicos",
      areaBadge: "Área A · Serviços",
      label: "Hero — Serviços Especializados ao Domicílio",
      subtitle: "Cabeçalho visual da página principal do Catálogo de Serviços",
      route: "/servicos",
    },
    {
      key: "praca",
      areaBadge: "Área B · PRAÇA",
      label: "Hero — PRAÇA Marketplace",
      subtitle: "Fundo visual da secção principal da Praça ResolveExpress",
      route: "/praca",
    },
    {
      key: "importacao",
      areaBadge: "Área C · Importação",
      label: "Hero — Importação Internacional",
      subtitle: "Banner principal da página Importação por Encomenda & Cartões",
      route: "/importacao",
    },
    {
      key: "intermediario",
      areaBadge: "Área C · Intermediário",
      label: "Hero — Intermediário de Bens Materiais",
      subtitle: "Fundo visual do cabeçalho de Intermediação de Bens Materiais",
      route: "/intermediario",
    },
    {
      key: "loja",
      areaBadge: "Área C · Loja Oficial",
      label: "Hero — Loja de Produtos",
      subtitle: "Cabeçalho visual da Loja Oficial de Produtos Resolve Express",
      route: "/produtos",
    },
  ];

  const handleSaveSectionHero = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSectionHero) return;
    const prevCfg = store.sectionHeroes?.[editingSectionHero.key];
    const oldImg = prevCfg?.image;
    const cleanImg = editingSectionHero.image.trim();

    if (!cleanImg) {
      setHeroFormError("Carregue uma imagem ou utilize o botão 'Restaurar Padrão' para remover.");
      return;
    }

    setHeroFormError(null);
    const nextCfg: SectionHeroConfig = {
      image: cleanImg,
      imageFit: editingSectionHero.imageFit,
      active: editingSectionHero.active,
    };

    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        if (sectionHeroAssetRef) {
          nextRefs[`sectionHero:${editingSectionHero.key}`] = sectionHeroAssetRef;
        }
        return {
          sectionHeroes: {
            ...(st.sectionHeroes || {}),
            [editingSectionHero.key]: nextCfg,
          },
          assetRefs: nextRefs,
        };
      },
      `Hero ${editingSectionHero.label}`,
      `Imagem Hero atualizada (${editingSectionHero.key})`
    );

    if (ok && oldImg && oldImg !== cleanImg) {
      await safeReplaceImage(oldImg, cleanImg);
    }

    if (ok) {
      setSectionHeroAssetRef(null);
      setEditingSectionHero(null);
    }
  };

  const handleRemoveSectionHero = async (key: SectionHeroKey, label: string) => {
    const prevCfg = store.sectionHeroes?.[key];
    const oldImg = prevCfg?.image;
    if (!confirm(`Remover a imagem personalizada de "${label}" e restaurar o fundo padrão?`)) {
      return;
    }
    const ok = await executeAdminSave(
      (st) => {
        const nextHeroes = { ...(st.sectionHeroes || {}) };
        delete nextHeroes[key];
        const nextRefs = { ...(st.assetRefs || {}) };
        delete nextRefs[`sectionHero:${key}`];
        return {
          sectionHeroes: nextHeroes,
          assetRefs: nextRefs,
        };
      },
      `Restauro Hero ${label}`,
      `Imagem removida para ${key}`
    );
    if (ok && oldImg) {
      await safeReplaceImage(oldImg, "");
    }
    if (ok && editingSectionHero?.key === key) {
      setSectionHeroAssetRef(null);
      setEditingSectionHero(null);
    }
  };

  // Department Management state (Super Admin)
  const [editingDepartment, setEditingDepartment] = useState<{
    id: string;
    name: string;
    short: string;
    icon: string;
    image: string;
    imageFit: "cover" | "contain";
  } | null>(null);

  // Service Management state
  const [showAddService, setShowAddService] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [newSvcName, setNewSvcName] = useState("");
  const [newSvcCategory, setNewSvcCategory] = useState(CATEGORIES[0].id);
  const [newSvcPrice, setNewSvcPrice] = useState(15000);
  const [newSvcUnit, setNewSvcUnit] = useState("divisão");
  const [newSvcDesc, setNewSvcDesc] = useState("");
  const [newSvcImg, setNewSvcImg] = useState("");
  const [newSvcImgFit, setNewSvcImgFit] = useState<"cover" | "contain">("cover");
  const [newSvcProvider, setNewSvcProvider] = useState<
    "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER"
  >("COMPANY_OWNED");
  const [newSvcFeatured, setNewSvcFeatured] = useState(false);

  // Edit Service modal state
  const [editSvcName, setEditSvcName] = useState("");
  const [editSvcCategory, setEditSvcCategory] = useState("");
  const [editSvcPrice, setEditSvcPrice] = useState<number | null>(null);
  const [editSvcUnit, setEditSvcUnit] = useState("");
  const [editSvcDesc, setEditSvcDesc] = useState("");
  const [editSvcImg, setEditSvcImg] = useState("");
  const [editSvcImgFit, setEditSvcImgFit] = useState<"cover" | "contain">("cover");
  const [editSvcProvider, setEditSvcProvider] = useState<
    "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER"
  >("COMPANY_OWNED");
  const [editSvcFeatured, setEditSvcFeatured] = useState(false);

  // New Employee state
  const [newEmpName, setNewEmpName] = useState("");
  const [newEmpPhone, setNewEmpPhone] = useState("");
  const [newEmpRole, setNewEmpRole] = useState("");

  // New Coupon state
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState("");
  const [couponDesc, setCouponDesc] = useState("");

  // New Contract state
  const [contractCompany, setContractCompany] = useState("");
  const [contractNif, setContractNif] = useState("");
  const [contractValue, setContractValue] = useState("");

  // Ticket reply state
  const [replyTicketId, setReplyTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const validPhone = /^\d{9,15}$/.test(phone.replace(/\D/g, "")) || phone === "";
  const validSupportPhone = /^\d{9,15}$/.test(supportPhoneInput.replace(/\D/g, ""));
  const validSupportEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmailInput.trim());
  const validSupportDays = supportDaysInput.trim().length >= 3;
  const validSupportHours = supportHoursInput.trim().length >= 3;

  const setO = async (id: string, patch: any) =>
    await executeAdminSave(
      (st) => ({
        overrides: { ...st.overrides, [id]: { ...st.overrides[id], ...patch } },
      }),
      "Configuração de Serviço",
      `Tarifa ou disponibilidade alterada para ${id}`
    );

  const setStatus = async (
    id: string,
    status: "Recebido" | "Confirmado" | "Em curso" | "Concluído" | "Cancelado"
  ) => {
    if (isSupabaseConfigured()) {
      const sbRes = await updateSupabaseBookingStatus(id, { status });
      if (!sbRes.ok) {
        setSaveStatus({
          message: `Falha ao atualizar pedido ${id} no Supabase: ${sbRes.error || "Erro desconhecido"}`,
          ok: false,
        });
        return false;
      }
      await refreshAdminData();
    }
    return await executeAdminSave(
      (st) => ({
        bookings: st.bookings.map((b: any) =>
          b.id === id
            ? {
                ...b,
                status,
                history: [...b.history, { at: new Date().toISOString(), status }],
              }
            : b
        ),
      }),
      "Atualização de Estado de Pedido",
      `Pedido ${id} -> ${status}`
    );
  };

  const handleAssignBooking = async (bookingId: string, assignee: string) => {
    const existing = (adminSnapshot?.bookings || store.bookings).find(
      (b: any) => b.id === bookingId
    );
    const nextStatus = existing?.status === "Recebido" ? "Confirmado" : existing?.status;
    if (isSupabaseConfigured()) {
      const sbRes = await updateSupabaseBookingStatus(bookingId, {
        assignedTo: assignee || null,
        status: nextStatus,
      });
      if (!sbRes.ok) {
        setSaveStatus({
          message: `Falha ao atribuir pedido ${bookingId} no Supabase: ${sbRes.error || "Erro desconhecido"}`,
          ok: false,
        });
        return;
      }
      await refreshAdminData();
    }
    await executeAdminSave(
      (st) => ({
        bookings: st.bookings.map((b: any) =>
          b.id === bookingId
            ? {
                ...b,
                status: b.status === "Recebido" ? "Confirmado" : b.status,
                assignedTo: assignee,
                history: [
                  ...b.history,
                  { at: new Date().toISOString(), status: b.status, note: `Atribuído a ${assignee}` },
                ],
              }
            : b
        ),
      }),
      "Atribuição Operacional de Técnico",
      `Pedido ${bookingId} atribuído a ${assignee}`
    );
  };

  const handleAddEmployee = async () => {
    if (!newEmpName.trim() || !newEmpPhone.trim() || !newEmpRole.trim()) return;
    const empName = newEmpName.trim();
    const empPhone = newEmpPhone.trim();
    const empRole = newEmpRole.trim();
    await executePersistentSave(
      (st) => ({
        employees: [
          ...st.employees,
          {
            id: `emp-${Date.now()}`,
            name: empName,
            phone: empPhone,
            email: "",
            role: empRole,
            department:
              empRole.includes("Apoio") || empRole.includes("Suporte")
                ? "Apoio ao Cliente"
                : "Operações e Logística",
            city: "Huambo",
            professionalId: `REX-EMP-${Math.floor(100 + Math.random() * 900)}`,
            admissionDate: new Date().toISOString().slice(0, 10),
            active: true,
          },
        ],
      }),
      "Registo de Colaborador",
      `Colaborador ${empName} adicionado à equipa (${empRole})`
    );
    setNewEmpName("");
    setNewEmpPhone("");
    setNewEmpRole("");
  };

  const handleAddCoupon = async () => {
    const discountNum = Number(couponDiscount);
    if (!couponCode.trim() || !Number.isFinite(discountNum) || discountNum <= 0) return;
    const code = couponCode.trim().toUpperCase();
    const desc = couponDesc.trim() || `${discountNum}% de desconto`;
    const ok = await executeAdminSave(
      (st) => ({
        coupons: [
          {
            code,
            discountPercent: discountNum,
            description: desc,
            active: true,
          },
          ...st.coupons,
        ],
      }),
      "Criação de Cupão Promocional",
      `Cupão ${code} (${discountNum}%) ativado`
    );
    if (ok) {
      setCouponCode("");
      setCouponDiscount("");
      setCouponDesc("");
    }
  };

  const handleAddContract = async () => {
    const monthlyVal = Number(contractValue);
    if (!contractCompany.trim() || !contractNif.trim() || !Number.isFinite(monthlyVal) || monthlyVal <= 0) return;
    const companyName = contractCompany.trim();
    const nif = contractNif.trim();
    const ok = await executeAdminSave(
      (st) => ({
        contracts: [
          {
            id: `CTR-B2B-${Math.floor(10 + Math.random() * 90)}`,
            companyName,
            nif,
            contactName: store.currentUser?.name || "Administração",
            phone: "",
            services: [],
            monthlyValueAOA: monthlyVal,
            status: "Ativo",
            startDate: new Date().toISOString().slice(0, 10),
          },
          ...st.contracts,
        ],
      }),
      "Criação de Contrato B2B",
      `Contrato criado para ${companyName} (NIF: ${nif})`
    );
    if (ok) {
      setContractCompany("");
      setContractNif("");
      setContractValue("");
    }
  };

  const handleSendTicketReply = async () => {
    if (!replyTicketId || !replyText.trim()) return;
    const targetId = replyTicketId;
    const text = replyText.trim();
    const ok = await executeAdminSave(
      (st) => ({
        supportTickets: st.supportTickets.map((t: any) =>
          t.id === targetId
            ? { ...t, response: text, status: "Resolvido" }
            : t
        ),
      }),
      "Resposta a Chamado de Suporte",
      `Ticket ${targetId} respondido e marcado como Resolvido`
    );
    if (ok) {
      setReplyTicketId(null);
      setReplyText("");
    }
  };

  // Product handlers (synchronized with public.products + platform_settings)
  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setProductFormError(null);
    if (!newProdName.trim() || newProdPrice <= 0) {
      setProductFormError("Indique um nome válido e um preço superior a 0 AOA.");
      return;
    }
    const pracaCatObj = newProdIsPraca
      ? (store.pracaCategories || []).find((c) => c.id === newProdPracaCategoryId)
      : undefined;

    const newProd: Product = {
      id: newProdIsPraca ? `PRACA-PROD-${Date.now()}` : `PROD-${Date.now()}`,
      name: newProdName.trim(),
      category: pracaCatObj?.name || newProdCategory,
      priceAOA: Number(newProdPrice),
      promotionalPriceAOA:
        newProdPromo && Number(newProdPromo) > 0 ? Number(newProdPromo) : undefined,
      description:
        newProdDesc.trim() ||
        "Produto de alta qualidade entregue ao domicílio pela Resolve Express.",
      sellerName:
        newProdSeller.trim() ||
        (newProdIsPraca ? "Vendedor Oficial Praça" : "Resolve Express Oficial"),
      sellerId: "seller-admin",
      sellerType: newProdIsPraca ? "PRACA_SELLER" : "COMPANY",
      deliveryLocation: newProdDeliveryLocation.trim() || "Huambo (Todos os bairros)",
      estimatedDelivery: newProdEstimatedDelivery.trim() || "30 a 60 minutos",
      warranty: newProdWarranty.trim() || undefined,
      stock: Math.max(0, Math.floor(Number(newProdStock || 0))),
      unit: newProdUnit.trim() || "unidade",
      image: newProdImg.trim() || "",
      imageFit: newProdImgFit,
      rating: 0,
      reviewsCount: 0,
      badge: newProdBadge.trim() || undefined,
      available: newProdAvailable,
      status: newProdAvailable ? "ATIVO" : "OCULTO",
      isPraca: newProdIsPraca,
      pracaCategoryId: newProdIsPraca ? newProdPracaCategoryId || undefined : undefined,
      condition: newProdCondition,
      sku: newProdSku.trim() || undefined,
      platformCommissionRate: newProdIsPraca
        ? store.pracaSettings?.defaultPlatformCommission ?? 10
        : undefined,
      affiliateCommissionRate: newProdIsPraca
        ? store.pracaSettings?.defaultAffiliateCommission ?? 5
        : undefined,
    };

    let confirmedProd: Product = newProd;
    if (isSupabaseConfigured()) {
      const sbRes = await saveSupabaseProductStrict(newProd);
      if (!sbRes.ok) {
        const msg = `Falha ao gravar produto em public.products: ${sbRes.error || "Erro desconhecido"}`;
        setProductFormError(msg);
        setSaveStatus({ message: msg, ok: false });
        return;
      }
      if (sbRes.product) {
        confirmedProd = sbRes.product;
      }
    }

    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        if (newProdAssetRef) {
          nextRefs[`product:${confirmedProd.id}`] = newProdAssetRef;
        }
        const featList = st.featuredProducts || [];
        return {
          products: [confirmedProd, ...st.products],
          featuredProducts:
            newProdFeatured && !featList.includes(confirmedProd.id)
              ? [confirmedProd.id, ...featList]
              : featList,
          assetRefs: nextRefs,
        };
      },
      "Criação de Produto",
      `Produto adicionado: ${confirmedProd.name} (${confirmedProd.priceAOA} Kz)`
    );
    if (!ok) {
      setProductFormError("Produto gravado na tabela, mas falhou a sincronização do catálogo partilhado.");
      return;
    }
    if (ok) {
      setProductFormError(null);
      setShowAddProduct(false);
      setNewProdName("");
      setNewProdDesc("");
      setNewProdImg("");
      setNewProdAssetRef(null);
      setNewProdImgFit("cover");
      setNewProdBadge("");
      setNewProdSku("");
      setNewProdWarranty("");
      setNewProdIsPraca(false);
      setNewProdPracaCategoryId("");
      setNewProdAvailable(true);
      setNewProdFeatured(false);
    }
  };

  const handleToggleProduct = async (id: string) => {
    const target = store.products.find((p: Product) => p.id === id);
    if (!target) return;
    const nextAvailable = !target.available;
    const nextStatus: Product["status"] = nextAvailable ? "ATIVO" : "OCULTO";

    if (isSupabaseConfigured()) {
      const patchRes = await updateSupabaseProductPatch(id, {
        available: nextAvailable,
        status: nextStatus,
      });
      if (!patchRes.ok) {
        if (patchRes.notFound) {
          const upsertRes = await saveSupabaseProductStrict({
            ...target,
            available: nextAvailable,
            status: nextStatus,
          });
          if (!upsertRes.ok) {
            setSaveStatus({
              message: `Erro ao sincronizar disponibilidade em public.products: ${upsertRes.error}`,
              ok: false,
            });
            return;
          }
        } else {
          setSaveStatus({
            message: `Erro ao sincronizar disponibilidade em public.products: ${patchRes.error}`,
            ok: false,
          });
          return;
        }
      }
    }

    await executeAdminSave(
      (st) => ({
        products: st.products.map((p: Product) =>
          p.id === id ? { ...p, available: nextAvailable, status: nextStatus } : p
        ),
      }),
      "Alternar Disponibilidade do Produto",
      `Produto ${target.name} -> ${nextAvailable ? "Ativo" : "Desativado"}`
    );
  };

  const handleUpdateStock = async (id: string, delta: number) => {
    const target = store.products.find((p: Product) => p.id === id);
    if (!target) return;
    const nextStock = Math.max(0, Number(target.stock || 0) + delta);

    if (isSupabaseConfigured()) {
      const patchRes = await updateSupabaseProductPatch(id, { stock: nextStock });
      if (!patchRes.ok) {
        if (patchRes.notFound) {
          const upsertRes = await saveSupabaseProductStrict({
            ...target,
            stock: nextStock,
          });
          if (!upsertRes.ok) {
            setSaveStatus({
              message: `Erro ao atualizar stock em public.products: ${upsertRes.error}`,
              ok: false,
            });
            return;
          }
        } else {
          setSaveStatus({
            message: `Erro ao atualizar stock em public.products: ${patchRes.error}`,
            ok: false,
          });
          return;
        }
      }
    }

    await executeAdminSave(
      (st) => ({
        products: st.products.map((p: Product) =>
          p.id === id ? { ...p, stock: nextStock } : p
        ),
      }),
      "Atualização de Estoque de Produto",
      `Produto ${target.name}: stock ${nextStock}`
    );
  };

  const handleDeleteProduct = async (id: string, name?: string) => {
    const targetProd = store.products.find((p: Product) => p.id === id);
    const hasOrders = (adminSnapshot?.productOrders || store.productOrders || []).some((ord: any) =>
      ord.items?.some((it: any) => it.product?.id === id)
    );
    if (hasOrders) {
      setSaveStatus({
        message: `O produto "${name || id}" possui encomendas associadas. Desative-o em vez de eliminar para preservar o histórico de encomendas.`,
        ok: false,
      });
      return;
    }

    if (!confirm(`Tem a certeza que deseja eliminar definitivamente o produto "${name || id}"?`)) {
      return;
    }

    if (isSupabaseConfigured()) {
      const delRes = await deleteSupabaseProductStrict(id);
      if (!delRes.ok) {
        setSaveStatus({
          message: `Falha ao eliminar em public.products: ${delRes.error || "Erro desconhecido"}`,
          ok: false,
        });
        return;
      }
    }

    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        delete nextRefs[`product:${id}`];
        return {
          products: st.products.filter((p: Product) => p.id !== id),
          featuredProducts: (st.featuredProducts || []).filter((pid: string) => pid !== id),
          featuredHomeProducts: (st.featuredHomeProducts || []).filter((pid: string) => pid !== id),
          assetRefs: nextRefs,
        };
      },
      "Remoção de Produto",
      `Produto removido: ${name || id}`
    );
    if (ok && targetProd?.image) {
      await safeReplaceImage(targetProd.image, "");
    }
  };

  const handleToggleFeaturedProduct = async (productId: string) => {
    await executeAdminSave(
      (st) => {
        const feat = st.featuredProducts || [];
        return {
          featuredProducts: feat.includes(productId)
            ? feat.filter((id: string) => id !== productId)
            : [...feat, productId],
        };
      },
      "Alternar Produto em Destaque",
      `Produto ID: ${productId}`
    );
  };

  const handleOpenEditProduct = (prod: Product) => {
    setProductFormError(null);
    setEditProdAssetRef(null);
    setEditingProduct({ ...prod, imageFit: prod.imageFit || "cover" });
  };

  const handleSaveEditProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setProductFormError(null);
    if (!editingProduct || !editingProduct.name.trim()) {
      setProductFormError("O nome do produto é obrigatório.");
      return;
    }
    if (Number(editingProduct.priceAOA) <= 0) {
      setProductFormError("O preço deve ser superior a 0 AOA.");
      return;
    }
    if (Number(editingProduct.stock) < 0) {
      setProductFormError("O stock não pode ser negativo.");
      return;
    }
    const oldProduct = store.products.find((p: Product) => p.id === editingProduct.id);
    const oldImg = oldProduct?.image;
    const newImg = editingProduct.image;

    let confirmedProd: Product = editingProduct;
    if (isSupabaseConfigured()) {
      const sbRes = await saveSupabaseProductStrict(editingProduct);
      if (!sbRes.ok) {
        const msg = `Falha ao atualizar produto no Supabase: ${sbRes.error || "Erro desconhecido"}`;
        setProductFormError(msg);
        setSaveStatus({ message: msg, ok: false });
        return;
      }
      if (sbRes.product) {
        confirmedProd = sbRes.product;
      }
    }

    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        if (editProdAssetRef) {
          nextRefs[`product:${confirmedProd.id}`] = editProdAssetRef;
        }
        return {
          products: st.products.map((p: Product) => (p.id === confirmedProd.id ? confirmedProd : p)),
          assetRefs: nextRefs,
        };
      },
      "Edição de Produto",
      `Produto atualizado: ${confirmedProd.name}`
    );

    if (!ok) {
      setProductFormError("Produto gravado na tabela, mas falhou a sincronização do catálogo partilhado.");
      return;
    }

    if (ok && oldImg && newImg && oldImg !== newImg) {
      await safeReplaceImage(oldImg, newImg);
    }

    if (ok) {
      setProductFormError(null);
      setEditProdAssetRef(null);
      setEditingProduct(null);
    }
  };

  // Department / Category Handlers (Super Admin)
  const handleOpenEditDepartment = (category: Category) => {
    setDeptAssetRef(null);
    setEditingDepartment({
      id: category.id,
      name: category.name,
      short: category.short,
      icon: category.icon,
      image: category.image,
      imageFit: category.imageFit || "cover",
    });
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDepartment || !editingDepartment.name.trim()) return;
    const prevDeptImage = store.categoryOverrides?.[editingDepartment.id]?.image || "";
    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        if (deptAssetRef) {
          nextRefs[`category:${editingDepartment.id}`] = deptAssetRef;
        }
        return {
          categoryOverrides: {
            ...st.categoryOverrides,
            [editingDepartment.id]: {
              name: editingDepartment.name.trim(),
              short: editingDepartment.short.trim(),
              icon: editingDepartment.icon.trim(),
              image: editingDepartment.image.trim(),
              imageFit: editingDepartment.imageFit,
            },
          },
          assetRefs: nextRefs,
        };
      },
      "Edição de Departamento",
      `Departamento atualizado: ${editingDepartment.name}`
    );
    if (ok && prevDeptImage && prevDeptImage !== editingDepartment.image.trim()) {
      await safeReplaceImage(prevDeptImage, editingDepartment.image.trim());
    }
    if (ok) {
      setDeptAssetRef(null);
      setEditingDepartment(null);
    }
  };

  const handleResetDepartment = async (id: string) => {
    if (!confirm("Tem a certeza que deseja restaurar as informações e imagem originais deste departamento?")) return;
    const prevDeptImage = store.categoryOverrides?.[id]?.image || "";
    const ok = await executeAdminSave(
      (st) => {
        const next = { ...st.categoryOverrides };
        delete next[id];
        const nextRefs = { ...(st.assetRefs || {}) };
        delete nextRefs[`category:${id}`];
        return { categoryOverrides: next, assetRefs: nextRefs };
      },
      "Restauro de Departamento",
      `Departamento ID: ${id}`
    );
    if (ok && prevDeptImage) {
      await safeReplaceImage(prevDeptImage, "");
    }
    setDeptAssetRef(null);
    setEditingDepartment(null);
  };

  // Service CRUD handlers
  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSvcName.trim()) return;
    const sId = `${newSvcCategory}--${Date.now()}`;
    const newService: Service = {
      id: sId,
      categoryId: newSvcCategory,
      name: newSvcName.trim(),
      unit: newSvcUnit.trim() || "serviço",
      provider: newSvcProvider,
      includes: ["Avaliação técnica", "Execução profissional", "Garantia de serviço"],
      excludes: ["Materiais extraordinários não orçamentados"],
      description:
        newSvcDesc.trim() ||
        "Serviço profissional de alta qualidade com equipa verificada da Resolve Express.",
      image: newSvcImg.trim() || "",
      imageFit: newSvcImgFit,
    };

    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        if (newSvcAssetRef) {
          nextRefs[`service:${sId}`] = newSvcAssetRef;
        }
        return {
          customServices: [newService, ...(st.customServices || [])],
          overrides: {
            ...st.overrides,
            [sId]: {
              price: newSvcPrice > 0 ? Number(newSvcPrice) : null,
              available: true,
              provider: newSvcProvider,
            },
          },
          featured: newSvcFeatured ? [...st.featured, sId] : st.featured,
          assetRefs: nextRefs,
        };
      },
      "Criação de Novo Serviço",
      `Serviço criado: ${newService.name}`
    );

    if (ok) {
      setShowAddService(false);
      setNewSvcName("");
      setNewSvcDesc("");
      setNewSvcImg("");
      setNewSvcAssetRef(null);
      setNewSvcImgFit("cover");
      setNewSvcPrice(15000);
      setNewSvcFeatured(false);
    }
  };

  const handleOpenEditService = (s: Service) => {
    const cfg = svcConfig(store, s);
    setEditSvcAssetRef(null);
    setEditingService(s);
    setEditSvcName(s.name);
    setEditSvcCategory(s.categoryId);
    setEditSvcPrice(cfg.price);
    setEditSvcUnit(s.unit);
    setEditSvcDesc(s.description);
    setEditSvcImg(s.image);
    setEditSvcImgFit(s.imageFit || "cover");
    setEditSvcProvider(cfg.provider);
    setEditSvcFeatured(store.featured.includes(s.id));
  };

  const handleSaveEditService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService || !editSvcName.trim()) return;
    const sId = editingService.id;
    const prevImg = editingService.image;
    const nextImg = editSvcImg.trim();

    const ok = await executeAdminSave(
      (st) => {
        const isCustom = st.customServices?.some((s: Service) => s.id === sId);
        const updatedCustom = isCustom
          ? st.customServices.map((s: Service) =>
              s.id === sId
                ? {
                    ...s,
                    name: editSvcName.trim(),
                    categoryId: editSvcCategory,
                    unit: editSvcUnit.trim(),
                    description: editSvcDesc.trim(),
                    image: nextImg || s.image,
                    imageFit: editSvcImgFit,
                    provider: editSvcProvider,
                  }
                : s
            )
          : st.customServices || [];

        const newOverrides = {
          ...st.overrides,
          [sId]: {
            ...st.overrides[sId],
            price: editSvcPrice,
            provider: editSvcProvider,
          },
        };

        const newServiceOverrides = {
          ...st.serviceOverrides,
          [sId]: {
            name: editSvcName.trim(),
            description: editSvcDesc.trim(),
            image: nextImg,
            imageFit: editSvcImgFit,
            price: editSvcPrice,
            unit: editSvcUnit.trim(),
            provider: editSvcProvider,
          },
        };

        const newFeatured = editSvcFeatured
          ? st.featured.includes(sId)
            ? st.featured
            : [...st.featured, sId]
          : st.featured.filter((x: string) => x !== sId);

        const nextRefs = { ...(st.assetRefs || {}) };
        if (editSvcAssetRef) {
          nextRefs[`service:${sId}`] = editSvcAssetRef;
        }

        return {
          customServices: updatedCustom,
          overrides: newOverrides,
          serviceOverrides: newServiceOverrides,
          featured: newFeatured,
          assetRefs: nextRefs,
        };
      },
      "Edição de Serviço",
      `Serviço atualizado: ${editSvcName}`
    );

    if (ok && prevImg && nextImg && prevImg !== nextImg) {
      await safeReplaceImage(prevImg, nextImg);
    }

    if (ok) {
      setEditSvcAssetRef(null);
      setEditingService(null);
    }
  };

  const handleDeleteService = async (serviceId: string, serviceName: string) => {
    if (!confirm(`Tem a certeza que deseja remover o serviço "${serviceName}"?`)) return;
    const prevImg =
      store.serviceOverrides?.[serviceId]?.image ||
      (store.customServices || []).find((s) => s.id === serviceId)?.image ||
      "";
    const ok = await executeAdminSave(
      (st) => {
        const nextRefs = { ...(st.assetRefs || {}) };
        delete nextRefs[`service:${serviceId}`];
        return {
          customServices: (st.customServices || []).filter((s: Service) => s.id !== serviceId),
          deletedServices: [...(st.deletedServices || []), serviceId],
          featured: st.featured.filter((id: string) => id !== serviceId),
          assetRefs: nextRefs,
        };
      },
      "Remoção de Serviço",
      `Serviço removido: ${serviceName}`
    );
    if (ok && prevImg) {
      await safeReplaceImage(prevImg, "");
    }
  };

  const handleToggleFeaturedService = async (serviceId: string) => {
    await executeAdminSave(
      (st) => ({
        featured: st.featured.includes(serviceId)
          ? st.featured.filter((id: string) => id !== serviceId)
          : [...st.featured, serviceId],
      }),
      "Alternar Serviço em Destaque",
      `Serviço ID: ${serviceId}`
    );
  };

  // Product Order handlers
  const handleUpdateProductOrderStatus = async (
    orderId: string,
    orderStatus:
      | "Recebida"
      | "Confirmada"
      | "Em preparação"
      | "A caminho"
      | "Entregue"
      | "Cancelada"
  ) => {
    if (isSupabaseConfigured()) {
      const sbRes = await updateSupabaseOrderStatus(orderId, { orderStatus });
      if (!sbRes.ok) {
        setSaveStatus({
          message: `Falha ao atualizar encomenda ${orderId} no Supabase: ${sbRes.error || "Erro desconhecido"}`,
          ok: false,
        });
        return;
      }
      await refreshAdminData();
    }
    await executeAdminSave(
      (st) => ({
        productOrders: st.productOrders.map((o: any) =>
          o.id === orderId ? { ...o, orderStatus } : o
        ),
      }),
      "Atualização de Encomenda de Produto",
      `Encomenda ${orderId} -> ${orderStatus}`
    );
  };

  // Partner Company handlers
  const handleApprovePartner = async (id: string) => {
    await executeAdminSave(
      (st) => ({
        registeredPartners: st.registeredPartners.map((p: any) =>
          p.id === id ? { ...p, status: "Aprovado" as const } : p
        ),
      }),
      "Aprovação de Parceiro Comercial",
      `Parceiro ID: ${id} aprovado`
    );
  };

  const handleRejectPartner = async (id: string) => {
    await executeAdminSave(
      (st) => ({
        registeredPartners: st.registeredPartners.map((p: any) =>
          p.id === id ? { ...p, status: "Rejeitado" as const } : p
        ),
      }),
      "Rejeição de Parceiro Comercial",
      `Parceiro ID: ${id} rejeitado`
    );
  };

  // Real Supabase + Store Operational & Financial Metrics (zero fallbacks)
  const adminMetrics = computeAdminDashboardMetrics(adminSnapshot, store);
  const totalBookingsRevenue = adminMetrics.totalBookingsRevenueAOA;
  const totalCommissionsEarned = adminMetrics.totalPlatformCommissionsAOA;
  const totalContractsMonthly = adminMetrics.totalContractsMonthlyAOA;
  const totalProductSalesRevenue = adminMetrics.totalProductSalesRevenueAOA;

  const tabs: [string, string, string][] = [
    ["dashboard", "Visão Geral & Finanças", "LayoutDashboard"],
    ["praca", `🏪 Gestão da Praça (${store.sellers?.length || 0})`, "Store"],
    ["importacao", `✈️ Importação & Cartões (${(store.virtualCardRequests?.length || 0) + (store.importQuotes?.length || 0)})`, "Globe"],
    ["intermediario", `🤝 Intermediário (${store.intermediaryListings?.length || 0})`, "Briefcase"],
    ["banners", `Banners Hero (${currentHeroBanners.length})`, "Image"],
    ["orders", `Pedidos Serviços (${adminMetrics.totalBookings})`, "ClipboardList"],
    ["productOrders", `Encomendas Produtos (${adminMetrics.totalOrders})`, "Package"],
    ["products", `Produtos Marketplace (${adminMetrics.totalProductsCount})`, "ShoppingBag"],
    ["partners", `Empresas Parceiras (${Math.max(adminMetrics.verifiedPartnersCount + adminMetrics.pendingPartnersCount, store.registeredPartners?.length || 0)})`, "Building2"],
    ["catalog", "Catálogo Serviços", "LayoutGrid"],
    ["apps", `Candidaturas (${store.applications.length})`, "UserCheck"],
    ["employees", `Funcionários (${store.employees.length})`, "Users"],
    ["contracts", `Contratos B2B (${store.contracts.length})`, "FileText"],
    ["coupons", `Cupons (${store.coupons.length})`, "Tag"],
    ["support", `Suporte (${store.supportTickets.length})`, "Headset"],
    ["config", "Configurações", "Settings"],
  ];

  const storeCategories = getStoreCategories(store);
  const cat = storeCategories.find((c) => c.id === catId) || storeCategories[0];
  const disabled = cat ? !!store.disabledCats[cat.id] : false;
  const supabaseDiag = getSupabaseConfigDiagnostics();

  const handleExecuteAdminReset = async () => {
    if (!resetModalMode || resetConfirmInput.trim() !== resetModalMode) return;
    setResetBusy(true);
    setResetFeedback(null);
    const res = await callAdminReset(resetModalMode);
    if (res.ok) {
      setCommissionInput(0);
      setConfigDirty(false);
      await refreshAdminData();
      setResetFeedback({
        ok: true,
        message: res.message || "Dados zerados com sucesso no Supabase.",
      });
      setResetModalMode(null);
      setResetConfirmInput("");
    } else {
      setResetFeedback({
        ok: false,
        message: res.error || "Não foi possível concluir a limpeza no Supabase.",
      });
    }
    setResetBusy(false);
  };

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-8 xl:px-10">
      {/* Top Banner */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-3xl font-black text-primary">
              Painel Administrativo
            </h1>
            <span className="rounded-full bg-primary text-primary-foreground px-2.5 py-0.5 text-xs font-bold">
              {store.currentUser?.role || "ADMIN"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            Gestão operacional, financeira e de catálogo · Huambo, Angola
          </p>
        </div>

        {/* Global Persistence Status Indicator (Cloud-Verified) */}
        <div className="flex items-center gap-2">
          {isSaving ? (
            <div className="flex items-center gap-2 rounded-full bg-blue-500/10 border border-blue-500/30 px-3.5 py-1 text-xs font-bold text-blue-700 animate-pulse">
              <span className="size-2 rounded-full bg-blue-600 animate-ping" />
              <span>A sincronizar com o Supabase...</span>
            </div>
          ) : saveStatus ? (
            <div
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold border transition ${
                saveStatus.ok
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800"
                  : "bg-red-500/10 border-red-500/30 text-red-800"
              }`}
            >
              <Icon name={saveStatus.ok ? "Check" : "AlertTriangle"} className="size-3.5" />
              <span>{saveStatus.message}</span>
            </div>
          ) : !supabaseDiag.configured ? (
            <div
              className="flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 px-3 py-1 text-[11px] font-bold text-amber-800"
              title={
                supabaseDiag.error ||
                "Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ativar a sincronização na nuvem."
              }
            >
              <span className="size-2 rounded-full bg-amber-500" />
              <span>Supabase não configurado</span>
            </div>
          ) : store.realtimeStatus === "offline" ||
            store.realtimeStatus === "error" ||
            Boolean(store.cloudSyncError) ? (
            <div
              className="flex items-center gap-1.5 rounded-full bg-red-500/10 border border-red-500/30 px-3 py-1 text-[11px] font-bold text-red-700"
              title={store.cloudSyncError || `Estado Realtime: ${store.realtimeStatus}`}
            >
              <span className="size-2 rounded-full bg-red-600" />
              <span>Ligação indisponível</span>
            </div>
          ) : store.cloudSyncConfirmed && store.realtimeStatus === "subscribed" ? (
            <div className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-[11px] font-bold text-emerald-800">
              <span className="size-2 rounded-full bg-emerald-500" />
              <span>Sincronização Cloud Ativa</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-full bg-blue-500/10 border border-blue-500/30 px-3 py-1 text-[11px] font-semibold text-blue-700">
              <span className="size-2 rounded-full bg-blue-500 animate-pulse" />
              <span>A validar ligação Cloud...</span>
            </div>
          )}
        </div>
      </div>

      {!supabaseDiag.configured && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-amber-900">
            <Icon name="AlertTriangle" className="size-4 shrink-0 text-amber-700" />
            <span>Diagnóstico de Ligação Supabase (Bundle de Produção)</span>
          </div>
          <p className="text-amber-900">{supabaseDiag.error}</p>
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono text-amber-900/90">
            <span>
              VITE_SUPABASE_URL:{" "}
              {supabaseDiag.urlValid
                ? `OK (${supabaseDiag.resolvedUrl})`
                : supabaseDiag.urlPresent
                ? "Presente mas inválida"
                : "Ausente no build"}
            </span>
            <span>·</span>
            <span>
              VITE_SUPABASE_ANON_KEY:{" "}
              {supabaseDiag.keyValid
                ? `OK (${supabaseDiag.keyFormat})`
                : supabaseDiag.anonKeyPresent
                ? "Presente mas inválida"
                : "Ausente no build"}
            </span>
          </div>
          <p className="text-[11px] text-amber-800">
            Nota: Variáveis Vite (`VITE_*`) são compiladas no momento de `vite build`. Na Vercel, valide se estão ativas no ambiente Production e execute um Redeploy sem Build Cache.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="mb-6 flex gap-2 overflow-x-auto pb-2">
        {tabs.map(([id, label, ic]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as any)}
            className={
              "flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition " +
              (tab === id
                ? "bg-primary text-primary-foreground shadow-xs"
                : "bg-mist text-muted-foreground hover:text-foreground")
            }
          >
            <Icon name={ic} className="size-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === "dashboard" && (
        <div className="space-y-6">
          {/* Explicit Supabase Query Status / Error Handling */}
          {adminDataError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-xs font-semibold text-red-900">
              <div className="flex items-center gap-2">
                <Icon name="AlertTriangle" className="size-4 shrink-0 text-red-600" />
                <span>
                  Erro ao carregar dados reais do Supabase: {adminDataError}
                </span>
              </div>
              <Btn
                kind="ghost"
                onClick={() => refreshAdminData()}
                className="min-h-8 border border-red-300 bg-white px-3 text-xs text-red-800 hover:bg-red-100"
              >
                <Icon name="RotateCcw" className="size-3.5" />
                Recarregar Dados
              </Btn>
            </div>
          )}

          {adminPartialErrors.length > 0 && !adminDataError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <Icon name="AlertTriangle" className="size-4 shrink-0 text-amber-600" />
                <span>
                  Leitura parcial de tabelas Supabase ({adminPartialErrors.join(" · ")})
                </span>
              </div>
              <button
                type="button"
                onClick={() => refreshAdminData()}
                className="font-bold underline cursor-pointer"
              >
                Atualizar
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {adminDataLoading
                ? "A sincronizar indicadores reais com o Supabase..."
                : adminSnapshot
                ? `Dados reais sincronizados do Supabase (${new Date(adminSnapshot.loadedAt).toLocaleTimeString("pt-PT")})`
                : "Sem dados sincronizados"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setResetFeedback(null);
                  setResetConfirmInput("");
                  setResetModalMode("ZERAR_DEMONSTRACAO");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Icon name="Trash2" className="size-3.5" />
                Zerar Demonstração
              </button>
              <button
                type="button"
                onClick={() => refreshAdminData()}
                disabled={adminDataLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-paper px-2.5 py-1 text-xs font-semibold text-primary hover:bg-mist disabled:opacity-50 cursor-pointer"
              >
                <Icon name="RefreshCw" className={`size-3.5 ${adminDataLoading ? "animate-spin" : ""}`} />
                Atualizar Painel
              </button>
            </div>
          </div>

          {/* Key Financial & Operational Metrics (100% Real Supabase Data) */}
          <div className="grid grid-cols-2 gap-4 @3xl:grid-cols-4">
            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Receita de Serviços
              </span>
              <p className="mt-2 font-display text-2xl font-black text-primary">
                {adminDataLoading && !adminSnapshot
                  ? "..."
                  : adminDataError && !adminSnapshot
                  ? "—"
                  : formatCurrency(totalBookingsRevenue, store.currency)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.completedBookings} serviço(s) concluído(s)
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Faturação Produtos & Praça
              </span>
              <p className="mt-2 font-display text-2xl font-black text-primary">
                {adminDataLoading && !adminSnapshot
                  ? "..."
                  : adminDataError && !adminSnapshot
                  ? "—"
                  : formatCurrency(totalProductSalesRevenue, store.currency)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.totalOrders} encomenda(s) ({adminMetrics.deliveredOrders} entregues)
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Comissões da Plataforma
              </span>
              <p className="mt-2 font-display text-2xl font-black text-ok">
                {adminDataLoading && !adminSnapshot
                  ? "..."
                  : adminDataError && !adminSnapshot
                  ? "—"
                  : formatCurrency(totalCommissionsEarned, store.currency)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.configuredServiceCommissionRate !== null
                  ? `Serviços (${adminMetrics.configuredServiceCommissionRate}%) + Praça (${formatCurrency(adminMetrics.marketplaceCommissionAOA, store.currency)})`
                  : adminMetrics.marketplaceCommissionAOA > 0
                  ? `Comissões registadas na Praça (${adminMetrics.ordersNeedingCommissionReview} p/ revisão)`
                  : "Sem comissões registadas"}
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Faturação Mensal B2B
              </span>
              <p className="mt-2 font-display text-2xl font-black text-action">
                {formatCurrency(totalContractsMonthly, store.currency)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.activeContractsCount} contrato(s) ativo(s)
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Pedidos de Serviços
              </span>
              <p className="mt-2 font-display text-2xl font-black text-primary">
                {adminDataLoading && !adminSnapshot ? "..." : adminMetrics.totalBookings}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Conclusão: {adminMetrics.bookingCompletionRate} · {adminMetrics.activeBookings} ativos
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Utilizadores Registados
              </span>
              <p className="mt-2 font-display text-2xl font-black text-primary">
                {adminDataLoading && !adminSnapshot ? "..." : adminMetrics.totalProfilesCount}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.customerProfilesCount} clientes · Entrega: {adminMetrics.orderDeliveryRate}
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Produtos & Serviços SQL
              </span>
              <p className="mt-2 font-display text-2xl font-black text-primary">
                {adminDataLoading && !adminSnapshot ? "..." : adminMetrics.activeProductsCount}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.totalProductsCount} produtos · {adminMetrics.servicesCount} serviços · {adminMetrics.activeCommissionRulesCount} regras
              </p>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Saldo em Carteiras
              </span>
              <p className="mt-2 font-display text-2xl font-black text-primary">
                {adminDataLoading && !adminSnapshot
                  ? "..."
                  : adminDataError && !adminSnapshot
                  ? "—"
                  : formatCurrency(adminMetrics.totalWalletsBalanceAOA, store.currency)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {adminMetrics.walletsCount} carteira(s) · {adminMetrics.walletTransactionsCount} transações
              </p>
            </div>
          </div>

          {/* Quick Operations Overview */}
          <div className="grid gap-6 @3xl:grid-cols-2">
            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <h3 className="font-display font-bold text-lg mb-3">
                Distribuição Operacional dos Pedidos
              </h3>
              <div className="space-y-2 text-sm">
                {STATUSES.map((st) => {
                  const count = adminMetrics.bookings.filter((b) => b.status === st).length;
                  return (
                    <div key={st} className="flex items-center justify-between p-2 rounded hover:bg-mist">
                      <div className="flex items-center gap-2">
                        <StatusPill s={st} />
                        <span className="font-medium">{st}</span>
                      </div>
                      <span className="font-bold font-mono">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <h3 className="font-display font-bold text-lg mb-3">
                Equipas, Parceiros e Suporte (Dados Reais)
              </h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <span>Funcionários Próprios Registados:</span>
                  <span className="font-bold">{store.employees.length}</span>
                </div>
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <span>Empresas Parceiras (Supabase):</span>
                  <span className="font-bold text-ok">
                    {adminMetrics.verifiedPartnersCount} verificadas · {adminMetrics.pendingPartnersCount} pendentes
                  </span>
                </div>
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <span>Profissionais Independentes (Supabase):</span>
                  <span className="font-bold text-primary">
                    {adminMetrics.verifiedProfessionalsCount} verificados · {adminMetrics.pendingProfessionalsCount} pendentes
                  </span>
                </div>
                <div className="flex justify-between items-center border-b border-border pb-2">
                  <span>Candidaturas Pendentes (Formulário):</span>
                  <span className="font-bold text-action">
                    {store.applications.filter((a) => a.status === "Pendente").length}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Chamados de Suporte em Aberto:</span>
                  <span className="font-bold text-warn">
                    {adminMetrics.openSupportTicketsCount}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Delegação Operacional e Supervisão Estratégica */}
          <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 mb-4">
              <div>
                <h3 className="font-display font-bold text-lg text-primary flex items-center gap-2">
                  <Icon name="ShieldCheck" className="size-5 text-action" />
                  Delegação de Funções e Controlo de Supervisão
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  A administração mantém a supervisão global e o controlo de emergência, delegando as rotinas nos painéis dedicados.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Btn
                  kind="ghost"
                  onClick={() => go("/operacao")}
                  className="min-h-9 text-xs border border-amber-500/30 text-amber-900 bg-amber-500/10 hover:bg-amber-500/20"
                >
                  <Icon name="Cog" className="size-3.5 text-amber-600" />
                  Painel Operação & Produção
                </Btn>
                <Btn
                  kind="ghost"
                  onClick={() => go("/apoio")}
                  className="min-h-9 text-xs border border-sky-500/30 text-sky-900 bg-sky-500/10 hover:bg-sky-500/20"
                >
                  <Icon name="Headphones" className="size-3.5 text-sky-600" />
                  Central Apoio ao Cliente
                </Btn>
              </div>
            </div>

            {/* Encaminhamentos que exigem autorização da Administração */}
            {(() => {
              const escalatedTickets = (store.supportTickets || []).filter(
                (t: any) =>
                  (t.escalatedTo === "ADMIN" || t.forwardTarget === "ADMIN") &&
                  t.status !== "Resolvido" &&
                  t.status !== "Encerrado"
              );
              const criticalOccurrences = (store.operationalOccurrences || []).filter(
                (o: any) => (o.severity === "CRITICA" || o.status === "ENCAMINHADA_ADMIN") && o.status !== "RESOLVIDA"
              );

              if (!escalatedTickets.length && !criticalOccurrences.length) {
                return (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                      <Icon name="CheckCircle2" className="size-4 text-emerald-600" />
                      <span>Sem ocorrências críticas ou pedidos de reembolso pendentes de decisão executiva.</span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-700">Operações e Apoio em conformidade</span>
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-action">
                    Atenção Executiva: {escalatedTickets.length + criticalOccurrences.length} processos aguardam decisão da Direção
                  </p>

                  {/* Tickets escalados para Admin */}
                  {escalatedTickets.map((ticket: any) => (
                    <div
                      key={ticket.id}
                      className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-primary">{ticket.id}</span>
                          <span className="rounded bg-action/10 px-2 py-0.5 font-bold text-action">
                            Encaminhado pelo Apoio ao Cliente
                          </span>
                          <span className="font-semibold text-primary">{ticket.customerName}</span>
                        </div>
                        <p className="font-bold text-slate-900">{ticket.subject}</p>
                        <p className="text-muted-foreground">{ticket.message}</p>
                        {ticket.internalNotes && ticket.internalNotes.length > 0 && (
                          <p className="text-[11px] text-slate-700 italic bg-amber-100/70 p-1.5 rounded">
                            Nota de Encaminhamento: {ticket.internalNotes[ticket.internalNotes.length - 1].note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Btn
                          kind="action"
                          className="text-xs min-h-8 px-3"
                          onClick={() => {
                            executePersistentSave(
                              (st: any) => ({
                                supportTickets: (st.supportTickets || []).map((t: any) =>
                                  t.id === ticket.id
                                    ? {
                                        ...t,
                                        status: "Resolvido",
                                        response:
                                          "Decisão executiva da Direção: Pedido deferido e autorizado pela Administração com regularização imediata.",
                                        updatedAt: new Date().toISOString(),
                                      }
                                    : t
                                ),
                              }),
                              "Autorização Executiva de Ticket",
                              `Ticket ${ticket.id} resolvido e autorizado pela Administração`
                            );
                          }}
                        >
                          <Icon name="Check" className="size-3.5" />
                          Autorizar & Resolver
                        </Btn>
                      </div>
                    </div>
                  ))}

                  {/* Ocorrências Críticas da Operação */}
                  {criticalOccurrences.map((occ: any) => (
                    <div
                      key={occ.id}
                      className="rounded-xl border border-red-300 bg-red-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-red-900">{occ.id}</span>
                          <span className="rounded bg-red-600 text-white px-2 py-0.5 font-bold text-[10px]">
                            OCORRÊNCIA CRÍTICA
                          </span>
                          <span className="font-semibold text-slate-800">{occ.type}</span>
                        </div>
                        <p className="font-bold text-red-950">{occ.title}</p>
                        <p className="text-muted-foreground">{occ.description}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <Btn
                          kind="ink"
                          className="text-xs min-h-8 px-3"
                          onClick={() => {
                            executePersistentSave(
                              (st: any) => ({
                                operationalOccurrences: (st.operationalOccurrences || []).map((o: any) =>
                                  o.id === occ.id
                                    ? {
                                        ...o,
                                        status: "RESOLVIDA",
                                        resolvedAt: new Date().toISOString(),
                                        resolutionNote:
                                          "Incidente tratado e aprovado com diretrizes de emergência da Administração.",
                                      }
                                    : o
                                ),
                              }),
                              "Resolução de Incidente Operacional",
                              `Ocorrência ${occ.id} encerrada pela Administração`
                            );
                          }}
                        >
                          <Icon name="CheckCircle" className="size-3.5" />
                          Aprovar Resolução
                        </Btn>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {tab === "banners" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-border bg-paper p-5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-bold text-primary">
                  Banners do Hero (Carrossel da Página Inicial)
                </h2>
                <span className="rounded-full bg-action/10 text-action px-2.5 py-0.5 text-xs font-bold">
                  {currentHeroBanners.length} {currentHeroBanners.length === 1 ? "Slide" : "Slides"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl leading-relaxed">
                Personalize as imagens, textos, cores de destaque e botões do carrossel principal da plataforma. Você pode adicionar quantos slides desejar, fazer upload de imagens do seu computador ou link da web.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Btn kind="ghost" onClick={handleResetHeroBanners} className="text-xs">
                <Icon name="RotateCcw" className="size-3.5" />
                Restaurar Padrão
              </Btn>
              <Btn kind="action" onClick={openAddHeroBanner} className="text-xs">
                <Icon name="Plus" className="size-4" />
                Adicionar Novo Banner
              </Btn>
            </div>
          </div>

          {/* List of Hero Banners */}
          <div className="grid grid-cols-1 gap-6">
            {currentHeroBanners.map((banner, index) => {
              const isActive = banner.active !== false;
              const showEyebrow = banner.showEyebrow !== false && Boolean(banner.eyebrow);
              const showBadge = banner.showBadge !== false && Boolean(banner.badge);
              const showTitle = banner.showTitle !== false && Boolean(banner.titleStart || banner.titleHighlight);
              const showDesc = banner.showDescription !== false && Boolean(banner.description);
              const showPrimary = banner.showButtons !== false && banner.showPrimaryBtn !== false && Boolean(banner.primaryBtn);
              const showSecondary = banner.showButtons !== false && banner.showSecondaryBtn !== false && Boolean(banner.secondaryBtn);
              const showButtonsContainer = banner.showButtons !== false && (showPrimary || showSecondary);
              const showFooter = banner.showFooterText !== false && Boolean(banner.footerText);
              const hasAny = (showEyebrow || showBadge) || showTitle || showDesc || showButtonsContainer || showFooter;

              const hasMobileImage = Boolean(banner.mobileImage?.trim());
              const previewMode =
                hasMobileImage && heroCardPreviewMode[banner.id] === "mobile" ? "mobile" : "desktop";
              const previewImgSrc =
                previewMode === "mobile"
                  ? banner.mobileImage!.trim()
                  : banner.image?.trim() || "";
              const previewFit =
                previewMode === "mobile"
                  ? banner.mobileImageFit || banner.imageFit
                  : banner.imageFit;

              return (
                <div
                  key={banner.id}
                  className={`overflow-hidden rounded-2xl border transition-all ${
                    isActive
                      ? "border-border bg-paper shadow-sm hover:shadow-md"
                      : "border-border/60 bg-muted/20 opacity-75"
                  }`}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
                    {/* Live Slide Preview */}
                    <div className="relative lg:col-span-6 xl:col-span-7 bg-neutral-900 min-h-[220px] sm:min-h-[260px] flex items-center overflow-hidden">
                      {previewImgSrc ? (
                        <img
                          src={previewImgSrc}
                          alt={banner.titleStart}
                          className={`absolute inset-0 h-full w-full ${
                            previewFit === "contain"
                              ? "object-contain p-4"
                              : "object-cover object-center"
                          }`}
                        />
                      ) : (
                        <div className="absolute inset-0 grid place-items-center bg-neutral-800/70">
                          <Icon name="Image" className="size-10 text-white/25" />
                        </div>
                      )}
                      {hasAny && (
                        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/20 pointer-events-none" />
                      )}

                      {hasAny ? (
                        <div className="relative z-10 p-6 sm:p-8 text-white space-y-2">
                          {(showEyebrow || showBadge) && (
                            <div className="flex flex-wrap items-center gap-2">
                              {showEyebrow && (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white border border-white/30 backdrop-blur-xs">
                                  <span className="size-1.5 rounded-full bg-action" />
                                  {banner.eyebrow}
                                </span>
                              )}
                              {showBadge && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-action text-white px-2 py-0.5 text-[10px] font-bold">
                                  <Icon name="CheckCircle" className="size-2.5 text-white" />
                                  {banner.badge}
                                </span>
                              )}
                            </div>
                          )}

                          {showTitle && (
                            <h3 className="font-display text-lg sm:text-xl font-black leading-snug drop-shadow-md">
                              {banner.titleStart}{" "}
                              <span className="text-action">{banner.titleHighlight}</span>
                            </h3>
                          )}

                          {showDesc && (
                            <p className="text-xs text-white/80 line-clamp-2 max-w-md font-medium">
                              {banner.description}
                            </p>
                          )}

                          {showButtonsContainer && (
                            <div className="flex flex-wrap items-center gap-2 pt-2">
                              {showPrimary && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-action px-3 py-1 text-xs font-bold text-action-ink">
                                  {banner.primaryBtn}
                                </span>
                              )}
                              {showSecondary && (
                                <span className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-xs font-bold text-white border border-white/30">
                                  {banner.secondaryBtn}
                                </span>
                              )}
                            </div>
                          )}

                          {showFooter && (
                            <p className="pt-1 text-[10px] sm:text-[11px] text-white/80 font-medium flex items-center gap-1 drop-shadow-xs">
                              <Icon name="ShieldCheck" className="size-3 text-action shrink-0" />
                              <span>{banner.footerText}</span>
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="relative z-10 p-6 text-center w-full">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white border border-white/20 backdrop-blur-md">
                            <Icon name="EyeOff" className="size-3.5 text-amber-400" />
                            Modo Imagem Pura (Textos e Botões Ocultos)
                          </span>
                        </div>
                      )}

                      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                        {hasMobileImage && (
                          <div className="inline-flex items-center rounded-full bg-black/75 p-0.5 backdrop-blur-xs border border-white/15">
                            <button
                              type="button"
                              onClick={() =>
                                setHeroCardPreviewMode((prev) => ({ ...prev, [banner.id]: "desktop" }))
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${
                                previewMode === "desktop"
                                  ? "bg-action text-white"
                                  : "text-white/75 hover:text-white"
                              }`}
                            >
                              Computador
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setHeroCardPreviewMode((prev) => ({ ...prev, [banner.id]: "mobile" }))
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition cursor-pointer ${
                                previewMode === "mobile"
                                  ? "bg-action text-white"
                                  : "text-white/75 hover:text-white"
                              }`}
                            >
                              Celular
                            </button>
                          </div>
                        )}
                        <span className="rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-mono font-bold text-white/90 backdrop-blur-xs">
                          Slide #{index + 1}
                        </span>
                      </div>
                    </div>

                    {/* Controls & Details */}
                    <div className="lg:col-span-6 xl:col-span-5 p-5 sm:p-6 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`size-2.5 rounded-full ${
                                isActive ? "bg-ok" : "bg-neutral-400"
                              }`}
                            />
                            <span className="text-xs font-bold uppercase tracking-wider text-primary">
                              {isActive ? "Ativo no Carrossel" : "Inativo / Oculto"}
                            </span>
                          </div>
                          <span className="text-xs text-muted-foreground font-mono">
                            Modo: {banner.imageFit === "contain" ? "Conter (Contain)" : "Cobrir (Cover)"}
                          </span>
                        </div>

                        {/* Visibility Status Badges */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold border ${
                              showTitle
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-neutral-100 text-neutral-600 border-neutral-200"
                            }`}
                          >
                            Textos: {showTitle ? "Visíveis" : "Ocultos"}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold border ${
                              showButtonsContainer
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-neutral-100 text-neutral-600 border-neutral-200"
                            }`}
                          >
                            Botões & Links: {showButtonsContainer ? "Visíveis" : "Ocultos"}
                          </span>
                          {banner.footerText && (
                            <span
                              className={`px-2 py-0.5 rounded-md font-semibold border ${
                                showFooter
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-neutral-100 text-neutral-600 border-neutral-200"
                              }`}
                            >
                              Nota: {showFooter ? "Visível" : "Oculta"}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold border ${
                              hasMobileImage
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-neutral-100 text-neutral-600 border-neutral-200"
                            }`}
                          >
                            {hasMobileImage ? "Computador + Celular" : "Computador (imagem única)"}
                          </span>
                        </div>

                        <div className="text-xs space-y-1.5 text-muted-foreground">
                          {banner.footerText && (
                            <p>
                              <strong className="text-primary font-semibold">Texto entre/abaixo dos botões:</strong>{" "}
                              <span className="text-foreground italic">{banner.footerText}</span>
                            </p>
                          )}
                          <p>
                            <strong className="text-primary font-semibold">Link Botão 1:</strong>{" "}
                            <span className="font-mono bg-mist px-1.5 py-0.5 rounded">{banner.primaryTo}</span>
                          </p>
                          <p>
                            <strong className="text-primary font-semibold">Link Botão 2:</strong>{" "}
                            <span className="font-mono bg-mist px-1.5 py-0.5 rounded">{banner.secondaryTo}</span>
                          </p>
                        </div>

                        {/* Quick In-Card Visibility Toggles */}
                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => handleToggleHeroTexts(banner.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-mist text-foreground hover:bg-neutral-200 transition cursor-pointer"
                            title="Alternar visibilidade dos textos deste slide"
                          >
                            <Icon name={showTitle ? "EyeOff" : "Eye"} className="size-3.5" />
                            <span>{showTitle ? "Ocultar Textos" : "Mostrar Textos"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleHeroButtons(banner.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-mist text-foreground hover:bg-neutral-200 transition cursor-pointer"
                            title="Alternar visibilidade dos botões e links deste slide"
                          >
                            <Icon name={showButtonsContainer ? "EyeOff" : "Eye"} className="size-3.5" />
                            <span>{showButtonsContainer ? "Ocultar Botões" : "Mostrar Botões"}</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                        {/* Order Buttons */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveHeroBanner(index, "up")}
                            className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-mist disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            title="Mover para cima"
                          >
                            <Icon name="ArrowUp" className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === currentHeroBanners.length - 1}
                            onClick={() => handleMoveHeroBanner(index, "down")}
                            className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-mist disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            title="Mover para baixo"
                          >
                            <Icon name="ArrowDown" className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleHeroBannerActive(banner.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                              isActive
                                ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            }`}
                          >
                            {isActive ? "Desativar" : "Ativar"}
                          </button>
                        </div>

                        {/* Edit & Delete Buttons */}
                        <div className="flex items-center gap-2">
                          <Btn
                            kind="ghost"
                            className="text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                            onClick={() => handleDeleteHeroBanner(banner.id)}
                          >
                            <Icon name="Trash2" className="size-3.5" />
                            Remover
                          </Btn>
                          <Btn
                            kind="action"
                            className="text-xs"
                            onClick={() => openEditHeroBanner(banner)}
                          >
                            <Icon name="Pencil" className="size-3.5" />
                            Editar Slide
                          </Btn>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ÁREAS B & C — GESTÃO DE HERO IMAGES DAS SECÇÕES PRINCIPAIS */}
          <div className="pt-4 border-t border-border space-y-4">
            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#071B33] px-2.5 py-0.5 text-[10px] font-black text-white uppercase">
                      Áreas A, B & C
                    </span>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-primary">
                      Imagens Hero das Secções (Serviços ao Domicílio, Praça, Importação, Intermediário e Loja)
                    </h2>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Faça upload direto para o bucket <span className="font-mono font-semibold">public-assets</span> com registo em <span className="font-mono font-semibold">platform_assets</span>, substituição segura e atualização em tempo real em todos os dispositivos.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {SECTION_HERO_META.map((sec) => {
                const cfg = store.sectionHeroes?.[sec.key];
                const hasImg = Boolean(cfg?.image?.trim()) && cfg?.active !== false;
                return (
                  <div
                    key={sec.key}
                    className="overflow-hidden rounded-2xl border border-border bg-paper shadow-xs flex flex-col justify-between"
                  >
                    <div className="relative h-44 bg-gradient-to-br from-[#071B33] via-[#0E294B] to-[#12365A] overflow-hidden flex items-end p-4 text-white">
                      {cfg?.image?.trim() && (
                        <img
                          src={cfg.image}
                          alt={sec.label}
                          className={`absolute inset-0 size-full ${
                            cfg.imageFit === "contain"
                              ? "object-contain p-2"
                              : "object-cover object-center"
                          } ${cfg.active === false ? "opacity-35 grayscale" : "opacity-85"}`}
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#071B33]/90 via-[#071B33]/45 to-transparent pointer-events-none" />
                      <div className="relative z-10 w-full flex items-end justify-between gap-2">
                        <div>
                          <span className="inline-block rounded-full bg-[#E6540F] px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                            {sec.areaBadge}
                          </span>
                          <h3 className="mt-1 font-display text-base font-black text-white">
                            {sec.label}
                          </h3>
                          <p className="text-[11px] text-slate-200 line-clamp-1">{sec.subtitle}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            hasImg
                              ? "bg-emerald-500/90 text-white"
                              : cfg?.image
                              ? "bg-amber-500/90 text-white"
                              : "bg-white/20 text-white"
                          }`}
                        >
                          {hasImg ? "Imagem Ativa" : cfg?.image ? "Oculta" : "Fundo Padrão"}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-t border-border">
                      <span className="text-[11px] font-mono text-muted-foreground">
                        Rota: {sec.route}
                      </span>
                      <div className="flex items-center gap-2">
                        {cfg?.image && (
                          <Btn
                            kind="ghost"
                            className="text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                            onClick={() => handleRemoveSectionHero(sec.key, sec.label)}
                          >
                            <Icon name="RotateCcw" className="size-3.5" />
                            Restaurar Padrão
                          </Btn>
                        )}
                        <Btn
                          kind="action"
                          className="text-xs"
                          onClick={() => {
                            setHeroFormError(null);
                            setSectionHeroAssetRef(null);
                            setEditingSectionHero({
                              key: sec.key,
                              label: sec.label,
                              subtitle: sec.subtitle,
                              image: cfg?.image || "",
                              imageFit: cfg?.imageFit || "cover",
                              active: cfg?.active !== false,
                            });
                          }}
                        >
                          <Icon name="Image" className="size-3.5" />
                          {cfg?.image ? "Substituir Imagem" : "Carregar Imagem"}
                        </Btn>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Modal de Edição de Hero das Secções B & C */}
          {editingSectionHero && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-xl rounded-2xl border border-border bg-paper p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-primary">
                      {editingSectionHero.label}
                    </h3>
                    <p className="text-xs text-muted-foreground">{editingSectionHero.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setHeroFormError(null);
                      setSectionHeroAssetRef(null);
                      setEditingSectionHero(null);
                    }}
                    className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-mist cursor-pointer"
                  >
                    <Icon name="X" className="size-5" />
                  </button>
                </div>

                <form onSubmit={handleSaveSectionHero} className="space-y-4">
                  <ImageUploader
                    value={editingSectionHero.image}
                    onChange={(img) =>
                      setEditingSectionHero((prev) => (prev ? { ...prev, image: img } : null))
                    }
                    fitMode={editingSectionHero.imageFit}
                    onFitModeChange={(fit) =>
                      setEditingSectionHero((prev) => (prev ? { ...prev, imageFit: fit } : null))
                    }
                    assetCategory="banners"
                    assetTitle={editingSectionHero.label}
                    onAssetUploaded={(asset) =>
                      setSectionHeroAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                    }
                    label="Imagem de Fundo do Hero"
                    helperText="A imagem é gravada em public-assets, registada em platform_assets e aplicada com sobreposição escura para legibilidade."
                    aspectRatio="video"
                  />

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingSectionHero.active}
                      onChange={(e) =>
                        setEditingSectionHero({
                          ...editingSectionHero,
                          active: e.target.checked,
                        })
                      }
                      className="size-4 accent-action"
                    />
                    <span className="text-xs font-semibold text-primary">
                      Exibir esta imagem Hero publicamente na secção
                    </span>
                  </label>

                  {heroFormError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {heroFormError}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
                    {store.sectionHeroes?.[editingSectionHero.key]?.image ? (
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveSectionHero(editingSectionHero.key, editingSectionHero.label)
                        }
                        className="text-xs font-bold text-red-600 hover:underline cursor-pointer"
                      >
                        Remover e Restaurar Padrão
                      </button>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      <Btn
                        kind="ghost"
                        type="button"
                        onClick={() => {
                          setHeroFormError(null);
                          setSectionHeroAssetRef(null);
                          setEditingSectionHero(null);
                        }}
                      >
                        Cancelar
                      </Btn>
                      <Btn kind="action" type="submit" disabled={isSaving}>
                        {isSaving ? "A guardar..." : "Guardar Hero no Supabase"}
                      </Btn>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "orders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <h2 className="font-display text-xl font-bold text-primary">
                Gestão e Atribuição de Pedidos
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Supervisão de encomendas e intervenções técnicas em curso.
              </p>
            </div>
            <Btn
              kind="action"
              onClick={() => go("/operacao")}
              className="text-xs min-h-9 px-4"
            >
              <Icon name="Cog" className="size-3.5" />
              Abrir Painel Operacional Completo
            </Btn>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-amber-500 text-white font-bold shrink-0">
                <Icon name="Truck" className="size-5" />
              </span>
              <div>
                <h3 className="font-display font-bold text-sm text-primary">
                  Painel de Operação & Produção Ativo
                </h3>
                <p className="text-xs text-muted-foreground">
                  A equipa de Operação & Produção gerencia a atribuição direta de técnicos, estafetas, rotas no Huambo e controle de SLA no painel independente.
                </p>
              </div>
            </div>
            <Btn
              kind="ghost"
              onClick={() => go("/operacao")}
              className="text-xs min-h-9 px-4 border border-amber-500/30 text-amber-900 bg-paper hover:bg-amber-100"
            >
              Ir para Operação <Icon name="ArrowRight" className="size-3.5" />
            </Btn>
          </div>

          {adminDataError && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
              Erro ao consultar pedidos no Supabase: {adminDataError}
            </div>
          )}

          {adminMetrics.bookings.length ? (
            <div className="flex flex-col gap-3">
              {adminMetrics.bookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-[var(--radius)] border border-border bg-paper p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-primary">
                        {b.id}
                      </span>
                      <StatusPill s={b.status} />
                      <span className="text-xs text-muted-foreground">
                        [{PROVIDERS[b.provider]}]
                      </span>
                    </div>

                    {/* Assignee control */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground font-semibold">
                        Atribuído a:
                      </span>
                      <select
                        value={b.assignedTo || ""}
                        onChange={(e) => handleAssignBooking(b.id, e.target.value)}
                        className={inputCls + " min-h-8 py-0 px-2 text-xs w-48"}
                      >
                        <option value="">Não atribuído</option>
                        <optgroup label="Funcionários Próprios">
                          {store.employees.map((emp) => (
                            <option key={emp.id} value={`${emp.name} (Equipa Resolve)`}>
                              {emp.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Parceiros Aprovados">
                          {store.applications
                            .filter((a) => a.status === "Aprovado")
                            .map((p) => (
                              <option key={p.phone} value={`${p.name} (Parceiro)`}>
                                {p.name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 @3xl:grid-cols-2">
                    <div>
                      <p className="font-display font-bold text-lg">
                        {b.service} · {b.qty} {b.unit}
                      </p>
                      <p className="text-sm text-muted-foreground mt-1">
                        Cliente: <strong>{b.customer}</strong> (+244 {b.phone})
                      </p>
                      <p className="text-sm text-muted-foreground">
                        📍 {b.address} · 📅 {b.date} às {b.slot}
                      </p>
                      <p className="text-xs italic bg-mist p-2 rounded mt-2">
                        "{b.details}"
                      </p>
                    </div>

                    <div className="flex flex-col justify-between">
                      <div>
                        <p className="text-sm">
                          Pagamento: <strong>{b.payment}</strong> ({b.paymentStatus}) ·{" "}
                          <span className="font-bold text-primary">
                            {b.total ? formatCurrency(b.total, store.currency) : "Orçamento"}
                          </span>
                        </p>
                        {b.rating && (
                          <p className="text-xs text-amber-500 font-bold mt-1">
                            Avaliação do cliente: {"★".repeat(b.rating)} ({b.rating}/5)
                            {b.reviewComment && ` - "${b.reviewComment}"`}
                          </p>
                        )}
                      </div>

                      {/* Status changer buttons */}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground self-center mr-1">
                          Mudar estado:
                        </span>
                        {STATUSES.filter((s) => s !== b.status).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStatus(b.id, s)}
                            className="min-h-8 rounded-full border border-border px-2.5 text-xs font-semibold hover:border-primary transition"
                          >
                            → {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              icon="ClipboardList"
              title="Sem pedidos ainda"
              text="Os pedidos feitos no site aparecem aqui para triagem e atribuição."
            />
          )}
        </div>
      )}

      {tab === "catalog" && (
        <div className="grid gap-4 @5xl:grid-cols-[220px_1fr]">
          <div className="flex gap-2 overflow-x-auto @5xl:flex-col">
            {storeCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatId(c.id)}
                className={
                  "flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-[var(--radius)] px-3 text-left text-sm font-semibold transition " +
                  (catId === c.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-mist")
                }
              >
                <span
                  className={
                    store.disabledCats[c.id] ? "line-through opacity-60" : ""
                  }
                >
                  {c.name.replace("Resolve ", "")}
                </span>
                {store.categoryOverrides?.[c.id] && (
                  <span className="size-1.5 rounded-full bg-amber-400 shrink-0" title="Personalizado" />
                )}
              </button>
            ))}
          </div>

          {cat && (
            <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`size-14 rounded-xl overflow-hidden border border-border shadow-xs shrink-0 ${
                      cat.imageFit === "contain"
                        ? "bg-slate-100 dark:bg-slate-900 flex items-center justify-center p-1"
                        : "bg-mist"
                    }`}
                  >
                    {cat.image?.trim() ? (
                      <img
                        src={cat.image.trim()}
                        alt={cat.name}
                        className={`size-full ${
                          cat.imageFit === "contain" ? "object-contain" : "object-cover object-center"
                        }`}
                      />
                    ) : (
                      <div className="size-full grid place-items-center">
                        <Icon name={cat.icon} className="size-6 text-muted-foreground/40" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-display text-lg font-bold">{cat.name}</p>
                      {store.categoryOverrides?.[cat.id] && (
                        <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 text-[10px] font-bold">
                          Personalizado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{cat.short}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Btn
                    kind="ink"
                    className="min-h-10 text-xs flex items-center gap-1.5"
                    onClick={() => handleOpenEditDepartment(cat)}
                  >
                    <Icon name="Edit" className="size-4" /> Editar Departamento
                  </Btn>
                  <Btn
                    kind="action"
                    className="min-h-10 text-xs"
                    onClick={() => {
                      setNewSvcCategory(cat.id);
                      setShowAddService(true);
                    }}
                  >
                    <Icon name="Plus" className="size-4" /> Adicionar Serviço
                  </Btn>
                  <Btn
                    kind="ghost"
                    className="min-h-10 text-xs"
                    onClick={() =>
                      executeAdminSave(
                        (st) => ({
                          disabledCats: {
                            ...st.disabledCats,
                            [cat.id]: !disabled,
                          },
                        }),
                        "Visibilidade do Departamento",
                        `${cat.name} ${!disabled ? "desativado" : "ativado"}`
                      )
                    }
                  >
                    {disabled ? "Ativar departamento" : "Desativar departamento"}
                  </Btn>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground border-b border-border">
                      <th className="p-3">Serviço</th>
                      <th className="p-3">Preço inicial (Kz)</th>
                      <th className="p-3">Prestador</th>
                      <th className="p-3 text-center">⭐ Destaque</th>
                      <th className="p-3 text-center">Disponível</th>
                      <th className="p-3 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cat.services.map((s) => {
                      const cfg = svcConfig(store, s);
                      const feat = store.featured.includes(s.id);
                      return (
                        <tr key={s.id} className="border-t border-border hover:bg-mist/30 transition">
                          <td className="p-3">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`size-10 rounded-md overflow-hidden border border-border shrink-0 shadow-2xs ${
                                  s.imageFit === "contain"
                                    ? "bg-slate-100 dark:bg-slate-900 flex items-center justify-center p-0.5"
                                    : "bg-mist"
                                }`}
                              >
                                {s.image?.trim() ? (
                                  <img
                                    src={s.image.trim()}
                                    alt={s.name}
                                    className={`size-full ${
                                      s.imageFit === "contain"
                                        ? "object-contain"
                                        : "object-cover object-center"
                                    }`}
                                  />
                                ) : (
                                  <div className="size-full grid place-items-center">
                                    <Icon name={cat.icon} className="size-4 text-muted-foreground/40" />
                                  </div>
                                )}
                              </div>
                              <div>
                                <span className="font-semibold text-primary block">{s.name}</span>
                                <span className="text-[11px] text-muted-foreground line-clamp-1 max-w-[240px]">
                                  {s.description}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                placeholder="Orçamento"
                                value={cfg.price ?? ""}
                                onChange={(e) =>
                                  setO(s.id, {
                                    price:
                                      e.target.value === ""
                                        ? null
                                        : Math.max(0, Number(e.target.value)),
                                  })
                                }
                                className={inputCls + " min-h-9 w-28 text-xs font-bold"}
                              />
                              <span className="text-xs text-muted-foreground">/{s.unit}</span>
                            </div>
                          </td>
                          <td className="p-3">
                            <select
                              value={cfg.provider}
                              onChange={(e) =>
                                setO(s.id, { provider: e.target.value })
                              }
                              className={inputCls + " min-h-9 text-xs"}
                            >
                              {Object.entries(PROVIDERS).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleFeaturedService(s.id)}
                              className={`p-1.5 rounded-full transition ${
                                feat
                                  ? "text-amber-500 bg-amber-500/10"
                                  : "text-neutral-400 hover:text-amber-500"
                              }`}
                              title={feat ? "Remover dos destaques" : "Colocar em destaque"}
                            >
                              <Icon name="Star" className={`size-5 ${feat ? "fill-amber-500" : ""}`} />
                            </button>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cfg.available}
                              onClick={() =>
                                setO(s.id, { available: !cfg.available })
                              }
                              className={
                                "relative inline-block h-6 w-11 rounded-full transition align-middle " +
                                (cfg.available ? "bg-ok" : "bg-neutral-300")
                              }
                            >
                              <span
                                className={
                                  "absolute top-0.5 size-5 rounded-full bg-white shadow-xs transition-all " +
                                  (cfg.available ? "left-5.5" : "left-0.5")
                                }
                              />
                            </button>
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditService(s)}
                                className="rounded border border-border p-1.5 text-primary hover:bg-mist hover:border-primary transition"
                                title="Editar serviço (título, descrição, foto, preço)"
                              >
                                <Icon name="Pencil" className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteService(s.id, s.name)}
                                className="rounded border border-border p-1.5 text-red-600 hover:bg-red-50 hover:border-red-300 transition"
                                title="Eliminar serviço"
                              >
                                <Icon name="Trash2" className="size-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "apps" && (
        <div className="space-y-4">
          <h2 className="font-display text-xl font-bold text-primary">
            Candidaturas de Profissionais Parceiros
          </h2>

          {store.applications.length ? (
            <div className="flex flex-col gap-3">
              {store.applications.map((a, idx) => (
                <div
                  key={idx}
                  className="rounded-[var(--radius)] border border-border bg-paper p-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <p className="font-display font-bold text-lg">
                        {a.name}{" "}
                        <span
                          className={`ml-2 text-xs font-bold px-2 py-0.5 rounded-full ${
                            a.status === "Aprovado"
                              ? "bg-ok/10 text-ok"
                              : a.status === "Rejeitado"
                              ? "bg-destructive/10 text-destructive"
                              : "bg-warn/20 text-warn"
                          }`}
                        >
                          {a.status}
                        </span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        📞 +244 {a.phone} · ✉️ {a.email} · 📍 {a.city}
                      </p>
                    </div>

                    {a.status === "Pendente" && (
                      <div className="flex gap-2">
                        <Btn
                          kind="ink"
                          className="min-h-10"
                          onClick={() =>
                            executeAdminSave(
                              (s) => ({
                                applications: s.applications.map((item: any, i: number) =>
                                  i === idx ? { ...item, status: "Aprovado" } : item
                                ),
                              }),
                              "Aprovação de Candidatura de Parceiro",
                              `Profissional ${a.name} aprovado`
                            )
                          }
                        >
                          Aprovar Parceiro
                        </Btn>
                        <Btn
                          kind="ghost"
                          className="min-h-10 text-destructive"
                          onClick={() =>
                            executeAdminSave(
                              (s) => ({
                                applications: s.applications.map((item: any, i: number) =>
                                  i === idx ? { ...item, status: "Rejeitado" } : item
                                ),
                              }),
                              "Rejeição de Candidatura de Parceiro",
                              `Profissional ${a.name} rejeitado`
                            )
                          }
                        >
                          Rejeitar
                        </Btn>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 grid gap-3 text-sm @3xl:grid-cols-2">
                    <div>
                      <p className="text-xs font-bold text-muted-foreground uppercase">
                        Especialidades:
                      </p>
                      <p className="font-semibold text-primary">
                        {a.skills
                          .map((sid) =>
                            CATEGORIES.find((c) => c.id === sid)?.name.replace(
                              "Resolve ",
                              ""
                            )
                          )
                          .join(", ")}
                      </p>
                      <p className="text-xs font-bold text-muted-foreground uppercase mt-2">
                        Experiência Comprovada:
                      </p>
                      <p>{a.exp}</p>
                    </div>

                    <div>
                      <p className="text-xs font-bold text-muted-foreground uppercase">
                        Documentos Submetidos:
                      </p>
                      <ul className="text-xs space-y-1 mt-1 text-muted-foreground">
                        <li>📄 BI / Documento: {a.idDoc || "Não anexado"}</li>
                        <li>📷 Fotografia de perfil: {a.photo || "Não anexado"}</li>
                        {a.certs?.length > 0 && <li>🎓 Certificados: {a.certs.join(", ")}</li>}
                        {a.refs && <li>👥 Referências: {a.refs}</li>}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              icon="UserCheck"
              title="Sem candidaturas"
              text="As candidaturas enviadas no formulário 'Seja um profissional' aparecerão aqui."
            />
          )}
        </div>
      )}

      {tab === "employees" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-primary">
              Corpo de Funcionários Próprios da Resolve Express
            </h2>
          </div>

          {/* Add Employee */}
          <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
            <h3 className="font-display font-bold text-primary mb-3">
              Registar Novo Funcionário
            </h3>
            <div className="grid gap-3 @3xl:grid-cols-3">
              <Field label="Nome do Funcionário">
                <input
                  value={newEmpName}
                  onChange={(e) => setNewEmpName(e.target.value)}
                  placeholder="Ex: Pedro Varela"
                  className={inputCls}
                />
              </Field>
              <Field label="Telefone">
                <input
                  value={newEmpPhone}
                  onChange={(e) => setNewEmpPhone(e.target.value)}
                  placeholder="923 000 000"
                  className={inputCls}
                />
              </Field>
              <Field label="Cargo / Função" hint="Ex: Operações, Apoio ao Cliente, Estafeta, etc.">
                <div className="space-y-1.5">
                  <select
                    value={[
                      "Técnico de Limpeza & Apoio",
                      "Estafeta de Entregas & Logística",
                      "Operador de Logística & Produção",
                      "Agente de Apoio ao Cliente",
                      "Técnico Eletricista",
                      "Supervisor Operacional",
                    ].includes(newEmpRole) ? newEmpRole : ""}
                    onChange={(e) => {
                      setNewEmpRole(e.target.value);
                    }}
                    className={inputCls}
                  >
                    <option value="">Selecionar cargo...</option>
                    <option value="Técnico de Limpeza & Apoio">Técnico de Limpeza & Apoio</option>
                    <option value="Estafeta de Entregas & Logística">Estafeta de Entregas & Logística</option>
                    <option value="Operador de Logística & Produção">Operador de Logística & Produção</option>
                    <option value="Agente de Apoio ao Cliente">Agente de Apoio ao Cliente</option>
                    <option value="Técnico Eletricista">Técnico Eletricista</option>
                    <option value="Supervisor Operacional">Supervisor Operacional</option>
                  </select>
                  <input
                    value={newEmpRole}
                    onChange={(e) => setNewEmpRole(e.target.value)}
                    placeholder="Ou digite o cargo personalizado"
                    className={inputCls}
                  />
                </div>
              </Field>
            </div>
            <Btn
              kind="action"
              className="mt-4 min-h-10"
              onClick={handleAddEmployee}
              disabled={!newEmpName.trim() || !newEmpPhone.trim() || !newEmpRole.trim()}
            >
              Adicionar Funcionário
            </Btn>
          </div>

          {/* Employee list */}
          {store.employees.length === 0 ? (
            <Empty
              icon="Users"
              title="Sem funcionários registados"
              text="Nenhum colaborador próprio registado. Utilize o formulário acima para adicionar o primeiro funcionário."
            />
          ) : (
            <div className="grid gap-3 @3xl:grid-cols-3">
              {store.employees.map((emp) => (
                <div
                  key={emp.id}
                  className="rounded-[var(--radius)] border border-border bg-paper p-4"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground font-black text-sm">
                      {emp.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <p className="font-bold text-primary">{emp.name}</p>
                      <p className="text-xs text-muted-foreground">{emp.role}</p>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                    <span>📞 +244 {emp.phone}</span>
                    <span className="text-ok font-semibold">Ativo em Huambo</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "contracts" && (
        <div className="space-y-6">
          <h2 className="font-display text-xl font-bold text-primary">
            Contratos Empresariais B2B (Resolve Business)
          </h2>

          <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
            <h3 className="font-display font-bold text-primary mb-3">
              Novo Contrato Empresarial
            </h3>
            <div className="grid gap-3 @3xl:grid-cols-3">
              <Field label="Nome da Empresa">
                <input
                  value={contractCompany}
                  onChange={(e) => setContractCompany(e.target.value)}
                  placeholder="Ex: Seguradora Confiança"
                  className={inputCls}
                />
              </Field>
              <Field label="NIF">
                <input
                  value={contractNif}
                  onChange={(e) => setContractNif(e.target.value)}
                  placeholder="5401928391"
                  className={inputCls}
                />
              </Field>
              <Field label="Valor Mensal Acordado (Kz)">
                <input
                  type="number"
                  min={1}
                  value={contractValue}
                  onChange={(e) => setContractValue(e.target.value)}
                  placeholder="Ex: 250000"
                  className={inputCls}
                />
              </Field>
            </div>
            <Btn
              kind="action"
              className="mt-4 min-h-10"
              onClick={handleAddContract}
              disabled={!contractCompany.trim() || !contractNif.trim() || Number(contractValue) <= 0}
            >
              Criar Contrato
            </Btn>
          </div>

          {store.contracts.length === 0 ? (
            <Empty
              icon="FileText"
              title="Sem contratos B2B registados"
              text="Nenhum contrato empresarial ativo. Utilize o formulário acima para criar o primeiro contrato."
            />
          ) : (
            <div className="space-y-3">
              {store.contracts.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius)] border border-border bg-paper p-5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary">{c.id}</span>
                      <span className="rounded-full bg-ok/10 text-ok px-2.5 py-0.5 text-xs font-bold">
                        {c.status}
                      </span>
                    </div>
                    <h4 className="font-display font-bold text-lg text-primary mt-1">
                      {c.companyName} (NIF: {c.nif})
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Contacto: {c.contactName}
                      {Array.isArray(c.services) && c.services.length > 0 ? ` · Serviços: ${c.services.join(", ")}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-muted-foreground block">Faturação Mensal</span>
                    <span className="font-display text-xl font-black text-primary">
                      {formatCurrency(c.monthlyValueAOA, store.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "coupons" && (
        <div className="space-y-6">
          <h2 className="font-display text-xl font-bold text-primary">
            Gestão de Cupons e Campanhas Promocionais
          </h2>

          <div className="rounded-[var(--radius)] border border-border bg-paper p-5">
            <h3 className="font-display font-bold text-primary mb-3">
              Criar Novo Cupom
            </h3>
            <div className="grid gap-3 @3xl:grid-cols-3">
              <Field label="Código do Cupom">
                <input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="EXEMPLO15"
                  className={inputCls}
                />
              </Field>
              <Field label="Desconto (%)">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={couponDiscount}
                  onChange={(e) => setCouponDiscount(e.target.value)}
                  placeholder="Ex: 15"
                  className={inputCls}
                />
              </Field>
              <Field label="Descrição Curta">
                <input
                  value={couponDesc}
                  onChange={(e) => setCouponDesc(e.target.value)}
                  placeholder="Desconto para novos clientes"
                  className={inputCls}
                />
              </Field>
            </div>
            <Btn
              kind="action"
              className="mt-4 min-h-10"
              onClick={handleAddCoupon}
              disabled={!couponCode.trim() || Number(couponDiscount) <= 0 || Number(couponDiscount) > 50}
            >
              Ativar Cupom
            </Btn>
          </div>

          {store.coupons.length === 0 ? (
            <Empty
              icon="Tag"
              title="Sem cupons ativos"
              text="Nenhum cupom promocional registado. Utilize o formulário acima para ativar o primeiro cupom."
            />
          ) : (
            <div className="grid gap-3 @3xl:grid-cols-3">
              {store.coupons.map((cp) => (
                <div
                  key={cp.code}
                  className="rounded-[var(--radius)] border border-dashed border-border bg-paper p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-base font-black text-action bg-action/10 px-2.5 py-1 rounded">
                      {cp.code}
                    </span>
                    <span className="text-xs font-bold text-ok">Ativo</span>
                  </div>
                  <p className="text-sm font-semibold mt-2">{cp.description}</p>
                  {cp.discountPercent && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {cp.discountPercent}% de desconto em qualquer serviço
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "support" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <h2 className="font-display text-xl font-bold text-primary">
                Chamados de Suporte & Reclamações
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Supervisão de atendimentos e aprovação de pedidos de reembolso.
              </p>
            </div>
            <Btn
              kind="action"
              onClick={() => go("/apoio")}
              className="text-xs min-h-9 px-4"
            >
              <Icon name="Headphones" className="size-3.5" />
              Abrir Central Multicanal de Apoio
            </Btn>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-sky-500/30 bg-sky-500/5 p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-sky-500 text-white font-bold shrink-0">
                <Icon name="Headphones" className="size-5" />
              </span>
              <div>
                <h3 className="font-display font-bold text-sm text-primary">
                  Central de Apoio ao Cliente Ativa
                </h3>
                <p className="text-xs text-muted-foreground">
                  A equipa de Apoio ao Cliente gerencia a fila de tickets categorizados, notas internas confidenciais, base de conhecimento e WhatsApp no seu painel próprio.
                </p>
              </div>
            </div>
            <Btn
              kind="ghost"
              onClick={() => go("/apoio")}
              className="text-xs min-h-9 px-4 border border-sky-500/30 text-sky-900 bg-paper hover:bg-sky-100"
            >
              Ir para Apoio ao Cliente <Icon name="ArrowRight" className="size-3.5" />
            </Btn>
          </div>

          {store.supportTickets.length === 0 ? (
            <Empty
              icon="Headset"
              title="Sem tickets de suporte registados"
              text="Os chamados abertos pelos clientes ou na Central Multicanal de Apoio aparecerão aqui."
            >
              <Btn kind="action" onClick={() => go("/apoio")}>
                Registar Atendimento no Apoio
              </Btn>
            </Empty>
          ) : (
            <div className="space-y-3">
              {store.supportTickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-[var(--radius)] border border-border bg-paper p-5"
                >
                  <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary">{t.id}</span>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          t.status === "Resolvido"
                            ? "bg-ok/10 text-ok"
                            : "bg-warn/20 text-warn"
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      Cliente: {t.customerName} (+244 {t.customerPhone})
                    </span>
                  </div>

                  <h4 className="font-bold text-base">{t.subject}</h4>
                  <p className="text-sm text-muted-foreground mt-1">{t.message}</p>

                  {t.response ? (
                    <div className="mt-3 rounded-[var(--radius)] bg-mist p-3 text-sm">
                      <span className="text-xs font-bold text-action block uppercase mb-0.5">
                        Resposta oficial fornecida:
                      </span>
                      {t.response}
                    </div>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <Btn
                        kind="ink"
                        className="min-h-9 text-xs"
                        onClick={() => setReplyTicketId(t.id)}
                      >
                        Responder ao Cliente
                      </Btn>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "config" && (
        <div className="grid max-w-3xl gap-6">
          {/* Card 1: Logótipo Oficial & Identidade Visual Dinâmica */}
          <div className="rounded-[var(--radius)] border border-border bg-paper p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
              <div>
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-action font-mono">
                  IDENTIDADE VISUAL DINÂMICA
                </span>
                <h3 className="font-display text-lg font-black text-primary">
                  Logótipo Oficial da Plataforma
                </h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  store.customLogo?.trim()
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                }`}
              >
                {store.customLogo?.trim() ? "Logótipo Personalizado Ativo" : "Logótipo Padrão da Marca"}
              </span>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              O logótipo configurado aqui é transmitido instantaneamente para a barra de navegação superior em todos os computadores, tablets e telemóveis de todos os utilizadores através da sincronização em tempo real e base de dados Supabase.
            </p>

            {/* Current Active Preview */}
            <div className="rounded-xl border border-border/80 bg-mist/40 p-3.5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="size-14 shrink-0 rounded-lg bg-white border border-border/80 p-1 flex items-center justify-center overflow-hidden shadow-2xs">
                  <img
                    src={store.customLogo?.trim() || "/assets/aistudio/file_0000000077e8820eae7db33507894d75_a4e26357.png"}
                    alt="Logótipo Ativo da Resolve Express"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground">
                    {store.customLogo?.trim() ? "Logótipo Personalizado em Exibição" : "Logótipo Padrão Resolve Express"}
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono truncate max-w-xs sm:max-w-md">
                    {store.customLogo?.trim() || "/assets/aistudio/file_0000000077e8820eae7db33507894d75_a4e26357.png"}
                  </p>
                </div>
              </div>

              {store.customLogo?.trim() && (
                <button
                  type="button"
                  disabled={logoDeleting || isSaving}
                  onClick={async () => {
                    const prevLogo = store.customLogo || "";
                    setLogoDeleting(true);
                    const ok = await executeAdminSave(
                      (st) => {
                        const nextRefs = { ...(st.assetRefs || {}) };
                        delete nextRefs.customLogo;
                        return { customLogo: "", assetRefs: nextRefs };
                      },
                      "Restauração do Logótipo Original",
                      "Restaurado logótipo padrão original da Resolve Express"
                    );
                    if (ok) {
                      setLogoInput("");
                      setLogoAssetRef(null);
                      if (prevLogo) {
                        await safeReplaceImage(prevLogo, "");
                      }
                    }
                    setLogoDeleting(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-1.5 text-xs font-bold transition disabled:opacity-50"
                  title="Restaurar o logótipo original padrão da plataforma"
                >
                  <Icon name="RotateCcw" className="size-3.5" />
                  {logoDeleting ? "A restaurar..." : "Restaurar Padrão"}
                </button>
              )}
            </div>

            {/* Image Uploader */}
            <ImageUploader
              label="Carregar Novo Logótipo (ou inserir link)"
              value={logoInput}
              onChange={(url) => {
                setLogoInput(url);
                setLogoDirty(true);
                setLogoSaved(false);
              }}
              assetCategory="logos"
              assetTitle="Logótipo Oficial Resolve Express"
              onAssetUploaded={async (asset) => {
                const ref = buildAssetReference(asset, asset.public_url || undefined);
                const uploadedUrl = asset.public_url || ref.url || "";
                setLogoAssetRef(ref);
                if (!uploadedUrl) return;
                const prevLogo = store.customLogo || "";
                const ok = await executeAdminSave(
                  (st) => ({
                    customLogo: uploadedUrl,
                    assetRefs: {
                      ...(st.assetRefs || {}),
                      customLogo: ref,
                    },
                  }),
                  "Atualização de Logótipo Oficial",
                  `Logótipo enviado para ${asset.storage_path} e gravado em platform_settings`
                );
                if (ok) {
                  setLogoInput(uploadedUrl);
                  setLogoDirty(false);
                  setLogoAssetRef(null);
                  setLogoSaved(true);
                  setTimeout(() => setLogoSaved(false), 4000);
                  if (prevLogo && prevLogo !== uploadedUrl) {
                    await safeReplaceImage(prevLogo, uploadedUrl);
                  }
                } else {
                  setLogoInput(prevLogo);
                  setLogoDirty(false);
                }
              }}
              helperText="Carregue ficheiro PNG transparente, SVG ou JPG. O ficheiro é enviado para o bucket public-assets/super-admin/.../logos, registado em platform_assets e guardado automaticamente em platform_settings."
              aspectRatio="wide"
            />

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Btn
                kind="action"
                disabled={isSaving || !logoInput.trim() || logoInput.trim() === (store.customLogo || "")}
                onClick={async () => {
                  const prevLogo = store.customLogo || "";
                  const targetUrl = logoInput.trim();
                  const ok = await executeAdminSave(
                    (st) => {
                      const nextRefs = { ...(st.assetRefs || {}) };
                      if (logoAssetRef) {
                        nextRefs.customLogo = logoAssetRef;
                      }
                      return { customLogo: targetUrl, assetRefs: nextRefs };
                    },
                    "Atualização de Logótipo Oficial",
                    `Logótipo atualizado: ${targetUrl.slice(0, 45)}...`
                  );
                  if (ok) {
                    setLogoDirty(false);
                    setLogoAssetRef(null);
                    setLogoSaved(true);
                    setTimeout(() => setLogoSaved(false), 4000);
                    if (prevLogo && prevLogo !== targetUrl) {
                      await safeReplaceImage(prevLogo, targetUrl);
                    }
                  }
                }}
              >
                <Icon name="Save" className="size-4" />
                Guardar e Sincronizar Logótipo
              </Btn>

              {logoSaved && (
                <span className="flex items-center gap-1 text-xs font-bold text-ok">
                  <Icon name="Check" className="size-4" /> Logótipo atualizado e sincronizado globalmente!
                </span>
              )}
            </div>
          </div>

          {/* Card 2: Documentos Públicos, Legais & Catálogos PDF */}
          <div className="rounded-[var(--radius)] border border-border bg-paper p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
              <div>
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-action font-mono">
                  SUPABASE STORAGE · DOCUMENTOS GLOBAIS
                </span>
                <h3 className="font-display text-lg font-black text-primary">
                  Documentos Públicos, Legais & Catálogos (PDF / Imagens)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => go("/documentos")}
                className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-bold text-primary hover:bg-mist"
              >
                <Icon name="ExternalLink" className="size-3.5 text-action" />
                Ver Página Pública (/documentos)
              </button>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Envie qualquer documento PDF ou imagem oficial (Termos, Privacidade, Tabelas de Preços, Catálogos ou Comunicados). O ficheiro é gravado no bucket <code className="font-mono text-primary">public-assets</code> do Supabase Storage, registado em <code className="font-mono text-primary">platform_assets</code> e sincronizado em tempo real para todos os navegadores e dispositivos.
            </p>

            <div className="grid gap-3 @2xl:grid-cols-2">
              <Field label="Título do Documento">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => {
                    setDocTitle(e.target.value);
                    setDocSaved(false);
                  }}
                  placeholder="Ex.: Tabela de Preços Huambo 2026"
                  className={inputCls}
                />
              </Field>
              <Field label="Categoria / Secção de Destino">
                <select
                  value={docCategory}
                  onChange={(e) => {
                    setDocCategory(e.target.value);
                    setDocSaved(false);
                  }}
                  className={inputCls}
                >
                  <option value="catalogo">Catálogo & Portfólio</option>
                  <option value="tabela_precos">Tabela de Preços</option>
                  <option value="comunicado">Comunicado Oficial</option>
                  <option value="guia">Guia & Manual</option>
                  <option value="outro">Outro Documento Público</option>
                  {Object.entries(LEGAL_DOCS).map(([k, label]) => (
                    <option key={k} value={k}>
                      Legal · {label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Descrição Curta (opcional)">
              <input
                type="text"
                value={docDescription}
                onChange={(e) => setDocDescription(e.target.value)}
                placeholder="Breve resumo do conteúdo do documento..."
                className={inputCls}
              />
            </Field>

            <DocumentUploader
              value={docUploadMeta}
              visibility="public"
              assetCategory="general"
              title={docTitle.trim() || undefined}
              description={docDescription.trim() || undefined}
              onChange={(meta) => {
                setDocUploadMeta(meta);
                setDocSaved(false);
                if (meta && !docTitle.trim()) {
                  setDocTitle(meta.fileName.replace(/\.[^.]+$/, ""));
                }
              }}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Btn
                kind="action"
                disabled={isSaving || !docUploadMeta?.url || !docTitle.trim()}
                onClick={async () => {
                  if (!docUploadMeta?.url || !docTitle.trim()) return;
                  const newDoc: PublicDocumentRecord = {
                    id: `DOC-${Date.now()}`,
                    assetId: docUploadMeta.assetId,
                    title: docTitle.trim(),
                    category: docCategory,
                    description: docDescription.trim() || undefined,
                    fileUrl: docUploadMeta.url,
                    fileName: docUploadMeta.fileName,
                    fileType: docUploadMeta.fileType,
                    fileSize: docUploadMeta.fileSize,
                    bucket: docUploadMeta.bucket || "public-assets",
                    storagePath: docUploadMeta.storagePath,
                    visibility: "public",
                    active: true,
                    uploadedBy: store.currentUser?.name || "Administrador",
                    createdAt: new Date().toISOString().slice(0, 10),
                  };

                  const ok = await executeAdminSave(
                    (st) => {
                      const nextRefs = { ...(st.assetRefs || {}) };
                      if (docUploadMeta.storagePath) {
                        nextRefs[`publicDoc:${newDoc.id}`] = {
                          asset_id: docUploadMeta.assetId,
                          bucket_id: docUploadMeta.bucket || "public-assets",
                          storage_path: docUploadMeta.storagePath,
                          url: docUploadMeta.url,
                          mime_type: docUploadMeta.fileType,
                          file_size: docUploadMeta.fileSize,
                        };
                      }
                      return {
                        publicDocuments: [newDoc, ...(st.publicDocuments || [])],
                        assetRefs: nextRefs,
                      };
                    },
                    "Publicação de Documento Público",
                    `${newDoc.title} (${newDoc.fileName})`
                  );

                  if (ok) {
                    setDocTitle("");
                    setDocDescription("");
                    setDocUploadMeta(null);
                    setDocSaved(true);
                    setTimeout(() => setDocSaved(false), 4000);
                  }
                }}
              >
                <Icon name="UploadCloud" className="size-4" />
                Publicar Documento Globalmente
              </Btn>

              {docSaved && (
                <span className="flex items-center gap-1 text-xs font-bold text-ok">
                  <Icon name="Check" className="size-4" /> Documento publicado para todos os dispositivos!
                </span>
              )}
            </div>

            {/* Published Documents List */}
            {(store.publicDocuments || []).length > 0 && (
              <div className="space-y-2 pt-2 border-t border-border/80">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Documentos Publicados ({store.publicDocuments.length})
                </p>
                <div className="space-y-2">
                  {store.publicDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-mist/30 p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="size-9 shrink-0 rounded-lg bg-action/10 text-action grid place-items-center">
                          <Icon
                            name={doc.fileType === "application/pdf" ? "FileText" : "Image"}
                            className="size-4"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-primary truncate">{doc.title}</p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                doc.active
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {doc.active ? "Visível" : "Oculto"}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground font-mono truncate">
                            {LEGAL_DOCS[doc.category] || doc.category} · {doc.fileName}
                            {doc.fileSize ? ` · ${formatBytes(doc.fileSize)}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-border bg-paper px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-mist"
                        >
                          Abrir
                        </a>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={async () => {
                            await executeAdminSave(
                              (st) => ({
                                publicDocuments: (st.publicDocuments || []).map((d: PublicDocumentRecord) =>
                                  d.id === doc.id ? { ...d, active: !d.active } : d
                                ),
                              }),
                              "Visibilidade de Documento",
                              `${doc.title}: ${!doc.active ? "Visível" : "Oculto"}`
                            );
                          }}
                          className="rounded-lg border border-border bg-paper px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-mist"
                        >
                          {doc.active ? "Ocultar" : "Mostrar"}
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={async () => {
                            const ok = await executeAdminSave(
                              (st) => {
                                const nextRefs = { ...(st.assetRefs || {}) };
                                delete nextRefs[`publicDoc:${doc.id}`];
                                return {
                                  publicDocuments: (st.publicDocuments || []).filter(
                                    (d: PublicDocumentRecord) => d.id !== doc.id
                                  ),
                                  assetRefs: nextRefs,
                                };
                              },
                              "Remoção de Documento Público",
                              `Removido: ${doc.title}`
                            );
                            if (ok) {
                              if (doc.assetId && isSupabaseConfigured()) {
                                await deletePlatformAsset(doc.assetId, { force: true });
                              } else if (doc.fileUrl) {
                                await safeReplaceImage(doc.fileUrl, "");
                              }
                            }
                          }}
                          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Card 2B: Documentos Administrativos Privados (admin-documents) + Repositório Central platform_assets (Realtime) */}
          <div className="rounded-[var(--radius)] border border-border bg-paper p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
              <div>
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-action font-mono">
                  ADMIN-DOCUMENTS (PRIVADO) · PLATFORM_ASSETS · REALTIME
                </span>
                <h3 className="font-display text-lg font-black text-primary">
                  Gestão Central de Ficheiros & Documentos Privados
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    store.realtimeStatus === "subscribed"
                      ? "bg-emerald-100 text-emerald-800"
                      : store.realtimeStatus === "connecting" || store.realtimeStatus === "reconnecting"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  <span
                    className={`size-2 rounded-full ${
                      store.realtimeStatus === "subscribed"
                        ? "bg-emerald-600"
                        : store.realtimeStatus === "connecting" || store.realtimeStatus === "reconnecting"
                        ? "bg-amber-500 animate-pulse"
                        : "bg-slate-400"
                    }`}
                  />
                  {store.realtimeStatus === "subscribed"
                    ? "Realtime Ativo"
                    : store.realtimeStatus === "connecting" || store.realtimeStatus === "reconnecting"
                    ? "A sincronizar..."
                    : isSupabaseConfigured()
                    ? "Ligação Realtime"
                    : "Modo Preview Local"}
                </span>
                {isSupabaseConfigured() && (
                  <button
                    type="button"
                    onClick={() => refreshPlatformAssetsSnapshot()}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-bold text-primary hover:bg-mist"
                    title="Atualizar lista de ficheiros a partir do Supabase"
                  >
                    <Icon name="RefreshCw" className="size-3.5 text-action" />
                    Atualizar
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Carregue contratos internos, relatórios financeiros, faturas e documentos confidenciais para o bucket privado <code className="font-mono text-primary">admin-documents</code>. Estes ficheiros nunca recebem link público e são acedidos apenas pelo Super Admin através de URLs assinados temporários.
            </p>

            <div className="grid gap-3 @2xl:grid-cols-2">
              <Field label="Título do Documento Privado">
                <input
                  type="text"
                  value={privDocTitle}
                  onChange={(e) => setPrivDocTitle(e.target.value)}
                  placeholder="Ex.: Contrato Fornecedor Huambo 2026"
                  className={inputCls}
                />
              </Field>
              <Field label="Pasta / Categoria Interna">
                <select
                  value={privDocCategory}
                  onChange={(e) => setPrivDocCategory(e.target.value as AdminDocCategory)}
                  className={inputCls}
                >
                  <option value="contracts">Contratos (contracts)</option>
                  <option value="reports">Relatórios (reports)</option>
                  <option value="invoices">Faturas & Comprovativos (invoices)</option>
                  <option value="general">Documentação Geral (general)</option>
                </select>
              </Field>
            </div>

            <Field label="Notas / Descrição Interna (opcional)">
              <input
                type="text"
                value={privDocDescription}
                onChange={(e) => setPrivDocDescription(e.target.value)}
                placeholder="Referência de contrato, mês ou observação confidencial..."
                className={inputCls}
              />
            </Field>

            <DocumentUploader
              label="Enviar Documento Privado para admin-documents (PDF, JPG, PNG, WebP)"
              value={privDocMeta}
              visibility="private"
              assetCategory={privDocCategory}
              title={privDocTitle.trim() || undefined}
              description={privDocDescription.trim() || undefined}
              allowExternalUrl={false}
              helperText="Guardado em admin-documents/super-admin/{user_id}/... com visibility = 'private' em platform_assets."
              onChange={(meta) => {
                setPrivDocMeta(meta);
                if (meta && !privDocTitle.trim()) {
                  setPrivDocTitle(meta.fileName.replace(/\.[^.]+$/, ""));
                }
              }}
              onAssetUploaded={(asset: PlatformAsset) => {
                setAssetActionFeedback({
                  message: `Documento privado "${asset.title || asset.file_name}" registado em platform_assets e sincronizado via Realtime.`,
                  ok: true,
                });
                setPrivDocTitle("");
                setPrivDocDescription("");
              }}
            />

            {assetActionFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                  assetActionFeedback.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                <Icon
                  name={assetActionFeedback.ok ? "CheckCircle2" : "AlertCircle"}
                  className="size-4 shrink-0"
                />
                <span>{assetActionFeedback.message}</span>
              </div>
            )}

            {/* Controlled Migration Helper (if legacy localStorage admin data exists) */}
            {isSupabaseConfigured() &&
              (() => {
                const legacyCheck = inspectLocalLegacyAdminState();
                if (!legacyCheck.hasLegacyData && !migrationResult) return null;
                return (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                          <Icon name="Database" className="size-4 text-amber-700" />
                          Migração Controlada de Dados Locais para Supabase
                        </p>
                        <p className="text-[11px] text-amber-800">
                          {legacyCheck.hasLegacyData
                            ? `Detetadas ${legacyCheck.migratableKeys.length} chave(s) locais (${legacyCheck.migratableKeys.join(", ")}). ${
                                legacyCheck.hasBase64OrBlob
                                  ? `${legacyCheck.skippedTransientAssets.length} imagem(ns) Base64/blob serão ignoradas com aviso.`
                                  : "Sem imagens Base64."
                              }`
                            : "Cache local verificado."}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={migratingLocal}
                        onClick={async () => {
                          setMigratingLocal(true);
                          const res = await migrateLocalAdminDataToSupabase();
                          setMigrationResult(res);
                          setMigratingLocal(false);
                        }}
                        className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                      >
                        {migratingLocal ? "A migrar..." : "Sincronizar & Limpar Cache Local"}
                      </button>
                    </div>
                    {migrationResult && (
                      <div className="text-[11px] text-amber-900 space-y-1 border-t border-amber-200 pt-2">
                        <p className="font-bold">
                          {migrationResult.ok
                            ? `Migração concluída (${migrationResult.migratedKeys.length} chaves enviadas${
                                migrationResult.cleanedLocalCache ? " · cache local limpo" : ""
                              }).`
                            : `Erro na migração: ${migrationResult.error}`}
                        </p>
                        {migrationResult.skippedTransientAssets.length > 0 && (
                          <p className="text-amber-800">
                            Itens locais em Base64/blob que requerem novo upload:{" "}
                            {migrationResult.skippedTransientAssets
                              .map((s) => s.location)
                              .join(", ")}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* Live platform_assets Table */}
            <div className="space-y-3 pt-2 border-t border-border/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Registo Global platform_assets ({(store.platformAssets || []).length})
                </p>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["all", "Todos"],
                      ["public-assets", "Públicos (public-assets)"],
                      ["admin-documents", "Privados (admin-documents)"],
                      ["partner-documents", "Parceiros (partner-documents)"],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAssetFilterBucket(val)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border transition ${
                        assetFilterBucket === val
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-paper text-foreground border-border hover:bg-mist"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {(store.platformAssets || []).filter(
                (a) => assetFilterBucket === "all" || a.bucket_id === assetFilterBucket
              ).length === 0 ? (
                <p className="text-xs text-muted-foreground py-3">
                  {isSupabaseConfigured()
                    ? "Nenhum ficheiro registado em platform_assets para este filtro ainda."
                    : "Ligue o projeto ao Supabase para listar e sincronizar registos de platform_assets em tempo real."}
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {(store.platformAssets || [])
                    .filter((a) => assetFilterBucket === "all" || a.bucket_id === assetFilterBucket)
                    .map((asset) => {
                      const isPrivateAsset = asset.visibility === "private" || asset.bucket_id !== "public-assets";
                      const isBusy = assetActionBusyId === asset.id;
                      return (
                        <div
                          key={asset.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-mist/30 p-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="size-9 shrink-0 rounded-lg bg-action/10 text-action grid place-items-center">
                              <Icon
                                name={
                                  asset.mime_type === "application/pdf"
                                    ? "FileText"
                                    : isPrivateAsset
                                    ? "Lock"
                                    : "Image"
                                }
                                className="size-4"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-bold text-primary truncate">
                                  {asset.title || asset.file_name}
                                </p>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isPrivateAsset
                                      ? "bg-amber-100 text-amber-900"
                                      : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  {isPrivateAsset ? "Privado" : "Público"}
                                </span>
                                <span className="rounded bg-paper border border-border px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                                  {asset.bucket_id}/{asset.category}
                                </span>
                              </div>
                              <p className="text-[11px] text-muted-foreground font-mono truncate">
                                {asset.file_name} · {formatBytes(asset.file_size)} ·{" "}
                                {asset.storage_path}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!isPrivateAsset && asset.public_url ? (
                              <a
                                href={asset.public_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg border border-border bg-paper px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-mist"
                              >
                                Abrir
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setAssetActionFeedback(null);
                                  setAssetActionBusyId(asset.id);
                                  const signed = await getPrivateAssetSignedUrl(
                                    asset.bucket_id as "admin-documents" | "partner-documents" | "payment-proofs",
                                    asset.storage_path,
                                    300
                                  );
                                  setAssetActionBusyId(null);
                                  if (signed.ok && signed.signedUrl) {
                                    setActiveSignedPreview({
                                      id: asset.id,
                                      title: asset.title || asset.file_name,
                                      url: signed.signedUrl,
                                      mimeType: asset.mime_type,
                                      isPrivate: isPrivateAsset,
                                    });
                                  } else {
                                    setAssetActionFeedback({
                                      message: signed.error || "Não foi possível gerar o link temporário.",
                                      ok: false,
                                    });
                                  }
                                }}
                                className="rounded-lg border border-border bg-paper px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-mist disabled:opacity-50"
                              >
                                {isBusy ? "A gerar link..." : "Pré-visualizar (Link Temporário)"}
                              </button>
                            )}

                            {confirmDeleteAssetId === asset.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setConfirmDeleteAssetId(null);
                                    setAssetActionBusyId(asset.id);
                                    setAssetActionFeedback(null);
                                    const delRes = await deletePlatformAsset(asset.id);
                                    setAssetActionBusyId(null);
                                    if (delRes.ok) {
                                      if (activeSignedPreview?.id === asset.id) {
                                        setActiveSignedPreview(null);
                                      }
                                      setAssetActionFeedback({
                                        message: "Ficheiro eliminado de platform_assets e Supabase Storage.",
                                        ok: true,
                                      });
                                    } else {
                                      setAssetActionFeedback({
                                        message: delRes.error || "Falha ao eliminar ficheiro.",
                                        ok: false,
                                      });
                                    }
                                  }}
                                  className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAssetId(null)}
                                  className="rounded-lg border border-border bg-paper px-2 py-1 text-[11px] font-bold text-muted-foreground hover:bg-mist"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteAssetId(asset.id)}
                                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                              >
                                Eliminar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {activeSignedPreview && (
                <div className="rounded-xl border border-primary/20 bg-paper p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-primary truncate">
                        {activeSignedPreview.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Link assinado temporário (válido por 300 segundos) · Acesso exclusivo Super Admin
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={activeSignedPreview.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground hover:bg-primary/90"
                      >
                        Abrir em Nova Aba
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveSignedPreview(null)}
                        className="rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground hover:bg-mist"
                      >
                        Fechar
                      </button>
                    </div>
                  </div>
                  {activeSignedPreview.mimeType.startsWith("image/") ? (
                    <img
                      src={activeSignedPreview.url}
                      alt={activeSignedPreview.title}
                      className="max-h-72 rounded-lg border border-border object-contain mx-auto bg-mist/30"
                    />
                  ) : activeSignedPreview.mimeType === "application/pdf" ? (
                    <iframe
                      src={activeSignedPreview.url}
                      title={activeSignedPreview.title}
                      className="w-full h-80 rounded-lg border border-border bg-white"
                    />
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Contacto de Suporte, Horários, Email & Operações */}
          <div className="rounded-[var(--radius)] border border-border bg-paper p-6 space-y-5">
            <div className="border-b border-border/80 pb-3">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-action font-mono">
                SUPORTE_ATENDIMENTO & OPERAÇÕES
              </span>
              <h3 className="font-display text-lg font-black text-primary">
                Contacto de Suporte, Dias, Horários, E-mail & Atendimento
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Estes dados atualizam em tempo real o cabeçalho, rodapé, página de contactos e WhatsApp para todos os utilizadores.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Contacto de Suporte (Telefone Visível)"
                error={
                  !validSupportPhone && "Indique um contacto telefónico válido com indicativo."
                }
                hint="Exibido na barra superior, rodapé e página de contactos."
              >
                <div className="flex gap-2">
                  <input
                    value={supportPhoneInput}
                    onChange={(e) => {
                      setSupportPhoneInput(e.target.value);
                      setConfigDirty(true);
                      setSaved(false);
                    }}
                    className={inputCls}
                    placeholder="Contacto de suporte"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const digits = supportPhoneInput.replace(/\D/g, "");
                      if (digits) {
                        setPhone(digits);
                        setConfigDirty(true);
                        setSaved(false);
                      }
                    }}
                    className="shrink-0 rounded-[var(--radius)] border border-border bg-mist px-3 text-xs font-bold text-primary hover:bg-mist/80"
                    title="Copiar dígitos para o campo WhatsApp Business"
                  >
                    Usar no WhatsApp
                  </button>
                </div>
              </Field>

              <Field
                label="E-mail Oficial de Suporte"
                error={
                  !validSupportEmail && "Introduza um endereço de e-mail válido."
                }
                hint="Exibido na página de contactos e rodapé da plataforma."
              >
                <input
                  type="email"
                  value={supportEmailInput}
                  onChange={(e) => {
                    setSupportEmailInput(e.target.value);
                    setConfigDirty(true);
                    setSaved(false);
                  }}
                  className={inputCls}
                  placeholder="E-mail oficial de suporte"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Dias de Atendimento"
                error={
                  !validSupportDays && "Informe os dias de atendimento (ex.: Seg - Sáb)."
                }
                hint="Pode escolher um atalho abaixo ou escrever livremente (ex.: Seg - Dom)."
              >
                <div className="space-y-2">
                  <input
                    value={supportDaysInput}
                    onChange={(e) => {
                      setSupportDaysInput(e.target.value);
                      setConfigDirty(true);
                      setSaved(false);
                    }}
                    className={inputCls}
                    placeholder="Seg - Sáb"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {["Seg - Sex", "Seg - Sáb", "Seg - Dom", "Todos os dias"].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setSupportDaysInput(preset);
                          setConfigDirty(true);
                          setSaved(false);
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                          supportDaysInput === preset
                            ? "border-action bg-action/15 text-action"
                            : "border-border bg-mist text-muted-foreground hover:text-primary"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </Field>

              <Field
                label="Horário de Atendimento"
                error={
                  !validSupportHours && "Informe o horário de funcionamento (ex.: 07h às 19h)."
                }
                hint="Ex.: 07h às 19h, 08:00 - 20:00, etc."
              >
                <div className="space-y-2">
                  <input
                    value={supportHoursInput}
                    onChange={(e) => {
                      setSupportHoursInput(e.target.value);
                      setConfigDirty(true);
                      setSaved(false);
                    }}
                    className={inputCls}
                    placeholder="07h às 19h"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {["07h às 19h", "07h às 21h", "08h às 18h", "24 horas"].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setSupportHoursInput(preset);
                          setConfigDirty(true);
                          setSaved(false);
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                          supportHoursInput === preset
                            ? "border-action bg-action/15 text-action"
                            : "border-border bg-mist text-muted-foreground hover:text-primary"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </Field>
            </div>

            <Field
              label="Número de WhatsApp Business"
              error={
                !validPhone && "Use só dígitos com indicativo do país."
              }
              hint="Com indicativo do país, sem +. Utilizado no botão flutuante e links diretos de WhatsApp."
            >
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setConfigDirty(true);
                  setSaved(false);
                }}
                className={inputCls}
                placeholder="Ex.: 244..."
              />
            </Field>

            <Field label="Mensagem inicial do WhatsApp">
              <textarea
                rows={3}
                value={msg}
                onChange={(e) => {
                  setMsg(e.target.value);
                  setConfigDirty(true);
                  setSaved(false);
                }}
                className={inputCls + " py-3"}
              />
            </Field>

            <Field
              label="Taxa de Comissão Padrão para Parceiros (%)"
              hint="Percentual retido pela Resolve Express nos serviços executados por parceiros independentes (0% = sem taxa fixa)."
            >
              <input
                type="number"
                min={0}
                max={50}
                value={commissionInput}
                onChange={(e) => {
                  setCommissionInput(Number(e.target.value));
                  setConfigDirty(true);
                  setSaved(false);
                }}
                className={inputCls + " w-32"}
              />
            </Field>

            {/* Pré-visualização em Tempo Real */}
            <div className="rounded-xl border border-border bg-mist/60 p-3.5 text-xs space-y-1">
              <p className="font-bold text-primary uppercase tracking-wider text-[10px]">
                Pré-visualização Pública (Cabeçalho / Rodapé / Contactos)
              </p>
              <p className="text-foreground">
                📞 <strong>{supportPhoneInput || "Não definido"}</strong> · 📅{" "}
                <strong>{supportDaysInput || "Não definido"}</strong> · ⏰{" "}
                <strong>{supportHoursInput || "Não definido"}</strong> · ✉️{" "}
                <strong>{supportEmailInput || "Não definido"}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Btn
                kind="ink"
                disabled={
                  isSaving ||
                  !validPhone ||
                  !validSupportPhone ||
                  !validSupportEmail ||
                  !validSupportDays ||
                  !validSupportHours ||
                  (msg.trim().length > 0 && msg.trim().length < 5)
                }
                onClick={async () => {
                  const cleanWhatsapp =
                    phone.replace(/\D/g, "") || supportPhoneInput.replace(/\D/g, "");
                  const ok = await executeAdminSave(
                    (st) => ({
                      whatsapp: cleanWhatsapp,
                      whatsappDefault: msg.trim(),
                      supportPhone: supportPhoneInput.trim(),
                      supportEmail: supportEmailInput.trim(),
                      supportDays: supportDaysInput.trim(),
                      supportHours: supportHoursInput.trim(),
                      partnerWallet: {
                        ...st.partnerWallet,
                        commissionRate: commissionInput,
                      },
                    }),
                    "Atualização de Configurações Globais",
                    `Suporte: ${supportPhoneInput.trim()}, Email: ${supportEmailInput.trim()}, Dias/Horário: ${supportDaysInput.trim()} ${supportHoursInput.trim()}, WhatsApp: ${cleanWhatsapp}, Comissão: ${commissionInput}%`
                  );
                  if (ok) {
                    setConfigDirty(false);
                    setSaved(true);
                  }
                }}
              >
                {isSaving ? "A guardar..." : "Guardar Configurações"}
              </Btn>
              {saved && (
                <span className="flex items-center gap-1 text-sm text-ok font-semibold">
                  <Icon name="Check" className="size-4" /> Guardado no Supabase
                </span>
              )}
              {(phone || store.whatsapp) && (
                <a
                  href={waLink(phone || store.whatsapp, msg || store.whatsappDefault) || undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-primary underline"
                >
                  Testar ligação WhatsApp
                </a>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Páginas de serviço e departamento personalizam a mensagem
              automaticamente (ex.: “Olá! Tenho interesse no serviço de lavandaria
              da Resolve Express.”).
            </p>
          </div>

          {/* Card 4: Limpeza de Dados de Demonstração & Reinicialização Segura no Supabase */}
          <div className="rounded-[var(--radius)] border border-red-200 bg-red-50/40 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-200/80 pb-3">
              <div>
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-red-700 font-mono">
                  OPERAÇÃO REAL · LIMPEZA NO SUPABASE
                </span>
                <h3 className="font-display text-lg font-black text-red-950">
                  Zerar Dados de Demonstração e Reiniciar Módulos
                </h3>
              </div>
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                Apenas Administradores
              </span>
            </div>

            <p className="text-xs text-red-900/90 leading-relaxed">
              Elimina definitivamente os registos fictícios ou de teste armazenados no Supabase e no cache do navegador para que a plataforma aguarde apenas dados reais adicionados pela equipa e clientes. As contas de utilizadores, definições de identidade visual e contactos são preservados.
            </p>

            {resetFeedback && (
              <div
                className={`rounded-xl border p-3 text-xs font-bold ${
                  resetFeedback.ok
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-red-300 bg-red-100 text-red-900"
                }`}
              >
                {resetFeedback.message}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-red-200 bg-white p-4 space-y-2">
                <p className="font-display text-sm font-bold text-primary">
                  1. Zerar Módulos de Demonstração das Telas
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Limpa Funcionários, Empresas Parceiras, Candidaturas, Contratos B2B, Cupons, Tickets de Suporte, Cartões Virtuais, Importação, Intermediação, Praça (vendedores/afiliados) e redefine comissão padrão para 0%. Mantém os produtos já adicionados.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setResetFeedback(null);
                    setResetConfirmInput("");
                    setResetModalMode("ZERAR_DEMONSTRACAO");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
                >
                  <Icon name="Trash2" className="size-3.5" />
                  Zerar Dados de Demonstração
                </button>
              </div>

              <div className="rounded-xl border border-red-300 bg-white p-4 space-y-2">
                <p className="font-display text-sm font-bold text-red-900">
                  2. Zerar Tudo (Incluindo Produtos & Pedidos)
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Além de todos os módulos acima, apaga também os produtos de teste na tabela SQL, encomendas, reservas, saldos e transações de carteira, deixando todos os indicadores em zero absoluto.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setResetFeedback(null);
                    setResetConfirmInput("");
                    setResetModalMode("ZERAR_TUDO_SUPABASE");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                >
                  <Icon name="AlertTriangle" className="size-3.5" />
                  Zerar Tudo no Supabase
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Encomendas de Produtos Tab */}
      {tab === "productOrders" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-black text-primary">
                Encomendas de Produtos (Marketplace)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Acompanhamento e despacho de encomendas com entrega no Huambo
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-mist px-3 py-1 text-xs font-bold text-primary">
                Total Facturado: {formatCurrency(totalProductSalesRevenue, store.currency)}
              </span>
            </div>
          </div>

          {adminDataError && (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
              Erro ao consultar encomendas no Supabase: {adminDataError}
            </div>
          )}

          {adminMetrics.productOrders.length === 0 ? (
            <div className="rounded-[var(--radius)] border border-border bg-paper p-12 text-center">
              <Icon name="Package" className="mx-auto size-12 text-muted-foreground/40 mb-3" />
              <p className="font-display font-bold text-lg text-primary">Nenhuma encomenda registada</p>
              <p className="text-sm text-muted-foreground mt-1">
                As encomendas feitas na loja pública de produtos aparecerão aqui em tempo real.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {adminMetrics.productOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-[var(--radius)] border border-border bg-paper p-5 shadow-xs transition hover:border-action/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-black text-primary">
                          {ord.id}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            ord.orderStatus === "Entregue"
                              ? "bg-ok/15 text-ok"
                              : ord.orderStatus === "A caminho"
                              ? "bg-blue-100 text-blue-700"
                              : ord.orderStatus === "Em preparação"
                              ? "bg-amber-100 text-amber-700"
                              : ord.orderStatus === "Cancelada"
                              ? "bg-red-100 text-red-700"
                              : "bg-mist text-primary"
                          }`}
                        >
                          {ord.orderStatus}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Criada em {new Date(ord.createdAt).toLocaleString("pt-PT")} · Previsão: {ord.estimatedDelivery}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="font-display text-lg font-black text-primary block">
                        {formatCurrency(ord.totalAOA, store.currency)}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {ord.paymentMethod} ({ord.paymentStatus})
                      </span>
                    </div>
                  </div>

                  {/* Customer and Delivery info */}
                  <div className="my-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3 bg-mist/40 p-3 rounded-[var(--radius)]">
                    <div>
                      <span className="font-bold text-primary block">Cliente:</span>
                      <p className="text-foreground">{ord.customerName}</p>
                      <a
                        href={`https://wa.me/244${ord.customerPhone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-action font-semibold hover:underline inline-flex items-center gap-1 mt-0.5"
                      >
                        <Icon name="Phone" className="size-3" />
                        {ord.customerPhone}
                      </a>
                    </div>
                    <div>
                      <span className="font-bold text-primary block">Endereço de Entrega:</span>
                      <p className="text-foreground">{ord.deliveryAddress}</p>
                      <p className="text-muted-foreground">Bairro: {ord.deliveryBairro}, Huambo</p>
                    </div>
                    <div>
                      <span className="font-bold text-primary block">Fornecedor(es):</span>
                      <p className="text-foreground">{ord.sellerNames?.join(", ") || "Resolve Express"}</p>
                      <p className="text-muted-foreground">Taxa de Entrega: {kz(ord.deliveryFeeAOA)}</p>
                    </div>
                  </div>

                  {/* Order items */}
                  <div className="my-2 divide-y divide-border/60">
                    {ord.items.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between py-1.5 text-xs">
                        <div className="flex items-center gap-2">
                          {item.product?.image?.trim() ? (
                            <img
                              src={item.product.image.trim()}
                              alt={item.product?.name || "Produto"}
                              className="size-8 rounded object-cover border border-border"
                            />
                          ) : (
                            <span className="size-8 rounded border border-border bg-mist grid place-items-center shrink-0">
                              <Icon name="Package" className="size-4 text-muted-foreground/50" />
                            </span>
                          )}
                          <div>
                            <span className="font-semibold text-primary">{item.product.name}</span>
                            <span className="text-muted-foreground ml-2">× {item.quantity}</span>
                          </div>
                        </div>
                        <span className="font-bold text-foreground">
                          {kz((item.product.promotionalPriceAOA || item.product.priceAOA) * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Status changer */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        Actualizar Estado da Encomenda:
                      </span>
                      <select
                        value={ord.orderStatus}
                        onChange={(e) =>
                          handleUpdateProductOrderStatus(ord.id, e.target.value as any)
                        }
                        className="rounded border border-border bg-paper px-2.5 py-1 text-xs font-bold text-primary outline-none cursor-pointer"
                      >
                        <option value="Recebida">Recebida</option>
                        <option value="Confirmada">Confirmada</option>
                        <option value="Em preparação">Em preparação</option>
                        <option value="A caminho">A caminho</option>
                        <option value="Entregue">Entregue</option>
                        <option value="Cancelada">Cancelada</option>
                      </select>
                    </div>

                    <a
                      href={`https://wa.me/244${ord.customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                        `Olá ${ord.customerName}! Actualização da sua encomenda ${ord.id} na Resolve Express: Estado actual: ${ord.orderStatus}.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 transition"
                    >
                      <Icon name="MessageSquare" className="size-3.5" />
                      Notificar via WhatsApp
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Produtos do Marketplace Tab */}
      {tab === "products" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-black text-primary">
                Gestão Completa do Catálogo de Produtos (Loja & Praça)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Pesquisa, criação, edição, upload de imagens no Storage, stock e ativação sincronizados com public.products
              </p>
            </div>
            <Btn
              kind="action"
              onClick={() => {
                setProductFormError(null);
                setShowAddProduct(true);
              }}
            >
              <Icon name="Plus" className="size-4" />
              Adicionar Produto
            </Btn>
          </div>

          {/* Search, Origin & Status Filters */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-paper p-4 sm:grid-cols-12">
            <div className="sm:col-span-5 relative">
              <Icon name="Search" className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Pesquisar produto, vendedor, SKU ou descrição..."
                className={inputCls + " pl-9"}
              />
            </div>
            <div className="sm:col-span-3 flex gap-1">
              {(["ALL", "LOJA", "PRACA"] as const).map((orig) => (
                <button
                  key={orig}
                  type="button"
                  onClick={() => setProductOriginFilter(orig)}
                  className={`flex-1 rounded-xl px-2 py-2 text-xs font-bold transition cursor-pointer ${
                    productOriginFilter === orig
                      ? "bg-[#E6540F] text-white"
                      : "bg-mist text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {orig === "ALL" ? "Todos" : orig === "LOJA" ? "Loja Oficial" : "PRAÇA"}
                </button>
              ))}
            </div>
            <div className="sm:col-span-4 flex gap-1">
              {(["ALL", "ATIVO", "OCULTO"] as const).map((stFilter) => (
                <button
                  key={stFilter}
                  type="button"
                  onClick={() => setProductStatusFilter(stFilter)}
                  className={`flex-1 rounded-xl px-2 py-2 text-xs font-bold transition cursor-pointer ${
                    productStatusFilter === stFilter
                      ? "bg-primary text-primary-foreground"
                      : "bg-mist text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {stFilter === "ALL"
                    ? "Todos Estados"
                    : stFilter === "ATIVO"
                    ? "Ativos"
                    : "Desativados"}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setProductCatFilter("Todos")}
              className={`rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap transition ${
                productCatFilter === "Todos"
                  ? "bg-primary text-primary-foreground"
                  : "bg-mist text-muted-foreground hover:text-foreground"
              }`}
            >
              Todas Categorias ({store.products.length})
            </button>
            {PRODUCT_CATEGORIES.filter((c) => c !== "Todos").map((catName) => {
              const count = store.products.filter((p) => p.category === catName).length;
              return (
                <button
                  key={catName}
                  type="button"
                  onClick={() => setProductCatFilter(catName)}
                  className={`rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap transition ${
                    productCatFilter === catName
                      ? "bg-primary text-primary-foreground"
                      : "bg-mist text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {catName} ({count})
                </button>
              );
            })}
          </div>

          {/* Products Table/Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {store.products
              .filter((p) => {
                const matchCat =
                  productCatFilter === "Todos" || p.category === productCatFilter;
                const isPracaItem = Boolean(p.isPraca || p.sellerType === "PRACA_SELLER");
                const matchOrigin =
                  productOriginFilter === "ALL" ||
                  (productOriginFilter === "PRACA" ? isPracaItem : !isPracaItem);
                const matchStatus =
                  productStatusFilter === "ALL" ||
                  (productStatusFilter === "ATIVO"
                    ? p.available !== false
                    : p.available === false);
                const q = productSearch.trim().toLowerCase();
                const matchQuery =
                  !q ||
                  p.name.toLowerCase().includes(q) ||
                  (p.description || "").toLowerCase().includes(q) ||
                  (p.sellerName || "").toLowerCase().includes(q) ||
                  (p.sku || p.id).toLowerCase().includes(q);
                return matchCat && matchOrigin && matchStatus && matchQuery;
              })
              .map((prod) => (
                <div
                  key={prod.id}
                  className={`rounded-[var(--radius)] border bg-paper p-4 transition shadow-xs ${
                    prod.available ? "border-border" : "border-red-200 opacity-65"
                  }`}
                >
                  <div className={`relative mb-3 aspect-video w-full overflow-hidden rounded-[var(--radius)] ${
                    prod.imageFit === "contain"
                      ? "bg-gradient-to-b from-slate-100 to-slate-200 dark:from-slate-900 dark:to-slate-950 flex items-center justify-center p-1"
                      : "bg-mist"
                  }`}>
                    {prod.image?.trim() ? (
                      <img
                        src={prod.image.trim()}
                        alt={prod.name}
                        className={`size-full ${
                          prod.imageFit === "contain" ? "object-contain" : "object-cover object-center"
                        }`}
                      />
                    ) : (
                      <div className="size-full grid place-items-center">
                        <Icon name="Package" className="size-8 text-muted-foreground/35" />
                      </div>
                    )}
                    <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                          prod.isPraca || prod.sellerType === "PRACA_SELLER"
                            ? "bg-[#071B33] text-white"
                            : "bg-emerald-700 text-white"
                        }`}
                      >
                        {prod.isPraca || prod.sellerType === "PRACA_SELLER"
                          ? "PRAÇA"
                          : "LOJA"}
                      </span>
                      {prod.badge && (
                        <span className="rounded-full bg-action px-2 py-0.5 text-[10px] font-black text-action-ink">
                          {prod.badge}
                        </span>
                      )}
                      {!prod.available && (
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-black text-white">
                          Desativado
                        </span>
                      )}
                    </div>
                    <span
                      className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-black ${
                        prod.stock > 0 ? "bg-ok text-white" : "bg-red-600 text-white"
                      }`}
                    >
                      {prod.stock > 0 ? `Stock: ${prod.stock}` : "Esgotado"}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-action">
                        {prod.category}
                      </span>
                      {prod.sku && (
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {prod.sku}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-sm font-bold text-primary line-clamp-1">
                      {prod.name}
                    </h3>
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {prod.description}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Vendedor: <span className="font-semibold text-foreground">{prod.sellerName}</span>
                    </p>
                  </div>

                  <div className="my-3 flex items-baseline gap-2 border-t border-border pt-2">
                    <span className="font-display text-base font-black text-primary">
                      {kz(prod.promotionalPriceAOA || prod.priceAOA)}
                    </span>
                    {prod.promotionalPriceAOA && (
                      <span className="text-xs text-muted-foreground line-through">
                        {kz(prod.priceAOA)}
                      </span>
                    )}
                    <span className="text-[11px] text-muted-foreground">/{prod.unit}</span>
                  </div>

                  {/* Stock, Destaque, Edit and Delete Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isSaving || prod.stock <= 0}
                        onClick={() => handleUpdateStock(prod.id, -1)}
                        className="rounded border border-border px-1.5 py-0.5 font-bold hover:bg-mist disabled:opacity-40 cursor-pointer"
                        title="Diminuir stock"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleUpdateStock(prod.id, 5)}
                        className="rounded border border-border px-1.5 py-0.5 font-bold hover:bg-mist disabled:opacity-40 cursor-pointer"
                        title="Aumentar stock em 5"
                      >
                        +5
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleToggleFeaturedProduct(prod.id)}
                        className={`rounded px-1.5 py-0.5 text-[11px] font-bold transition flex items-center gap-0.5 cursor-pointer ${
                          (store.featuredProducts || []).includes(prod.id)
                            ? "bg-amber-100 text-amber-800 border border-amber-300"
                            : "border border-border text-muted-foreground hover:text-amber-600"
                        }`}
                        title="Destaque no Marketplace e Início"
                      >
                        <Icon
                          name="Star"
                          className={`size-3 ${
                            (store.featuredProducts || []).includes(prod.id)
                              ? "fill-amber-500 text-amber-500"
                              : ""
                          }`}
                        />
                        <span>Destaque</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleOpenEditProduct(prod)}
                        className="rounded border border-border px-2 py-0.5 text-xs font-bold hover:bg-mist transition flex items-center gap-1 cursor-pointer"
                        title="Editar produto"
                      >
                        <Icon name="Pencil" className="size-3" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleToggleProduct(prod.id)}
                        className={`rounded px-2 py-0.5 text-xs font-bold transition cursor-pointer ${
                          prod.available
                            ? "bg-mist text-foreground hover:bg-mist/80"
                            : "bg-ok text-white"
                        }`}
                      >
                        {prod.available ? "Desactivar" : "Activar"}
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleDeleteProduct(prod.id, prod.name)}
                        className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                        title="Eliminar produto"
                      >
                        <Icon name="Trash2" className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* Add Product Modal */}
          {showAddProduct && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-xl rounded-[var(--radius)] border border-border bg-paper p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <h3 className="font-display text-lg font-black text-primary">
                    Adicionar Novo Produto ao Catálogo
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddProduct(false)}
                    className="rounded p-1 hover:bg-mist text-muted-foreground"
                  >
                    <Icon name="X" className="size-5" />
                  </button>
                </div>

                <form onSubmit={handleCreateProduct} className="space-y-3 pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Destino / Canal">
                      <select
                        value={newProdIsPraca ? "PRACA" : "LOJA"}
                        onChange={(e) => setNewProdIsPraca(e.target.value === "PRACA")}
                        className={inputCls}
                      >
                        <option value="LOJA">Loja Oficial Resolve Express</option>
                        <option value="PRACA">PRAÇA Marketplace</option>
                      </select>
                    </Field>
                    <Field label="Condição">
                      <select
                        value={newProdCondition}
                        onChange={(e) => setNewProdCondition(e.target.value as "NOVO" | "USADO")}
                        className={inputCls}
                      >
                        <option value="NOVO">Novo</option>
                        <option value="USADO">Usado</option>
                      </select>
                    </Field>
                  </div>

                  <Field label="Nome do Produto *">
                    <input
                      type="text"
                      required
                      value={newProdName}
                      onChange={(e) => setNewProdName(e.target.value)}
                      placeholder="Ex.: Café de Angola Seleccionado 500g"
                      className={inputCls}
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    {newProdIsPraca ? (
                      <Field label="Categoria da Praça">
                        <select
                          value={newProdPracaCategoryId}
                          onChange={(e) => setNewProdPracaCategoryId(e.target.value)}
                          className={inputCls}
                        >
                          <option value="">Selecionar categoria da Praça</option>
                          {(store.pracaCategories || []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    ) : (
                      <Field label="Categoria da Loja">
                        <select
                          value={newProdCategory}
                          onChange={(e) => setNewProdCategory(e.target.value)}
                          className={inputCls}
                        >
                          {PRODUCT_CATEGORIES.filter((c) => c !== "Todos").map((cName) => (
                            <option key={cName} value={cName}>
                              {cName}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <Field label="Unidade">
                      <input
                        type="text"
                        value={newProdUnit}
                        onChange={(e) => setNewProdUnit(e.target.value)}
                        placeholder="Ex.: kg, garrafa, unid."
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Preço (AOA) *">
                      <input
                        type="number"
                        required
                        min={1}
                        value={newProdPrice}
                        onChange={(e) => setNewProdPrice(Number(e.target.value))}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Preço Promo (AOA)">
                      <input
                        type="number"
                        min={0}
                        value={newProdPromo || ""}
                        onChange={(e) =>
                          setNewProdPromo(e.target.value ? Number(e.target.value) : undefined)
                        }
                        placeholder="Opcional"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Stock Inicial *">
                      <input
                        type="number"
                        min={0}
                        value={newProdStock}
                        onChange={(e) => setNewProdStock(Number(e.target.value))}
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Vendedor / Loja">
                      <input
                        type="text"
                        value={newProdSeller}
                        onChange={(e) => setNewProdSeller(e.target.value)}
                        placeholder="Nome da empresa parceira"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="SKU / Código">
                      <input
                        type="text"
                        value={newProdSku}
                        onChange={(e) => setNewProdSku(e.target.value)}
                        placeholder="Ex.: REX-001"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Etiqueta / Badge">
                      <input
                        type="text"
                        value={newProdBadge}
                        onChange={(e) => setNewProdBadge(e.target.value)}
                        placeholder="Ex.: Novo, Oferta"
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Entrega (Local)">
                      <input
                        type="text"
                        value={newProdDeliveryLocation}
                        onChange={(e) => setNewProdDeliveryLocation(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Prazo Estimado">
                      <input
                        type="text"
                        value={newProdEstimatedDelivery}
                        onChange={(e) => setNewProdEstimatedDelivery(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Garantia">
                      <input
                        type="text"
                        value={newProdWarranty}
                        onChange={(e) => setNewProdWarranty(e.target.value)}
                        placeholder="Ex.: 6 meses"
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <ImageUploader
                    value={newProdImg}
                    onChange={setNewProdImg}
                    fitMode={newProdImgFit}
                    onFitModeChange={setNewProdImgFit}
                    assetCategory="products"
                    assetTitle={newProdName.trim() || undefined}
                    onAssetUploaded={(asset) =>
                      setNewProdAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                    }
                    label="Imagem do Produto"
                    helperText="Carregue uma foto do telemóvel/computador ou insira um link. Gravado em public-assets/super-admin/.../products."
                  />

                  <Field label="Descrição Detalhada">
                    <textarea
                      rows={2}
                      value={newProdDesc}
                      onChange={(e) => setNewProdDesc(e.target.value)}
                      placeholder="Descrição clara das características do artigo..."
                      className={inputCls + " py-2"}
                    />
                  </Field>

                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProdAvailable}
                        onChange={(e) => setNewProdAvailable(e.target.checked)}
                        className="size-4 accent-action"
                      />
                      Produto ativo e visível para venda
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProdFeatured}
                        onChange={(e) => setNewProdFeatured(e.target.checked)}
                        className="size-4 accent-action"
                      />
                      Destacar na página inicial
                    </label>
                  </div>

                  {productFormError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {productFormError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-3 border-t border-border">
                    <Btn
                      kind="ghost"
                      type="button"
                      onClick={() => {
                        setProductFormError(null);
                        setShowAddProduct(false);
                      }}
                    >
                      Cancelar
                    </Btn>
                    <Btn kind="action" type="submit" disabled={isSaving}>
                      {isSaving ? "A guardar..." : "Publicar Produto"}
                    </Btn>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Edit Product Modal */}
          {editingProduct && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-xl rounded-[var(--radius)] border border-border bg-paper p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <h3 className="font-display text-lg font-black text-primary">
                    Editar Produto: {editingProduct.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="rounded p-1 hover:bg-mist text-muted-foreground"
                  >
                    <Icon name="X" className="size-5" />
                  </button>
                </div>

                <form onSubmit={handleSaveEditProduct} className="space-y-3 pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Canal / Origem">
                      <select
                        value={
                          editingProduct.isPraca || editingProduct.sellerType === "PRACA_SELLER"
                            ? "PRACA"
                            : "LOJA"
                        }
                        onChange={(e) => {
                          const isP = e.target.value === "PRACA";
                          setEditingProduct({
                            ...editingProduct,
                            isPraca: isP,
                            sellerType: isP ? "PRACA_SELLER" : "COMPANY",
                          });
                        }}
                        className={inputCls}
                      >
                        <option value="LOJA">Loja Oficial Resolve Express</option>
                        <option value="PRACA">PRAÇA Marketplace</option>
                      </select>
                    </Field>
                    <Field label="Condição">
                      <select
                        value={editingProduct.condition || "NOVO"}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            condition: e.target.value as "NOVO" | "USADO",
                          })
                        }
                        className={inputCls}
                      >
                        <option value="NOVO">Novo</option>
                        <option value="USADO">Usado</option>
                      </select>
                    </Field>
                  </div>

                  <Field label="Nome do Produto">
                    <input
                      type="text"
                      required
                      value={editingProduct.name}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, name: e.target.value })
                      }
                      className={inputCls}
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    {editingProduct.isPraca || editingProduct.sellerType === "PRACA_SELLER" ? (
                      <Field label="Categoria da Praça">
                        <select
                          value={editingProduct.pracaCategoryId || ""}
                          onChange={(e) => {
                            const catObj = (store.pracaCategories || []).find(
                              (c) => c.id === e.target.value
                            );
                            setEditingProduct({
                              ...editingProduct,
                              pracaCategoryId: e.target.value || undefined,
                              category: catObj?.name || editingProduct.category,
                            });
                          }}
                          className={inputCls}
                        >
                          <option value="">{editingProduct.category || "Outra Categoria"}</option>
                          {(store.pracaCategories || []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    ) : (
                      <Field label="Categoria">
                        <select
                          value={editingProduct.category}
                          onChange={(e) =>
                            setEditingProduct({ ...editingProduct, category: e.target.value })
                          }
                          className={inputCls}
                        >
                          {PRODUCT_CATEGORIES.filter((c) => c !== "Todos").map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    <Field label="Unidade">
                      <input
                        type="text"
                        value={editingProduct.unit}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, unit: e.target.value })
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Preço Normal (AOA)">
                      <input
                        type="number"
                        required
                        min={1}
                        value={editingProduct.priceAOA}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            priceAOA: Number(e.target.value),
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Preço Promo (AOA)">
                      <input
                        type="number"
                        value={editingProduct.promotionalPriceAOA || ""}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            promotionalPriceAOA: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          })
                        }
                        placeholder="Opcional"
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Stock Atual">
                      <input
                        type="number"
                        min={0}
                        value={editingProduct.stock}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            stock: Number(e.target.value),
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Vendedor / Loja">
                      <input
                        type="text"
                        value={editingProduct.sellerName}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            sellerName: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field label="SKU / Referência">
                      <input
                        type="text"
                        value={editingProduct.sku || ""}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            sku: e.target.value || undefined,
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Etiqueta / Badge">
                      <input
                        type="text"
                        value={editingProduct.badge || ""}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            badge: e.target.value || undefined,
                          })
                        }
                        placeholder="Ex.: Mais Vendido"
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <Field label="Local Entrega">
                      <input
                        type="text"
                        value={editingProduct.deliveryLocation || ""}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            deliveryLocation: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Prazo Estimado">
                      <input
                        type="text"
                        value={editingProduct.estimatedDelivery || ""}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            estimatedDelivery: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Garantia">
                      <input
                        type="text"
                        value={editingProduct.warranty || ""}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            warranty: e.target.value || undefined,
                          })
                        }
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <ImageUploader
                    value={editingProduct.image}
                    onChange={(img) =>
                      setEditingProduct((prev) => (prev ? { ...prev, image: img } : prev))
                    }
                    fitMode={editingProduct.imageFit || "cover"}
                    onFitModeChange={(fit) =>
                      setEditingProduct((prev) => (prev ? { ...prev, imageFit: fit } : prev))
                    }
                    assetCategory="products"
                    assetTitle={editingProduct.name.trim() || undefined}
                    onAssetUploaded={(asset) =>
                      setEditProdAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                    }
                    label="Imagem do Produto"
                    helperText="Carregue uma foto do telemóvel/computador ou insira um link. Gravado em public-assets/super-admin/.../products."
                  />

                  <Field label="Descrição">
                    <textarea
                      rows={2}
                      value={editingProduct.description}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          description: e.target.value,
                        })
                      }
                      className={inputCls + " py-2"}
                    />
                  </Field>

                  <div className="flex flex-wrap gap-4 pt-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingProduct.available !== false}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            available: e.target.checked,
                            status: e.target.checked ? "ATIVO" : "OCULTO",
                          })
                        }
                        className="size-4 accent-action"
                      />
                      Produto ativo e visível para compra
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={(store.featuredProducts || []).includes(editingProduct.id)}
                        onChange={() => handleToggleFeaturedProduct(editingProduct.id)}
                        className="size-4 accent-action"
                      />
                      Destacar na página inicial e topo da loja
                    </label>
                  </div>

                  {productFormError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {productFormError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-3 border-t border-border">
                    <Btn
                      kind="ghost"
                      type="button"
                      onClick={() => {
                        setProductFormError(null);
                        setEditingProduct(null);
                      }}
                    >
                      Cancelar
                    </Btn>
                    <Btn kind="action" type="submit" disabled={isSaving}>
                      {isSaving ? "A guardar..." : "Guardar Alterações"}
                    </Btn>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Empresas Parceiras Tab */}
      {tab === "partners" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-black text-primary">
                Registo e Aprovação de Empresas Parceiras
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Validação cadastral de estabelecimentos e fornecedores em Angola
              </p>
            </div>
            <span className="rounded-full bg-mist px-3 py-1 text-xs font-bold text-primary">
              {store.registeredPartners.filter((p) => p.status === "Aprovado").length} Aprovadas ·{" "}
              {store.registeredPartners.filter((p) => p.status === "Pendente").length} Pendentes
            </span>
          </div>

          {store.registeredPartners.length === 0 ? (
            <Empty
              icon="Building2"
              title="Nenhuma empresa parceira registada"
              text='Novos registos submetidos em "Sou uma Empresa Parceira" aparecerão aqui para verificação e aprovação.'
            >
              <Btn kind="action" onClick={() => go("/cadastro/empresa")}>
                Registar Primeira Empresa Parceira
              </Btn>
            </Empty>
          ) : (
            <div className="space-y-4">
              {store.registeredPartners.map((company) => (
                <div
                  key={company.id}
                  className="rounded-[var(--radius)] border border-border bg-paper p-5 shadow-xs transition hover:border-action/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-lg font-black text-primary">
                          {company.commercialName}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            company.status === "Aprovado"
                              ? "bg-ok/15 text-ok"
                              : company.status === "Rejeitado"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {company.status}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Razão Social: {company.socialReason} · NIF: <span className="font-mono font-bold text-foreground">{company.nif}</span>
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="rounded-full bg-mist px-2.5 py-1 text-xs font-bold text-primary">
                        {company.activityCategory}
                      </span>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Registo: {new Date(company.createdAt).toLocaleDateString("pt-PT")}
                      </p>
                    </div>
                  </div>

                  <div className="my-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3 bg-mist/30 p-3 rounded-[var(--radius)]">
                    <div>
                      <span className="font-bold text-primary block">Responsável / Gerência:</span>
                      <p className="text-foreground">{company.manager}</p>
                      <a
                        href={`https://wa.me/244${company.phone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-action font-semibold hover:underline inline-flex items-center gap-1 mt-0.5"
                      >
                        <Icon name="Phone" className="size-3" />
                        {company.phone}
                      </a>
                    </div>
                    <div>
                      <span className="font-bold text-primary block">Localização / Sede:</span>
                      <p className="text-foreground">{company.address}</p>
                      <p className="text-muted-foreground">{company.municipio}, {company.province}</p>
                    </div>
                    <div>
                      <span className="font-bold text-primary block">Email Institucional:</span>
                      <p className="text-foreground">{company.email}</p>
                    </div>
                  </div>

                  {company.description && (
                    <p className="my-2 text-xs text-muted-foreground italic">
                      "{company.description}"
                    </p>
                  )}

                  {/* Approval Actions */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <span className="text-xs text-muted-foreground">
                      ID do Registo: <span className="font-mono">{company.id}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      {company.status !== "Aprovado" && (
                        <Btn
                          kind="action"
                          className="min-h-9 px-3 text-xs"
                          onClick={() => handleApprovePartner(company.id)}
                        >
                          <Icon name="Check" className="size-3.5" />
                          Aprovar Empresa Parceira
                        </Btn>
                      )}
                      {company.status !== "Rejeitado" && (
                        <button
                          type="button"
                          onClick={() => handleRejectPartner(company.id)}
                          className="rounded border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 transition"
                        >
                          Rejeitar
                        </button>
                      )}
                      <a
                        href={`https://wa.me/244${company.phone.replace(/\D/g, "")}?text=${encodeURIComponent(
                          `Olá ${company.manager}! Entramos em contacto da administração da Resolve Express Huambo relativamente ao registo da ${company.commercialName}.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-border px-3 py-1.5 text-xs font-semibold hover:bg-mist transition"
                      >
                        <Icon name="MessageSquare" className="size-3" />
                        WhatsApp
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ticket Reply Modal */}
      {replyTicketId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-[var(--radius)] border border-border bg-paper p-6 shadow-xl">
            <h3 className="font-display text-xl font-bold text-primary">
              Responder ao Chamado de Suporte
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              Ticket {replyTicketId}. A resposta aparecerá no Portal do Cliente.
            </p>

            <div className="my-4">
              <Field label="Mensagem da Resposta">
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Escreva a resposta e solução para o cliente..."
                  className={inputCls + " py-2"}
                />
              </Field>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Btn kind="ghost" onClick={() => setReplyTicketId(null)}>
                Cancelar
              </Btn>
              <Btn
                kind="action"
                onClick={handleSendTicketReply}
                disabled={!replyText.trim()}
              >
                Enviar Resposta
              </Btn>
            </div>
          </div>
        </div>
      )}

      {/* Admin Data Reset Confirmation Modal */}
      {resetModalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-[var(--radius)] border border-red-300 bg-paper p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                  Confirmação Definitiva
                </span>
                <h3 className="font-display text-lg font-black text-primary">
                  {resetModalMode === "ZERAR_TUDO_SUPABASE"
                    ? "Zerar Todos os Módulos e Produtos"
                    : "Zerar Dados de Demonstração das Telas"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetModalMode(null);
                  setResetConfirmInput("");
                }}
                className="rounded p-1 hover:bg-mist text-muted-foreground"
              >
                <Icon name="X" className="size-4" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {resetModalMode === "ZERAR_TUDO_SUPABASE"
                ? "Esta ação apaga no Supabase todos os dados de demonstração, produtos SQL, reservas, encomendas, carteiras, parceiros, funcionários, contratos B2B, cupons, tickets de suporte, importação, intermediação e Praça. As contas de login e identidade visual permanecem intactas."
                : "Esta ação apaga no Supabase todos os registos dos módulos de demonstração (Cartões Virtuais, Importação, Empresas Parceiras, Candidaturas, Funcionários, Contratos B2B, Cupons, Tickets de Suporte, Ocorrências, Intermediação e Praça) e aguarda apenas novos registos adicionados pela equipa."}
            </p>

            {resetFeedback && !resetFeedback.ok && (
              <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
                {resetFeedback.message}
              </div>
            )}

            <Field
              label={`Escreva exatamente ${resetModalMode} para confirmar`}
            >
              <input
                type="text"
                value={resetConfirmInput}
                onChange={(e) => setResetConfirmInput(e.target.value)}
                placeholder={resetModalMode}
                className={inputCls + " font-mono"}
              />
            </Field>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Btn
                kind="ghost"
                type="button"
                onClick={() => {
                  setResetModalMode(null);
                  setResetConfirmInput("");
                }}
              >
                Cancelar
              </Btn>
              <Btn
                kind="action"
                type="button"
                disabled={resetBusy || resetConfirmInput.trim() !== resetModalMode}
                onClick={handleExecuteAdminReset}
                className="bg-red-600 hover:bg-red-700"
              >
                {resetBusy ? "A zerar no Supabase..." : "Confirmar Limpeza"}
              </Btn>
            </div>
          </div>
        </div>
      )}

      {/* Add Service Modal */}
      {showAddService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-[var(--radius)] border border-border bg-paper p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-display text-lg font-black text-primary">
                Adicionar Novo Serviço ao Catálogo
              </h3>
              <button
                type="button"
                onClick={() => setShowAddService(false)}
                className="rounded p-1 hover:bg-mist text-muted-foreground"
              >
                <Icon name="X" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleCreateService} className="space-y-3 pt-3">
              <Field label="Nome do Serviço">
                <input
                  type="text"
                  required
                  value={newSvcName}
                  onChange={(e) => setNewSvcName(e.target.value)}
                  placeholder="Ex.: Apoio Escolar e Explicação"
                  className={inputCls}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Departamento / Categoria">
                  <select
                    value={newSvcCategory}
                    onChange={(e) => setNewSvcCategory(e.target.value)}
                    className={inputCls}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name.replace("Resolve ", "")}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Unidade de Cobrança">
                  <input
                    type="text"
                    value={newSvcUnit}
                    onChange={(e) => setNewSvcUnit(e.target.value)}
                    placeholder="divisão, hora, visita, mês"
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Preço Inicial (AOA)">
                  <input
                    type="number"
                    min={0}
                    value={newSvcPrice}
                    onChange={(e) => setNewSvcPrice(Number(e.target.value))}
                    className={inputCls}
                  />
                </Field>
                <Field label="Prestador Responsável">
                  <select
                    value={newSvcProvider}
                    onChange={(e) => setNewSvcProvider(e.target.value as any)}
                    className={inputCls}
                  >
                    {Object.entries(PROVIDERS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <ImageUploader
                value={newSvcImg}
                onChange={setNewSvcImg}
                fitMode={newSvcImgFit}
                onFitModeChange={setNewSvcImgFit}
                assetCategory="services"
                assetTitle={newSvcName.trim() || undefined}
                onAssetUploaded={(asset) =>
                  setNewSvcAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                }
                label="Imagem do Serviço"
                helperText="Upload por ficheiro ou link. Gravado em public-assets/super-admin/.../services."
              />

              <Field label="Descrição Detalhada do Serviço">
                <textarea
                  rows={2}
                  value={newSvcDesc}
                  onChange={(e) => setNewSvcDesc(e.target.value)}
                  placeholder="Explique o que inclui o serviço, método de trabalho e garantia..."
                  className={inputCls + " py-2"}
                />
              </Field>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="newSvcFeat"
                  checked={newSvcFeatured}
                  onChange={(e) => setNewSvcFeatured(e.target.checked)}
                  className="size-4 accent-action"
                />
                <label htmlFor="newSvcFeat" className="text-xs font-bold text-primary cursor-pointer">
                  ⭐ Destacar este serviço (aparece na secção de Serviços em Destaque)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Btn kind="ghost" type="button" onClick={() => setShowAddService(false)}>
                  Cancelar
                </Btn>
                <Btn kind="action" type="submit">
                  Guardar Serviço
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Service Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-[var(--radius)] border border-border bg-paper p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-display text-lg font-black text-primary">
                Editar Serviço: {editingService.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="rounded p-1 hover:bg-mist text-muted-foreground"
              >
                <Icon name="X" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditService} className="space-y-3 pt-3">
              <Field label="Nome do Serviço">
                <input
                  type="text"
                  required
                  value={editSvcName}
                  onChange={(e) => setEditSvcName(e.target.value)}
                  className={inputCls}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Departamento">
                  <select
                    value={editSvcCategory}
                    onChange={(e) => setEditSvcCategory(e.target.value)}
                    className={inputCls}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name.replace("Resolve ", "")}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Unidade">
                  <input
                    type="text"
                    value={editSvcUnit}
                    onChange={(e) => setEditSvcUnit(e.target.value)}
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Preço Inicial (AOA)">
                  <input
                    type="number"
                    min={0}
                    value={editSvcPrice ?? ""}
                    onChange={(e) =>
                      setEditSvcPrice(e.target.value ? Number(e.target.value) : null)
                    }
                    placeholder="Sob orçamento"
                    className={inputCls}
                  />
                </Field>
                <Field label="Prestador">
                  <select
                    value={editSvcProvider}
                    onChange={(e) => setEditSvcProvider(e.target.value as any)}
                    className={inputCls}
                  >
                    {Object.entries(PROVIDERS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <ImageUploader
                value={editSvcImg}
                onChange={setEditSvcImg}
                fitMode={editSvcImgFit}
                onFitModeChange={setEditSvcImgFit}
                assetCategory="services"
                assetTitle={editSvcName.trim() || undefined}
                onAssetUploaded={(asset) =>
                  setEditSvcAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                }
                label="Imagem do Serviço"
                helperText="Upload por ficheiro ou link. Gravado em public-assets/super-admin/.../services."
              />

              <Field label="Descrição">
                <textarea
                  rows={2}
                  value={editSvcDesc}
                  onChange={(e) => setEditSvcDesc(e.target.value)}
                  className={inputCls + " py-2"}
                />
              </Field>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="editSvcFeat"
                  checked={editSvcFeatured}
                  onChange={(e) => setEditSvcFeatured(e.target.checked)}
                  className="size-4 accent-action"
                />
                <label htmlFor="editSvcFeat" className="text-xs font-bold text-primary cursor-pointer">
                  ⭐ Destacar este serviço na página inicial e topo do catálogo
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Btn kind="ghost" type="button" onClick={() => setEditingService(null)}>
                  Cancelar
                </Btn>
                <Btn kind="action" type="submit">
                  Guardar Alterações
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Gestão da Praça Tab */}
      {tab === "praca" && (
        <PracaAdminSection
          liveProductOrders={adminMetrics.productOrders}
          liveProducts={adminMetrics.products}
          supabaseLoading={adminDataLoading}
          supabaseError={adminDataError}
          onRefreshSupabase={() => refreshAdminData()}
        />
      )}

      {/* Gestão de Importação & Cartões Tab */}
      {tab === "importacao" && <ImportAdminSection />}

      {/* Gestão de Intermediário Tab */}
      {tab === "intermediario" && <IntermediarioAdminSection />}

      {/* Edit Department Modal (Super Admin) */}
      {editingDepartment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-[var(--radius)] border border-border bg-paper p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-action">
                  Super Admin
                </span>
                <h3 className="font-display text-lg font-black text-primary">
                  Editar Departamento: {editingDepartment.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingDepartment(null)}
                className="rounded p-1 hover:bg-mist text-muted-foreground"
              >
                <Icon name="X" className="size-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartment} className="space-y-4 pt-3">
              <Field label="Nome Oficial do Departamento">
                <input
                  type="text"
                  required
                  value={editingDepartment.name}
                  onChange={(e) =>
                    setEditingDepartment({ ...editingDepartment, name: e.target.value })
                  }
                  placeholder="Ex.: Resolve Casa"
                  className={inputCls}
                />
              </Field>

              <Field label="Descrição Curta / Subtítulo">
                <input
                  type="text"
                  required
                  value={editingDepartment.short}
                  onChange={(e) =>
                    setEditingDepartment({ ...editingDepartment, short: e.target.value })
                  }
                  placeholder="Ex.: Limpeza, engomadoria e organização residencial"
                  className={inputCls}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Ícone Lucide">
                  <input
                    type="text"
                    value={editingDepartment.icon}
                    onChange={(e) =>
                      setEditingDepartment({ ...editingDepartment, icon: e.target.value })
                    }
                    placeholder="Ex.: Sparkles, Shirt, Utensils, Wrench"
                    className={inputCls}
                  />
                </Field>
                <div className="flex flex-col justify-end">
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-mist text-xs">
                    <span className="text-muted-foreground">Prévia:</span>
                    <div className="size-7 rounded-md bg-action/10 text-action grid place-items-center">
                      <Icon name={editingDepartment.icon || "Sparkles"} className="size-4" />
                    </div>
                    <span className="font-bold text-primary truncate">
                      {editingDepartment.icon || "Sparkles"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Upload de Imagem por Input e Link com Adaptação de Tamanho */}
              <ImageUploader
                value={editingDepartment.image}
                onChange={(img) =>
                  setEditingDepartment((prev) => (prev ? { ...prev, image: img } : prev))
                }
                fitMode={editingDepartment.imageFit}
                onFitModeChange={(fit) =>
                  setEditingDepartment((prev) => (prev ? { ...prev, imageFit: fit } : prev))
                }
                assetCategory="general"
                assetTitle={editingDepartment.name.trim() || undefined}
                onAssetUploaded={(asset) =>
                  setDeptAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                }
                label="Imagem de Capa do Departamento"
                helperText="O sistema adapta esta imagem automaticamente para cabeçalhos, banners da Home e grelhas de serviços."
              />

              <div className="flex items-center justify-between pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => handleResetDepartment(editingDepartment.id)}
                  className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1"
                >
                  <Icon name="RotateCcw" className="size-3.5" />
                  Restaurar Padrão
                </button>
                <div className="flex items-center gap-2">
                  <Btn kind="ghost" type="button" onClick={() => setEditingDepartment(null)}>
                    Cancelar
                  </Btn>
                  <Btn kind="action" type="submit">
                    Guardar Departamento
                  </Btn>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Adicionar / Editar Banner do Hero (Super Admin) */}
      {showAddHeroBanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="my-8 w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-paper p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-lg bg-action/10 text-action grid place-items-center">
                  <Icon name="Image" className="size-4" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-primary">
                    {editingHeroBanner ? "Editar Banner do Hero" : "Adicionar Novo Banner ao Hero"}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Altere os textos, imagens (computador e celular) e botões de destaque do carrossel principal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHeroFormAssetRef(null);
                  setHeroFormMobileAssetRef(null);
                  setHeroFormError(null);
                  setShowAddHeroBanner(false);
                  setEditingHeroBanner(null);
                }}
                className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-mist cursor-pointer"
              >
                <Icon name="X" className="size-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveHeroBanner();
              }}
              className="space-y-4"
            >
              {/* Presets Rápidos de Visibilidade */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-mist/60 border border-border">
                <div>
                  <p className="text-xs font-bold text-primary">Predefinições Rápidas de Visibilidade</p>
                  <p className="text-[11px] text-muted-foreground">
                    Escolha se deseja um banner informativo completo ou apenas uma imagem limpa desenhada
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHeroFormShowEyebrow(true);
                      setHeroFormShowBadge(true);
                      setHeroFormShowTitle(true);
                      setHeroFormShowDesc(true);
                      setHeroFormShowButtons(true);
                      setHeroFormShowPrimaryBtn(true);
                      setHeroFormShowSecondaryBtn(true);
                      setHeroFormShowFooterText(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-paper border border-border text-primary hover:bg-white shadow-2xs cursor-pointer"
                  >
                    <Icon name="Eye" className="size-3 text-ok" />
                    Mostrar Tudo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeroFormShowEyebrow(false);
                      setHeroFormShowBadge(false);
                      setHeroFormShowTitle(false);
                      setHeroFormShowDesc(false);
                      setHeroFormShowButtons(false);
                      setHeroFormShowPrimaryBtn(false);
                      setHeroFormShowSecondaryBtn(false);
                      setHeroFormShowFooterText(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 shadow-2xs cursor-pointer"
                  >
                    <Icon name="EyeOff" className="size-3 text-amber-600" />
                    Ocultar Todos (Imagem Pura)
                  </button>
                </div>
              </div>

              {/* Interruptores / Checkboxes de Visibilidade Detalhada */}
              <div className="rounded-xl border border-border p-3.5 bg-paper space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  Controlo de Visibilidade dos Elementos
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-mist">
                    <input
                      type="checkbox"
                      checked={heroFormShowEyebrow && heroFormShowBadge}
                      onChange={(e) => {
                        setHeroFormShowEyebrow(e.target.checked);
                        setHeroFormShowBadge(e.target.checked);
                      }}
                      className="size-4 rounded text-action focus:ring-action cursor-pointer"
                    />
                    <span className="font-semibold text-foreground">Exibir Tag Superior e Badge</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-mist">
                    <input
                      type="checkbox"
                      checked={heroFormShowTitle}
                      onChange={(e) => setHeroFormShowTitle(e.target.checked)}
                      className="size-4 rounded text-action focus:ring-action cursor-pointer"
                    />
                    <span className="font-semibold text-foreground">Exibir Título Principal</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-mist">
                    <input
                      type="checkbox"
                      checked={heroFormShowDesc}
                      onChange={(e) => setHeroFormShowDesc(e.target.checked)}
                      className="size-4 rounded text-action focus:ring-action cursor-pointer"
                    />
                    <span className="font-semibold text-foreground">Exibir Descrição / Texto Central</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-mist">
                    <input
                      type="checkbox"
                      checked={heroFormShowButtons}
                      onChange={(e) => setHeroFormShowButtons(e.target.checked)}
                      className="size-4 rounded text-action focus:ring-action cursor-pointer"
                    />
                    <span className="font-semibold text-foreground">Exibir Bloco de Botões e Links</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer p-1.5 rounded-lg hover:bg-mist sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={heroFormShowFooterText}
                      onChange={(e) => setHeroFormShowFooterText(e.target.checked)}
                      className="size-4 rounded text-action focus:ring-action cursor-pointer"
                    />
                    <span className="font-semibold text-foreground">
                      Exibir Texto de Apoio entre os botões e links
                    </span>
                  </label>
                </div>
              </div>

              {/* Eyebrow & Badge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field
                  label="Tag Superior (Eyebrow)"
                  hint="Ex: Serviços ao Domicílio, Loja e Produtos"
                >
                  <input
                    type="text"
                    value={heroFormEyebrow}
                    onChange={(e) => setHeroFormEyebrow(e.target.value)}
                    className={inputCls}
                    placeholder="Serviços ao Domicílio"
                  />
                </Field>

                <Field label="Badge de Destaque" hint="Ex: Huambo · Equipa Verificada">
                  <input
                    type="text"
                    value={heroFormBadge}
                    onChange={(e) => setHeroFormBadge(e.target.value)}
                    className={inputCls}
                    placeholder="Huambo · Equipa Verificada"
                  />
                </Field>
              </div>

              {/* Title & Highlight */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Início do Título" hint="Parte inicial em texto branco">
                  <input
                    type="text"
                    value={heroFormTitleStart}
                    onChange={(e) => setHeroFormTitleStart(e.target.value)}
                    className={inputCls}
                    placeholder="Tu cuidas da tua vida."
                  />
                </Field>

                <Field label="Texto em Destaque (Laranja)" hint="Parte enfatizada com a cor da marca">
                  <input
                    type="text"
                    value={heroFormTitleHighlight}
                    onChange={(e) => setHeroFormTitleHighlight(e.target.value)}
                    className={inputCls}
                    placeholder="Nós cuidamos do resto!"
                  />
                </Field>
              </div>

              {/* Description */}
              <Field label="Descrição Completa do Banner" hint="Texto explicativo entre o título e os botões">
                <textarea
                  rows={2}
                  value={heroFormDesc}
                  onChange={(e) => setHeroFormDesc(e.target.value)}
                  className={inputCls}
                  placeholder="Serviços de limpeza, canalização, reparações e apoio ao domicílio com rapidez e confiança."
                />
              </Field>

              {/* Primary Button */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Texto do Botão Principal" hint="Ex: Explorar serviços">
                  <input
                    type="text"
                    value={heroFormPrimaryBtn}
                    onChange={(e) => setHeroFormPrimaryBtn(e.target.value)}
                    className={inputCls}
                    placeholder="Explorar serviços"
                  />
                </Field>

                <Field label="Link / Destino do Botão Principal" hint="Ex: /servicos ou /produtos">
                  <input
                    type="text"
                    value={heroFormPrimaryTo}
                    onChange={(e) => setHeroFormPrimaryTo(e.target.value)}
                    className={inputCls}
                    placeholder="/servicos"
                  />
                </Field>
              </div>

              {/* Secondary Button */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Texto do Botão Secundário" hint="Ex: Solicitar um serviço">
                  <input
                    type="text"
                    value={heroFormSecondaryBtn}
                    onChange={(e) => setHeroFormSecondaryBtn(e.target.value)}
                    className={inputCls}
                    placeholder="Solicitar um serviço"
                  />
                </Field>

                <Field label="Link / Destino do Botão Secundário" hint="Ex: /servicos ou /contactos">
                  <input
                    type="text"
                    value={heroFormSecondaryTo}
                    onChange={(e) => setHeroFormSecondaryTo(e.target.value)}
                    className={inputCls}
                    placeholder="/servicos"
                  />
                </Field>
              </div>

              {/* Texto Complementar entre/abaixo dos botões e links */}
              <Field
                label="Texto de Apoio / Detalhe Adicional (entre os botões e links)"
                hint="Frase de confiança exibida junto aos botões. Ex: 'Atendimento rápido ao domicílio em todo o Huambo'"
              >
                <input
                  type="text"
                  value={heroFormFooterText}
                  onChange={(e) => setHeroFormFooterText(e.target.value)}
                  className={inputCls}
                  placeholder="Atendimento rápido ao domicílio em toda a província do Huambo"
                />
              </Field>

              {/* Desktop & Mobile Image Uploaders */}
              <div className="rounded-xl border border-border bg-mist/30 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                      Imagens do Banner (Computador &amp; Celular)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Defina uma imagem horizontal para computador e, se desejar, uma versão própria para celular.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-border bg-paper p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Icon name="Monitor" className="size-3.5 text-action" />
                      <span>Computador (Desktop)</span>
                    </div>
                    <ImageUploader
                      value={heroFormImage}
                      onChange={(img) => setHeroFormImage(img)}
                      fitMode={heroFormImageFit}
                      onFitModeChange={(fit) => setHeroFormImageFit(fit)}
                      assetCategory="banners"
                      assetTitle={`${heroFormTitleStart} ${heroFormTitleHighlight} (Desktop)`.trim() || "Hero Banner Desktop"}
                      onAssetUploaded={(asset) =>
                        setHeroFormAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                      }
                      label="Imagem para Computador (Upload ou Link)"
                      helperText="Recomendado formato horizontal (1920×650 px) para ecrãs grandes."
                      aspectRatio="video"
                    />
                  </div>

                  <div className="rounded-xl border border-border bg-paper p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Icon name="Smartphone" className="size-3.5 text-action" />
                      <span>Celular (Mobile)</span>
                    </div>
                    <ImageUploader
                      value={heroFormMobileImage}
                      onChange={(img) => setHeroFormMobileImage(img)}
                      fitMode={heroFormMobileImageFit}
                      onFitModeChange={(fit) => setHeroFormMobileImageFit(fit)}
                      assetCategory="banners"
                      assetTitle={`${heroFormTitleStart} ${heroFormTitleHighlight} (Celular)`.trim() || "Hero Banner Celular"}
                      onAssetUploaded={(asset) =>
                        setHeroFormMobileAssetRef(buildAssetReference(asset, asset.public_url || undefined))
                      }
                      label="Imagem para Celular (Upload ou Link)"
                      helperText="Opcional: imagem otimizada para telemóveis. Se vazio, usa a de computador."
                      aspectRatio="square"
                    />
                  </div>
                </div>
              </div>

              {/* Active Toggle */}
              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={heroFormActive}
                  onChange={(e) => setHeroFormActive(e.target.checked)}
                  className="size-4 rounded text-action focus:ring-action cursor-pointer"
                />
                <span className="text-xs font-semibold text-primary">
                  Manter este slide ativo e visível no carrossel da Home
                </span>
              </label>

              {heroFormError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {heroFormError}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Btn
                  kind="ghost"
                  type="button"
                  onClick={() => {
                    setHeroFormAssetRef(null);
                    setHeroFormMobileAssetRef(null);
                    setHeroFormError(null);
                    setShowAddHeroBanner(false);
                    setEditingHeroBanner(null);
                  }}
                >
                  Cancelar
                </Btn>
                <Btn kind="action" type="submit" disabled={isSaving}>
                  <Icon name="Check" className="size-4" />
                  {isSaving
                    ? "A guardar..."
                    : editingHeroBanner
                    ? "Guardar Alterações"
                    : "Adicionar Banner"}
                </Btn>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
