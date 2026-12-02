import { useEffect, useState } from "react";
import { Icon, go, Btn, Field, inputCls, Empty, FilePick } from "../ui/kit";
import {
  PROVIDERS,
  LOCATIONS,
  ANGOLA_PROVINCES,
  SLOTS,
  PAYMENTS,
  findService,
  findCategory,
} from "../lib/data";
import { useStore, svcConfig, nextBookingId, kz, type BookingRecord } from "../lib/store";
import { useAuth } from "../lib/AuthContext";
import { AuthPromptModal } from "../ui/AuthPromptModal";
import { PaymentCheckoutModal } from "../ui/PaymentCheckoutModal";
import {
  isSupabaseConfigured,
  syncBookingToSupabaseStrict,
  confirmWalletPaidTargetStrict,
} from "../lib/supabase";
import { useI18n } from "../lib/i18n";

const todayISO = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

export function Booking({ id }: { id: string }) {
  const [store, setStore] = useStore();
  const { session } = useAuth();
  const { t } = useI18n();
  const steps = [
    t("book_step_need"),
    t("book_step_where"),
    t("book_step_when"),
    t("book_payment"),
    t("book_step_confirm"),
  ];
  const svc = findService(id);
  const [step, setStep] = useState(0);
  const [bookingProvince, setBookingProvince] = useState(store.currentUser?.province || "Huambo");
  const [bookingMunicipio, setBookingMunicipio] = useState(store.currentUser?.municipio || "Huambo");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const [form, setForm] = useState<{
    qty: number;
    details: string;
    photos: string[];
    bairro: string;
    street: string;
    ref: string;
    date: string;
    slot: string;
    recurrence: string;
    payment: string;
    name: string;
    phone: string;
    accept: boolean;
  }>({
    qty: 1,
    details: "",
    photos: [],
    bairro: store.currentUser?.bairro || "",
    street: store.currentUser?.address || "",
    ref: store.currentUser?.reference || "",
    date: "",
    slot: "",
    recurrence: "none",
    payment: "",
    name: store.currentUser?.name || "",
    phone: store.currentUser?.phone || "",
    accept: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<BookingRecord | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);

  useEffect(() => {
    const cu = store.currentUser;
    if (!cu) return;
    setForm((prev) => ({
      ...prev,
      bairro: prev.bairro || cu.bairro || "",
      street: prev.street || cu.address || "",
      ref: prev.ref || cu.reference || "",
      name: prev.name || cu.name || "",
      phone: prev.phone || cu.phone || "",
    }));
  }, [
    store.currentUser?.id,
    store.currentUser?.name,
    store.currentUser?.phone,
    store.currentUser?.bairro,
    store.currentUser?.address,
    store.currentUser?.reference,
  ]);

  const currentBookingMunicipalities =
    ANGOLA_PROVINCES.find((p) => p.name.toLowerCase() === bookingProvince.toLowerCase())
      ?.municipalities || ANGOLA_PROVINCES[0].municipalities;

  if (!svc) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <Empty title={t("cat_empty_title")}>
          <Btn onClick={() => go("/servicos")}>{t("cat_view_services")}</Btn>
        </Empty>
      </div>
    );
  }

  const cat = findCategory(svc.categoryId);
  if (!cat) return null;
  const cfg = svcConfig(store, svc);
  const loc = LOCATIONS.find((l) => l.id === (store.location || "huambo"));

  const set = (k: string) => (e: any) =>
    setForm({
      ...form,
      [k]: e?.target
        ? e.target.type === "checkbox"
          ? e.target.checked
          : e.target.value
        : e,
    });

  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; percent?: number; amount?: number } | null>(null);
  const [couponError, setCouponError] = useState("");

  const rawTotal = cfg.price ? cfg.price * Number(form.qty || 0) : null;

  // Plan discounts
  let planDiscountPercent = 0;
  if (store.subscriptionPlan === "family" && (svc.categoryId === "casa" || svc.categoryId === "lavandaria")) {
    planDiscountPercent = 10;
  } else if (store.subscriptionPlan === "premium") {
    planDiscountPercent = 15;
  }

  let total = rawTotal;
  if (total) {
    if (planDiscountPercent > 0) {
      total = Math.round(total * (1 - planDiscountPercent / 100));
    }
    if (appliedCoupon) {
      if (appliedCoupon.percent) {
        total = Math.round(total * (1 - appliedCoupon.percent / 100));
      } else if (appliedCoupon.amount) {
        total = Math.max(0, total - appliedCoupon.amount);
      }
    }
  }

  const handleApplyCoupon = () => {
    setCouponError("");
    const found = store.coupons.find(
      (c) => c.code.toUpperCase() === couponCode.trim().toUpperCase() && c.active
    );
    if (!found) {
      setCouponError("Cupom inválido ou expirado.");
      return;
    }
    setAppliedCoupon({
      code: found.code,
      percent: found.discountPercent,
      amount: found.discountAOA,
    });
  };

  const validate = (s: number) => {
    const err: Record<string, string> = {};
    if (s === 0) {
      if (!(Number(form.qty) >= 1 && Number(form.qty) <= 50))
        err.qty = "Indique uma quantidade entre 1 e 50.";
      if (form.details.trim().length < 10)
        err.details = "Descreva o que precisa (mínimo 10 caracteres).";
    }
    if (s === 1) {
      if (!loc?.active) err.bairro = "Esta localização ainda não é servida.";
      if (form.bairro.trim().length < 2) err.bairro = "Indique o bairro.";
      if (form.street.trim().length < 4)
        err.street = "Indique rua, número ou casa.";
    }
    if (s === 2) {
      if (!form.date || form.date < todayISO())
        err.date = "Escolha hoje ou uma data futura.";
      if (!form.slot) err.slot = "Escolha um horário.";
    }
    if (s === 3) {
      if (!form.payment) err.payment = "Escolha como vai pagar.";
    }
    if (s === 4) {
      if (form.name.trim().length < 3) err.name = "Indique o seu nome.";
      if (!/^9\d{8}$/.test(form.phone.replace(/\D/g, "").replace(/^244/, "")))
        err.phone = "Número angolano com 9 dígitos, ex.: 923 000 000.";
      if (!form.accept) err.accept = "Aceite os termos para continuar.";
    }
    setErrors(err);
    return !Object.keys(err).length;
  };

  const hasActiveAuthSession = Boolean(
    store.currentUser && (!isSupabaseConfigured() || session?.access_token)
  );

  const next = () => {
    if (!validate(step)) return;
    if (step === 3 && !hasActiveAuthSession) {
      setAuthModalOpen(true);
      return;
    }
    setStep(step + 1);
  };

  const confirm = async () => {
    setBookingError(null);
    if (!store.currentUser || (isSupabaseConfigured() && !session?.access_token)) {
      if (store.currentUser && isSupabaseConfigured() && !session?.access_token) {
        setBookingError(
          "A sua sessão expirou. Inicie sessão novamente para confirmar o pedido."
        );
      }
      setAuthModalOpen(true);
      return;
    }
    if (![0, 1, 2, 3, 4].every((s) => validate(s))) return;
    setIsSubmittingBooking(true);

    const seq = store.seq + 1;
    const bid = nextBookingId(seq);
    const pay = PAYMENTS.find((p) => p.id === form.payment);
    const fullAddress = `${form.street}, ${form.bairro}, ${bookingMunicipio}, ${bookingProvince}`;
    let item: BookingRecord = {
      id: bid,
      userId: store.currentUser.id,
      serviceId: svc.id,
      service: svc.name,
      category: cat.name,
      provider: cfg.provider,
      qty: Number(form.qty),
      unit: svc.unit,
      details: form.details,
      photos: form.photos,
      address: fullAddress,
      province: bookingProvince,
      municipio: bookingMunicipio,
      bairro: form.bairro,
      ref: form.ref,
      date: form.date,
      slot: form.slot,
      recurrence: form.recurrence,
      payment: pay?.name || "Dinheiro",
      total,
      status: "Recebido",
      paymentStatus:
        form.payment === "cash"
          ? "A pagar no domicílio"
          : "Aguardando confirmação de pagamento",
      customer: form.name || store.currentUser.name,
      phone: form.phone || store.currentUser.phone,
      createdAt: new Date().toISOString(),
      history: [{ at: new Date().toISOString(), status: "Recebido" }],
    };

    if (isSupabaseConfigured()) {
      const res = await syncBookingToSupabaseStrict(item, "insert");
      if (!res.ok) {
        setBookingError(
          res.error || "Não foi possível gravar o agendamento na base de dados."
        );
        if (res.requiresAuth) {
          setAuthModalOpen(true);
        }
        setIsSubmittingBooking(false);
        return;
      }
      if (res.data?.user_id) {
        item = { ...item, userId: String(res.data.user_id) };
      }
      if (res.data?.total_aoa !== undefined && res.data?.total_aoa !== null) {
        const dbTotal = Number(res.data.total_aoa);
        if (dbTotal > 0) {
          item = { ...item, total: dbTotal };
        }
      }
    }

    setStore((st) => ({ seq, bookings: [item, ...st.bookings] }));
    setDone(item);
    setIsSubmittingBooking(false);
    if (item.total && item.total > 0 && form.payment !== "cash") {
      setPaymentModalOpen(true);
    }
  };

  const handleBookingPaymentSuccess = async (paymentResult: {
    method: string;
    status: string;
    reference?: string;
    proofOfPayment?: string;
    paymentDetails: Record<string, any>;
  }): Promise<boolean> => {
    if (!done) return false;
    setBookingError(null);
    const updated: BookingRecord = {
      ...done,
      payment: paymentResult.method,
      paymentStatus: paymentResult.status,
      paymentReference: paymentResult.reference,
      proofOfPayment: paymentResult.proofOfPayment,
      paymentDetails: paymentResult.paymentDetails,
    };

    if (isSupabaseConfigured()) {
      const res = await syncBookingToSupabaseStrict(updated, "update");
      if (!res.ok) {
        const msg =
          res.error || "Não foi possível atualizar os dados de pagamento do agendamento.";
        setBookingError(msg);
        throw new Error(msg);
      }
      if (paymentResult.reference?.startsWith("WAL-")) {
        const walConfirm = await confirmWalletPaidTargetStrict({
          itemType: "booking",
          itemId: done.id,
          reference: paymentResult.reference,
        });
        if (!walConfirm.ok) {
          const msg =
            walConfirm.error || "Não foi possível confirmar o débito de carteira no servidor.";
          setBookingError(msg);
          throw new Error(msg);
        }
      }
    }

    setStore((st) => ({
      bookings: st.bookings.map((b) => (b.id === done.id ? updated : b)),
    }));
    setDone(updated);
    setPaymentModalOpen(false);
    return true;
  };

  if (done) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-6 px-4 py-16 text-center">
        <div className="stamp grid size-20 place-items-center rounded-full bg-ok text-white">
          <Icon name="Check" className="size-10" />
        </div>
        <h1 className="font-display text-3xl font-black text-primary">
          {t("book_order_received")}
        </h1>
        <div className="ticket w-full rounded-[var(--radius)] bg-paper p-6 text-left shadow-lg ring-1 ring-border">
          <div className="flex justify-between items-start">
            <p className="font-mono text-2xl font-bold text-primary">{done.id}</p>
            <span
              className={
                "px-2.5 py-1 rounded-full text-xs font-bold " +
                (done.paymentStatus === "Pago"
                  ? "bg-ok/15 text-ok"
                  : "bg-warn/20 text-warn")
              }
            >
              {done.paymentStatus}
            </span>
          </div>

          <div className="my-4 border-t-2 border-dashed border-border" />
          <p className="font-display text-lg font-bold text-primary">{done.service}</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            📅 {done.date} às {done.slot} · 📍 {done.address}
          </p>
          {done.total && (
            <p className="font-display font-black text-xl text-action mt-2">
              Total: {kz(done.total)}
            </p>
          )}

          <div className="mt-4 rounded-[var(--radius)] bg-mist p-3 text-xs space-y-1">
            <p>💳 <strong>Método:</strong> {done.payment}</p>
            {done.paymentReference && (
              <p>🔖 <strong>Referência:</strong> <span className="font-mono font-bold text-primary">{done.paymentReference}</span></p>
            )}
          </div>
        </div>

        {done.total && done.paymentStatus !== "Pago" && (
          <Btn
            kind="action"
            className="w-full min-h-12 shadow-md"
            onClick={() => setPaymentModalOpen(true)}
          >
            <Icon name="CreditCard" className="size-5" /> {t("book_pay_now")} ({kz(done.total)})
          </Btn>
        )}

        <p className="text-muted-foreground text-xs">
          A equipa confirma a disponibilidade e os detalhes consigo através do número {done.phone}.
        </p>

        <div className="flex flex-wrap justify-center gap-3">
          <Btn kind="ink" onClick={() => go("/pedidos")}>
            {t("book_track_order")}
          </Btn>
          <Btn kind="ghost" onClick={() => go("/")}>
            {t("book_back_home")}
          </Btn>
        </div>

        <PaymentCheckoutModal
          open={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          title={`Pagamento de Serviço: ${done.service}`}
          itemType="booking"
          itemId={done.id}
          totalAOA={done.total || 0}
          customerName={done.customer}
          customerPhone={done.phone}
          deliveryAddress={done.address}
          onPaymentSuccess={handleBookingPaymentSuccess}
        />
      </div>
    );
  }

  return (
    <div className="grid w-full gap-8 px-4 py-8 sm:px-6 lg:px-8 xl:px-10 @5xl:grid-cols-[1fr_360px] @5xl:py-12">
      <div className="min-w-0">
        <button
          type="button"
          onClick={() => go(`/servicos/${cat.id}`)}
          className="mb-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
        >
          <Icon name="ArrowLeft" className="size-4" /> {cat.name}
        </button>

        {/* Imagem do Serviço */}
        <div className="relative mb-6 h-52 @3xl:h-64 w-full overflow-hidden rounded-[var(--radius)] border border-border bg-gradient-to-br from-[#071B33] to-[#12365A] shadow-xs flex items-center justify-center">
          {(svc.image?.trim() || cat.image?.trim()) ? (
            <>
              <img
                src={(svc.image?.trim() || cat.image?.trim())!}
                alt={svc.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
            </>
          ) : (
            <Icon name={cat.icon || "Wrench"} className="size-16 text-white/25" />
          )}
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between">
            <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur-xs text-white">
              {cat.name}
            </span>
            <span className="rounded-full bg-action px-3 py-1 text-xs font-bold text-action-ink shadow-xs">
              Serviço Verificado
            </span>
          </div>
        </div>

        <h1 className="font-display text-3xl font-black tracking-tight text-primary @3xl:text-4xl">
          {svc.name}
        </h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">{svc.description}</p>

        {cfg.available ? (
          <>
            <div className="mt-6 grid gap-4 @3xl:grid-cols-2">
              <div className="rounded-[var(--radius)] bg-paper p-4 ring-1 ring-border">
                <p className="mb-2 text-sm font-bold text-ok">Incluído</p>
                {svc.includes.map((x) => (
                  <p key={x} className="flex gap-2 text-sm">
                    <Icon name="Check" className="size-4 shrink-0 text-ok" />
                    {x}
                  </p>
                ))}
              </div>
              <div className="rounded-[var(--radius)] bg-paper p-4 ring-1 ring-border">
                <p className="mb-2 text-sm font-bold text-destructive">
                  Não incluído
                </p>
                {svc.excludes.map((x) => (
                  <p key={x} className="flex gap-2 text-sm">
                    <Icon
                      name="Minus"
                      className="size-4 shrink-0 text-destructive"
                    />
                    {x}
                  </p>
                ))}
              </div>
            </div>

            {/* Aviso Obrigatório para Clientes Não Autenticados */}
            {!hasActiveAuthSession && (
              <div className="mt-6 rounded-2xl border-2 border-action/40 bg-action/5 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-action text-white shrink-0">
                    <Icon name="UserCheck" className="size-5" />
                  </span>
                  <div>
                    <p className="font-display font-bold text-sm text-primary">
                      {t("book_unauth_warn")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("book_unauth_sub")}
                    </p>
                  </div>
                </div>
                <Btn
                  kind="action"
                  className="text-xs min-h-9 px-4 whitespace-nowrap self-end sm:self-auto cursor-pointer"
                  onClick={() => setAuthModalOpen(true)}
                >
                  {t("book_create_account_btn")}
                </Btn>
              </div>
            )}

            <ol className="mt-8 flex gap-1 overflow-x-auto">
              {steps.map((label, idx) => (
                <li key={label} className="min-w-20 flex-1">
                  <div
                    className={
                      "h-1.5 rounded-full transition " +
                      (idx <= step ? "bg-action" : "bg-mist")
                    }
                  />
                  <span
                    className={
                      "mt-2 block text-sm " +
                      (idx === step
                        ? "font-bold text-primary"
                        : "text-muted-foreground")
                    }
                  >
                    {label}
                  </span>
                </li>
              ))}
            </ol>

            <div key={step} className="step-in mt-6 flex flex-col gap-5">
              {step === 0 && (
                <>
                  <Field label={`${t("book_qty_hours")} (${svc.unit})`} error={errors.qty}>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={form.qty}
                      onChange={set("qty")}
                      className={inputCls + " w-32"}
                    />
                  </Field>
                  <Field
                    label={t("book_what_need")}
                    error={errors.details}
                  >
                    <textarea
                      rows={4}
                      value={form.details}
                      onChange={set("details")}
                      className={inputCls + " py-3"}
                      placeholder="Ex.: Casa T3, 2 casas de banho, cozinha com muita gordura."
                    />
                  </Field>
                  <Field
                    label={t("book_photos")}
                  >
                    <FilePick
                      label={t("book_photos")}
                      multiple
                      accept="image/*"
                      files={form.photos}
                      onFiles={(f) => setForm({ ...form, photos: f.slice(0, 4) })}
                    />
                  </Field>
                </>
              )}

              {step === 1 && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label={t("book_province")}>
                      <select
                        value={bookingProvince}
                        onChange={(e) => {
                          const newProv = e.target.value;
                          setBookingProvince(newProv);
                          const munList = ANGOLA_PROVINCES.find(
                            (p) => p.name.toLowerCase() === newProv.toLowerCase()
                          )?.municipalities;
                          if (munList && munList.length > 0) {
                            setBookingMunicipio(munList[0]);
                          }
                        }}
                        className={inputCls}
                      >
                        {ANGOLA_PROVINCES.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label={t("book_municipality")}>
                      <select
                        value={bookingMunicipio}
                        onChange={(e) => setBookingMunicipio(e.target.value)}
                        className={inputCls}
                      >
                        {currentBookingMunicipalities.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <Field label={t("book_bairro")} error={errors.bairro}>
                    <input
                      value={form.bairro}
                      onChange={set("bairro")}
                      className={inputCls}
                      placeholder="Ex.: Cidade Alta, São João, Maianga..."
                    />
                  </Field>
                  <Field label={t("book_street")} error={errors.street}>
                    <input
                      value={form.street}
                      onChange={set("street")}
                      className={inputCls}
                      placeholder="Ex.: Rua Direita do Comércio nº 12"
                    />
                  </Field>
                  <Field label={t("book_ref")}>
                    <input
                      value={form.ref}
                      onChange={set("ref")}
                      className={inputCls}
                      placeholder="Ex.: ao lado da escola, defronte à farmácia"
                    />
                  </Field>
                </>
              )}

              {step === 2 && (
                <>
                  <Field label={t("book_date")} error={errors.date}>
                    <input
                      type="date"
                      min={todayISO()}
                      value={form.date}
                      onChange={set("date")}
                      className={inputCls + " w-56"}
                    />
                  </Field>
                  <Field label={t("book_time")} error={errors.slot}>
                    <div className="grid grid-cols-3 gap-2 @md:grid-cols-6">
                      {SLOTS.map((sl) => {
                        const past =
                          form.date === todayISO() &&
                          Number(sl.slice(0, 2)) <= new Date().getHours();
                        return (
                          <button
                            key={sl}
                            type="button"
                            disabled={past}
                            onClick={() => setForm({ ...form, slot: sl })}
                            className={
                              "min-h-12 rounded-[var(--radius)] border font-semibold transition disabled:opacity-40 " +
                              (form.slot === sl
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-paper hover:border-primary")
                            }
                          >
                            {sl}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                  <Field label={t("book_recurrence")}>
                    <div className="flex flex-wrap gap-2">
                      {[
                        ["none", "Só uma vez"],
                        ["daily", "Diário"],
                        ["weekly", "Semanal"],
                        ["biweekly", "Quinzenal"],
                        ["monthly", "Mensal"],
                      ].map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setForm({ ...form, recurrence: k })}
                          className={
                            "min-h-10 rounded-full border px-4 text-sm font-semibold " +
                            (form.recurrence === k
                              ? "border-action bg-action text-action-ink"
                              : "border-border bg-paper")
                          }
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </Field>
                </>
              )}

              {step === 3 && (
                <Field label={t("book_payment")} error={errors.payment}>
                  <div className="flex flex-col gap-2.5">
                    {PAYMENTS.map((p) => {
                      const isSelected = form.payment === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setForm({ ...form, payment: p.id })}
                          className={
                            "flex items-center gap-3.5 rounded-[var(--radius)] border p-4 text-left transition cursor-pointer " +
                            (isSelected
                              ? "border-action bg-action/5 ring-2 ring-action/20"
                              : "border-border bg-paper hover:border-action/40")
                          }
                        >
                          <span
                            className={
                              "grid size-10 place-items-center rounded-xl shrink-0 " +
                              (isSelected
                                ? "bg-action text-white"
                                : "bg-mist text-primary")
                            }
                          >
                            <Icon name={p.icon} className="size-5" />
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-display font-bold text-sm text-primary">
                                {p.name}
                              </span>
                              {p.badge && (
                                <span className="rounded-full bg-mist text-[10px] font-bold text-primary px-2 py-0.2">
                                  {p.badge}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground block mt-0.5 line-clamp-1">
                              {p.note}
                            </span>
                          </div>
                          <span
                            className={
                              "size-5 shrink-0 rounded-full border-2 grid place-items-center " +
                              (isSelected
                                ? "border-action bg-action text-white"
                                : "border-neutral-300")
                            }
                          >
                            {isSelected && <Icon name="Check" className="size-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}

              {step === 4 && (
                <>
                  <Field label={t("book_name")} error={errors.name}>
                    <input
                      value={form.name}
                      onChange={set("name")}
                      className={inputCls}
                      autoComplete="name"
                    />
                  </Field>
                  <Field label={t("book_phone")} error={errors.phone}>
                    <div className="flex">
                      <span className="grid place-items-center rounded-l-[var(--radius)] border border-r-0 border-border bg-mist px-3 text-sm font-semibold">
                        +244
                      </span>
                      <input
                        inputMode="tel"
                        value={form.phone}
                        onChange={set("phone")}
                        className={inputCls + " rounded-l-none"}
                        placeholder="923 000 000"
                      />
                    </div>
                  </Field>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={form.accept}
                      onChange={set("accept")}
                      className="mt-1 size-5 accent-[var(--color-primary)]"
                    />
                    <span>
                      Li e aceito os{" "}
                      <button
                        type="button"
                        className="font-semibold text-primary underline"
                        onClick={() => go("/legal/termos")}
                      >
                        termos
                      </button>{" "}
                      e a{" "}
                      <button
                        type="button"
                        className="font-semibold text-primary underline"
                        onClick={() => go("/legal/cancelamento")}
                      >
                        política de cancelamento
                      </button>
                      .
                    </span>
                  </label>
                  {errors.accept && (
                    <span className="text-sm text-destructive">
                      {errors.accept}
                    </span>
                  )}
                </>
              )}
            </div>

            {bookingError && (
              <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
                {bookingError}
              </div>
            )}

            <div className="mt-8 mr-20 flex gap-3 @3xl:mr-0">
              {step > 0 && (
                <Btn
                  kind="ghost"
                  disabled={isSubmittingBooking}
                  onClick={() => {
                    setErrors({});
                    setStep(step - 1);
                  }}
                >
                  {t("book_back")}
                </Btn>
              )}
              {step < 4 ? (
                <Btn onClick={next}>
                  {t("book_next")} <Icon name="ArrowRight" className="size-4" />
                </Btn>
              ) : (
                <Btn onClick={confirm} disabled={isSubmittingBooking}>
                  {isSubmittingBooking ? "..." : t("book_confirm")}
                </Btn>
              )}
            </div>
          </>
        ) : (
          <div className="mt-8">
            <Empty
              icon="CalendarX"
              title="Serviço indisponível de momento"
              text="Não aceitamos pedidos para este serviço agora. Fale connosco pelo WhatsApp."
            />
          </div>
        )}
      </div>

      <aside className="h-fit @5xl:sticky @5xl:top-28">
        <div className="ticket rounded-[var(--radius)] bg-paper p-5 shadow-[0_16px_40px_oklch(0.2_0.06_258/0.12)] ring-1 ring-border">
          <div className="flex justify-between font-mono text-sm text-muted-foreground">
            <span>{t("book_summary_title")}</span>
            <span>{nextBookingId(store.seq + 1)}</span>
          </div>
          <div className="my-4 border-t-2 border-dashed border-border" />
          {svc.image?.trim() && (
            <div className="mb-3 h-20 w-full overflow-hidden rounded-[var(--radius)] border border-border shadow-xs">
              <img
                src={svc.image.trim()}
                alt={svc.name}
                className="h-full w-full object-cover"
              />
            </div>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Serviço</dt>
            <dd className="text-right font-semibold">{svc.name}</dd>
            <dt className="text-muted-foreground">Quant.</dt>
            <dd className="text-right font-semibold">
              {form.qty} {svc.unit}
            </dd>
            <dt className="text-muted-foreground">Local</dt>
            <dd className="text-right font-semibold">{form.bairro || "·"}</dd>
            <dt className="text-muted-foreground">Quando</dt>
            <dd className="text-right font-semibold">
              {form.date ? `${form.date} ${form.slot}` : "·"}
            </dd>
            <dt className="text-muted-foreground">Por</dt>
            <dd className="text-right font-semibold">
              {PROVIDERS[cfg.provider]}
            </dd>
          </dl>
          {/* Coupon and Discounts */}
          <div className="my-3 border-t border-border pt-3">
            {appliedCoupon ? (
              <div className="flex items-center justify-between text-xs bg-ok/10 text-ok p-2 rounded">
                <span>Cupom <strong>{appliedCoupon.code}</strong> aplicado</span>
                <button
                  type="button"
                  onClick={() => setAppliedCoupon(null)}
                  className="font-bold underline text-destructive hover:opacity-80"
                >
                  Remover
                </button>
              </div>
            ) : (
              <div className="flex gap-1.5">
                <input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Código do cupom"
                  className={inputCls + " min-h-8 py-1 px-2.5 text-xs flex-1"}
                />
                <Btn
                  kind="ink"
                  className="min-h-8 px-2.5 text-xs whitespace-nowrap"
                  onClick={handleApplyCoupon}
                >
                  Aplicar
                </Btn>
              </div>
            )}
            {couponError && (
              <span className="text-[11px] text-destructive block mt-1">{couponError}</span>
            )}
            {planDiscountPercent > 0 && (
              <span className="text-[11px] text-action font-semibold block mt-1">
                ⭐ {planDiscountPercent}% de desconto do Plano {store.subscriptionPlan.toUpperCase()} aplicado
              </span>
            )}
          </div>

          <div className="my-4 border-t-2 border-dashed border-border" />
          <div className="flex items-end justify-between">
            <span className="text-sm text-muted-foreground">
              {total ? "Estimativa" : "Preço"}
            </span>
            <div className="text-right">
              {rawTotal && total && rawTotal !== total && (
                <span className="text-xs line-through text-muted-foreground block">
                  {kz(rawTotal)}
                </span>
              )}
              <span className="font-display text-2xl font-black text-primary">
                {total ? kz(total) : "Orçamento"}
              </span>
            </div>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Nada é cobrado agora. Pagamento só após confirmação.
          </p>
        </div>
      </aside>

      {/* Modal de Aviso Obrigatório para Criar Conta / Iniciar Sessão */}
      <AuthPromptModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        actionType="service"
        itemName={svc.name}
      />
    </div>
  );
}
