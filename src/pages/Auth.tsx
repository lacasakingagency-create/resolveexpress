import { useEffect, useState } from "react";
import { Icon, go, Btn, Field, inputCls } from "../ui/kit";
import { useStore } from "../lib/store";
import { LOCATIONS, ANGOLA_PROVINCES } from "../lib/data";
import { useAuth, getDashboardRouteForRole } from "../lib/AuthContext";
import type { SupabaseProfileDiagnostics } from "../lib/supabase";
import { ProfileDiagnosticsBox } from "../ui/ProfileDiagnosticsBox";
import { useI18n } from "../lib/i18n";

type AuthTab = "register" | "login";

export function Auth({
  initialTab = "register",
  mode,
}: {
  initialTab?: AuthTab;
  mode?: string;
}) {
  const [store, setStore] = useStore();
  const { t } = useI18n();
  const {
    isConfigured,
    configDiagnostics,
    session,
    profileStatus,
    profileError,
    profileDiagnostics,
    authCallbackError,
    authCallbackNotice,
    clearAuthCallbackFeedback,
    resendConfirmationEmail,
    refreshProfile,
    signIn,
    signUp,
    signOut,
  } = useAuth();
  const [lastSignInDiag, setLastSignInDiag] = useState<SupabaseProfileDiagnostics | null>(null);
  const hasPartialOrInvalidSupabaseConfig =
    !isConfigured &&
    (configDiagnostics.urlPresent || configDiagnostics.anonKeyPresent);
  // Se mode for "login" ou initialTab for "login", inicia em login; caso contrário em registo
  const [tab, setTab] = useState<AuthTab>(
    mode === "login" || initialTab === "login" ? "login" : "register"
  );

  const formatSupabaseAuthError = (err: any): string => {
    const rawMsg =
      typeof err?.message === "string" && err.message.trim()
        ? err.message.trim()
        : "Erro desconhecido ao comunicar com o Supabase Auth.";
    const code = typeof err?.code === "string" ? err.code.toLowerCase() : "";
    const status = typeof err?.status === "number" ? err.status : undefined;

    if (
      code === "invalid_credentials" ||
      /^invalid login credentials$/i.test(rawMsg)
    ) {
      return "Email ou palavra-passe incorretos (invalid_credentials).";
    }
    if (
      code === "email_not_confirmed" ||
      /email not confirmed/i.test(rawMsg)
    ) {
      return `Email ainda não confirmado no Supabase Auth: ${rawMsg}`;
    }
    if (
      err?.name === "AuthRetryableFetchError" ||
      /failed to fetch|network|fetch|enotfound|err_name_not_resolved/i.test(rawMsg)
    ) {
      return `Erro de rede/ligação ao Supabase Auth (${rawMsg}). Verifique VITE_SUPABASE_URL (${configDiagnostics.resolvedUrl || "inválida"}) e a conectividade.`;
    }
    if (/invalid api key|apikey/i.test(rawMsg)) {
      return `Chave pública VITE_SUPABASE_ANON_KEY rejeitada pelo Supabase (${rawMsg}).`;
    }
    if (status === 429 || /rate limit|too many requests/i.test(rawMsg)) {
      return `Limite de pedidos excedido no Supabase Auth: ${rawMsg}`;
    }
    return `Erro do Supabase Auth${status ? ` (HTTP ${status})` : ""}${code ? ` [${code}]` : ""}: ${rawMsg}`;
  };

  // --- 1. FORMULÁRIO DE CADASTRO DE CLIENTE (Público exclusivo para clientes) ---
  const [clientReg, setClientReg] = useState({
    name: "",
    phone: "",
    email: "",
    password: "",
    confirmPassword: "",
    province: "Huambo",
    municipio: "Huambo",
    bairro: "",
    address: "",
    reference: "",
    accept: false,
  });
  const [clientRegErrors, setClientRegErrors] = useState<Record<string, string>>({});
  const [regLoading, setRegLoading] = useState(false);
  const [regConfirmationNotice, setRegConfirmationNotice] = useState<string | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string>("");
  const [resendLoading, setResendLoading] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const currentProvMunicipalities =
    ANGOLA_PROVINCES.find(
      (p) => p.name.toLowerCase() === clientReg.province.toLowerCase()
    )?.municipalities || ANGOLA_PROVINCES[0].municipalities;

  // --- 2. FORMULÁRIO DE LOGIN UNIVERSAL (Clientes, Funcionários, Empresas, Profissionais e Admins) ---
  const [loginIdent, setLoginIdent] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  const handleResendConfirmation = async (targetEmail: string) => {
    const emailToSend = targetEmail.trim();
    if (!emailToSend) {
      setResendFeedback({
        ok: false,
        msg: "Introduza o seu email no campo de acesso para reenviar a confirmação.",
      });
      return;
    }
    setResendLoading(true);
    setResendFeedback(null);
    const { error } = await resendConfirmationEmail(emailToSend);
    setResendLoading(false);
    if (error) {
      setResendFeedback({ ok: false, msg: formatSupabaseAuthError(error) });
      return;
    }
    setResendFeedback({
      ok: true,
      msg: `Novo email de confirmação enviado para ${emailToSend}. Verifique a caixa de entrada e o spam.`,
    });
  };

  // Clear credential fields whenever session/user is logged out
  useEffect(() => {
    if (!session && !store.currentUser) {
      setLoginIdent("");
      setLoginPass("");
    }
  }, [session, store.currentUser]);

  // Submissão do Cadastro de Cliente
  const handleClientRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (clientReg.name.trim().length < 3) err.name = "Indique o seu nome completo.";
    const cleanPhone = clientReg.phone.replace(/\D/g, "").replace(/^244/, "");
    if (!/^9\d{8}$/.test(cleanPhone))
      err.phone = "Número angolano válido de 9 dígitos (ex: 923 000 000).";
    if (!/^\S+@\S+\.\S+$/.test(clientReg.email)) err.email = "Email válido obrigatório.";
    if (clientReg.password.length < 6) err.password = "Mínimo de 6 caracteres.";
    if (clientReg.password !== clientReg.confirmPassword)
      err.confirmPassword = "As palavras-passe não coincidem.";
    if (!clientReg.bairro.trim()) err.bairro = "Indique o seu bairro no Huambo.";
    if (!clientReg.address.trim()) err.address = "Indique a rua ou morada.";
    if (!clientReg.accept) err.accept = "Aceite os termos para prosseguir.";

    setClientRegErrors(err);
    setRegConfirmationNotice(null);
    if (Object.keys(err).length === 0) {
      setRegLoading(true);
      if (hasPartialOrInvalidSupabaseConfig) {
        setClientRegErrors({
          email:
            configDiagnostics.error ||
            "Configuração do Supabase inválida. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.",
        });
        setRegLoading(false);
        return;
      }
      if (isConfigured) {
        try {
          const {
            error,
            user,
            session: signUpSession,
            requiresEmailConfirmation,
            profile,
            profileError: signUpProfileError,
            profileDiagnostics: signUpDiag,
          } = await signUp({
            email: clientReg.email.trim(),
            pass: clientReg.password,
            fullName: clientReg.name.trim(),
            phone: clientReg.phone.trim(),
            role: "CUSTOMER",
            province: clientReg.province,
            municipio: clientReg.municipio,
            bairro: clientReg.bairro.trim(),
            address: clientReg.address.trim(),
            reference: clientReg.reference.trim(),
          });
          if (signUpDiag) {
            setLastSignInDiag(signUpDiag);
          }
          if (error) {
            setClientRegErrors({ email: formatSupabaseAuthError(error) });
            setRegLoading(false);
            return;
          }
          if (requiresEmailConfirmation || (user && !signUpSession)) {
            const createdEmail = clientReg.email.trim();
            setPendingConfirmationEmail(createdEmail);
            setResendFeedback(null);
            setRegConfirmationNotice(
              `Conta criada para ${createdEmail}. Confirme o link enviado ao seu email para ativar o acesso. Ao clicar no link, será encaminhado automaticamente para o Portal do Cliente.`
            );
            setRegLoading(false);
            return;
          }
          if (!user || !signUpSession || !profile) {
            setClientRegErrors({
              email:
                signUpProfileError ||
                "Conta criada, mas o perfil em public.profiles não pôde ser confirmado. Tente iniciar sessão novamente.",
            });
            setRegLoading(false);
            return;
          }
          setStore((st) => ({
            clientAddresses: [
              {
                id: `addr-${Date.now()}`,
                label: "Residência Principal",
                bairro: clientReg.bairro.trim(),
                address: clientReg.address.trim(),
                isDefault: true,
              },
              ...st.clientAddresses,
            ],
          }));
          setRegLoading(false);
          go(getDashboardRouteForRole(profile.role) || "/portal-cliente");
          return;
        } catch (supabaseErr: any) {
          setClientRegErrors({
            email: formatSupabaseAuthError(supabaseErr),
          });
          setRegLoading(false);
          return;
        }
      }

      setClientRegErrors({
        email: "Supabase não configurado. Configure o Supabase para registar novas contas com persistência real.",
      });
      setRegLoading(false);
    }
  };

  // Submissão do Login Universal
  const handleUniversalLogin = async (e?: React.FormEvent, customIdent?: string, customPass?: string) => {
    if (e) e.preventDefault();
    setLoginError("");

    const ident = (customIdent ?? loginIdent).trim().toLowerCase();
    const pass = customPass ?? loginPass;

    if (!ident) {
      setLoginError("Introduza o seu identificador (Email, Telefone, ID de Colaborador ou NIF).");
      return;
    }

    setLoginLoading(true);

    // Se existir configuração inválida/incompleta do Supabase, bloquear fallback local e mostrar erro real
    if (hasPartialOrInvalidSupabaseConfig) {
      setLoginError(
        configDiagnostics.error ||
          "Configuração do Supabase inválida. Verifique VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY."
      );
      setLoginLoading(false);
      return;
    }

    // Quando o Supabase está configurado, NUNCA permitir bypass local nem credenciais fixas no frontend
    if (isConfigured) {
      if (!ident.includes("@")) {
        setLoginError("Com Supabase Auth ativo, utilize o seu endereço de email registado e palavra-passe.");
        setLoginLoading(false);
        return;
      }
      try {
        const {
          error,
          user,
          session,
          profile,
          profileError: signInProfileError,
          profileDiagnostics: signInDiag,
        } = await signIn(ident, pass);
        setLastSignInDiag(signInDiag ?? null);
        if (error) {
          setLoginError(formatSupabaseAuthError(error));
          setLoginLoading(false);
          return;
        }
        if (!user || !session) {
          setLoginError("O Supabase Auth não criou uma sessão ativa para este utilizador.");
          setLoginLoading(false);
          return;
        }
        if (!profile) {
          setLoginError(
            signInProfileError ||
              "Sessão autenticada, mas o perfil não foi carregado de public.profiles. Por segurança, o acesso não foi assumido como cliente."
          );
          setLoginLoading(false);
          return;
        }
        const dest = getDashboardRouteForRole(profile.role);
        if (!dest) {
          setLoginError(
            `Papel de utilizador desconhecido ('${String(profile.role)}'). Contacte a administração.`
          );
          setLoginLoading(false);
          return;
        }
        setLoginLoading(false);
        go(dest);
        return;
      } catch (authErr: any) {
        setLoginError(formatSupabaseAuthError(authErr));
        setLoginLoading(false);
        return;
      }
    }

    setLoginError(
      "Autenticação indisponível: configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para iniciar sessão."
    );
    setLoginLoading(false);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:py-16 @3xl:px-8">
      {/* Feedback de callback de confirmação de email */}
      {authCallbackError && (
        <div className="mb-8 rounded-2xl border-2 border-red-300 bg-red-50 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Icon name="MailWarning" className="size-6 shrink-0 text-red-600 mt-0.5" />
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Confirmação de Email
                </p>
                <p className="text-sm font-semibold text-red-900">{authCallbackError}</p>
                {resendFeedback && (
                  <p
                    className={
                      "text-xs font-semibold " +
                      (resendFeedback.ok ? "text-emerald-700" : "text-red-700")
                    }
                  >
                    {resendFeedback.msg}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Btn
                kind="action"
                className="text-xs min-h-9 px-3"
                disabled={resendLoading}
                onClick={() => handleResendConfirmation(loginIdent || pendingConfirmationEmail || clientReg.email)}
              >
                {resendLoading ? "A reenviar..." : "Reenviar Email"}
              </Btn>
              <button
                type="button"
                onClick={clearAuthCallbackFeedback}
                className="px-3 py-2 text-xs font-bold text-red-700 hover:underline cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {authCallbackNotice && !authCallbackError && (
        <div className="mb-8 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs sm:text-sm text-emerald-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon name="CheckCircle2" className="size-5 shrink-0 text-emerald-600" />
            <span className="font-semibold">{authCallbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearAuthCallbackFeedback}
            className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Aviso explícito se houver sessão Supabase sem perfil válido em public.profiles */}
      {isConfigured && session && !store.currentUser && (profileStatus === "error" || profileStatus === "missing") && (
        <div className="mb-8 rounded-2xl border-2 border-red-300 bg-red-50 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Icon name="ShieldAlert" className="size-6 shrink-0 text-red-600 mt-0.5" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">
                  Erro de Validação do Perfil
                </p>
                <p className="text-sm font-semibold text-red-900 mt-0.5">
                  {profileError || "Sessão autenticada sem perfil válido em public.profiles."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Btn
                kind="action"
                className="text-xs min-h-9 px-3"
                onClick={async () => {
                  const outcome = await refreshProfile();
                  setLastSignInDiag(outcome?.diagnostics ?? null);
                  const target = getDashboardRouteForRole(outcome?.profile?.role);
                  if (target) go(target);
                }}
              >
                Tentar Novamente
              </Btn>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                }}
                className="px-3 py-2 text-xs font-bold text-red-700 hover:underline cursor-pointer"
              >
                Sair
              </button>
            </div>
          </div>
          <ProfileDiagnosticsBox diagnostics={profileDiagnostics || lastSignInDiag} />
        </div>
      )}

      {/* Indicador de Sessão Ativa se já houver utilizador logado */}
      {store.currentUser && (
        <div className="mb-8 rounded-2xl border-2 border-action/40 bg-action/5 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-action text-white font-black text-sm">
              {store.currentUser.name.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-action">
                Sessão Iniciada Atualmente
              </p>
              <p className="font-display text-base sm:text-lg font-black text-primary">
                {store.currentUser.name}{" "}
                <span className="text-xs font-semibold text-muted-foreground">
                  ({store.currentUser.role})
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Btn
              kind="action"
              className="text-xs min-h-10 px-4"
              onClick={() => {
                const target = getDashboardRouteForRole(store.currentUser?.role);
                if (target) go(target);
              }}
            >
              Ir para o Meu Ambiente <Icon name="ArrowRight" className="size-4" />
            </Btn>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                }}
                className="px-3 py-2 text-xs font-bold text-red-600 hover:underline cursor-pointer"
              >
                {t("nav_logout")}
              </button>
            </div>
          </div>
        )}

      {/* CABEÇALHO DA CENTRAL DE ACESSO */}
      <div className="text-center mb-8">
        <p className="font-display text-xs sm:text-sm font-bold uppercase tracking-widest text-action mb-2">
          {t("auth_subtitle")}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-black text-primary">
          {tab === "register" ? t("auth_create_title") : t("auth_login_title")}
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-muted-foreground text-sm sm:text-base">
          {tab === "register"
            ? "O cadastro na plataforma é exclusivo para clientes. Registe-se para solicitar serviços e comprar produtos no Huambo."
            : "Introduza as suas credenciais para aceder ao seu ambiente dedicado (Cliente, Funcionário, Empresa, Profissional ou Administração)."}
        </p>

        {/* Alternador de Separadores: Inscrever-se vs Entrar */}
        <div className="mt-6 inline-flex rounded-full bg-mist p-1.5 border border-border shadow-xs">
          <button
            type="button"
            onClick={() => setTab("register")}
            className={
              "flex items-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm font-extrabold transition-all cursor-pointer " +
              (tab === "register"
                ? "bg-action text-white shadow-sm"
                : "text-muted-foreground hover:text-primary")
            }
          >
            <Icon name="UserPlus" className="size-4" />
            <span>{t("auth_tab_register")}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("login")}
            className={
              "flex items-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm font-extrabold transition-all cursor-pointer " +
              (tab === "login"
                ? "bg-primary text-white shadow-sm"
                : "text-muted-foreground hover:text-primary")
            }
          >
            <Icon name="LogIn" className="size-4" />
            <span>{t("auth_tab_login")}</span>
          </button>
        </div>
      </div>

      {/* ================= ABA 1: CADASTRO EXCLUSIVO DE CLIENTE ================= */}
      {tab === "register" && (
        <div className="rounded-2xl border border-border bg-paper p-6 sm:p-10 shadow-lg">
          <div className="mb-6 flex items-center gap-3 border-b border-border pb-4">
            <span className="grid size-12 place-items-center rounded-xl bg-action/15 text-action">
              <Icon name="User" className="size-6" />
            </span>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-primary">
                Ficha de Registo de Cliente
              </h2>
              <p className="text-xs text-muted-foreground">
                Preencha os seus dados para ter acesso imediato a todos os serviços e produtos.
              </p>
            </div>
          </div>

          {regConfirmationNotice && (
            <div className="mb-5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs sm:text-sm text-emerald-950 flex items-start gap-3">
              <Icon name="CheckCircle2" className="size-5 shrink-0 text-emerald-600 mt-0.5" />
              <div className="space-y-2.5">
                <p className="font-bold">{regConfirmationNotice}</p>
                {resendFeedback && (
                  <p
                    className={
                      "text-xs font-semibold " +
                      (resendFeedback.ok ? "text-emerald-800" : "text-red-700")
                    }
                  >
                    {resendFeedback.msg}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginIdent((pendingConfirmationEmail || clientReg.email).trim());
                      setTab("login");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <Icon name="LogIn" className="size-3.5" />
                    Ir para Iniciar Sessão
                  </button>
                  <button
                    type="button"
                    disabled={resendLoading}
                    onClick={() => handleResendConfirmation(pendingConfirmationEmail || clientReg.email)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Icon name="Mail" className="size-3.5" />
                    {resendLoading ? "A reenviar..." : "Reenviar Email de Confirmação"}
                  </button>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleClientRegister} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome Completo *" error={clientRegErrors.name}>
                <input
                  type="text"
                  placeholder="Nome completo"
                  value={clientReg.name}
                  onChange={(e) => setClientReg({ ...clientReg, name: e.target.value })}
                  className={inputCls}
                  required
                />
              </Field>

              <Field label="Telefone / WhatsApp *" error={clientRegErrors.phone} hint="9 dígitos (ex: 9XX XXX XXX)">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                    +244
                  </span>
                  <input
                    type="tel"
                    placeholder="9XX XXX XXX"
                    value={clientReg.phone}
                    onChange={(e) => setClientReg({ ...clientReg, phone: e.target.value })}
                    className={inputCls + " pl-14"}
                    required
                  />
                </div>
              </Field>
            </div>

            <Field label="Endereço de Email *" error={clientRegErrors.email}>
              <input
                type="email"
                placeholder="exemplo@gmail.com"
                value={clientReg.email}
                onChange={(e) => setClientReg({ ...clientReg, email: e.target.value })}
                className={inputCls}
                required
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Província de Angola *">
                <select
                  value={clientReg.province}
                  onChange={(e) => {
                    const newProv = e.target.value;
                    const found = ANGOLA_PROVINCES.find((p) => p.name === newProv);
                    setClientReg({
                      ...clientReg,
                      province: newProv,
                      municipio: found?.municipalities[0] || "",
                    });
                  }}
                  className={inputCls}
                >
                  {ANGOLA_PROVINCES.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Município *">
                <select
                  value={clientReg.municipio}
                  onChange={(e) => setClientReg({ ...clientReg, municipio: e.target.value })}
                  className={inputCls}
                >
                  {currentProvMunicipalities.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Bairro / Zona Residencial *" error={clientRegErrors.bairro} hint="Ex: Cidade Alta, São Pedro, Benfica, Maculusso, etc.">
                <input
                  type="text"
                  placeholder="Nome do seu bairro ou zona"
                  value={clientReg.bairro}
                  onChange={(e) => setClientReg({ ...clientReg, bairro: e.target.value })}
                  className={inputCls}
                  required
                />
              </Field>

              <Field label="Rua / Morada Residencial *" error={clientRegErrors.address}>
                <input
                  type="text"
                  placeholder="Rua, número da casa ou condomínio"
                  value={clientReg.address}
                  onChange={(e) => setClientReg({ ...clientReg, address: e.target.value })}
                  className={inputCls}
                  required
                />
              </Field>
            </div>

            <Field label="Ponto de Referência (Opcional)" hint="Facilita as entregas e a deslocação da nossa equipa">
              <input
                type="text"
                placeholder="Ex: Próximo à Rádio Huambo / Farmácia Central"
                value={clientReg.reference}
                onChange={(e) => setClientReg({ ...clientReg, reference: e.target.value })}
                className={inputCls}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Palavra-passe *" error={clientRegErrors.password}>
                <input
                  type="password"
                  placeholder="Mínimo de 6 caracteres"
                  value={clientReg.password}
                  onChange={(e) => setClientReg({ ...clientReg, password: e.target.value })}
                  className={inputCls}
                  required
                />
              </Field>

              <Field label="Confirmar Palavra-passe *" error={clientRegErrors.confirmPassword}>
                <input
                  type="password"
                  placeholder="Repita a sua palavra-passe"
                  value={clientReg.confirmPassword}
                  onChange={(e) => setClientReg({ ...clientReg, confirmPassword: e.target.value })}
                  className={inputCls}
                  required
                />
              </Field>
            </div>

            <label className="flex items-start gap-2.5 pt-2 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={clientReg.accept}
                onChange={(e) => setClientReg({ ...clientReg, accept: e.target.checked })}
                className="mt-0.5 size-4 accent-action rounded"
              />
              <span>
                Li e concordo com os Termos de Utilização e Política de Privacidade da Resolve Express Huambo.
              </span>
            </label>
            {clientRegErrors.accept && (
              <p className="text-xs font-semibold text-red-600">{clientRegErrors.accept}</p>
            )}

            <div className="pt-4">
              <Btn kind="action" type="submit" disabled={regLoading} className="w-full min-h-12 text-sm sm:text-base font-bold shadow-md">
                {regLoading ? "A criar conta..." : "Criar Minha Conta de Cliente"}
              </Btn>
            </div>
          </form>

          {/* Links de Apoio */}
          <div className="mt-8 pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <p className="text-muted-foreground">
              Já tem conta?{" "}
              <button
                type="button"
                onClick={() => setTab("login")}
                className="font-bold text-action hover:underline cursor-pointer"
              >
                Iniciar Sessão aqui
              </button>
            </p>

            <button
              type="button"
              onClick={() => go("/parceiro")}
              className="inline-flex items-center gap-1 font-bold text-primary hover:text-action cursor-pointer"
            >
              <Icon name="Hammer" className="size-3.5 text-action" />
              <span>Pretende trabalhar connosco? Seja um profissional</span>
            </button>
          </div>
        </div>
      )}

      {/* ================= ABA 2: LOGIN UNIVERSAL INTELIGENTE ================= */}
      {tab === "login" && (
        <div className="rounded-2xl border border-border bg-paper p-6 sm:p-10 shadow-lg">
          <div className="mb-6 flex items-center gap-3 border-b border-border pb-4">
            <span className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon name="KeyRound" className="size-6" />
            </span>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-primary">
                Acesso aos Ambientes Resolve Express
              </h2>
              <p className="text-xs text-muted-foreground">
                Clientes, funcionários, empresas parceiras, profissionais e administração acedem aqui.
              </p>
            </div>
          </div>

          {loginError && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-700 flex items-center gap-2">
              <Icon name="AlertCircle" className="size-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={(e) => handleUniversalLogin(e)} className="space-y-4">
            <Field
              label="Email de Acesso *"
              hint="Utilize o email registado na sua conta"
            >
              <input
                type="email"
                placeholder="nome@dominio.com"
                value={loginIdent}
                onChange={(e) => setLoginIdent(e.target.value)}
                className={inputCls}
                required
              />
            </Field>

            <Field label="Palavra-passe *">
              <input
                type="password"
                placeholder="A sua palavra-passe"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className={inputCls}
                required
              />
            </Field>

            <div className="pt-2">
              <Btn kind="ink" type="submit" disabled={loginLoading} className="w-full min-h-12 text-sm sm:text-base font-bold shadow-md">
                {loginLoading ? "A verificar credenciais..." : "Entrar na Plataforma"}
              </Btn>
            </div>
          </form>

          {/* CENTRAL DE AMBIENTES E ACESSO RÁPIDO (apenas quando Supabase não está configurado) */}
          {isConfigured ? (
            <div className="mt-8 space-y-3">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900 flex items-start gap-2.5">
                <Icon name="ShieldCheck" className="size-4 shrink-0 text-emerald-600 mt-0.5" />
                <div>
                  <p className="font-bold">Autenticação Real Ativa (Supabase Auth)</p>
                  <p className="text-emerald-800 mt-0.5">
                    O acesso aos perfis operacionais e administrativos é validado exclusivamente por email, palavra-passe e papel atribuído na base de dados.
                  </p>
                  <p className="text-[11px] font-mono text-emerald-700 mt-1">
                    Endpoint base: {configDiagnostics.resolvedUrl}
                  </p>
                </div>
              </div>
              <ProfileDiagnosticsBox diagnostics={profileDiagnostics || lastSignInDiag} />
            </div>
          ) : hasPartialOrInvalidSupabaseConfig ? (
            <div className="mt-8 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs text-red-900 flex items-start gap-2.5">
              <Icon name="AlertTriangle" className="size-4 shrink-0 text-red-600 mt-0.5" />
              <div>
                <p className="font-bold">Configuração do Supabase Inválida</p>
                <p className="text-red-800 mt-0.5">
                  {configDiagnostics.error}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 flex items-start gap-2.5">
              <Icon name="AlertTriangle" className="size-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <p className="font-bold">Supabase Não Configurado</p>
                <p className="text-amber-900 mt-0.5">
                  Configure <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> para ativar o registo e autenticação real de utilizadores.
                </p>
              </div>
            </div>
          )}

          {/* Links de Rodapé */}
          <div className="mt-8 pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <p className="text-muted-foreground">
              Ainda não tem conta de cliente?{" "}
              <button
                type="button"
                onClick={() => setTab("register")}
                className="font-bold text-action hover:underline cursor-pointer"
              >
                Criar conta de cliente
              </button>
            </p>

            <button
              type="button"
              onClick={() => go("/parceiro")}
              className="inline-flex items-center gap-1 font-bold text-primary hover:text-action cursor-pointer"
            >
              <Icon name="Hammer" className="size-3.5 text-action" />
              <span>Pretende trabalhar connosco? Seja um profissional</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
