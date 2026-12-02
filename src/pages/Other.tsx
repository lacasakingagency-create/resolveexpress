import { useState } from "react";
import {
  Icon,
  go,
  Btn,
  Field,
  inputCls,
  Section,
  Empty,
  FilePick,
} from "../ui/kit";
import { CATEGORIES, LEGAL_DOCS } from "../lib/data";
import { useStore, getSupportContactInfo, waLink, formatCurrency } from "../lib/store";
import { useI18n } from "../lib/i18n";
import { PaymentCheckoutModal } from "../ui/PaymentCheckoutModal";
import {
  isSupabaseConfigured,
  syncBookingToSupabaseStrict,
  confirmWalletPaidTargetStrict,
} from "../lib/supabase";
import { callPortalAction, uploadPortalAssetIfDataUrl } from "../lib/portalApi";

const STATUS_CLS: Record<string, string> = {
  Recebido: "bg-mist text-primary",
  Confirmado: "bg-primary text-primary-foreground",
  "Em curso": "bg-action text-action-ink",
  Concluído: "bg-ok text-white",
  Cancelado: "bg-destructive/15 text-destructive",
};

export const StatusPill = ({ s }: { s: string }) => (
  <span
    className={
      "rounded-full px-3 py-1 text-sm font-semibold " +
      (STATUS_CLS[s] || "bg-mist")
    }
  >
    {s}
  </span>
);

export function Orders() {
  const [store, setStore] = useStore();
  const { t } = useI18n();
  const [payBooking, setPayBooking] = useState<any | null>(null);
  const [orderErr, setOrderErr] = useState<string | null>(null);

  if (!store.currentUser) {
    return (
      <Section eyebrow={t("orders_eyebrow")} title={t("orders_title")}>
        <Empty
          icon="LockKeyhole"
          title="Inicie sessão para ver os seus pedidos"
          text="Apenas utilizadores autenticados podem consultar e gerir os seus pedidos."
        >
          <Btn kind="action" onClick={() => go("/entrar")}>
            Iniciar Sessão
          </Btn>
        </Empty>
      </Section>
    );
  }

  const isAdminUser =
    store.currentUser.role === "ADMIN" || store.currentUser.role === "SUPER_ADMIN";
  const myBookings = isAdminUser
    ? store.bookings
    : store.bookings.filter(
        (b) =>
          b.userId === store.currentUser?.id ||
          (b.phone && store.currentUser?.phone && b.phone === store.currentUser.phone)
      );

  const cancel = async (id: string) => {
    setOrderErr(null);
    const target = store.bookings.find((b) => b.id === id);
    if (!target) return;
    const updated = {
      ...target,
      status: "Cancelado" as const,
      history: [
        ...(target.history || []),
        { at: new Date().toISOString(), status: "Cancelado" },
      ],
    };
    if (isSupabaseConfigured()) {
      const res = await syncBookingToSupabaseStrict(updated, "update");
      if (!res.ok) {
        setOrderErr(res.error || "Não foi possível cancelar o pedido no servidor.");
        return;
      }
    }
    setStore((st) => ({
      bookings: st.bookings.map((b) => (b.id === id ? updated : b)),
    }));
  };

  return (
    <Section
      eyebrow={t("orders_eyebrow")}
      title={t("orders_title")}
    >
      {orderErr && (
        <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
          {orderErr}
        </div>
      )}
      {myBookings.length ? (
        <div className="flex flex-col gap-3">
          {myBookings.map((b) => (
            <div
              key={b.id}
              className="grid gap-4 rounded-[var(--radius)] border border-border bg-paper p-5 @3xl:grid-cols-[1fr_auto]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-sm font-bold text-primary">
                    {b.id}
                  </span>
                  <StatusPill s={b.status} />
                </div>
                <p className="mt-2 font-display text-lg font-bold">
                  {b.service}
                </p>
                <p className="text-sm text-muted-foreground">
                  {b.date} · {b.slot} · {b.address}
                </p>
                <p className="mt-2 text-sm">
                  {b.payment} ·{" "}
                  <span
                    className={
                      "font-semibold " +
                      (b.paymentStatus === "Pago" ? "text-ok" : "text-warn")
                    }
                  >
                    {b.paymentStatus}
                  </span>
                  {b.total ? ` · ${formatCurrency(b.total, store.currency)}` : ` · ${t("ticket_budget")}`}
                </p>
                {b.paymentReference && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Ref: <span className="font-mono font-bold text-primary">{b.paymentReference}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 self-start">
                {b.paymentStatus !== "Pago" && b.total && b.status !== "Cancelado" && (
                  <Btn
                    kind="action"
                    className="h-fit text-xs px-3 shadow-xs"
                    onClick={() => setPayBooking(b)}
                  >
                    <Icon name="CreditCard" className="size-3.5" /> {t("orders_pay_now")}
                  </Btn>
                )}
                {!["Cancelado", "Concluído", "Em curso"].includes(b.status) && (
                  <Btn
                    kind="ghost"
                    className="h-fit text-xs"
                    onClick={() => cancel(b.id)}
                  >
                    {t("orders_cancel")}
                  </Btn>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          icon="ClipboardList"
          title={t("orders_empty_title")}
          text={t("orders_empty_text")}
        >
          <Btn onClick={() => go("/servicos")}>{t("orders_find_service")}</Btn>
        </Empty>
      )}

      {payBooking && (
        <PaymentCheckoutModal
          open={Boolean(payBooking)}
          onClose={() => setPayBooking(null)}
          title={`Pagamento de Serviço: ${payBooking.service}`}
          itemType="booking"
          itemId={payBooking.id}
          totalAOA={payBooking.total || 0}
          customerName={payBooking.customer}
          customerPhone={payBooking.phone}
          deliveryAddress={payBooking.address}
          onPaymentSuccess={async (paymentResult) => {
            const target = store.bookings.find((b) => b.id === payBooking.id);
            if (!target) return false;
            const updated = {
              ...target,
              payment: paymentResult.method,
              paymentStatus: paymentResult.status,
              paymentReference: paymentResult.reference,
              proofOfPayment: paymentResult.proofOfPayment,
              paymentDetails: paymentResult.paymentDetails,
            };
            if (isSupabaseConfigured()) {
              const res = await syncBookingToSupabaseStrict(updated, "update");
              if (!res.ok) {
                throw new Error(res.error || "Não foi possível atualizar o pagamento no servidor.");
              }
              if (paymentResult.reference?.startsWith("WAL-")) {
                const walConfirm = await confirmWalletPaidTargetStrict({
                  itemType: "booking",
                  itemId: payBooking.id,
                  reference: paymentResult.reference,
                });
                if (!walConfirm.ok) {
                  throw new Error(
                    walConfirm.error || "Falha ao confirmar débito de carteira no agendamento."
                  );
                }
              }
            }
            setStore((st) => ({
              bookings: st.bookings.map((b) => (b.id === payBooking.id ? updated : b)),
            }));
            setPayBooking(null);
            return true;
          }}
        />
      )}
    </Section>
  );
}

export function Partner() {
  const [store, setStore] = useStore();
  const { t } = useI18n();
  const [form, setForm] = useState<{
    name: string;
    phone: string;
    email: string;
    city: string;
    skills: string[];
    exp: string;
    refs: string;
    id: string;
    photo: string;
    certs: string[];
  }>({
    name: "",
    phone: "",
    email: "",
    city: "Huambo",
    skills: [],
    exp: "",
    refs: "",
    id: "",
    photo: "",
    certs: [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const set = (k: string) => (e: any) =>
    setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setSubmitError(null);
    const err: Record<string, string> = {};
    if (form.name.trim().length < 3) err.name = "Nome completo.";
    if (!/^9\d{8}$/.test(form.phone.replace(/\D/g, "")))
      err.phone = "Indique 9 dígitos válidos.";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) err.email = "Email válido.";
    if (!form.skills.length)
      err.skills = "Escolha pelo menos uma especialidade.";
    if (!form.id) err.id = "Anexe o documento de identificação.";
    if (!form.photo) err.photo = "Anexe uma fotografia.";
    if (form.exp.trim().length < 10)
      err.exp = "Conte-nos a sua experiência.";
    setErrors(err);
    if (Object.keys(err).length) return;

    if (isSupabaseConfigured()) {
      setSubmitting(true);
      try {
        const idDocUp = await uploadPortalAssetIfDataUrl(
          form.id,
          "partner-document",
          "applications"
        );
        if (!idDocUp.ok) {
          setSubmitError(idDocUp.error || "Falha ao carregar o documento de identificação.");
          return;
        }
        const photoUp = await uploadPortalAssetIfDataUrl(
          form.photo,
          "partner-document",
          "applications"
        );
        if (!photoUp.ok) {
          setSubmitError(photoUp.error || "Falha ao carregar a fotografia.");
          return;
        }
        const certUrls: string[] = [];
        for (const c of form.certs) {
          if (c) {
            const certUp = await uploadPortalAssetIfDataUrl(
              c,
              "partner-document",
              "applications"
            );
            if (!certUp.ok) {
              setSubmitError(certUp.error || "Falha ao carregar um dos certificados.");
              return;
            }
            if (certUp.url) certUrls.push(certUp.url);
          }
        }

        const res = await callPortalAction("submit_partner_application", {
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          city: form.city.trim() || "Huambo",
          skills: form.skills,
          exp: form.exp.trim(),
          refs: form.refs.trim(),
          idDoc: idDocUp.url,
          photo: photoUp.url,
          certs: certUrls,
        });
        if (!res.ok) {
          setSubmitError(
            res.error || "Não foi possível gravar a candidatura no servidor."
          );
          return;
        }
        setDone(true);
      } catch (ex: any) {
        setSubmitError(
          ex?.message || "Erro ao enviar documentos da candidatura."
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setStore((st) => ({
      applications: [
        { ...form, at: new Date().toISOString(), status: "Pendente" },
        ...st.applications,
      ],
    }));
    setDone(true);
  };

  if (!store.currentUser) {
    return (
      <Section eyebrow={t("partner_eyebrow")} title={t("partner_title")}>
        <Empty
          icon="LockKeyhole"
          title="Conta necessária para candidatura"
          text="Inicie sessão ou crie uma conta primeiro para submeter a sua candidatura a profissional ou parceiro."
        >
          <Btn kind="action" onClick={() => go("/entrar")}>
            Entrar / Criar Conta
          </Btn>
        </Empty>
      </Section>
    );
  }

  if (done) {
    return (
      <Section title="Candidatura enviada.">
        <Empty
          icon="Hourglass"
          title="Aguarda aprovação"
          text="A equipa verifica os documentos e entra em contacto pelo telefone indicado."
        />
      </Section>
    );
  }

  return (
    <Section
      eyebrow={t("partner_eyebrow")}
      title={t("partner_title")}
    >
      <div className="grid max-w-3xl gap-5 @3xl:grid-cols-2">
        <Field label="Nome" error={errors.name}>
          <input
            value={form.name}
            onChange={set("name")}
            className={inputCls}
          />
        </Field>
        <Field label="Telefone" error={errors.phone}>
          <input
            inputMode="tel"
            value={form.phone}
            onChange={set("phone")}
            className={inputCls}
            placeholder="9XX XXX XXX"
          />
        </Field>
        <Field label="Email" error={errors.email}>
          <input
            type="email"
            value={form.email}
            onChange={set("email")}
            className={inputCls}
          />
        </Field>
        <Field label="Localização">
          <input
            value={form.city}
            onChange={set("city")}
            className={inputCls}
          />
        </Field>
        <div className="@3xl:col-span-2">
          <Field label="Especialidades" error={errors.skills}>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const active = form.skills.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        skills: active
                          ? form.skills.filter((s) => s !== c.id)
                          : [...form.skills, c.id],
                      })
                    }
                    className={
                      "min-h-10 rounded-full border px-4 text-sm font-semibold " +
                      (active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-paper")
                    }
                  >
                    {c.name.replace("Resolve ", "")}
                  </button>
                );
              })}
            </div>
          </Field>
        </div>
        <div className="@3xl:col-span-2">
          <Field label="Experiência" error={errors.exp}>
            <textarea
              rows={3}
              value={form.exp}
              onChange={set("exp")}
              className={inputCls + " py-3"}
            />
          </Field>
        </div>
        <div className="@3xl:col-span-2">
          <Field label="Referências (opcional)">
            <input
              value={form.refs}
              onChange={set("refs")}
              className={inputCls}
              placeholder="Nome e contacto de quem já trabalhou consigo"
            />
          </Field>
        </div>
        <Field label="Documento de identificação" error={errors.id}>
          <FilePick
            accept="image/*,.pdf"
            files={form.id ? [form.id] : []}
            onFiles={(f) => setForm({ ...form, id: f[0] || "" })}
          />
        </Field>
        <Field label="Fotografia" error={errors.photo}>
          <FilePick
            accept="image/*"
            files={form.photo ? [form.photo] : []}
            onFiles={(f) => setForm({ ...form, photo: f[0] || "" })}
          />
        </Field>
        <Field label="Certificados (quando aplicável)">
          <FilePick
            multiple
            files={form.certs}
            onFiles={(f) => setForm({ ...form, certs: f })}
          />
        </Field>
        {submitError && (
          <div className="@3xl:col-span-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
            {submitError}
          </div>
        )}
        <div className="@3xl:col-span-2">
          <Btn onClick={submit} disabled={submitting}>
            {submitting ? "A enviar candidatura..." : t("partner_banner_btn")}
          </Btn>
        </div>
      </div>
    </Section>
  );
}

export function Business() {
  const { t } = useI18n();
  const businessCat = CATEGORIES.find((c) => c.id === "business");
  return (
    <Section
      eyebrow={t("business_eyebrow")}
      title={t("business_title")}
    >
      <div className="grid gap-4 @3xl:grid-cols-3">
        {businessCat?.services.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => go(`/pedir/${s.id}`)}
            className="flex items-center justify-between rounded-[var(--radius)] border border-border bg-paper p-5 text-left font-display font-bold hover:border-primary"
          >
            {s.name}
            <Icon name="ArrowRight" className="size-4 text-action" />
          </button>
        ))}
      </div>
      <p className="mt-8 max-w-xl text-muted-foreground">
        {t("business_desc")}
      </p>
    </Section>
  );
}

export function About() {
  const { t } = useI18n();
  return (
    <Section
      eyebrow={t("about_eyebrow")}
      title={t("about_title")}
    >
      <p className="max-w-2xl text-lg text-muted-foreground">
        {t("about_desc")}
      </p>
    </Section>
  );
}

export function Contacts() {
  const [store] = useStore();
  const { t } = useI18n();
  const support = getSupportContactInfo(store);
  const waHref = waLink(support.whatsapp, support.whatsappDefault);
  const hasAnyContact = Boolean(
    support.phone || support.whatsapp || support.email || support.days || support.hours
  );

  return (
    <Section eyebrow={t("contacts_eyebrow")} title={t("contacts_title")}>
      {hasAnyContact ? (
        <div className="grid max-w-3xl gap-4 @3xl:grid-cols-2">
          {(support.phone || support.whatsapp || support.email) && (
            <div className="rounded-[var(--radius)] border border-border bg-paper p-5 space-y-3 shadow-xs">
              {support.phone && (
                <p className="flex items-center gap-3 text-sm">
                  <Icon name="Phone" className="size-5 text-action shrink-0" />
                  <span>
                    <strong className="text-primary">{t("contacts_phone_label")}:</strong>{" "}
                    <a
                      href={`tel:${support.phone.replace(/[^\d+]/g, "")}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {support.phone}
                    </a>
                  </span>
                </p>
              )}
              {support.whatsapp && (
                <p className="flex items-center gap-3 text-sm">
                  <Icon name="MessageCircle" className="size-5 text-whatsapp shrink-0" />
                  <span>
                    <strong className="text-primary">{t("contacts_whatsapp_label")}:</strong>{" "}
                    +{support.whatsapp}
                  </span>
                </p>
              )}
              {support.email && (
                <p className="flex items-center gap-3 text-sm">
                  <Icon name="Mail" className="size-5 text-primary shrink-0" />
                  <span>
                    <strong className="text-primary">{t("contacts_email_label")}:</strong>{" "}
                    <a
                      href={`mailto:${support.email}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {support.email}
                    </a>
                  </span>
                </p>
              )}
            </div>
          )}

          <div className="rounded-[var(--radius)] border border-border bg-paper p-5 space-y-3 shadow-xs">
            {support.days && (
              <p className="flex items-center gap-3 text-sm">
                <Icon name="Calendar" className="size-5 text-action shrink-0" />
                <span>
                  <strong className="text-primary">{t("contacts_days_label")}:</strong>{" "}
                  {support.days}
                </span>
              </p>
            )}
            {support.hours && (
              <p className="flex items-center gap-3 text-sm">
                <Icon name="Clock" className="size-5 text-action shrink-0" />
                <span>
                  <strong className="text-primary">{t("contacts_hours_label")}:</strong>{" "}
                  {support.hours}
                </span>
              </p>
            )}
            <p className="flex items-center gap-3 text-sm">
              <Icon name="MapPin" className="size-5 text-action shrink-0" />
              <span>
                <strong className="text-primary">{t("contacts_location_label")}:</strong>{" "}
                Huambo, Angola
              </span>
            </p>
          </div>
        </div>
      ) : (
        <Empty
          icon="Phone"
          title="Contactos ainda não configurados"
          text="Os dados oficiais de atendimento (telefone, WhatsApp, email e horário) ainda não foram definidos pela administração."
        />
      )}

      {waHref && (
        <div className="mt-6">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-[var(--radius)] bg-whatsapp px-5 py-3 text-sm font-bold text-white shadow-sm hover:brightness-105 transition"
          >
            <Icon name="MessageCircle" className="size-4" />
            {t("contacts_chat_btn")}
          </a>
        </div>
      )}
    </Section>
  );
}

const DOC_CATEGORY_LABELS: Record<string, string> = {
  ...LEGAL_DOCS,
  catalogo: "Catálogo & Portfólio",
  tabela_precos: "Tabela de Preços",
  comunicado: "Comunicado Oficial",
  guia: "Guia & Manual",
  outro: "Documento Público",
};

const safePublicUrl = (url?: string): string | null => {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }
  return null;
};

const formatFileBytes = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export function Legal({ k }: { k?: string }) {
  const [store] = useStore();
  const { t } = useI18n();
  const activeDocs = (store.publicDocuments || []).filter((d) => d.active);
  const matchingDocs = k
    ? activeDocs.filter((d) => d.category === k)
    : activeDocs;
  const otherDocs = k
    ? activeDocs.filter((d) => d.category !== k)
    : [];

  return (
    <Section
      eyebrow={k ? "Documento oficial" : "Documentos públicos"}
      title={k ? LEGAL_DOCS[k] || DOC_CATEGORY_LABELS[k] || "Documento" : "Documentos, Catálogos & Normas Oficiais"}
    >
      {matchingDocs.length > 0 ? (
        <div className="grid gap-6 max-w-4xl">
          {matchingDocs.map((doc) => {
            const safeUrl = safePublicUrl(doc.fileUrl);
            const isPdf = doc.fileType === "application/pdf" || doc.fileName.toLowerCase().endsWith(".pdf");
            const isImage = !isPdf && doc.fileType?.startsWith("image/");
            return (
              <div
                key={doc.id}
                className="rounded-[var(--radius)] border border-border bg-paper p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-block rounded-full bg-action/10 px-2.5 py-0.5 text-[11px] font-bold text-action mb-1.5">
                      {DOC_CATEGORY_LABELS[doc.category] || doc.category}
                    </span>
                    <h2 className="font-display text-xl font-black text-primary">
                      {doc.title}
                    </h2>
                    {doc.description && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {doc.description}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground font-mono">
                      {doc.fileName}
                      {doc.fileSize ? ` · ${formatFileBytes(doc.fileSize)}` : ""}
                      {doc.createdAt ? ` · Publicado em ${doc.createdAt}` : ""}
                    </p>
                  </div>
                  {safeUrl && (
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius)] bg-action px-4 py-2 text-xs font-bold text-action-ink hover:brightness-105 shadow-2xs"
                      >
                        <Icon name="ExternalLink" className="size-3.5" />
                        {t("common_open")}
                      </a>
                      <a
                        href={safeUrl}
                        download={doc.fileName}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius)] border border-border bg-mist px-4 py-2 text-xs font-bold text-primary hover:bg-mist/80"
                      >
                        <Icon name="Download" className="size-3.5" />
                        {t("common_download")}
                      </a>
                    </div>
                  )}
                </div>

                {safeUrl && isImage && (
                  <div className="overflow-hidden rounded-xl border border-border bg-mist/30 p-2">
                    <img
                      src={safeUrl}
                      alt={doc.title}
                      className="mx-auto max-h-[540px] w-auto rounded-lg object-contain"
                    />
                  </div>
                )}

                {safeUrl && isPdf && (
                  <div className="overflow-hidden rounded-xl border border-border bg-mist/20">
                    <iframe
                      src={safeUrl}
                      title={doc.title}
                      className="h-[520px] w-full"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="max-w-2xl rounded-[var(--radius)] border border-warn bg-warn/10 p-5">
          <p className="font-semibold">
            {k ? "Documento ainda não publicado." : "Nenhum documento público publicado."}
          </p>
          <p className="mt-1 text-muted-foreground">
            Este espaço apresenta automaticamente os PDFs, termos legais, catálogos e anexos enviados pela administração através do painel administrativo.
          </p>
        </div>
      )}

      {otherDocs.length > 0 && (
        <div className="mt-10 max-w-4xl space-y-4">
          <h3 className="font-display text-lg font-bold text-primary">
            Outros documentos publicados
          </h3>
          <div className="grid gap-3 @3xl:grid-cols-2">
            {otherDocs.map((doc) => {
              const safeUrl = safePublicUrl(doc.fileUrl);
              return (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius)] border border-border bg-paper p-4"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-action">
                      {DOC_CATEGORY_LABELS[doc.category] || doc.category}
                    </p>
                    <p className="font-bold text-sm text-primary truncate">{doc.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{doc.fileName}</p>
                  </div>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:brightness-110"
                    >
                      <Icon name="ExternalLink" className="size-3.5" />
                      Ver
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Section>
  );
}

export const PublicDocuments = () => <Legal />;

export const Account = () => (
  <Section eyebrow="Conta" title="Entrar ou criar conta.">
    <Empty
      icon="LockKeyhole"
      title="Acesso à Conta"
      text="Inicie sessão ou crie uma conta de cliente para aceder aos seus pedidos e serviços."
    >
      <Btn kind="action" onClick={() => go("/entrar")}>
        Entrar / Criar Conta
      </Btn>
    </Empty>
  </Section>
);
