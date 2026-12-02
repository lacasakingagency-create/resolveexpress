import { applyPortalStatePatch, resetDemoStoreState } from "./store";
import { getAuthAccessToken, isSupabaseConfigured } from "./supabase";

export interface PortalActionResult<T = any> {
  ok: boolean;
  persisted: boolean;
  notConfigured?: boolean;
  requiresAuth?: boolean;
  record?: T;
  upgradedRole?: string;
  reference?: string;
  bookingId?: string;
  orderId?: string;
  orderStatus?: string;
  status?: string;
  alreadyApplied?: boolean;
  statePatch?: Record<string, any>;
  error?: string;
}

const PUBLIC_UNAUTH_ACTIONS = new Set(["record_affiliate_click"]);

export async function callPortalAction<T = any>(
  action: string,
  payload: Record<string, any> = {}
): Promise<PortalActionResult<T>> {
  const configured = isSupabaseConfigured();
  const token = await getAuthAccessToken();

  if (configured && !token && !PUBLIC_UNAUTH_ACTIONS.has(action)) {
    return {
      ok: false,
      persisted: false,
      requiresAuth: true,
      error: "Inicie sessão com uma conta autenticada para concluir esta ação.",
    };
  }

  try {
    const res = await fetch("/api/portal-action", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, payload }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        persisted: false,
        requiresAuth: res.status === 401,
        error: data?.error || `Falha no servidor (HTTP ${res.status}).`,
      };
    }

    if (data.statePatch && typeof data.statePatch === "object") {
      applyPortalStatePatch(data.statePatch);
    }

    return {
      ok: true,
      persisted: Boolean(data.persisted ?? true),
      record: data.record,
      upgradedRole: data.upgradedRole,
      reference: data.reference,
      bookingId: data.bookingId,
      orderId: data.orderId,
      orderStatus: data.orderStatus,
      status: data.status,
      alreadyApplied: data.alreadyApplied,
      statePatch: data.statePatch,
    };
  } catch (err: any) {
    return {
      ok: false,
      persisted: false,
      notConfigured: !configured,
      error: err?.message || "Erro de ligação ao servidor.",
    };
  }
}

export async function callAdminReset(
  confirm: "ZERAR_DEMONSTRACAO" | "ZERAR_TUDO_SUPABASE"
): Promise<{
  ok: boolean;
  message?: string;
  purgedTables?: Record<string, number>;
  error?: string;
}> {
  const configured = isSupabaseConfigured();
  const token = await getAuthAccessToken();

  if (configured && !token) {
    return {
      ok: false,
      error: "Sessão expirada ou ausente. Inicie sessão novamente como administrador.",
    };
  }

  try {
    const res = await fetch("/api/admin-reset", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ confirm }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `Falha ao limpar dados no servidor (HTTP ${res.status}).`,
      };
    }

    if (data.resetSettingsPatch && typeof data.resetSettingsPatch === "object") {
      applyPortalStatePatch(data.resetSettingsPatch);
    }
    resetDemoStoreState(confirm === "ZERAR_TUDO_SUPABASE");

    return {
      ok: true,
      message: data.message,
      purgedTables: data.purgedTables,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Erro de ligação ao servidor ao executar limpeza.",
    };
  }
}

export async function uploadPortalAssetIfDataUrl(
  value: string | undefined | null,
  purpose: "payment-proof" | "partner-document" | "public-asset",
  category = "portal"
): Promise<{ ok: boolean; url: string; error?: string }> {
  const trimmed = (value || "").trim();
  if (!trimmed) return { ok: true, url: "" };
  if (!trimmed.startsWith("data:")) {
    return { ok: true, url: trimmed };
  }

  const token = await getAuthAccessToken();
  if (isSupabaseConfigured() && !token) {
    return {
      ok: false,
      url: "",
      error: "Sessão expirada. Inicie sessão antes de enviar ficheiros.",
    };
  }

  try {
    const res = await fetch("/api/upload-image", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        dataUrl: trimmed,
        purpose,
        category,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok || !data?.url) {
      return {
        ok: false,
        url: "",
        error: data?.error || "Não foi possível enviar o ficheiro para o armazenamento.",
      };
    }
    return { ok: true, url: String(data.url) };
  } catch (err: any) {
    return {
      ok: false,
      url: "",
      error: err?.message || "Erro de rede ao enviar ficheiro.",
    };
  }
}
