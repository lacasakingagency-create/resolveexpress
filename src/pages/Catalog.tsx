import { useState, useMemo } from "react";
import { Icon, go, Btn, Section, Empty } from "../ui/kit";
import {
  useStore,
  catActive,
  getStoreCategories,
  getStoreServices,
  findStoreCategory,
  formatCurrency,
} from "../lib/store";
import { Service, Category } from "../lib/data";
import { CategoryCard, ServiceCard } from "./Home";
import { useI18n } from "../lib/i18n";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export function Catalog({ q }: { q?: string | null }) {
  const [store] = useStore();
  const { t } = useI18n();
  const [search, setSearch] = useState(q || "");
  const [selectedCatId, setSelectedCatId] = useState<string>("all");

  const categories = useMemo(
    () => getStoreCategories(store).filter((c) => catActive(store, c)),
    [store]
  );

  const allServices = useMemo(() => getStoreServices(store), [store]);

  // Featured services
  const featuredServices = useMemo(() => {
    return allServices.filter((s) => store.featured.includes(s.id));
  }, [allServices, store.featured]);

  // Filtered services based on search and category
  const filteredServices = useMemo(() => {
    let result = allServices;

    if (selectedCatId !== "all") {
      result = result.filter((s) => s.categoryId === selectedCatId);
    }

    if (search.trim()) {
      const qNorm = norm(search.trim());
      result = result.filter(
        (s) =>
          norm(s.name).includes(qNorm) ||
          norm(s.description || "").includes(qNorm) ||
          norm((s.includes || []).join(" ")).includes(qNorm)
      );
    }

    return result;
  }, [allServices, selectedCatId, search]);

  const servicosHero = store.sectionHeroes?.servicos;
  const hasServicosHeroImg = Boolean(servicosHero?.active !== false && servicosHero?.image?.trim());

  return (
    <div className="space-y-8 pb-12">
      {/* Page Header */}
      <div className="relative overflow-hidden bg-primary text-white py-12 px-4 sm:px-6 lg:px-8 xl:px-10 border-b border-border">
        {hasServicosHeroImg && (
          <>
            <img
              src={servicosHero!.image.trim()}
              alt="Serviços Especializados ao Domicílio"
              className={`absolute inset-0 h-full w-full pointer-events-none ${
                servicosHero?.imageFit === "contain" ? "object-contain bg-[#071B33]" : "object-cover"
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-br from-[#071B33]/85 via-[#071B33]/75 to-[#12365A]/85 pointer-events-none" />
          </>
        )}
        <div className="relative z-10 w-full space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold backdrop-blur-xs text-action">
            <Icon name="Sparkles" className="size-3.5" /> {t("cat_badge")}
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight">
            {t("cat_title")}
          </h1>
          <p className="max-w-2xl text-white/80 text-sm sm:text-base">
            {t("cat_subtitle")}
          </p>

          {/* Search Bar */}
          <div className="pt-2 max-w-xl">
            <div className="relative">
              <Icon
                name="Search"
                className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-muted-foreground"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("cat_search_placeholder")}
                className="w-full rounded-[var(--radius)] bg-paper text-foreground pl-12 pr-10 py-3 text-sm shadow-lg border border-border focus:outline-hidden focus:ring-2 focus:ring-action"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <Icon name="X" className="size-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 space-y-8">
        {/* Category Pills/Filter */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {t("cat_departments")}
            </span>
            <span className="text-xs text-muted-foreground">
              {allServices.length} {t("cat_services_available")}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            <button
              type="button"
              onClick={() => setSelectedCatId("all")}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
                selectedCatId === "all"
                  ? "bg-action text-white shadow-xs"
                  : "bg-paper border border-border text-primary hover:border-action/40"
              }`}
            >
              <Icon name="Grid" className="size-3.5" /> {t("cat_all_departments")}
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCatId(c.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
                  selectedCatId === c.id
                    ? "bg-action text-white shadow-xs"
                    : "bg-paper border border-border text-primary hover:border-action/40"
                }`}
              >
                <Icon name={c.icon} className="size-3.5" />
                {c.name.replace("Resolve ", "")}
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    selectedCatId === c.id ? "bg-white/20 text-white" : "bg-mist text-muted-foreground"
                  }`}
                >
                  {c.services.length}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Featured Services Shelf (When viewing all and no search query) */}
        {selectedCatId === "all" && !search && featuredServices.length > 0 && (
          <div className="rounded-[calc(var(--radius)*1.2)] border border-action/30 bg-action/5 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-full bg-action text-white shadow-xs">
                  <Icon name="Star" className="size-4" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-black text-primary">
                    ⭐ {t("cat_featured_title")}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {t("cat_featured_sub")}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-action/15 text-action text-xs font-bold px-2.5 py-0.5">
                {t("cat_popular")}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featuredServices.slice(0, 6).map((s) => (
                <ServiceCard key={s.id} svc={s} />
              ))}
            </div>
          </div>
        )}

        {/* Services Grouped by Category OR Filtered List */}
        {search || selectedCatId !== "all" ? (
          /* Filtered Flat Grid */
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl font-bold text-primary">
                {selectedCatId !== "all"
                  ? categories.find((c) => c.id === selectedCatId)?.name
                  : t("cat_search_results")}
                <span className="text-sm font-normal text-muted-foreground ml-2">
                  ({filteredServices.length} {t("cat_services_found")})
                </span>
              </h2>
              {selectedCatId !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedCatId("all")}
                  className="text-xs text-action hover:underline font-bold"
                >
                  {t("section_cats_view_all")}
                </button>
              )}
            </div>

            {filteredServices.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredServices.map((s) => (
                  <ServiceCard key={s.id} svc={s} />
                ))}
              </div>
            ) : (
              <Empty
                icon="SearchX"
                title={t("cat_empty_title")}
                text={t("cat_empty_text")}
              >
                <Btn
                  kind="ghost"
                  onClick={() => {
                    setSearch("");
                    setSelectedCatId("all");
                  }}
                >
                  {t("cat_clear_filters")}
                </Btn>
              </Empty>
            )}
          </div>
        ) : (
          /* Categorized Shelves for All Services */
          <div className="space-y-10">
            {categories.map((c) => {
              if (c.services.length === 0) return null;
              return (
                <div key={c.id} className="space-y-4">
                  {/* Category Shelf Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-lg bg-primary text-action shadow-xs">
                        <Icon name={c.icon} className="size-5" />
                      </span>
                      <div>
                        <h3 className="font-display text-lg font-black text-primary">
                          {c.name}
                        </h3>
                        <p className="text-xs text-muted-foreground">{c.short}</p>
                      </div>
                    </div>
                      <button
                      type="button"
                      onClick={() => setSelectedCatId(c.id)}
                      className="text-xs font-bold text-action hover:underline flex items-center gap-1 self-start sm:self-auto"
                    >
                      {t("section_cats_view_all")} ({c.services.length}) <Icon name="ArrowRight" className="size-3" />
                    </button>
                  </div>

                  {/* Category Services Grid */}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {c.services.slice(0, 3).map((s) => (
                      <ServiceCard key={s.id} svc={s} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function CategoryPage({ id }: { id: string }) {
  const [store] = useStore();
  const { t } = useI18n();
  const cat = findStoreCategory(store, id);

  if (!cat || !catActive(store, cat)) {
    return (
      <Section title={t("cat_unavailable_title")}>
        <Empty
          title={t("cat_unavailable_sub")}
          text={t("cat_unavailable_text")}
        >
          <Btn onClick={() => go("/servicos")}>{t("cat_view_services")}</Btn>
        </Empty>
      </Section>
    );
  }

  return (
    <>
      <div className="bg-primary text-white">
        <div className="flex w-full flex-col gap-4 px-4 py-12 sm:px-6 lg:px-8 xl:px-10">
          <button
            type="button"
            onClick={() => go("/servicos")}
            className="flex w-fit items-center gap-1 text-sm text-white/70 hover:text-white"
          >
            <Icon name="ArrowLeft" className="size-4" /> {t("cat_all_services_back")}
          </button>
          <div className="flex items-center gap-4">
            <span className="grid size-14 place-items-center rounded-[12px] bg-action text-white">
              <Icon name={cat.icon} className="size-7" />
            </span>
            <div>
              <h1 className="font-display text-4xl font-black tracking-tight @3xl:text-5xl">
                {cat.name.toUpperCase()}
              </h1>
              <p className="max-w-xl text-base text-white/75 mt-1">{cat.short}</p>
            </div>
          </div>
        </div>
      </div>
      <Section title={`${cat.services.length} ${t("cat_services_available")}`}>
        <div className="grid gap-4 @3xl:grid-cols-2 @5xl:grid-cols-3">
          {cat.services.map((s) => (
            <ServiceCard key={s.id} svc={s} />
          ))}
        </div>
      </Section>
    </>
  );
}
