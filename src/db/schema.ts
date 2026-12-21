/**
 * Modelo de dados (SDD §8).
 *
 * Regras:
 * - IDs UUID, valores em centavos (inteiro), datas em UTC (timestamptz).
 * - Toda tabela de dados do negócio tem `tenant_id` NOT NULL, `created_at`, `updated_at`, `deleted_at`.
 * - RLS (FORCE) é ligado em toda tabela com `tenant_id` pela migração SQL customizada
 *   (drizzle/0001_rls.sql). O teste `tests/integration/rls-coverage.test.ts` falha se
 *   alguma tabela nova com `tenant_id` ficar sem RLS.
 * - Relações entre tabelas de negócio usam FK composta (tenant_id, id) para que nem por
 *   UUID conhecido seja possível apontar para um registro de outro negócio.
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  customType,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

const timestamps = {
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  deletedAt: ts("deleted_at"),
};

const id = () => uuid("id").primaryKey().defaultRandom();
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references((): AnyPgColumn => tenants.id, { onDelete: "cascade" });

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const tenantStatus = pgEnum("tenant_status", ["trial", "active", "past_due", "suspended"]);
export const membershipRole = pgEnum("membership_role", ["owner", "manager", "professional"]);
export const appointmentStatus = pgEnum("appointment_status", [
  "pending",
  "confirmed",
  "in_service",
  "completed",
  "cancelled",
  "no_show",
]);
export const appointmentOrigin = pgEnum("appointment_origin", ["online", "manual", "muse"]);
export const paymentStatus = pgEnum("payment_status", ["unpaid", "paid", "partial", "courtesy"]);
export const timeOffKind = pgEnum("time_off_kind", ["block", "day_off", "vacation", "holiday"]);
export const customerSource = pgEnum("customer_source", ["online", "manual", "import", "muse"]);
export const auditOrigin = pgEnum("audit_origin", ["panel", "admin", "customer", "muse", "system"]);

// ---------------------------------------------------------------------------
// Plataforma (sem tenant_id ou com tenant_id só como chave de roteamento)
// ---------------------------------------------------------------------------

export const tenants = pgTable(
  "tenants",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    status: tenantStatus("status").notNull().default("trial"),
    /** Plano contratado: essencial ou profissional (D-56). */
    plan: text("plan").notNull().default("profissional"),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    phone: text("phone"), // E.164
    whatsapp: text("whatsapp"), // E.164
    email: text("email"),
    addressLine: text("address_line"),
    city: text("city"),
    state: text("state"),
    postalCode: text("postal_code"),
    about: text("about"),
    logoUrl: text("logo_url"),
    coverUrl: text("cover_url"),
    primaryColor: text("primary_color").notNull().default("#B4693E"),
    /** Fonte dos títulos da página pública (chave de src/lib/fonts.ts). */
    font: text("font").notNull().default("moderna"),
    /** Fundo da página: liso, grade, pontos, degrade ou foto (backgroundUrl). */
    background: text("background").notNull().default("liso"),
    backgroundUrl: text("background_url"),
    instagram: text("instagram"),
    facebook: text("facebook"),
    // Políticas de agendamento (SDD §5.5 / §8)
    minAdvanceMinutes: integer("min_advance_minutes").notNull().default(60),
    maxAdvanceDays: integer("max_advance_days").notNull().default(60),
    cancelAdvanceMinutes: integer("cancel_advance_minutes").notNull().default(1440),
    slotStepMinutes: integer("slot_step_minutes").notNull().default(15),
    allowMultipleServices: boolean("allow_multiple_services").notNull().default(true),
    requireManualApproval: boolean("require_manual_approval").notNull().default(false),
    /** Chave Pix mostrada nas cobranças (Fase 3). O dinheiro vai direto para o negócio. */
    pixKey: text("pix_key"),
    pixHolder: text("pix_holder"),
    trialEndsAt: ts("trial_ends_at"),
    suspendedAt: ts("suspended_at"),
    /** Fidelidade (Fase 5): a cada N atendimentos concluídos, um prêmio. 0 = desligado. */
    loyaltyGoal: integer("loyalty_goal").notNull().default(0),
    loyaltyReward: text("loyalty_reward"),
    /** Exclusão pedida: o negócio fica fora do ar e os dados são apagados 60 dias depois. */
    deletionRequestedAt: ts("deletion_requested_at"),
    ...timestamps,
  },
  (t) => [uniqueIndex("tenants_slug_key").on(t.slug)],
);

/** Slugs antigos: redirecionamento 301 por 90 dias (SDD §7.2). Lido antes de saber o tenant. */
export const tenantSlugHistory = pgTable(
  "tenant_slug_history",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    changedAt: ts("changed_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("tenant_slug_history_slug_idx").on(t.slug)],
);

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(), // sempre minúsculo
    phone: text("phone"),
    passwordHash: text("password_hash").notNull(),
    isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
    /** Senha inicial definida por outra pessoa (admin ou dono): troca obrigatória no primeiro acesso. */
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    lastLoginAt: ts("last_login_at"),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_key").on(t.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 do token do cookie; o token em si nunca é gravado. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeTenantId: uuid("active_tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    /** Modo suporte (Fase 4): o dono da plataforma entra no painel deste negócio. */
    supportTenantId: uuid("support_tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Batidas de rate limit (login, cadastro, verificação de slug), por chave. */
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: id(),
    key: text("key").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("rate_limit_hits_key_idx").on(t.key, t.createdAt)],
);

// ---------------------------------------------------------------------------
// Dados do negócio (RLS por tenant_id)
// ---------------------------------------------------------------------------

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: membershipRole("role").notNull(),
    ...timestamps,
  },
  (t) => [unique("memberships_tenant_user_key").on(t.tenantId, t.userId), index("memberships_user_idx").on(t.userId)],
);

export const professionals = pgTable(
  "professionals",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    photoUrl: text("photo_url"),
    bio: text("bio"),
    /** Comissão em pontos-base: 4000 = 40,00%. */
    commissionBps: integer("commission_bps").notNull().default(0),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [unique("professionals_tenant_id_key").on(t.tenantId, t.id), index("professionals_tenant_idx").on(t.tenantId)],
);

/**
 * Jornada semanal: um registro por intervalo de trabalho, em minutos desde a meia-noite
 * no fuso do negócio. A pausa (almoço) é o espaço entre dois intervalos do mesmo dia.
 */
export const workingHours = pgTable(
  "working_hours",
  {
    id: id(),
    tenantId: tenantId(),
    professionalId: uuid("professional_id").notNull(),
    weekday: smallint("weekday").notNull(), // 0 = domingo … 6 = sábado
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.professionalId],
      foreignColumns: [professionals.tenantId, professionals.id],
      name: "working_hours_professional_fk",
    }).onDelete("cascade"),
    index("working_hours_prof_idx").on(t.tenantId, t.professionalId, t.weekday),
  ],
);

/** Folgas, férias, feriados e bloqueios avulsos. professional_id nulo = negócio inteiro. */
export const timeOff = pgTable(
  "time_off",
  {
    id: id(),
    tenantId: tenantId(),
    professionalId: uuid("professional_id"),
    kind: timeOffKind("kind").notNull().default("block"),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at").notNull(),
    reason: text("reason"),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.professionalId],
      foreignColumns: [professionals.tenantId, professionals.id],
      name: "time_off_professional_fk",
    }).onDelete("cascade"),
    index("time_off_range_idx").on(t.tenantId, t.startsAt),
  ],
);

export const serviceCategories = pgTable(
  "service_categories",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [unique("service_categories_tenant_id_key").on(t.tenantId, t.id)],
);

export const services = pgTable(
  "services",
  {
    id: id(),
    tenantId: tenantId(),
    categoryId: uuid("category_id"),
    name: text("name").notNull(),
    description: text("description"),
    photoUrl: text("photo_url"),
    durationMinutes: integer("duration_minutes").notNull(),
    priceCents: integer("price_cents").notNull(),
    bufferMinutes: integer("buffer_minutes").notNull().default(0),
    /** Comissão específica do serviço (pontos-base); nulo = usa a do profissional. */
    commissionBps: integer("commission_bps"),
    /** Dias para considerar o cliente “sumido” neste serviço (RF-43). */
    returnAfterDays: integer("return_after_days"),
    /**
     * Janelas em que o serviço pode ser feito (minutos locais por dia da semana).
     * Nulo = segue a jornada do profissional. O horário final é a jornada ∩ estas janelas.
     */
    hours: jsonb("hours").$type<{ weekday: number; start: number; end: number }[]>(),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique("services_tenant_id_key").on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [serviceCategories.tenantId, serviceCategories.id],
      name: "services_category_fk",
    }),
    index("services_tenant_idx").on(t.tenantId),
  ],
);

export const professionalServices = pgTable(
  "professional_services",
  {
    tenantId: tenantId(),
    professionalId: uuid("professional_id").notNull(),
    serviceId: uuid("service_id").notNull(),
    priceCents: integer("price_cents"),
    durationMinutes: integer("duration_minutes"),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.professionalId, t.serviceId] }),
    foreignKey({
      columns: [t.tenantId, t.professionalId],
      foreignColumns: [professionals.tenantId, professionals.id],
      name: "professional_services_professional_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.tenantId, t.serviceId],
      foreignColumns: [services.tenantId, services.id],
      name: "professional_services_service_fk",
    }).onDelete("cascade"),
  ],
);

export const customers = pgTable(
  "customers",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    phone: text("phone").notNull(), // E.164
    email: text("email"),
    birthDate: date("birth_date", { mode: "string" }),
    notes: text("notes"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    messagesConsent: boolean("messages_consent").notNull().default(false),
    optedOutAt: ts("opted_out_at"),
    blocked: boolean("blocked").notNull().default(false),
    /** Não mandar cobranças automáticas para este cliente (§5.6). */
    chargesOff: boolean("charges_off").notNull().default(false),
    source: customerSource("source").notNull().default("online"),
    ...timestamps,
  },
  (t) => [
    unique("customers_tenant_id_key").on(t.tenantId, t.id),
    uniqueIndex("customers_tenant_phone_key").on(t.tenantId, t.phone).where(sql`deleted_at is null`),
  ],
);

export const appointments = pgTable(
  "appointments",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id").notNull(),
    professionalId: uuid("professional_id").notNull(),
    startsAt: ts("starts_at").notNull(),
    /** Fim do atendimento (soma das durações). */
    endsAt: ts("ends_at").notNull(),
    /** Fim do bloqueio na agenda (fim + buffer). Usado pela restrição de exclusão. */
    blockEndsAt: ts("block_ends_at").notNull(),
    status: appointmentStatus("status").notNull().default("confirmed"),
    origin: appointmentOrigin("origin").notNull().default("online"),
    paymentStatus: paymentStatus("payment_status").notNull().default("unpaid"),
    totalCents: integer("total_cents").notNull().default(0),
    // Comanda (Fase 3): total a pagar = total_cents (serviços) + products_cents - discount_cents + tip_cents.
    productsCents: integer("products_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    tipCents: integer("tip_cents").notNull().default(0),
    paidCents: integer("paid_cents").notNull().default(0),
    /** "Vai pagar quando" (data local do negócio). */
    payDueDate: date("pay_due_date", { mode: "string" }),
    paymentNote: text("payment_note"),
    /** Cupom ou promoção aplicada na reserva (Fase 5). */
    couponCode: text("coupon_code"),
    /** sha256 do token de gerenciamento (128 bits) enviado ao cliente. */
    manageTokenHash: text("manage_token_hash"),
    idempotencyKey: text("idempotency_key"),
    notes: text("notes"),
    confirmedAt: ts("confirmed_at"),
    cancelledAt: ts("cancelled_at"),
    cancelReason: text("cancel_reason"),
    createdByUserId: uuid("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    unique("appointments_tenant_id_key").on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
      name: "appointments_customer_fk",
    }),
    foreignKey({
      columns: [t.tenantId, t.professionalId],
      foreignColumns: [professionals.tenantId, professionals.id],
      name: "appointments_professional_fk",
    }),
    index("appointments_tenant_start_idx").on(t.tenantId, t.startsAt),
    index("appointments_customer_idx").on(t.tenantId, t.customerId),
    uniqueIndex("appointments_manage_token_key").on(t.manageTokenHash),
    uniqueIndex("appointments_idempotency_key").on(t.tenantId, t.idempotencyKey),
  ],
);

export const appointmentItems = pgTable(
  "appointment_items",
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: uuid("appointment_id").notNull(),
    serviceId: uuid("service_id").notNull(),
    name: text("name").notNull(),
    priceCents: integer("price_cents").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.appointmentId],
      foreignColumns: [appointments.tenantId, appointments.id],
      name: "appointment_items_appointment_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.tenantId, t.serviceId],
      foreignColumns: [services.tenantId, services.id],
      name: "appointment_items_service_fk",
    }),
    index("appointment_items_appointment_idx").on(t.tenantId, t.appointmentId),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id"),
    origin: auditOrigin("origin").notNull().default("panel"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_log_tenant_idx").on(t.tenantId, t.createdAt)],
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

/**
 * Imagens do negócio (logo, capa, fotos de serviços), já redimensionadas em WebP.
 * Ficam no próprio banco: entram no backup e não exigem disco/volume extra (DECISOES D-22).
 */
export const media = pgTable(
  "media",
  {
    id: id(),
    tenantId: tenantId(),
    contentType: text("content_type").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    data: bytea("data").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("media_tenant_idx").on(t.tenantId)],
);

// ---------------------------------------------------------------------------
// Fase 2: WhatsApp, automações, lista de espera, MCP/OAuth
// ---------------------------------------------------------------------------

export const whatsappStatus = pgEnum("whatsapp_status", ["disconnected", "connecting", "connected", "expired"]);
export const messageStatus = pgEnum("message_status", ["queued", "sent", "failed", "skipped"]);
export const messageDirection = pgEnum("message_direction", ["out", "in"]);

/** Conexão do WhatsApp do negócio no gateway (uma instância por negócio). */
export const whatsappConnections = pgTable(
  "whatsapp_connections",
  {
    id: id(),
    tenantId: tenantId(),
    provider: text("provider").notNull().default("evolution"),
    instanceName: text("instance_name").notNull(),
    /** Segredo do webhook de entrada (sha256 guardado; o valor vai na URL do webhook). */
    webhookSecretHash: text("webhook_secret_hash").notNull(),
    status: whatsappStatus("status").notNull().default("disconnected"),
    phone: text("phone"),
    lastStatusAt: ts("last_status_at"),
    ...timestamps,
  },
  (t) => [uniqueIndex("whatsapp_connections_tenant_key").on(t.tenantId)],
);

/**
 * Caixa de saída e histórico de mensagens. `dedupe_key` único por negócio impede mandar o
 * mesmo lembrete duas vezes, mesmo com o worker rodando em paralelo.
 */
export const messages = pgTable(
  "messages",
  {
    id: id(),
    tenantId: tenantId(),
    direction: messageDirection("direction").notNull().default("out"),
    customerId: uuid("customer_id"),
    appointmentId: uuid("appointment_id"),
    toPhone: text("to_phone").notNull(),
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    status: messageStatus("status").notNull().default("queued"),
    scheduledFor: ts("scheduled_for").notNull().defaultNow(),
    sentAt: ts("sent_at"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    providerMessageId: text("provider_message_id"),
    dedupeKey: text("dedupe_key"),
    /** Mensagem para o dono (não respeita silêncio noturno, se configurado). */
    toOwner: boolean("to_owner").notNull().default(false),
    costCents: integer("cost_cents").notNull().default(0),
    /** Variáveis do texto ({cliente}, {data}…): o WhatsApp oficial envia o modelo aprovado com elas. */
    vars: jsonb("vars").$type<Record<string, string>>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("messages_dedupe_key").on(t.tenantId, t.dedupeKey),
    index("messages_due_idx").on(t.status, t.scheduledFor),
    index("messages_tenant_idx").on(t.tenantId, t.createdAt),
  ],
);

/** Configuração de cada automação (RF-46): ligada, texto com variáveis e ajustes. */
export const automations = pgTable(
  "automations",
  {
    id: id(),
    tenantId: tenantId(),
    kind: text("kind").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    template: text("template").notNull(),
    /** Ajustes da automação (ex.: horas antes, dias sem vir, horário de envio). */
    config: jsonb("config").notNull().default(sql`'{}'::jsonb`),
    ...timestamps,
  },
  (t) => [uniqueIndex("automations_tenant_kind_key").on(t.tenantId, t.kind)],
);

/** Lista de espera: avisa quando um horário do dia escolhido é liberado (RF-10). */
export const waitlist = pgTable(
  "waitlist",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    serviceIds: uuid("service_ids").array().notNull(),
    professionalId: uuid("professional_id"),
    notifiedAt: ts("notified_at"),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.tenantId, t.customerId], foreignColumns: [customers.tenantId, customers.id], name: "waitlist_customer_fk" }).onDelete("cascade"),
    index("waitlist_date_idx").on(t.tenantId, t.date),
  ],
);

/** Clientes OAuth (registro dinâmico, RFC 7591). Da plataforma, sem tenant. */
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  redirectUris: text("redirect_uris").array().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/**
 * Códigos e tokens OAuth do conector MCP. Lidos antes de saber o negócio (como sessões), por isso
 * sem RLS; todo acesso a dados depois disso passa por withTenant com o tenant preso ao token.
 */
export const oauthGrants = pgTable(
  "oauth_grants",
  {
    id: id(),
    kind: text("kind").notNull(), // code | access | refresh
    tokenHash: text("token_hash").notNull(),
    clientId: text("client_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("agenda"),
    codeChallenge: text("code_challenge"),
    redirectUri: text("redirect_uri"),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("oauth_grants_token_key").on(t.tokenHash), index("oauth_grants_tenant_idx").on(t.tenantId)],
);

/** Histórico de comandos do assistente (origem "Muse"), com prévia e confirmação. */
export const aiCommands = pgTable(
  "ai_commands",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id"),
    clientId: text("client_id"),
    tool: text("tool").notNull(),
    args: jsonb("args").notNull(),
    confirmed: boolean("confirmed").notNull().default(false),
    ok: boolean("ok").notNull().default(true),
    result: jsonb("result"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("ai_commands_tenant_idx").on(t.tenantId, t.createdAt)],
);

// ---------------------------------------------------------------------------
// Fase 3: financeiro (controle; nenhum dinheiro passa pelo sistema)
// ---------------------------------------------------------------------------

export const paymentMethod = pgEnum("payment_method", ["pix", "cash", "debit", "credit", "other"]);

export const products = pgTable(
  "products",
  {
    id: id(),
    tenantId: tenantId(),
    name: text("name").notNull(),
    description: text("description"),
    photoUrl: text("photo_url"),
    priceCents: integer("price_cents").notNull(),
    costCents: integer("cost_cents").notNull().default(0),
    stock: integer("stock").notNull().default(0),
    minStock: integer("min_stock").notNull().default(0),
    /** Comissão de quem vende (pontos-base). */
    commissionBps: integer("commission_bps").notNull().default(0),
    showInShop: boolean("show_in_shop").notNull().default(true),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [unique("products_tenant_id_key").on(t.tenantId, t.id)],
);

/** Produtos lançados na comanda de um atendimento (preço e comissão congelados). */
export const appointmentProducts = pgTable(
  "appointment_products",
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: uuid("appointment_id").notNull(),
    productId: uuid("product_id").notNull(),
    name: text("name").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").notNull().default(1),
    commissionBps: integer("commission_bps").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.tenantId, t.appointmentId], foreignColumns: [appointments.tenantId, appointments.id], name: "appointment_products_appointment_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.tenantId, t.productId], foreignColumns: [products.tenantId, products.id], name: "appointment_products_product_fk" }),
    index("appointment_products_appointment_idx").on(t.tenantId, t.appointmentId),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: uuid("appointment_id").notNull(),
    amountCents: integer("amount_cents").notNull(),
    method: paymentMethod("method").notNull(),
    paidAt: ts("paid_at").notNull().defaultNow(),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id"),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.tenantId, t.appointmentId], foreignColumns: [appointments.tenantId, appointments.id], name: "payments_appointment_fk" }).onDelete("cascade"),
    index("payments_paid_at_idx").on(t.tenantId, t.paidAt),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    tenantId: tenantId(),
    description: text("description").notNull(),
    category: text("category"),
    amountCents: integer("amount_cents").notNull(),
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    ...timestamps,
  },
  (t) => [index("expenses_spent_on_idx").on(t.tenantId, t.spentOn)],
);

// ---------------------------------------------------------------------------
// Fase 4: mensalidade da plataforma (dados da plataforma, sem RLS; D-38)
// ---------------------------------------------------------------------------

export const subscriptions = pgTable("subscriptions", {
  id: id(),
  tenantId: uuid("tenant_id")
    .notNull()
    .unique()
    .references(() => tenants.id, { onDelete: "cascade" }),
  priceCents: integer("price_cents").notNull(),
  /** Até quando a mensalidade está paga (ou o fim do teste grátis). */
  currentPeriodEnd: ts("current_period_end").notNull(),
  provider: text("provider").notNull().default("manual"),
  providerRef: text("provider_ref"),
  cancelledAt: ts("cancelled_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
});

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    /** open | paid | void */
    status: text("status").notNull().default("open"),
    periodStart: ts("period_start").notNull(),
    periodEnd: ts("period_end").notNull(),
    paidAt: ts("paid_at"),
    provider: text("provider").notNull().default("manual"),
    providerRef: text("provider_ref"),
    paymentUrl: text("payment_url"),
    note: text("note"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [index("invoices_tenant_idx").on(t.tenantId, t.dueDate), uniqueIndex("invoices_tenant_period_key").on(t.tenantId, t.periodStart)],
);

// ---------------------------------------------------------------------------
// Fase 5: crescimento
// ---------------------------------------------------------------------------

export const loyaltyRedemptions = pgTable(
  "loyalty_redemptions",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id").notNull(),
    note: text("note"),
    ...timestamps,
  },
  (t) => [foreignKey({ columns: [t.tenantId, t.customerId], foreignColumns: [customers.tenantId, customers.id], name: "loyalty_redemptions_customer_fk" }).onDelete("cascade")],
);

/** Pacotes (ex.: 4 cortes) e mensalidade do cliente (sessões no mês). */
export const customerPackages = pgTable(
  "customer_packages",
  {
    id: id(),
    tenantId: tenantId(),
    customerId: uuid("customer_id").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("package"),
    sessionsTotal: integer("sessions_total").notNull(),
    sessionsUsed: integer("sessions_used").notNull().default(0),
    priceCents: integer("price_cents").notNull().default(0),
    validUntil: date("valid_until", { mode: "string" }),
    ...timestamps,
  },
  (t) => [foreignKey({ columns: [t.tenantId, t.customerId], foreignColumns: [customers.tenantId, customers.id], name: "customer_packages_customer_fk" }).onDelete("cascade")],
);

export const reviews = pgTable(
  "reviews",
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: uuid("appointment_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    rating: smallint("rating"),
    comment: text("comment"),
    answeredAt: ts("answered_at"),
    hidden: boolean("hidden").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    foreignKey({ columns: [t.tenantId, t.appointmentId], foreignColumns: [appointments.tenantId, appointments.id], name: "reviews_appointment_fk" }).onDelete("cascade"),
    uniqueIndex("reviews_appointment_key").on(t.tenantId, t.appointmentId),
    uniqueIndex("reviews_token_key").on(t.tokenHash),
  ],
);

export const galleryPhotos = pgTable("gallery_photos", {
  id: id(),
  tenantId: tenantId(),
  url: text("url").notNull(),
  caption: text("caption"),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

export const coupons = pgTable(
  "coupons",
  {
    id: id(),
    tenantId: tenantId(),
    code: text("code").notNull(),
    percent: integer("percent"),
    amountCents: integer("amount_cents"),
    validUntil: date("valid_until", { mode: "string" }),
    maxUses: integer("max_uses"),
    uses: integer("uses").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("coupons_tenant_code_key").on(t.tenantId, t.code).where(sql`deleted_at is null`)],
);

/** Promoção de horário vago: desconto em dias/horários de pouco movimento (RF-30). */
export const promotions = pgTable("promotions", {
  id: id(),
  tenantId: tenantId(),
  weekday: smallint("weekday").notNull(),
  startMinute: integer("start_minute").notNull(),
  endMinute: integer("end_minute").notNull(),
  percent: integer("percent").notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});
