export interface Service {
  id: string;
  categoryId: string;
  name: string;
  unit: string;
  provider: "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER";
  includes: string[];
  excludes: string[];
  description: string;
  image: string;
  imageFit?: "cover" | "contain";
}

export interface Category {
  id: string;
  name: string;
  short: string;
  icon: string;
  image: string;
  imageFit?: "cover" | "contain";
  services: Service[];
}

export interface Product {
  id: string;
  name: string;
  description: string;
  priceAOA: number;
  promotionalPriceAOA?: number;
  available: boolean;
  stock: number;
  sellerName: string;
  sellerId: string;
  sellerType: "COMPANY" | "PARTNER" | "PRACA_SELLER";
  category: string;
  image: string;
  imageFit?: "cover" | "contain";
  deliveryLocation: string;
  estimatedDelivery: string;
  warranty?: string;
  unit: string;
  rating?: number;
  reviewsCount?: number;
  badge?: string;
  // Praça Marketplace Specific Fields
  isPraca?: boolean;
  pracaCategoryId?: string;
  subcategory?: string;
  brand?: string;
  sku?: string;
  condition?: "NOVO" | "USADO";
  images?: string[];
  platformCommissionRate?: number; // e.g. 10 (%)
  affiliateCommissionRate?: number; // e.g. 5 (%)
  variations?: Array<{ name: string; options: string[] }>;
  deliveryOption?: "DELIVERY" | "PICKUP" | "BOTH";
  status?: "ATIVO" | "OCULTO" | "PENDENTE_APROVACAO" | "ARQUIVADO";
}

export const PROVIDERS = {
  COMPANY_OWNED: "Equipa Resolve",
  INDEPENDENT_PARTNER: "Parceiro verificado",
  BUSINESS_PARTNER: "Empresa parceira",
} as const;

export interface SubscriptionPlan {
  id: "free" | "family" | "premium" | "business";
  name: string;
  badge?: string;
  priceAOA: number;
  period: "mês";
  description: string;
  benefits: string[];
  popular?: boolean;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: "free",
    name: "FREE",
    priceAOA: 0,
    period: "mês",
    description: "Acesso total a todos os serviços da Resolve Express sem compromisso mensal.",
    benefits: [
      "Acesso aos 12 departamentos",
      "Pagamento por serviço ou produto",
      "Suporte via WhatsApp",
      "Acompanhamento de pedidos em tempo real",
    ],
  },
  {
    id: "family",
    name: "FAMILY",
    badge: "Mais Popular",
    priceAOA: 18000,
    period: "mês",
    popular: true,
    description: "Benefícios exclusivos para o cuidado contínuo da sua casa e família.",
    benefits: [
      "10% de desconto em Serviços para Casa e Lavandaria",
      "Agendamento prioritário nos fins-de-semana",
      "1 Lavagem auto externa de cortesia por mês",
      "Atribuição preferencial da mesma equipa de limpeza",
      "Cancelamento gratuito até 2h antes",
    ],
  },
  {
    id: "premium",
    name: "PREMIUM",
    priceAOA: 38000,
    period: "mês",
    description: "Máxima conveniência, rapidez e atendimento VIP para clientes exigentes.",
    benefits: [
      "15% de desconto em todos os serviços e produtos parceiros",
      "Taxa de urgência/deslocação gratuita no Huambo",
      "Linha direta VIP de WhatsApp com gestor pessoal",
      "Garantia de atendimento no próprio dia (quando solicitado até às 12h)",
      "2 check-ups preventivos de canalização/eletricidade por ano",
    ],
  },
  {
    id: "business",
    name: "BUSINESS",
    badge: "Empresas",
    priceAOA: 95000,
    period: "mês",
    description: "Soluções completas e centralizadas para escritórios, clínicas e empresas.",
    benefits: [
      "Faturação mensal unificada com NIF",
      "Gestor de conta corporativo dedicado",
      "Limpeza e manutenção programada com SLA garantido",
      "Tarifas especiais para frotas de viaturas e estafetagem",
      "Substituição de funcionário em menos de 2 horas",
    ],
  },
];

type RawCategory = [
  string, // id
  string, // name (em português exato)
  string, // short
  string, // icon
  string, // image
  "COMPANY_OWNED" | "INDEPENDENT_PARTNER" | "BUSINESS_PARTNER", // provider
  string, // unit
  string[], // services
  string[], // includes
  string[], // excludes
];

// Nomes traduzidos para Português conforme exigido na Secção 6
const rawCategories: RawCategory[] = [
  [
    "casa",
    "Serviços para Casa",
    "Limpeza e organização da sua casa.",
    "Home",
    "",
    "COMPANY_OWNED",
    "divisão",
    [
      "Limpeza geral",
      "Limpeza profunda",
      "Limpeza de cozinhas",
      "Limpeza de casas de banho",
      "Lavagem de louça",
      "Limpeza de quartos",
      "Limpeza de quintais",
      "Organização doméstica",
      "Limpeza pós-evento",
      "Limpeza após mudanças",
    ],
    [
      "Produtos de limpeza profissionais",
      "Equipa uniformizada e identificada",
      "Verificação final consigo",
    ],
    [
      "Remoção de entulho",
      "Trabalhos em altura sem equipamento adequado",
    ],
  ],
  [
    "lavandaria",
    "Lavandaria",
    "Roupa lavada, passada e entregue.",
    "Shirt",
    "",
    "COMPANY_OWNED",
    "kg",
    [
      "Lavagem de roupas",
      "Engomadoria",
      "Dobragem",
      "Secagem",
      "Recolha e entrega",
      "Lavagem de cobertores",
      "Lavagem de cortinas",
      "Lavagem de tapetes",
    ],
    [
      "Detergente e amaciador",
      "Saco identificado por cliente",
      "Prazo combinado na confirmação",
    ],
    [
      "Peças de limpeza a seco especial",
      "Reparação de costuras",
    ],
  ],
  [
    "food",
    "Alimentação",
    "Refeições quentes, à sua porta.",
    "UtensilsCrossed",
    "",
    "BUSINESS_PARTNER",
    "dose",
    [
      "Frango assado",
      "Cafraia",
      "Marmitas",
      "Pequeno-almoço",
      "Almoço",
      "Jantar",
      "Pizzas",
      "Hambúrgueres",
      "Sumos naturais",
      "Cozinheiro ao domicílio",
      "Catering",
    ],
    [
      "Embalagem térmica",
      "Entrega pelo restaurante parceiro",
    ],
    [
      "Bebidas não indicadas no pedido",
      "Loiça e mobiliário para eventos (salvo catering)",
    ],
  ],
  [
    "family",
    "Família e Cuidados",
    "Cuidado de confiança para quem ama.",
    "HeartHandshake",
    "",
    "INDEPENDENT_PARTNER",
    "hora",
    [
      "Babysitting",
      "Acompanhamento de crianças",
      "Acompanhamento de idosos",
      "Companhia para idosos",
      "Acompanhamento a consultas",
      "Apoio familiar",
      "Apoio escolar e explicação",
    ],
    [
      "Cuidador com documentos verificados",
      "Relatório breve no fim do serviço",
    ],
    [
      "Administração de medicamentos sem prescrição",
      "Cuidados de enfermagem",
    ],
  ],
  [
    "auto",
    "Automóveis",
    "O seu carro limpo sem sair de casa.",
    "Car",
    "",
    "COMPANY_OWNED",
    "viatura",
    [
      "Lavagem exterior",
      "Lavagem interior",
      "Higienização",
      "Polimento",
      "Lavagem de motorizadas",
      "Pequenas assistências",
    ],
    [
      "Produtos automóveis próprios",
      "Lavagem no local indicado",
    ],
    [
      "Reparações mecânicas",
      "Água, quando não houver ponto disponível",
    ],
  ],
  [
    "shopping",
    "Compras",
    "Fazemos as compras por si.",
    "ShoppingBasket",
    "",
    "COMPANY_OWNED",
    "pedido",
    [
      "Compras de supermercado",
      "Compras no mercado",
      "Compras em lojas",
      "Compras de produtos domésticos",
      "Compras personalizadas",
      "Recolha de encomendas",
    ],
    [
      "Fotografia do talão",
      "Confirmação de substituições consigo",
    ],
    [
      "Valor dos produtos (pago à parte)",
      "Produtos sujeitos a licença",
    ],
  ],
  [
    "garden",
    "Jardinagem",
    "Quintal e jardim bem cuidados.",
    "Sprout",
    "",
    "INDEPENDENT_PARTNER",
    "m²",
    [
      "Corte de relva",
      "Limpeza de quintais",
      "Poda",
      "Manutenção de jardins",
      "Plantação",
      "Limpeza de terrenos",
    ],
    [
      "Ferramentas do profissional",
      "Recolha dos resíduos verdes",
    ],
    [
      "Plantas e adubo (orçamentados à parte)",
      "Abate de árvores de grande porte",
    ],
  ],
  [
    "tech",
    "Reparações e Assistência Técnica",
    "Reparações feitas por quem sabe.",
    "Wrench",
    "",
    "INDEPENDENT_PARTNER",
    "visita",
    [
      "Canalização",
      "Eletricidade",
      "Carpintaria",
      "Pintura",
      "Montagem de móveis",
      "Instalação de equipamentos",
      "Reparações domésticas",
    ],
    [
      "Diagnóstico no local",
      "Mão de obra orçamentada",
    ],
    [
      "Materiais e peças (orçamentados à parte)",
      "Obras que exijam licença",
    ],
  ],
  [
    "beauty",
    "Beleza e Cuidados Pessoais",
    "Beleza ao domicílio, com hora marcada.",
    "Scissors",
    "",
    "INDEPENDENT_PARTNER",
    "pessoa",
    [
      "Cabeleireiro",
      "Tranças",
      "Barbeiro",
      "Manicure",
      "Pedicure",
      "Maquilhagem",
      "Penteados",
    ],
    [
      "Material higienizado",
      "Profissional com portefólio verificado",
    ],
    [
      "Extensões e cabelo sintético (salvo indicação)",
      "Tratamentos estéticos clínicos",
    ],
  ],
  [
    "delivery",
    "Entregas",
    "Levamos de um ponto ao outro.",
    "Package",
    "",
    "COMPANY_OWNED",
    "entrega",
    [
      "Documentos",
      "Encomendas",
      "Recolha de produtos",
      "Entregas de refeições",
      "Entregas comerciais",
    ],
    [
      "Confirmação de entrega",
      "Contacto do estafeta no dia",
    ],
    [
      "Objetos proibidos ou perigosos",
      "Volumes acima de 20 kg sem aviso",
    ],
  ],
  [
    "agua-gas",
    "Água e Gás",
    "Água e gás sem filas.",
    "Droplets",
    "",
    "BUSINESS_PARTNER",
    "unidade",
    [
      "Água engarrafada",
      "Garrafões",
      "Botijas de gás (fornecedores autorizados)",
      "Produtos essenciais",
    ],
    [
      "Fornecedor autorizado",
      "Entrega à porta",
    ],
    [
      "Instalação de gás",
      "Troca de vasilhame sem casco",
    ],
  ],
  [
    "business",
    "Serviços para Empresas",
    "Operações simples para a sua empresa.",
    "Building2",
    "",
    "COMPANY_OWNED",
    "contrato",
    [
      "Limpeza empresarial",
      "Limpeza de escritórios",
      "Manutenção comercial",
      "Lavagem de frotas",
      "Entregas empresariais",
      "Apoio logístico",
      "Jardinagem empresarial",
    ],
    [
      "Gestor de conta dedicado",
      "Faturação mensal",
    ],
    [
      "Serviços fora do contrato acordado",
    ],
  ],
];

const slug = (e: string) =>
  e
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

// Imagens configuradas dinamicamente pelo Administrador (vazio por defeito)
export const SERVICE_IMAGES: Record<string, string> = {};

export const CATEGORIES: Category[] = rawCategories.map(
  ([id, name, short, icon, image, provider, unit, services, includes, excludes]) => ({
    id,
    name,
    short,
    icon,
    image,
    services: services.map((s) => ({
      id: `${id}--${slug(s)}`,
      categoryId: id,
      name: s,
      unit,
      provider,
      includes,
      excludes,
      description: `${s} em Huambo, acompanhado pela Resolve Express do pedido à conclusão.`,
      image:
        SERVICE_IMAGES[`${id}--${slug(s)}`] ||
        SERVICE_IMAGES[s] ||
        image,
    })),
  })
);

export const DEFAULT_FEATURED: string[] = [];

export interface AngolaProvince {
  id: string;
  name: string;
  capital: string;
  municipalities: string[];
}

export const ANGOLA_PROVINCES: AngolaProvince[] = [
  {
    id: "huambo",
    name: "Huambo",
    capital: "Huambo",
    municipalities: ["Huambo", "Bailundo", "Caála", "Catchiungo", "Chicala-Choloanga", "Chinjenje", "Ecunha", "Londuimbali", "Longonjo", "Mungo", "Ucuma"],
  },
  {
    id: "luanda",
    name: "Luanda",
    capital: "Luanda",
    municipalities: ["Luanda", "Belas", "Cacuaco", "Cazenga", "Icolo e Bengo", "Kilamba Kiaxi", "Quiçama", "Talatona", "Viana"],
  },
  {
    id: "benguela",
    name: "Benguela",
    capital: "Benguela",
    municipalities: ["Benguela", "Baía Farta", "Balombo", "Bocoio", "Caimbambo", "Catumbela", "Chongoroi", "Cubal", "Ganda", "Lobito"],
  },
  {
    id: "huila",
    name: "Huíla",
    capital: "Lubango",
    municipalities: ["Lubango", "Caconda", "Caluquembe", "Chiange", "Chibia", "Chicomba", "Chipindo", "Cuvango", "Humpata", "Jamba", "Matala", "Quilengues", "Quipungo"],
  },
  {
    id: "cabinda",
    name: "Cabinda",
    capital: "Cabinda",
    municipalities: ["Cabinda", "Belize", "Buco-Zau", "Cacongo"],
  },
  {
    id: "bie",
    name: "Bié",
    capital: "Cuíto",
    municipalities: ["Cuíto", "Andulo", "Camacupa", "Catabola", "Chinguar", "Chitembo", "Cuemba", "Cunhinga", "Nharea"],
  },
  {
    id: "cuanza-sul",
    name: "Cuanza Sul",
    capital: "Sumbe",
    municipalities: ["Sumbe", "Amboim (Gabela)", "Cassongue", "Cela (Waku Kungo)", "Conda", "Ebo", "Libolo", "Mussende", "Porto Amboim", "Quibala", "Quilenda", "Seles"],
  },
  {
    id: "cuanza-norte",
    name: "Cuanza Norte",
    capital: "Ndalatando",
    municipalities: ["Cazengo (Ndalatando)", "Ambaca", "Banga", "Bolongongo", "Cambambe", "Golungo Alto", "Gonguembo", "Lucala", "Quiculungo", "Samba Caju"],
  },
  {
    id: "malanje",
    name: "Malanje",
    capital: "Malanje",
    municipalities: ["Malanje", "Cacuso", "Calandula", "Cambundi-Catembo", "Cangandala", "Caombo", "Cuaba Nzogo", "Cunda-dia-Baze", "Luquembo", "Marimba", "Massango", "Mucari", "Quela", "Quirima"],
  },
  {
    id: "namibe",
    name: "Namibe",
    capital: "Moçâmedes",
    municipalities: ["Moçâmedes", "Bibala", "Camucuio", "Tômbwa", "Virei"],
  },
  {
    id: "uige",
    name: "Uíge",
    capital: "Uíge",
    municipalities: ["Uíge", "Ambuíla", "Bembe", "Buengas", "Bungo", "Damba", "Milunga", "Mucaba", "Negage", "Puri", "Quimbele", "Quitexe", "Sanza Pombo", "Songo", "Zombo"],
  },
  {
    id: "zaire",
    name: "Zaire",
    capital: "Mbanza Kongo",
    municipalities: ["Mbanza Kongo", "Cuimba", "Nóqui", "N'zeto", "Soyo", "Tomboco"],
  },
  {
    id: "bengo",
    name: "Bengo",
    capital: "Caxito",
    municipalities: ["Dande (Caxito)", "Ambriz", "Bula Atumba", "Dembos", "Nambuangongo", "Pango Aluquém"],
  },
  {
    id: "cunene",
    name: "Cunene",
    capital: "Ondjiva",
    municipalities: ["Cuanhama (Ondjiva)", "Cahama", "Curoca", "Cuvelai", "Namacunde", "Ombadja"],
  },
  {
    id: "cuando-cubango",
    name: "Cuando Cubango",
    capital: "Menongue",
    municipalities: ["Menongue", "Calai", "Cuangar", "Cuchi", "Cuito Cuanavale", "Dirico", "Mavinga", "Nancova", "Rivungo"],
  },
  {
    id: "moxico",
    name: "Moxico",
    capital: "Luena",
    municipalities: ["Moxico (Luena)", "Alto Zambeze", "Bundas", "Camanongue", "Cameia", "Léua", "Luau", "Luacano", "Luchazes"],
  },
  {
    id: "lunda-norte",
    name: "Lunda Norte",
    capital: "Dundo",
    municipalities: ["Chitato (Dundo)", "Cambulo", "Capenda-Camulemba", "Caungula", "Cuango", "Cuílo", "Lóvua", "Lubalo", "Lucapa", "Xá-Muteba"],
  },
  {
    id: "lunda-sul",
    name: "Lunda Sul",
    capital: "Saurimo",
    municipalities: ["Saurimo", "Cacolo", "Dala", "Muconda"],
  },
];

export const LOCATIONS = ANGOLA_PROVINCES.map((p) => ({
  id: p.id,
  name: `${p.name}`,
  capital: p.capital,
  active: true,
}));

export const SLOTS = ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"];

export interface PaymentMethodDef {
  id: "mcx" | "ref" | "transfer" | "cash" | "wallet";
  name: string;
  badge?: string;
  note: string;
  icon: string;
  ready: boolean;
}

export const PAYMENTS: PaymentMethodDef[] = [
  {
    id: "mcx",
    name: "Multicaixa Express",
    badge: "Instantâneo",
    note: "Pague com o seu telemóvel na app Multicaixa Express em segundos sem custos adicionais.",
    icon: "Smartphone",
    ready: true,
  },
  {
    id: "ref",
    name: "Referência Multicaixa",
    badge: "ATM / App",
    note: "Pague com Entidade e Referência em qualquer Caixa Automático ou banco online.",
    icon: "CreditCard",
    ready: true,
  },
  {
    id: "transfer",
    name: "Transferência Bancária (IBAN)",
    badge: "Comprovativo",
    note: "Transferência para contas oficiais BAI, BFA, Millennium Atlântico ou Banco Sol com envio de talão.",
    icon: "Landmark",
    ready: true,
  },
  {
    id: "cash",
    name: "Pagamento na Entrega (TPA / Dinheiro)",
    badge: "No Domicílio",
    note: "Pague ao estafeta no acto da entrega com cartão no terminal TPA móvel ou em dinheiro com troco garantido.",
    icon: "Banknote",
    ready: true,
  },
  {
    id: "wallet",
    name: "Carteira Digital Resolve Express",
    badge: "Saldo em Conta",
    note: "Debite diretamente do saldo da sua carteira na plataforma sem passos adicionais.",
    icon: "Wallet",
    ready: true,
  },
];

export interface AngolaBank {
  id: string;
  name: string;
  shortName: string;
  iban: string;
  accountNumber: string;
  holder: string;
  nif: string;
}

export const ANGOLA_BANKS: AngolaBank[] = [
  {
    id: "bai",
    name: "Banco BAI (Banco Angolano de Investimentos)",
    shortName: "BAI",
    iban: "",
    accountNumber: "",
    holder: "",
    nif: "",
  },
  {
    id: "bfa",
    name: "Banco BFA (Banco de Fomento Angola)",
    shortName: "BFA",
    iban: "",
    accountNumber: "",
    holder: "",
    nif: "",
  },
  {
    id: "atlantico",
    name: "Banco Millennium Atlântico (BMA)",
    shortName: "Atlântico",
    iban: "",
    accountNumber: "",
    holder: "",
    nif: "",
  },
  {
    id: "sol",
    name: "Banco Sol",
    shortName: "Banco Sol",
    iban: "",
    accountNumber: "",
    holder: "",
    nif: "",
  },
];

export const LEGAL_DOCS: Record<string, string> = {
  termos: "Termos e condições",
  privacidade: "Política de privacidade",
  cookies: "Política de cookies",
  cancelamento: "Política de cancelamento",
  reembolso: "Política de reembolso",
  profissionais: "Termos para profissionais",
  empresas: "Termos para empresas parceiras",
};

// ==========================================
// MARKETPLACE DE PRODUTOS (SISTEMA B)
// ==========================================

export const PRODUCT_CATEGORIES = [
  "Todos",
  "Alimentação",
  "Bebidas",
  "Mercearia",
  "Higiene pessoal",
  "Limpeza doméstica",
  "Produtos para casa",
  "Acessórios",
  "Produtos de beleza",
  "Produtos para automóveis",
  "Água e gás",
  "Outros produtos",
] as const;

export const INITIAL_PRODUCTS: Product[] = [];

export const allServices = (): Service[] => CATEGORIES.flatMap((c) => c.services);
export const findService = (id: string): Service | undefined =>
  allServices().find((s) => s.id === id);
export const findCategory = (id: string): Category | undefined =>
  CATEGORIES.find((c) => c.id === id);

export interface HeroBanner {
  id: string;
  eyebrow: string;
  badge: string;
  titleStart: string;
  titleHighlight: string;
  description: string;
  primaryBtn: string;
  primaryTo: string;
  secondaryBtn: string;
  secondaryTo: string;
  footerText?: string;
  image: string;
  imageFit?: "cover" | "contain";
  mobileImage?: string;
  mobileImageFit?: "cover" | "contain";
  active?: boolean;
  // Controlos de Visibilidade pelo Super Admin
  showEyebrow?: boolean;
  showBadge?: boolean;
  showTitle?: boolean;
  showDescription?: boolean;
  showButtons?: boolean;
  showPrimaryBtn?: boolean;
  showSecondaryBtn?: boolean;
  showFooterText?: boolean;
}

export const DEFAULT_HERO_BANNERS: HeroBanner[] = [];

// ==========================================
// MÓDULO A PRAÇA — MARKETPLACE & AFILIADOS
// ==========================================

export interface PracaCategory {
  id: string;
  name: string;
  description: string;
  icon: string;
  image: string;
  active: boolean;
  order: number;
  subcategories: string[];
  defaultCommissionRate: number; // % padrão da RESOLVEEXPRESS (ex: 10%)
  affiliateCommissionRate: number; // % padrão de afiliados (ex: 5%)
}

export const INITIAL_PRACA_CATEGORIES: PracaCategory[] = [
  {
    id: "moda-vestuario",
    name: "Moda e Vestuário",
    description: "Roupas masculinas, femininas, infantis, trajes tradicionais e vestuário casual.",
    icon: "Shirt",
    image: "",
    active: true,
    order: 1,
    subcategories: ["Homem", "Mulher", "Criança", "Panos Africanos", "Roupa Desportiva", "Acessórios de Moda"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "calcados",
    name: "Calçados",
    description: "Sapatilhas, sapatos clássicos, sandálias, chinelos e botas para todas as ocasiões.",
    icon: "Footprints",
    image: "",
    active: true,
    order: 2,
    subcategories: ["Sapatilhas / Sneakers", "Sapatos Sociais", "Sandálias", "Chinelos", "Botas", "Calçado Infantil"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "beleza-cosmeticos",
    name: "Beleza e Cosméticos",
    description: "Cuidados com a pele, maquilhagem, cabelos crespos e lisos, perfumes e barbearia.",
    icon: "Sparkles",
    image: "",
    active: true,
    order: 3,
    subcategories: ["Maquilhagem", "Cuidados Capilares", "Perfumes", "Skincare", "Barbearia", "Unhas"],
    defaultCommissionRate: 12,
    affiliateCommissionRate: 6,
  },
  {
    id: "electronicos-tecnologia",
    name: "Electrónicos e Tecnologia",
    description: "Portáteis, computadores de secretária, monitores, áudio, som e periféricos.",
    icon: "Laptop",
    image: "",
    active: true,
    order: 4,
    subcategories: ["Computadores Portáteis", "Monitores e TVs", "Colunas e Áudio", "Cabos e Adaptadores", "Impressoras"],
    defaultCommissionRate: 8,
    affiliateCommissionRate: 4,
  },
  {
    id: "telemoveis-acessorios",
    name: "Telemóveis e Acessórios",
    description: "Smartphones, telemóveis básicos, capas protectoras, carregadores rápidos e auriculares.",
    icon: "Smartphone",
    image: "",
    active: true,
    order: 5,
    subcategories: ["Smartphones", "Capas e Películas", "Carregadores e Cabos", "Auriculares e Headphones", "Powerbanks"],
    defaultCommissionRate: 8,
    affiliateCommissionRate: 4,
  },
  {
    id: "casa-decoracao",
    name: "Casa e Decoração",
    description: "Artigos para tornar a sua casa acolhedora: tapetes, quadros, candeeiros e têxteis.",
    icon: "Home",
    image: "",
    active: true,
    order: 6,
    subcategories: ["Iluminação", "Têxteis de Cama e Banho", "Quadros e Espelhos", "Cortinas", "Vasos e Plantas"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "moveis",
    name: "Móveis",
    description: "Sofás confortáveis, mesas de jantar, camas de casal e solteiro, roupeiros e secretárias.",
    icon: "Armchair",
    image: "",
    active: true,
    order: 7,
    subcategories: ["Sala de Estar", "Quarto", "Cozinha", "Escritório", "Exterior e Varanda"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 4,
  },
  {
    id: "electrodomesticos",
    name: "Electrodomésticos",
    description: "Frigoríficos, fogões a gás e elétricos, microondas, ferros de engomar e liquidificadores.",
    icon: "Tv",
    image: "",
    active: true,
    order: 8,
    subcategories: ["Grandes Electrodomésticos", "Pequenos Electrodomésticos", "Climatização", "Ferros e Cuidados da Roupa"],
    defaultCommissionRate: 8,
    affiliateCommissionRate: 4,
  },
  {
    id: "alimentacao-bebidas",
    name: "Alimentação e Bebidas",
    description: "Pratos prontos, frango grelhado, pizzas, bolos caseiros, sobremesas e sumos frescos.",
    icon: "UtensilsCrossed",
    image: "",
    active: true,
    order: 9,
    subcategories: ["Refeições Quentes", "Sobremesas e Padaria", "Sumos e Refrescos", "Churrasco", "Marmitas Diárias"],
    defaultCommissionRate: 12,
    affiliateCommissionRate: 5,
  },
  {
    id: "supermercado-mercearia",
    name: "Supermercado e Mercearia",
    description: "Arroz, massa, óleo, fuba, leite, enlatados, açucar e produtos básicos para a despensa.",
    icon: "ShoppingCart",
    image: "",
    active: true,
    order: 10,
    subcategories: ["Cestas Básicas", "Mercearia Seca", "Lacticínios", "Temperos e Óleos", "Snacks e Bolachas"],
    defaultCommissionRate: 7,
    affiliateCommissionRate: 3,
  },
  {
    id: "higiene-limpeza",
    name: "Higiene e Limpeza",
    description: "Detergentes, desinfetantes, lixívias, sabonetes, papel higiénico e produtos para o lar.",
    icon: "SprayCan",
    image: "",
    active: true,
    order: 11,
    subcategories: ["Limpeza Doméstica", "Higiene Pessoal", "Desinfeção", "Lavandaria e Roupas"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "saude-bem-estar",
    name: "Saúde e Bem-estar",
    description: "Termómetros, medidores de tensão, suplementos alimentares, vitaminas e cuidados pessoais.",
    icon: "HeartPulse",
    image: "",
    active: true,
    order: 12,
    subcategories: ["Primeiros Socorros", "Vitaminas e Suplementos", "Equipamentos de Saúde", "Massagem e Relaxamento"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "bebes-criancas",
    name: "Bebés e Crianças",
    description: "Fraldas, toalhetes, leite infantil, brinquedos educativos, carrinhos e roupas de recém-nascido.",
    icon: "Baby",
    image: "",
    active: true,
    order: 13,
    subcategories: ["Fraldas e Higiene", "Alimentação de Bebé", "Brinquedos", "Roupas e Calçado Infantil", "Puericultura"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "desporto-lazer",
    name: "Desporto e Lazer",
    description: "Bolas de futebol, calções, pesos, cordas, material de pesca, campismo e lazer ao ar livre.",
    icon: "Trophy",
    image: "",
    active: true,
    order: 14,
    subcategories: ["Futebol", "Fitness e Ginásio", "Ciclismo", "Pesca e Ar Livre", "Jogos de Tabuleiro"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "automoveis-acessorios",
    name: "Automóveis e Acessórios",
    description: "Baterias, capas de bancos, óleos lubrificantes, ambientadores, lâmpadas e ferramentas auto.",
    icon: "Car",
    image: "",
    active: true,
    order: 15,
    subcategories: ["Óleos e Fluidos", "Baterias", "Acessórios de Interior", "Limpeza e Detalhe Auto", "Pneus e Jantes"],
    defaultCommissionRate: 9,
    affiliateCommissionRate: 4,
  },
  {
    id: "materiais-construcao",
    name: "Materiais de Construção",
    description: "Sacos de cimento, tintas, tubos de canalização, fios elétricos, ferramentas e ferragens.",
    icon: "Hammer",
    image: "",
    active: true,
    order: 16,
    subcategories: ["Cimento e Inertes", "Tintas e Acessórios", "Material Elétrico", "Material de Canalização", "Ferramentas Manuais"],
    defaultCommissionRate: 8,
    affiliateCommissionRate: 3,
  },
  {
    id: "livros-material-escolar",
    name: "Livros e Material Escolar",
    description: "Manuais escolares, cadernos pautados, mochilas, estojos, canetas e literatura geral.",
    icon: "BookOpen",
    image: "",
    active: true,
    order: 17,
    subcategories: ["Manuais Escolares", "Papelaria e Cadernos", "Mochilas e Estojos", "Livros de Literatura", "Material de Desenho"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
  {
    id: "produtos-digitais",
    name: "Produtos Digitais",
    description: "Cursos em vídeo, apostilas em PDF, modelos de documentos e recursos formativos.",
    icon: "Download",
    image: "",
    active: true,
    order: 18,
    subcategories: ["Cursos Online", "E-books e Guias", "Templates e Planilhas", "Softwares e Licenças"],
    defaultCommissionRate: 15,
    affiliateCommissionRate: 10,
  },
  {
    id: "artesanato-produtos-locais",
    name: "Artesanato e Produtos Locais",
    description: "Esculturas em madeira, cestaria do Planalto Central, tecidos artesanais e lembranças de Angola.",
    icon: "Palette",
    image: "",
    active: true,
    order: 19,
    subcategories: ["Esculturas", "Cestaria Tradicional", "Pinturas e Telas", "Lembranças e Souvenirs"],
    defaultCommissionRate: 12,
    affiliateCommissionRate: 6,
  },
  {
    id: "outros-produtos",
    name: "Outros Produtos",
    description: "Artigos variados, utilidades do dia a dia, presentes especiais e novidades diversas.",
    icon: "Package",
    image: "",
    active: true,
    order: 20,
    subcategories: ["Utilidades Diversas", "Presentes e Festas", "Brindes", "Artigos de Época"],
    defaultCommissionRate: 10,
    affiliateCommissionRate: 5,
  },
];

export interface SellerRecord {
  id: string;
  userId: string;
  storeName: string;
  ownerName: string;
  phone: string;
  whatsapp: string;
  email: string;
  province: string;
  municipio: string;
  address: string;
  sellerType: "INDIVIDUAL" | "MERCHANT" | "COMPANY";
  nifOrBi: string;
  description: string;
  logo: string;
  bannerImage?: string;
  status: "REGISTO_INICIADO" | "EM_ANALISE" | "DOCS_PENDENTES" | "APROVADO" | "REJEITADO" | "SUSPENSO";
  rejectionReason?: string;
  commissionRate?: number;
  affiliateCommissionRate?: number;
  rating: number;
  totalSalesCount: number;
  totalGrossAOA: number;
  totalPlatformCommissionAOA: number;
  totalAffiliateCommissionAOA: number;
  netBalanceAOA: number;
  pendingBalanceAOA: number;
  bankAccount?: {
    bankName: string;
    iban: string;
    holder: string;
    nif: string;
  };
  createdAt: string;
}

export const INITIAL_SELLERS: SellerRecord[] = [];

export interface AffiliateRecord {
  id: string;
  userId: string;
  code: string;
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  status: "ATIVO" | "EM_ANALISE" | "SUSPENSO";
  defaultCommissionRate?: number;
  totalClicks: number;
  uniqueClicks: number;
  totalOrdersReferred: number;
  totalSalesVolumeAOA: number;
  pendingCommissionAOA: number;
  availableCommissionAOA: number;
  paidCommissionAOA: number;
  bankAccount?: {
    bankName: string;
    iban: string;
    holder: string;
  };
  createdAt: string;
}

export const INITIAL_AFFILIATES: AffiliateRecord[] = [];

export interface AffiliateLinkRecord {
  id: string;
  affiliateId: string;
  affiliateCode: string;
  targetType: "PRACA_PRODUCT" | "SERVICE" | "CATEGORY" | "GENERAL";
  targetId: string;
  targetTitle: string;
  targetPriceAOA: number;
  commissionPercent: number;
  estimatedCommissionAOA: number;
  url: string;
  clicks: number;
  conversions: number;
  createdAt: string;
}

export const INITIAL_AFFILIATE_LINKS: AffiliateLinkRecord[] = [];

export interface AffiliateConversionRecord {
  id: string;
  affiliateId: string;
  affiliateCode: string;
  orderId?: string;
  bookingId?: string;
  itemType: "PRODUCT" | "SERVICE";
  itemId: string;
  itemName: string;
  saleAmountAOA: number;
  affiliateCommissionPercent: number;
  commissionAmountAOA: number;
  platformCommissionAOA: number;
  sellerId?: string;
  sellerNetAOA?: number;
  status: "PENDENTE" | "APROVADO" | "DISPONIVEL" | "PAGO" | "CANCELADO";
  createdAt: string;
  approvedAt?: string;
}

export const INITIAL_AFFILIATE_CONVERSIONS: AffiliateConversionRecord[] = [];

export interface PracaPayoutRequest {
  id: string;
  requesterType: "SELLER" | "AFFILIATE";
  requesterId: string;
  requesterName: string;
  storeOrAffiliateName: string;
  amountAOA: number;
  method: "TRANSFERENCIA_BANCARIA" | "MULTICAIXA_EXPRESS";
  bankName: string;
  iban: string;
  accountHolder: string;
  status: "PENDENTE" | "EM_PROCESSAMENTO" | "PAGO" | "REJEITADO";
  createdAt: string;
  processedAt?: string;
  receiptUrl?: string;
  adminNote?: string;
}

export const INITIAL_PRACA_PAYOUTS: PracaPayoutRequest[] = [];

export interface PracaSettings {
  defaultPlatformCommission: number; // e.g. 10 (%)
  defaultAffiliateCommission: number; // e.g. 5 (%)
  affiliateCommissionPayer: "SELLER" | "PLATFORM" | "SPLIT";
  minPayoutAmountAOA: number; // e.g. 10000 Kz
  attributionWindowDays: number; // e.g. 30
  autoApproveSellers: boolean;
  autoApproveProducts: boolean;
}

export const INITIAL_PRACA_SETTINGS: PracaSettings = {
  defaultPlatformCommission: 10,
  defaultAffiliateCommission: 5,
  affiliateCommissionPayer: "SELLER",
  minPayoutAmountAOA: 10000,
  attributionWindowDays: 30,
  autoApproveSellers: false,
  autoApproveProducts: true,
};

export const INITIAL_PRACA_PRODUCTS: Product[] = [];

// ==========================================
// MÓDULO IMPORTAÇÃO — CARTÕES VIRTUAIS & COTAÇÕES
// ==========================================

export interface VirtualCardRequest {
  id: string; // e.g. VCR-001
  customerName: string;
  phone: string;
  whatsapp: string;
  email: string;
  province: string;
  municipio: string;
  purpose: "COMPRAS_PESSOAIS" | "ASSINATURAS_DIGITAIS" | "COMERCIO_IMPORTACAO" | "VIAGENS" | "OUTRO";
  preferredCardProvider?: "WISE" | "PYYPL" | "REDOTPAY" | "MULTICAIXA_INTERNACIONAL" | "QUALQUER_RECOMENDADO";
  notes?: string;
  status: "PENDENTE" | "EM_ATENDIMENTO" | "CONCLUIDO" | "CANCELADO";
  adminNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export const INITIAL_VIRTUAL_CARD_REQUESTS: VirtualCardRequest[] = [];

export interface ImportQuoteRequest {
  id: string; // e.g. IMP-2026-000001
  userId?: string;
  customerName: string;
  phone: string;
  whatsapp: string;
  email: string;
  productName: string;
  productUrl?: string;
  photoUrl?: string;
  quantity: number;
  originCountryOrStore: string; // e.g. "China / Alibaba", "EUA / Amazon", "Portugal", "Dubai"
  deliveryProvince: string;
  deliveryMunicipio: string;
  deliveryAddress?: string;
  specifications?: string;
  status:
    | "COTACAO_PENDENTE"
    | "COTACAO_ENVIADA"
    | "APROVADA_PELO_CLIENTE"
    | "ENCOMENDA_PAGA"
    | "EM_TRANSITO_INTERNACIONAL"
    | "NA_ALFANDEGA"
    | "ENTREGUE"
    | "CANCELADA";
  // Quote breakdown calculated by Resolve Express
  productPriceOriginal?: string; // e.g. "$180 USD"
  productPriceAOA?: number;
  internationalFreightAOA?: number;
  customsAndTaxesAOA?: number;
  handlingFeeAOA?: number;
  estimatedDays?: string; // e.g. "12 a 18 dias úteis"
  totalQuotedAOA?: number;
  quoteNotes?: string;
  createdAt: string;
  quotedAt?: string;
  approvedAt?: string;
}

export const INITIAL_IMPORT_QUOTES: ImportQuoteRequest[] = [];

// ==========================================
// MÓDULO INTERMEDIÁRIO — BENS MATERIAIS & NEGOCIAÇÃO
// ==========================================

export interface IntermediaryCategory {
  id: string;
  name: string;
  description: string;
  icon: string;
  image: string;
  active: boolean;
  order: number;
  subcategories: string[];
  suggestedCommissionPercent: number; // e.g. 3% for real estate/cars, 5% for equipment
}

export const INITIAL_INTERMEDIARY_CATEGORIES: IntermediaryCategory[] = [
  {
    id: "casas-apartamentos",
    name: "Casas e Apartamentos",
    description: "Vivendas T3/T4, apartamentos residenciais, moradias fechadas e propriedades no Huambo e outras províncias.",
    icon: "Home",
    image: "",
    active: true,
    order: 1,
    subcategories: ["Vivendas", "Apartamentos", "Casas em Condomínio", "Edifícios Comerciais", "Quintas e Casas de Campo"],
    suggestedCommissionPercent: 3,
  },
  {
    id: "terrenos",
    name: "Terrenos e Lotes",
    description: "Terrenos urbanizados, parcelas para construção, lotes agro-industriais e quintas com direito de superfície.",
    icon: "Map",
    image: "",
    active: true,
    order: 2,
    subcategories: ["Lotes Urbanos", "Terrenos Agrícolas", "Parcelas Comerciais", "Espaços Industriais"],
    suggestedCommissionPercent: 3,
  },
  {
    id: "automoveis",
    name: "Automóveis e Viaturas",
    description: "Carrinhas 4x4, SUV, viaturas ligeiras, autocarros de passageiros e viaturas de carga.",
    icon: "Car",
    image: "",
    active: true,
    order: 3,
    subcategories: ["Pickups e 4x4", "SUV e Carrinhas Familiares", "Citadinos Económicos", "Camiões e Furgões de Carga"],
    suggestedCommissionPercent: 3,
  },
  {
    id: "motorizadas",
    name: "Motorizadas e Motos",
    description: "Motos de trabalho, triciclos de carga (Kupapatas), scooters e motas de transporte rápido.",
    icon: "Bike",
    image: "",
    active: true,
    order: 4,
    subcategories: ["Motos de Trabalho 125/150cc", "Triciclos de Carga", "Scooters Urbanas", "Motos Todo-o-Terreno"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "maquinas-industriais",
    name: "Máquinas e Equipamentos Industriais",
    description: "Geradores industriais de alta potência, compressores de ar, tornos mecânicos e prensas.",
    icon: "Cog",
    image: "",
    active: true,
    order: 5,
    subcategories: ["Geradores Diesel", "Compressores Industriais", "Máquinas de Soldadura", "Tornos e Ferramentas Pesadas"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "equipamentos-agricolas",
    name: "Equipamentos Agrícolas",
    description: "Tratores agrícolas, reboques, motobombas de irrigação, debulhadoras e alfaias agrícolas.",
    icon: "Tractor",
    image: "",
    active: true,
    order: 6,
    subcategories: ["Tratores e Reboques", "Sistemas de Irrigação / Bombas", "Fresas e Charruas", "Moageiras de Milho e Fuba"],
    suggestedCommissionPercent: 4,
  },
  {
    id: "maquinas-padaria",
    name: "Máquinas de Padaria e Restauração",
    description: "Fornos industriais a gás/lenha/elétricos, amassadeiras espirais, batedeiras planetárias e vitrines térmicas.",
    icon: "Utensils",
    image: "",
    active: true,
    order: 7,
    subcategories: ["Fornos Industriais", "Amassadeiras e Misturadoras", "Laminadoras e Divisoras", "Bancas de Inox e Fritadeiras"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "mobiliario-escritorio",
    name: "Mobiliário e Equipamento de Escritório",
    description: "Conjuntos de secretárias executivas, cadeiras ergonómicas, estantes e cofres de segurança.",
    icon: "Armchair",
    image: "",
    active: true,
    order: 8,
    subcategories: ["Secretárias Executivas", "Cadeiras de Escritório", "Estantes e Armários Metálicos", "Cofres e Ficheiros"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "eletrodomesticos-bens",
    name: "Eletrodomésticos Pesados",
    description: "Arcas frigoríficas de grande capacidade, fogões industriais e aparelhos de ar condicionado.",
    icon: "Tv",
    image: "",
    active: true,
    order: 9,
    subcategories: ["Arcas Frigoríficas Comerciais", "Aparelhos de AC", "Fogões a Gás 6 Bocas", "Máquinas de Lavar 15kg+"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "computadores-tecnologia",
    name: "Computadores e Servidores",
    description: "Servidores em torre e rack, centrais telefónicas, lotes de computadores completos para empresas.",
    icon: "Laptop",
    image: "",
    active: true,
    order: 10,
    subcategories: ["Servidores e Racks", "Lotes de Computadores", "Centrais PABX / Redes", "Impressoras Multifunções A3"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "materiais-construcao",
    name: "Materiais e Equipamentos de Construção",
    description: "Betoneiras a gasóleo, andaimes metálicos, vibradores de betão e ferramentas pesadas de obra.",
    icon: "Hammer",
    image: "",
    active: true,
    order: 11,
    subcategories: ["Betoneiras e Misturadores", "Andaimes e Escoras", "Equipamentos de Elevação", "Ferramentas Elétricas de Obra"],
    suggestedCommissionPercent: 5,
  },
  {
    id: "outros-bens",
    name: "Outros Bens Materiais",
    description: "Outros equipamentos produtivos, estruturas metálicas, contentores marítimos e bens materiais diversos.",
    icon: "Package",
    image: "",
    active: true,
    order: 12,
    subcategories: ["Contentores 20ft e 40ft", "Estruturas Metálicas", "Tendas de Eventos", "Bens Diversos"],
    suggestedCommissionPercent: 5,
  },
];

export interface IntermediaryListing {
  id: string; // e.g. INT-0001
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  subcategory?: string;
  condition: "NOVO" | "USADO";
  priceAOA: number;
  priceNegotiable: boolean;
  province: string;
  municipio: string;
  bairro?: string;
  images: string[];
  features: Record<string, string>; // e.g. { "Ano": "2021", "Quilometragem": "65.000 km", "Combustível": "Gasóleo" }
  sellerName: string;
  sellerPhone: string;
  sellerWhatsapp: string;
  sellerEmail?: string;
  sellerType: "PROPRIETARIO" | "EMPRESA" | "COMERCIANTE" | "REVENDEDOR";
  status:
    | "RASCUNHO"
    | "PENDENTE_APROVACAO"
    | "PUBLICADO"
    | "OCULTO"
    | "VENDIDO"
    | "ARQUIVADO"
    | "REJEITADO";
  rejectionReason?: string;
  featuredHome?: boolean;
  verifiedBadge?: boolean;
  inspectionStatus?: "NAO_INSPECIONADO" | "PENDENTE_VISTORIA" | "VISTORIA_APROVADA" | "VISTORIA_REPROVADA";
  viewsCount: number;
  intermediationRequestedCount: number;
  createdAt: string;
  updatedAt?: string;
}

export const INITIAL_INTERMEDIARY_LISTINGS: IntermediaryListing[] = [];

export interface IntermediaryNegotiation {
  id: string; // e.g. NEG-2026-000001
  listingId: string;
  listingTitle: string;
  listingPriceAOA: number;
  buyerName: string;
  buyerPhone: string;
  buyerWhatsapp: string;
  sellerName: string;
  sellerPhone: string;
  offeredPriceAOA: number;
  agreedCommissionAOA?: number;
  commissionPayer?: "BUYER" | "SELLER" | "SPLIT";
  inspectionRequested: boolean;
  escrowRequested: boolean;
  status:
    | "PROPOSTA_INICIADA"
    | "EM_ANALISE_RESOLVE"
    | "VISTORIA_AGENDADA"
    | "ACORDO_FIRMADO"
    | "CONCLUIDA"
    | "CANCELADA";
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export const INITIAL_INTERMEDIARY_NEGOTIATIONS: IntermediaryNegotiation[] = [];

