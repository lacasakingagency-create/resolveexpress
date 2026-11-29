import { useState, useRef, useEffect } from "react";
import { Icon, go, Btn } from "./kit";
import { LOCATIONS, LEGAL_DOCS } from "../lib/data";
import { useStore, getSupportContactInfo, type CurrencyCode, type LanguageCode } from "../lib/store";
import { useI18n } from "../lib/i18n";
import { useAuth } from "../lib/AuthContext";

export const Wordmark = ({ light }: { light?: boolean }) => {
  const [store] = useStore();
  const logoSrc =
    store.customLogo && store.customLogo.trim()
      ? store.customLogo.trim()
      : "/assets/aistudio/file_0000000077e8820eae7db33507894d75_a4e26357.png";

  return (
    <button
      type="button"
      onClick={() => go("/")}
      className="flex items-center gap-2 text-left group transition-transform active:scale-95 cursor-pointer shrink-0"
      aria-label="Resolve Express, início"
    >
      <img
        src={logoSrc}
        alt="RESOLVE EXPRESS"
        className={
          "h-9 sm:h-11 w-auto max-w-[155px] sm:max-w-[185px] object-contain transition-opacity group-hover:opacity-95 " +
          (light ? "bg-white px-2.5 py-1 rounded-xl shadow-xs" : "")
        }
      />
    </button>
  );
};

export function LocationPicker({ compact }: { compact?: boolean }) {
  const [store, setStore] = useStore();
  const { t } = useI18n();
  const loc = store.location || "huambo";
  return (
    <label
      className={
        "relative flex items-center gap-2 border pr-2 pl-3 " +
        (compact
          ? "min-h-9 rounded-full border-white/30 bg-white text-primary shadow-xs"
          : "min-h-12 rounded-[var(--radius)] border-border bg-paper text-foreground")
      }
    >
      <Icon name="MapPin" className="size-4 shrink-0 text-action" />
      <span className="sr-only">{t("nav_location")}</span>
      <select
        value={loc}
        onChange={(e) => setStore(() => ({ location: e.target.value }))}
        className="w-full cursor-pointer appearance-none bg-transparent pr-6 text-xs sm:text-sm font-bold text-primary outline-none"
      >
        {LOCATIONS.map((l) => (
          <option key={l.id} value={l.id} disabled={!l.active} className="text-primary bg-white font-medium">
            {l.name}
            {l.active ? "" : ` · ${t("nav_coming_soon")}`}
          </option>
        ))}
      </select>
      <Icon
        name="ChevronDown"
        className="pointer-events-none absolute right-2 size-3.5 text-muted-foreground"
      />
    </label>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
}: {
  icon: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs text-primary hover:bg-mist hover:text-action transition cursor-pointer text-left"
    >
      <Icon name={icon} className="size-3.5 text-muted-foreground shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}

export function ProfileMenu({ onNav }: { onNav?: (path: string) => void }) {
  const [store] = useStore();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const user = store.currentUser;

  const handleMouseEnter = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setOpen(true);
  };

  const handleMouseLeave = () => {
    timeoutRef.current = setTimeout(() => {
      setOpen(false);
    }, 250);
  };

  const navigate = (path: string) => {
    setOpen(false);
    if (onNav) onNav(path);
    else go(path);
  };

  const handleLogout = async () => {
    setOpen(false);
    await signOut();
    if (onNav) onNav("/entrar");
    else go("/entrar");
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const initials = user?.name
    ? user.name
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "RX";

  const getRoleBadge = () => {
    if (!user) return null;
    switch (user.role) {
      case "CUSTOMER":
        return { label: t("role_customer"), color: "bg-action/20 text-action-text border-action/30" };
      case "SELLER":
        return { label: t("role_seller"), color: "bg-emerald-100 text-emerald-800 border-emerald-300" };
      case "AFFILIATE":
        return { label: t("role_affiliate"), color: "bg-indigo-100 text-indigo-800 border-indigo-300" };
      case "EMPLOYEE":
        return { label: t("role_employee"), color: "bg-blue-100 text-blue-700 border-blue-200" };
      case "PARTNER":
      case "BUSINESS_PARTNER":
        return { label: t("role_partner"), color: "bg-amber-100 text-amber-700 border-amber-200" };
      case "PROFESSIONAL":
        return { label: t("role_professional"), color: "bg-emerald-100 text-emerald-700 border-emerald-200" };
      case "OPERATIONS":
        return { label: t("role_operations"), color: "bg-blue-100 text-blue-800 border-blue-300" };
      case "CUSTOMER_SUPPORT":
        return { label: t("role_support"), color: "bg-teal-100 text-teal-800 border-teal-300" };
      case "ADMIN":
        return { label: t("role_admin"), color: "bg-red-100 text-red-700 border-red-200" };
      case "SUPER_ADMIN":
        return { label: t("role_super_admin"), color: "bg-purple-100 text-purple-700 border-purple-200" };
      default:
        return { label: t("role_user"), color: "bg-mist text-primary border-border" };
    }
  };

  const badge = getRoleBadge();

  if (!user) return null;

  const firstName = user.name?.trim().split(/\s+/)[0] || "Perfil";

  return (
    <div
      ref={menuRef}
      className="relative shrink-0"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Botão de Perfil no Canto Superior Direito */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Menu de perfil do utilizador"
        className="flex items-center gap-2 rounded-full bg-white/15 pl-1 pr-2.5 py-1 text-white border border-white/30 transition hover:bg-white hover:text-primary cursor-pointer focus:outline-none whitespace-nowrap shrink-0"
      >
        <div
          className={
            "relative flex size-8 items-center justify-center rounded-full border border-white/80 transition-all shadow-xs shrink-0 " +
            (user.role === "CUSTOMER"
              ? "bg-primary text-white"
              : user.role === "EMPLOYEE"
              ? "bg-blue-700 text-white"
              : user.role === "PARTNER" || user.role === "BUSINESS_PARTNER"
              ? "bg-amber-700 text-white"
              : user.role === "PROFESSIONAL"
              ? "bg-emerald-700 text-white"
              : user.role === "OPERATIONS"
              ? "bg-sky-700 text-white"
              : user.role === "CUSTOMER_SUPPORT"
              ? "bg-teal-700 text-white"
              : "bg-red-700 text-white")
          }
        >
          {user?.avatar && typeof user.avatar === "string" && user.avatar.trim() ? (
            <img
              src={user.avatar.trim()}
              alt={user.name || "Utilizador"}
              className="size-full rounded-full object-cover"
            />
          ) : (
            <span className="text-[11px] font-black tracking-tight">{initials}</span>
          )}
        </div>
        <span className="hidden sm:inline text-xs font-bold max-w-[96px] truncate">
          {firstName}
        </span>
        <Icon name="ChevronDown" className="size-3.5 opacity-80 shrink-0" />
      </button>

      {/* Menu Suspenso */}
      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-72 rounded-2xl border border-border bg-paper p-3 shadow-2xl text-left animate-in fade-in slide-in-from-top-2 duration-150">
          {user ? (
            <>
              {/* Cabeçalho com dados do Utilizador */}
              <div className="flex items-center gap-3 border-b border-border pb-3 mb-2 px-1">
                <div className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary font-black text-sm">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-primary">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{user.email || user.phone}</p>
                  {badge && (
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.color}`}
                    >
                      {badge.label}
                    </span>
                  )}
                </div>
              </div>

              {/* Opções estritamente autorizadas para o papel */}
              <div className="space-y-0.5 text-xs font-semibold">
                {user.role === "CUSTOMER" && (
                  <>
                    <MenuItem icon="User" label="1. Minha conta" onClick={() => navigate("/portal-cliente?tab=perfil")} />
                    <MenuItem icon="ShoppingBag" label="2. Minhas compras" onClick={() => navigate("/portal-cliente?tab=compras")} />
                    <MenuItem icon="ClipboardList" label="3. Meus pedidos" onClick={() => navigate("/pedidos")} />
                    <MenuItem icon="Wrench" label="4. Meus serviços" onClick={() => navigate("/portal-cliente?tab=servicos")} />
                    <MenuItem icon="MapPin" label="5. Endereços guardados" onClick={() => navigate("/portal-cliente?tab=enderecos")} />
                    <MenuItem icon="Heart" label="6. Favoritos" onClick={() => navigate("/portal-cliente?tab=favoritos")} />
                    <MenuItem icon="Headphones" label="7. Ajuda e suporte" onClick={() => navigate("/portal-cliente?tab=apoio")} />
                  </>
                )}

                {user.role === "EMPLOYEE" && (
                  <>
                    <MenuItem icon="User" label="1. Meu perfil" onClick={() => navigate("/portal-funcionario?tab=perfil")} />
                    <MenuItem icon="LayoutDashboard" label="2. Meu painel de trabalho" onClick={() => navigate("/portal-funcionario")} />
                    <MenuItem icon="CheckSquare" label="3. Minhas tarefas" onClick={() => navigate("/portal-funcionario?tab=agenda")} />
                    <MenuItem icon="Calendar" label="4. Minha agenda" onClick={() => navigate("/portal-funcionario?tab=agenda")} />
                    <MenuItem icon="CreditCard" label="5. Meus pagamentos" onClick={() => navigate("/portal-funcionario?tab=supervision")} />
                    <MenuItem icon="HelpCircle" label="6. Ajuda e suporte" onClick={() => navigate("/contactos")} />
                  </>
                )}

                {(user.role === "PARTNER" || user.role === "BUSINESS_PARTNER") && (
                  <>
                    <MenuItem icon="Building2" label="1. Perfil da empresa" onClick={() => navigate("/portal-empresa?tab=perfil")} />
                    <MenuItem icon="LayoutDashboard" label="2. Painel da empresa" onClick={() => navigate("/portal-empresa?tab=painel")} />
                    <MenuItem icon="Package" label="3. Meus produtos" onClick={() => navigate("/portal-empresa?tab=produtos")} />
                    <MenuItem icon="Wrench" label="4. Meus serviços" onClick={() => navigate("/portal-empresa?tab=servicos")} />
                    <MenuItem icon="ShoppingBasket" label="5. Minhas encomendas" onClick={() => navigate("/portal-empresa?tab=encomendas")} />
                    <MenuItem icon="TrendingUp" label="6. Vendas e receitas" onClick={() => navigate("/portal-empresa?tab=financeiro")} />
                    <MenuItem icon="FileCheck" label="7. Documentos e aprovação" onClick={() => navigate("/portal-empresa?tab=perfil")} />
                  </>
                )}

                {user.role === "PROFESSIONAL" && (
                  <>
                    <MenuItem icon="UserCheck" label="1. Meu perfil profissional" onClick={() => navigate("/portal-parceiro?tab=perfil")} />
                    <MenuItem icon="LayoutDashboard" label="2. Meu painel" onClick={() => navigate("/portal-parceiro")} />
                    <MenuItem icon="Inbox" label="3. Pedidos recebidos" onClick={() => navigate("/portal-parceiro?tab=jobs")} />
                    <MenuItem icon="Briefcase" label="4. Serviços publicados" onClick={() => navigate("/portal-parceiro?tab=availability")} />
                    <MenuItem icon="Calendar" label="5. Minha agenda" onClick={() => navigate("/portal-parceiro?tab=availability")} />
                    <MenuItem icon="Wallet" label="6. Meus ganhos" onClick={() => navigate("/portal-parceiro?tab=wallet")} />
                    <MenuItem icon="Star" label="7. Avaliações" onClick={() => navigate("/portal-parceiro?tab=reviews")} />
                  </>
                )}

                {user.role === "SELLER" && (
                  <>
                    <MenuItem icon="Store" label="1. Painel do Vendedor" onClick={() => navigate("/praca/painel-vendedor")} />
                    <MenuItem icon="Package" label="2. Meus Produtos na Praça" onClick={() => navigate("/praca/painel-vendedor?tab=produtos")} />
                    <MenuItem icon="ShoppingBasket" label="3. Pedidos da Loja" onClick={() => navigate("/praca/painel-vendedor?tab=pedidos")} />
                    <MenuItem icon="Wallet" label="4. Finanças & Saldo" onClick={() => navigate("/praca/painel-vendedor?tab=financas")} />
                    <MenuItem icon="Calculator" label="5. Calculadora de Comissões" onClick={() => navigate("/praca/painel-vendedor?tab=calculadora")} />
                    <MenuItem icon="ShoppingBag" label="6. Catálogo da Praça" onClick={() => navigate("/praca")} />
                  </>
                )}

                {user.role === "AFFILIATE" && (
                  <>
                    <MenuItem icon="TrendingUp" label="1. Painel de Afiliado" onClick={() => navigate("/praca/painel-afiliado")} />
                    <MenuItem icon="Link" label="2. Gerar Links de Afiliado" onClick={() => navigate("/praca/painel-afiliado?tab=links")} />
                    <MenuItem icon="Calculator" label="3. Calculadora de Comissões" onClick={() => navigate("/praca/painel-afiliado?tab=calculadora")} />
                    <MenuItem icon="DollarSign" label="4. Minhas Vendas & Comissões" onClick={() => navigate("/praca/painel-afiliado?tab=vendas")} />
                    <MenuItem icon="CreditCard" label="5. Solicitar Levantamento" onClick={() => navigate("/praca/painel-afiliado?tab=levantamento")} />
                  </>
                )}

                {user.role === "OPERATIONS" && (
                  <>
                    <MenuItem icon="Workflow" label="1. Painel Operacional Geral" onClick={() => navigate("/operacao")} />
                    <MenuItem icon="CheckSquare" label="2. Pedidos & Serviços em Curso" onClick={() => navigate("/operacao?tab=servicos")} />
                    <MenuItem icon="Truck" label="3. Logística & Rotas no Huambo" onClick={() => navigate("/operacao?tab=logistica")} />
                    <MenuItem icon="Store" label="4. Monitorização da Praça" onClick={() => navigate("/operacao?tab=praca")} />
                    <MenuItem icon="Globe" label="5. Acompanhamento de Importações" onClick={() => navigate("/operacao?tab=importacoes")} />
                    <MenuItem icon="ShieldCheck" label="6. Vistorias & Intermediação" onClick={() => navigate("/operacao?tab=intermediario")} />
                    <MenuItem icon="AlertTriangle" label="7. Ocorrências & SLA de Campo" onClick={() => navigate("/operacao?tab=ocorrencias")} />
                  </>
                )}

                {user.role === "CUSTOMER_SUPPORT" && (
                  <>
                    <MenuItem icon="Headphones" label="1. Painel de Atendimento Geral" onClick={() => navigate("/apoio")} />
                    <MenuItem icon="Inbox" label="2. Central de Tickets & Fila" onClick={() => navigate("/apoio?tab=tickets")} />
                    <MenuItem icon="PlusCircle" label="3. Registar Novo Atendimento" onClick={() => navigate("/apoio?tab=novo")} />
                    <MenuItem icon="MessageCircle" label="4. Contactar Clientes (WhatsApp)" onClick={() => navigate("/apoio?tab=whatsapp")} />
                    <MenuItem icon="RefreshCw" label="5. Reclamações & Devoluções" onClick={() => navigate("/apoio?tab=reclamacoes")} />
                    <MenuItem icon="BookOpen" label="6. Base de Conhecimento & FAQs" onClick={() => navigate("/apoio?tab=base")} />
                  </>
                )}

                {(user.role === "ADMIN" || user.role === "SUPER_ADMIN") && (
                  <>
                    <MenuItem icon="Shield" label="1. Perfil administrativo" onClick={() => navigate("/admin?tab=config")} />
                    <MenuItem icon="LayoutDashboard" label="2. Painel executivo" onClick={() => navigate("/admin?tab=dashboard")} />
                    <MenuItem icon="Store" label="3. Gestão da Praça (Marketplace)" onClick={() => navigate("/admin?tab=praca")} />
                    <MenuItem icon="Users" label="4. Gestão de utilizadores" onClick={() => navigate("/admin?tab=partners")} />
                    <MenuItem icon="Settings" label="5. Gestão operacional" onClick={() => navigate("/admin?tab=orders")} />
                    <MenuItem icon="TrendingUp" label="6. Gestão financeira" onClick={() => navigate("/admin?tab=dashboard")} />
                    <MenuItem icon="Sliders" label="7. Configurações" onClick={() => navigate("/admin?tab=config")} />
                  </>
                )}

                {/* Atalhos para qualquer utilizador aderir à Praça */}
                {user.role !== "SELLER" && user.role !== "ADMIN" && user.role !== "SUPER_ADMIN" && (
                  <div className="border-t border-border pt-1.5 my-1">
                    <MenuItem icon="Store" label="🛍️ Quero Vender na Praça" onClick={() => navigate("/praca/registo-vendedor")} />
                  </div>
                )}
                {user.role !== "AFFILIATE" && user.role !== "ADMIN" && user.role !== "SUPER_ADMIN" && (
                  <div className="pt-0.5">
                    <MenuItem icon="Award" label="🔗 Quero Ser Afiliado" onClick={() => navigate("/praca/registo-afiliado")} />
                  </div>
                )}

                <div className="border-t border-border pt-2 mt-2">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 transition cursor-pointer"
                  >
                    <Icon name="LogOut" className="size-4" />
                    <span>{t("nav_sign_out_full")}</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div>
              <div className="px-2 py-2 mb-2 border-b border-border">
                <p className="font-display text-sm font-bold text-primary">{t("nav_account_title")}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t("nav_account_desc")}
                </p>
              </div>

              <div className="space-y-1.5 p-1">
                <Btn kind="action" className="w-full text-xs" onClick={() => navigate("/entrar")}>
                  <Icon name="LogIn" className="size-3.5" /> {t("nav_login")}
                </Btn>
                <Btn kind="ghost" className="w-full text-xs" onClick={() => navigate("/cadastro")}>
                  <Icon name="UserPlus" className="size-3.5" /> {t("nav_create_account")}
                </Btn>
                <button
                  type="button"
                  onClick={() => navigate("/ambientes")}
                  className="mt-2 w-full text-center text-xs font-bold text-action hover:underline py-1"
                >
                  🏢 {t("nav_choose_env")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function Header({
  route,
}: {
  route: string;
}) {
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const [store, setStore] = useStore();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const isAdmin = store.currentUser?.role === "ADMIN" || store.currentUser?.role === "SUPER_ADMIN";
  const support = getSupportContactInfo(store);
  const cartTotalCount = store.cart.reduce((s, i) => s + i.quantity, 0);
  const supportHoursText = [support.days, support.hours].filter(Boolean).join(" · ");

  const primaryNavItems: [string, string][] = [
    [t("nav_home"), "/"],
    [t("nav_services"), "/servicos"],
    [t("nav_praca"), "/praca"],
    [t("nav_import"), "/importacao"],
    [t("nav_intermediary"), "/intermediario"],
    [t("nav_products"), "/produtos"],
    [t("nav_plans"), "/planos"],
  ];

  const secondaryNavItems: [string, string][] = [
    [t("nav_how_it_works"), "/#como"],
    [t("nav_be_partner"), "/parceiro"],
    [t("nav_companies"), "/empresas"],
    [t("nav_about"), "/sobre"],
    [t("nav_contacts"), "/contactos"],
  ];

  const navItems: [string, string][] = [...primaryNavItems, ...secondaryNavItems];

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const nav = (path: string) => {
    setOpen(false);
    setMoreOpen(false);
    if (path === "/#como") {
      if (route !== "/") go("/");
      setTimeout(
        () => document.getElementById("como")?.scrollIntoView({ behavior: "smooth" }),
        60
      );
    } else {
      go(path);
    }
  };

  const active = (path: string) =>
    path === "/" ? route === "/" : route.startsWith(path) && path !== "/#como";

  const secondaryActive = secondaryNavItems.some(([, path]) => active(path));

  return (
    <header className="sticky top-0 z-40 shadow-md w-full bg-action">
      {/* Upper micro-bar: Cor azul do sistema (100% largura) */}
      <div className="border-b border-white/10 bg-primary text-white text-xs w-full">
        <div className="flex w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 xl:px-10 py-1.5">
          <div className="flex items-center gap-3 min-w-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 font-semibold text-white/90 shrink-0">
              <Icon name="Globe" className="size-3.5 text-action" />
              Angola
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-white/70">{t("nav_currency")}</span>
              <select
                aria-label={t("nav_currency")}
                value={store.currency}
                onChange={(e) =>
                  setStore(() => ({ currency: e.target.value as CurrencyCode }))
                }
                className="bg-transparent font-bold text-white cursor-pointer outline-none"
              >
                <option value="AOA" className="text-primary bg-white font-medium">AOA (Kz)</option>
                <option value="USD" className="text-primary bg-white font-medium">USD ($)</option>
                <option value="EUR" className="text-primary bg-white font-medium">EUR (€)</option>
              </select>
            </div>
            <div className="flex items-center gap-1 border-l border-white/20 pl-3 shrink-0">
              <span className="text-white/70">{t("nav_language")}</span>
              <select
                aria-label={t("nav_language")}
                value={store.language}
                onChange={(e) =>
                  setStore(() => ({ language: e.target.value as LanguageCode }))
                }
                className="bg-transparent font-bold text-white cursor-pointer outline-none"
              >
                <option value="PT" className="text-primary bg-white font-medium">Português</option>
                <option value="EN" className="text-primary bg-white font-medium">English</option>
                <option value="ES" className="text-primary bg-white font-medium">Español</option>
                <option value="FR" className="text-primary bg-white font-medium">Français</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-white/80 font-medium shrink-0">
            {support.phone && (
              <span className="hidden sm:inline whitespace-nowrap">
                {t("nav_support")}{" "}
                <a href={`tel:${support.phone.replace(/[^\d+]/g, "")}`} className="text-white font-bold hover:underline">
                  {support.phone}
                </a>
              </span>
            )}
            {supportHoursText && (
              <span className="hidden md:inline border-l border-white/20 pl-3 whitespace-nowrap">
                {t("nav_hours")}{" "}
                <strong className="text-white font-bold">{supportHoursText}</strong>
              </span>
            )}
            {support.email && (
              <span className="hidden xl:inline border-l border-white/20 pl-3 whitespace-nowrap">
                <a href={`mailto:${support.email}`} className="text-white/95 font-semibold hover:underline">
                  {support.email}
                </a>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Header: Cor laranja do sistema (3 zonas equilibradas sem corte à direita) */}
      <div className="bg-action text-white shadow-sm w-full">
        <div className="flex h-16 sm:h-[72px] w-full items-center justify-between gap-3 sm:gap-5 px-4 sm:px-6 lg:px-8 xl:px-10">
          {/* Zona 1: Marca */}
          <div className="flex items-center shrink-0">
            <Wordmark light />
          </div>

          {/* Zona 2: Navegação Desktop (sem overflow que empurre Carrinho/Perfil para fora) */}
          <nav className="hidden xl:flex flex-1 min-w-0 items-center justify-center gap-1 2xl:gap-1.5">
            {primaryNavItems.map(([label, path]) => (
              <button
                key={path}
                type="button"
                onClick={() => nav(path)}
                className={
                  "rounded-lg px-2.5 py-1.5 2xl:px-3 text-[13px] 2xl:text-sm font-bold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center gap-1.5 " +
                  (active(path)
                    ? "bg-white text-action shadow-xs"
                    : "text-white/95 hover:text-white hover:bg-white/15")
                }
              >
                <span>{label}</span>
              </button>
            ))}

            {/* Dropdown Mais para links institucionais mantendo o header limpo em 100% zoom */}
            <div ref={moreRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                className={
                  "rounded-lg px-2.5 py-1.5 2xl:px-3 text-[13px] 2xl:text-sm font-bold whitespace-nowrap shrink-0 transition cursor-pointer inline-flex items-center gap-1 " +
                  (secondaryActive || moreOpen
                    ? "bg-white text-action shadow-xs"
                    : "text-white/95 hover:text-white hover:bg-white/15")
                }
              >
                <span>Mais</span>
                <Icon name="ChevronDown" className="size-3.5" />
              </button>

              {moreOpen && (
                <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-xl border border-border bg-paper p-2 shadow-2xl text-left">
                  {secondaryNavItems.map(([label, path]) => (
                    <button
                      key={path}
                      type="button"
                      onClick={() => nav(path)}
                      className={
                        "flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer text-left " +
                        (active(path)
                          ? "bg-action/10 text-action"
                          : "text-primary hover:bg-mist hover:text-action")
                      }
                    >
                      <span>{label}</span>
                      <Icon name="ArrowRight" className="size-3.5 opacity-60" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </nav>

          {/* Zona 3: Ações Fixas à Direita (Carrinho + Perfil/Entrar sempre visíveis) */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Carrinho */}
            <button
              type="button"
              onClick={() => nav("/produtos")}
              className="relative inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs sm:text-sm font-bold text-white transition hover:bg-white hover:text-action border border-white/30 whitespace-nowrap shrink-0 cursor-pointer"
              title="Ver catálogo de produtos e carrinho"
              aria-label={t("nav_cart")}
            >
              <Icon name="ShoppingCart" className="size-4 shrink-0" />
              <span className="hidden sm:inline">{t("nav_cart")}</span>
              {cartTotalCount > 0 && (
                <span className="flex min-w-5 h-5 px-1 items-center justify-center rounded-full bg-white text-[11px] font-black text-action tabular-nums">
                  {cartTotalCount}
                </span>
              )}
            </button>

            {/* Botão de Perfil (autenticado) ou Acesso/Perfil (deslogado) */}
            <div className="shrink-0">
              {store.currentUser ? (
                <ProfileMenu onNav={nav} />
              ) : (
                <button
                  type="button"
                  onClick={() => nav("/entrar")}
                  aria-label="Perfil e Iniciar Sessão"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white text-action px-3.5 py-1.5 text-xs sm:text-sm font-extrabold shadow-xs hover:brightness-95 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Icon name="User" className="size-4 shrink-0" />
                  <span>{t("nav_login")}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              aria-label="Menu"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="grid size-10 place-items-center rounded-xl text-white hover:bg-white/15 xl:hidden shrink-0 cursor-pointer"
            >
              <Icon name={open ? "X" : "Menu"} className="size-6" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="menu-in border-t border-border bg-background px-4 pt-2 pb-6 xl:hidden">
          {/* Mobile Profile Card */}
          {store.currentUser ? (
            <div className="mb-3 rounded-xl border border-border bg-paper p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="grid size-9 place-items-center rounded-full bg-primary text-white text-xs font-black">
                    {store.currentUser.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-bold text-xs text-primary truncate max-w-[170px]">
                      {store.currentUser.name}
                    </p>
                    <span className="text-[10px] font-semibold text-action uppercase tracking-wider">
                      {store.currentUser.role}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setOpen(false);
                    await signOut();
                    nav("/entrar");
                  }}
                  className="text-xs font-bold text-red-600 hover:underline px-2 py-1 cursor-pointer"
                >
                  {t("nav_logout")}
                </button>
              </div>
            </div>
          ) : (
            <div className="mb-3 flex items-center gap-2">
              <Btn kind="action" className="flex-1 text-xs min-h-10" onClick={() => nav("/entrar")}>
                {t("nav_login")}
              </Btn>
              <Btn kind="ghost" className="flex-1 text-xs min-h-10" onClick={() => nav("/cadastro")}>
                {t("nav_create_account")}
              </Btn>
            </div>
          )}

          <div className="mb-3 @5xl:hidden">
            <LocationPicker />
          </div>
          {navItems.map(([label, path]) => (
            <button
              key={path}
              type="button"
              onClick={() => nav(path)}
              className="flex min-h-12 w-full items-center justify-between border-b border-border text-left font-display text-lg font-bold"
            >
              {label}
              <Icon name="ArrowRight" className="size-4 text-action" />
            </button>
          ))}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Btn kind="action" className="col-span-2 min-h-11" onClick={() => nav("/praca")}>
              🏪 A {t("nav_praca")} — Marketplace
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/importacao")}>
              ✈️ {t("nav_import")}
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/intermediario")}>
              🤝 {t("nav_intermediary")}
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/praca/painel-vendedor")}>
              📦 {t("role_seller")}
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/praca/painel-afiliado")}>
              🚀 {t("role_affiliate")}
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/produtos")}>
              🛍️ {t("nav_products")}
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/servicos")}>
              🔍 {t("nav_services")}
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/portal-cliente")}>
              Portal Cliente
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/portal-funcionario")}>
              Portal Funcionário
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/portal-empresa")}>
              Portal Empresa
            </Btn>
            <Btn kind="ghost" onClick={() => nav("/portal-parceiro")}>
              Profissional
            </Btn>
            {isAdmin && (
              <Btn kind="ink" className="col-span-2" onClick={() => nav("/admin?tab=praca")}>
                🔒 Gestão da Praça (Admin)
              </Btn>
            )}
            <Btn className="col-span-2" onClick={() => nav("/servicos")}>
              {t("nav_services")}
            </Btn>
          </div>
        </div>
      )}
    </header>
  );
}

const L = ({ to, children }: { to: string; children: React.ReactNode }) => (
  <button type="button" onClick={() => go(to)} className="text-left hover:text-white transition-colors">
    {children}
  </button>
);

export function Footer() {
  const [store] = useStore();
  const { t } = useI18n();
  const support = getSupportContactInfo(store);
  const colCls = "flex flex-col gap-2 text-sm text-white/70";
  return (
    <footer className="bg-ink text-white w-full">
      <div className="grid w-full gap-12 px-4 pt-16 pb-28 sm:px-6 lg:px-8 xl:px-10 @3xl:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          <Wordmark light />
          <p className="max-w-xs font-display text-2xl leading-tight font-bold">
            {t("footer_tagline_1")}
            <br />
            <span className="text-action">{t("footer_tagline_2")}</span>
          </p>
          <p className="text-sm text-white/75">
            {t("footer_desc")}
          </p>
        </div>
        <div className={colCls}>
          <p className="mb-1 font-display font-bold text-white">{t("footer_col_market")}</p>
          <L to="/servicos">{t("nav_services")}</L>
          <L to="/praca">A {t("nav_praca")} Marketplace</L>
          <L to="/importacao">{t("nav_import")}</L>
          <L to="/intermediario">{t("nav_intermediary")}</L>
          <L to="/produtos">{t("nav_products")}</L>
          <L to="/planos">{t("nav_plans")}</L>
          <L to="/parceiro">{t("nav_be_partner")}</L>
          <L to="/empresas">{t("nav_companies")}</L>
          <L to="/cadastro">{t("nav_register")}</L>
          <L to="/contactos">{t("nav_contacts")}</L>
        </div>
        <div className={colCls}>
          <p className="mb-1 font-display font-bold text-white">{t("footer_col_portals")}</p>
          <L to="/portal-cliente">{t("footer_client_portal")}</L>
          <L to="/portal-funcionario">{t("footer_employee_portal")}</L>
          <L to="/portal-empresa">{t("footer_partner_company")}</L>
          <L to="/portal-parceiro">{t("footer_independent_portal")}</L>
          <L to="/pedidos">{t("footer_my_orders")}</L>
          <L to="/produtos">{t("nav_cart")}</L>
        </div>
        <div className={colCls}>
          <p className="mb-1 font-display font-bold text-white">{t("footer_col_legal")}</p>
          <L to="/documentos">{t("footer_docs_pdf")}</L>
          {Object.entries(LEGAL_DOCS)
            .slice(0, 4)
            .map(([k, v]) => (
              <L key={k} to={`/legal/${k}`}>
                {v}
              </L>
            ))}
          {support.phone && (
            <span>
              {t("nav_support")}{" "}
              <a href={`tel:${support.phone.replace(/[^\d+]/g, "")}`} className="text-white hover:underline">
                {support.phone}
              </a>
            </span>
          )}
          {support.whatsapp && (
            <span>
              WhatsApp: +{support.whatsapp}
            </span>
          )}
          {support.email && (
            <span>
              {t("nav_email_label")}{" "}
              <a href={`mailto:${support.email}`} className="text-white hover:underline">
                {support.email}
              </a>
            </span>
          )}
          {(support.days || support.hours) && (
            <span>
              {t("nav_hours")} {[support.days, support.hours].filter(Boolean).join(" · ")}
            </span>
          )}
          {!support.phone && !support.whatsapp && !support.email && !support.days && !support.hours && (
            <span className="text-xs text-white/50">
              Contacto de suporte ainda não configurado.
            </span>
          )}
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-6 text-center text-sm text-white/70">
        © {new Date().getFullYear()} Resolve Express. {t("footer_rights")}
      </div>
    </footer>
  );
}
