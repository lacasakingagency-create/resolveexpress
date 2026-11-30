import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminOperationalData,
  isSupabaseConfigured,
  supabase,
} from "./supabase";
import type { AdminOperationalSnapshot } from "./adminMetrics";

export interface UseAdminOperationalDataState {
  loading: boolean;
  configured: boolean;
  error: string | null;
  partialErrors: string[];
  snapshot: AdminOperationalSnapshot | null;
  lastLoadedAt: string | null;
  refresh: () => Promise<void>;
}

export function useAdminOperationalData(options?: {
  enabled?: boolean;
  includeFinancials?: boolean;
}): UseAdminOperationalDataState {
  const enabled = options?.enabled !== false;
  const includeFinancials = options?.includeFinancials !== false;

  const [loading, setLoading] = useState<boolean>(enabled && isSupabaseConfigured());
  const [configured, setConfigured] = useState<boolean>(isSupabaseConfigured());
  const [error, setError] = useState<string | null>(null);
  const [partialErrors, setPartialErrors] = useState<string[]>([]);
  const [snapshot, setSnapshot] = useState<AdminOperationalSnapshot | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    if (!isSupabaseConfigured()) {
      setConfigured(false);
      setLoading(false);
      setSnapshot(null);
      setPartialErrors([]);
      setError("Supabase não está configurado neste ambiente.");
      return;
    }

    setConfigured(true);
    setLoading(true);
    const result = await fetchAdminOperationalData({ includeFinancials });

    if (!result.ok) {
      setError(result.error || "Erro ao carregar dados reais do Supabase.");
      setPartialErrors(result.partialErrors || []);
      setSnapshot(null);
    } else {
      setError(null);
      setPartialErrors(result.partialErrors || []);
      setSnapshot(result.snapshot);
    }
    setLoading(false);
  }, [enabled, includeFinancials]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured() || typeof window === "undefined") {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        refresh();
      }, 450);
    };

    try {
      let channel = supabase
        .channel(`resolve-admin-ops-${includeFinancials ? "fin" : "ops"}-${Date.now()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "bookings" },
          scheduleRefresh
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "product_orders" },
          scheduleRefresh
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "profiles" },
          scheduleRefresh
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "partner_profiles" },
          scheduleRefresh
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "professional_profiles" },
          scheduleRefresh
        );

      if (includeFinancials) {
        channel = channel
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "commission_rules" },
            scheduleRefresh
          )
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "wallets" },
            scheduleRefresh
          );
      }

      channel.subscribe();

      return () => {
        if (timer) clearTimeout(timer);
        try {
          supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return () => {
        if (timer) clearTimeout(timer);
      };
    }
  }, [enabled, includeFinancials, refresh]);

  return {
    loading,
    configured,
    error,
    partialErrors,
    snapshot,
    lastLoadedAt: snapshot?.loadedAt ?? null,
    refresh,
  };
}
