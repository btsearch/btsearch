import type { AuditEntity, AuditOperationKind } from "@openbts/shared/audit";
import type { CLFDescriptionTemplates, ClfExportFormat } from "@openbts/shared/clfExportTemplates";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm/sql";
import { nanoid } from "nanoid";

import {
  OfficialSchema,
  countries,
  licensees,
  locations,
  officialDatasetSlices,
  officialDatasets,
  officialSites,
  officialSnapshots,
  officialSources,
  operators,
  regions,
  stations,
} from "./bts.ts";

export const NotificationType = pgEnum("notification_type", [
  "submission_approved",
  "submission_rejected",
  "submission_photo_upload_failed",
  "new_submission",
  "station_cells_changed",
  "station_photos_added",
  "station_comment_approved",
  "station_official_permit_added",
  "comment_mention",
]);
export const CommentStatus = pgEnum("comment_status", ["pending", "approved"]);
export const ReportTarget = pgEnum("report_target", ["comment", "photo", "list", "user"]);
export const ReportReason = pgEnum("report_reason", ["spam", "harassment", "hate", "explicit", "illegal", "privacy", "other"]);
export const ReportedContentStatus = pgEnum("reported_content_status", ["open", "kept", "removed"]);

export type CloudUserPreferences = {
  navMode?: "sidebar" | "floating";
  gpsFormat?: "decimal" | "dms";
  navigationApps?: ("google-maps" | "apple-maps" | "waze" | "osmand" | "organic-maps" | "openstreetmap")[];
  navLinksDisplay?: "inline" | "buttons";
  radiolinesMinZoom?: number;
  mapStationsLimit?: number;
  mapRadiolinesLimit?: number;
  showMapHoverTooltip?: boolean;
  allowMultipleMapPopups?: boolean;
  closeMapPopupsOnMapClick?: boolean;
  mapPointStyle?: "dots" | "markers";
  mapMeasureCircle?: boolean;
  showStationPhotoPanel?: boolean;
  showElevation?: boolean;
  showAzimuths?: boolean;
  hideFiltersOnMapClick?: boolean;
  azimuthsMinZoom?: number;
  azimuthLineLength?: number;
  azimuthSpread?: number;
  cartoVariant?: "auto" | "dark" | "light";
  clfExportFilters?: {
    operators: number[];
    countryCode?: string;
    operatorIds?: number[];
    regions: string[];
    bands: number[];
    format: ClfExportFormat;
    displayNRSeparately: boolean;
  };
};

export type CloudMapFilters = {
  operatorIds?: number[];
  countryCodes?: string[];
  bands?: number[];
  rat?: string[];
  status?: string[];
  officialStatuses?: string[];
  source?: string;
  recentDays?: number | null;
  recentDateFields?: string[];
  showStations?: boolean;
  showRadiolines?: boolean;
  radiolineOperators?: number[];
  showHeatmap?: boolean;
  showPlannedMeasurements?: boolean;
  showEstimatedSites?: boolean;
  showTrails?: boolean;
  estimatedSiteStatuses?: string[];
  uplinkTypes?: string[];
};

export type CloudPreferences = {
  syncEnabled: boolean;
  desktop: CloudUserPreferences | null;
  mobile: CloudUserPreferences | null;
  clfDescriptionTemplates: CLFDescriptionTemplates | null;
  favoriteLists?: string[];
  syncMapFilters?: boolean;
  mapFiltersDesktop?: CloudMapFilters | null;
  mapFiltersMobile?: CloudMapFilters | null;
};

export const Role = pgEnum("role", ["user", "moderator", "admin"]);
export const APITokenTier = pgEnum("api_token_tier", ["basic", "pro", "unlimited"]);
export const AuditOp = pgEnum("audit_op", ["create", "update", "delete"]);
export const AuditSource = pgEnum("audit_source", ["api", "import", "system"]);
export const GrantRole = pgEnum("grant_role", ["editor", "maintainer"]);
export const OfficialRunKind = pgEnum("official_run_kind", ["import", "replay", "remap", "relink"]);
export const OfficialRunTrigger = pgEnum("official_run_trigger", ["scheduled", "manual", "cli"]);
export const OfficialRunState = pgEnum("official_run_state", ["queued", "running", "done", "failed", "cancelled"]);
export const OfficialSliceOutcome = pgEnum("official_slice_outcome", ["applied", "unchanged", "held"]);
export const OfficialRunStep = pgEnum("official_run_step", [
  "unlisted_permits",
  "site_notifications",
  "links",
  "station_notifications",
  "orphans",
  "statistics",
  "push",
  "kmz",
  "publish",
  "prune",
]);
export const OfficialChange = pgEnum("official_change", [
  "site_added",
  "site_moved",
  "site_remapped",
  "permit_added",
  "permit_listed",
  "permit_unlisted",
  "permit_archived",
  "permit_moved_in",
  "permit_moved_out",
  "station_linked",
  "station_unlinked",
  "microwave_link_added",
  "microwave_link_renewed",
  "microwave_link_archived",
]);
export const AuditSchema = pgSchema("audit");
export const AuthSchema = pgSchema("auth");

export const users = AuthSchema.table(
  "users",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    username: varchar("username", { length: 25 }).unique(),
    displayUsername: varchar("displayUsername", { length: 32 }),
    email: varchar("email", { length: 100 }).notNull().unique(),
    image: text("image"),
    name: text("name").notNull(),
    role: text("role").notNull().default("user"),
    emailVerified: boolean("emailVerified").default(false).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    banned: boolean("banned").default(false),
    banReason: text("banReason"),
    banExpires: timestamp({ withTimezone: true }),
    twoFactorEnabled: boolean("two_factor_enabled").default(false),
    forceTotp: boolean("force_totp").default(false),
    locale: varchar("locale", { length: 10 }).default("pl-PL"),
    bio: varchar("bio", { length: 500 }),
    contactInfo: jsonb("contact_info").$type<{ instagram?: string; facebook?: string; email?: string }>(),
    profileVisibility: text("profile_visibility").notNull().default("private"),
    hunterListing: boolean("hunter_listing").notNull().default(false),
    pendingApproval: boolean("pending_approval").notNull().default(false),
    cloudPreferences: jsonb("cloud_preferences").$type<CloudPreferences>(),
  },
  (table) => [index("users_email_idx").on(table.email)],
);

export const roleGrants = AuthSchema.table(
  "role_grants",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: GrantRole("role").notNull(),
    countryCode: char("country_code", { length: 2 })
      .notNull()
      .references(() => countries.code, { onDelete: "restrict", onUpdate: "cascade" }),
    isCountryWide: boolean("is_country_wide").notNull(),
    grantedById: uuid("granted_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("role_grants_user_role_country_unique").on(t.userId, t.role, t.countryCode),
    index("role_grants_country_code_idx").on(t.countryCode),
    check("role_grants_maintainer_country_wide", sql`${t.role} <> 'maintainer' OR ${t.isCountryWide}`),
  ],
);

export const roleGrantRegions = AuthSchema.table(
  "role_grant_regions",
  {
    grantId: uuid("grant_id")
      .notNull()
      .references(() => roleGrants.id, { onDelete: "cascade" }),
    regionId: integer("region_id")
      .notNull()
      .references(() => regions.id, { onDelete: "restrict", onUpdate: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.regionId] }), index("role_grant_regions_region_id_idx").on(t.regionId)],
);

export const hunterRegions = AuthSchema.table(
  "hunter_regions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    regionId: integer("region_id")
      .notNull()
      .references(() => regions.id, { onDelete: "cascade", onUpdate: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.regionId] }), index("hunter_regions_region_id_idx").on(t.regionId)],
);

export const sessions = AuthSchema.table(
  "sessions",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    token: varchar("token", { length: 255 }).notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ipAddress: varchar("ip_address", { length: 60 }),
    userAgent: text("user_agent"),
    impersonatedBy: uuid("impersonated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export const jwks = AuthSchema.table("jwks", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`)
    .notNull(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp({ withTimezone: true }),
  alg: text("alg"),
  crv: text("crv"),
});

export const oauthClients = AuthSchema.table(
  "oauth_clients",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    clientId: varchar("client_id", { length: 255 }).notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text("scopes").array(),
    clientCredentialsScopes: text("client_credentials_scopes").array(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).defaultNow(),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts").array(),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata"),
  },
  (t) => [index("oauth_clients_user_id_idx").on(t.userId)],
);

export const oauthResources = AuthSchema.table("oauth_resources", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`)
    .notNull(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean("disabled").default(false),
  createdAt: timestamp({ withTimezone: true }).defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).defaultNow(),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResources = AuthSchema.table(
  "oauth_client_resources",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    clientId: varchar("client_id", { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResources.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: timestamp({ withTimezone: true }).defaultNow(),
  },
  (t) => [
    index("oauth_client_resources_client_id_idx").on(t.clientId),
    index("oauth_client_resources_resource_id_idx").on(t.resourceId),
    unique("oauth_client_resources_client_resource_unique").on(t.clientId, t.resourceId),
  ],
);

export const oauthRefreshTokens = AuthSchema.table(
  "oauth_refresh_tokens",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    token: text("token").notNull().unique(),
    clientId: varchar("client_id", { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revoked: timestamp("revoked", { withTimezone: true }),
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at", { withTimezone: true }),
    authTime: timestamp("auth_time", { withTimezone: true }),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_refresh_tokens_client_id_idx").on(t.clientId),
    index("oauth_refresh_tokens_session_id_idx").on(t.sessionId),
    index("oauth_refresh_tokens_user_id_idx").on(t.userId),
    index("oauth_refresh_tokens_authorization_code_id_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessTokens = AuthSchema.table(
  "oauth_access_tokens",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    token: text("token").unique(),
    clientId: varchar("client_id", { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: uuid("refresh_id").references(() => oauthRefreshTokens.id, { onDelete: "cascade" }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revoked: timestamp("revoked", { withTimezone: true }),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_access_tokens_client_id_idx").on(t.clientId),
    index("oauth_access_tokens_session_id_idx").on(t.sessionId),
    index("oauth_access_tokens_user_id_idx").on(t.userId),
    index("oauth_access_tokens_authorization_code_id_idx").on(t.authorizationCodeId),
    index("oauth_access_tokens_refresh_id_idx").on(t.refreshId),
  ],
);

export const oauthConsents = AuthSchema.table(
  "oauth_consents",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    clientId: varchar("client_id", { length: 255 })
      .notNull()
      .references(() => oauthClients.clientId, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("oauth_consents_client_id_idx").on(t.clientId), index("oauth_consents_user_id_idx").on(t.userId)],
);

export const oauthClientAssertions = AuthSchema.table("oauth_client_assertions", {
  id: varchar("id", { length: 255 }).primaryKey().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

export const accounts = AuthSchema.table(
  "accounts",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    accountId: varchar("account_id", { length: 255 }).notNull(),
    providerId: text("provider_id").notNull(),
    refreshToken: text("refresh_token"),
    accessToken: text("access_token"),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    expiresAt: timestamp({ withTimezone: true }),
    idToken: text("id_token"),
    scope: text("scope"),
    password: varchar("password", { length: 255 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId), unique("accounts_provider_id_account_id_unique").on(t.providerId, t.accountId)],
);

export const verificationTokens = AuthSchema.table("verification_tokens", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`)
    .notNull(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const apikeys = AuthSchema.table(
  "apikeys",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    name: text("name"),
    start: text("start"),
    prefix: text("prefix"),
    key: text("key").notNull(),
    referenceId: uuid("reference_id").notNull(),
    configId: varchar("config_id", { length: 255 }).default("default").notNull(),
    refillInterval: integer("refill_interval"),
    refillAmount: integer("refill_amount"),
    lastRefillAt: timestamp("last_refill_at", { withTimezone: true }),
    enabled: boolean("enabled").default(true),
    rateLimitEnabled: boolean("rate_limit_enabled").default(true),
    rateLimitTimeWindow: integer("rate_limit_time_window").default(86400000),
    rateLimitMax: integer("rate_limit_max").default(10),
    requestCount: integer("request_count").default(0),
    remaining: integer("remaining"),
    lastRequest: timestamp("last_request", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    permissions: text("permissions"),
    metadata: text("metadata").default('{"tier":"basic"}'),
  },
  (table) => [
    index("apikeys_key_idx").on(table.key),
    index("apikeys_referenceId_idx").on(table.referenceId),
    index("apikeys_configId_idx").on(table.configId),
  ],
);

export const passkeys = AuthSchema.table(
  "passkeys",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: timestamp("created_at", { withTimezone: true }),
    aaguid: text("aaguid"),
  },
  (table) => [index("passkeys_userId_idx").on(table.userId), index("passkeys_credentialID_idx").on(table.credentialID)],
);

export const twoFactors = AuthSchema.table(
  "two_factors",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    verified: boolean("verified").notNull().default(false),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (table) => [index("twoFactors_secret_idx").on(table.secret), index("twoFactors_userId_idx").on(table.userId)],
);

/**
 * Attachments table. For photos, `width`/`height` describe the largest stored file (`<uuid>.full.avif` when `has_full`, otherwise `<uuid>.webp`)
 * @example
 * { id: 1, name: "myfile.jpg", uuid: "12345678901234", author_id: 1, mime_type: "image/webp", size: 123456, width: 4000, height: 3000, has_thumb: true, has_full: true, createdAt: new Date(), updatedAt: new Date() }
 */
export const attachments = pgTable(
  "attachments",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    name: text("name").notNull(),
    uuid: uuid("uuid").notNull().defaultRandom().unique(),
    author_id: uuid("author_id").references(() => users.id, { onDelete: "set null", onUpdate: "cascade" }),
    mime_type: varchar("mime_type", { length: 100 }).notNull(),
    size: integer("size").notNull(),
    width: integer("width"),
    height: integer("height"),
    has_thumb: boolean("has_thumb").notNull().default(false),
    has_full: boolean("has_full").notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("attachment_author_id_idx").on(table.author_id),
    index("attachments_created_at_idx").on(table.createdAt),
    check("attachments_size_nonneg", sql`${table.size} >= 0`),
    check("attachments_mime_format", sql`${table.mime_type} ~ '^[\\w.+-]+/[\\w.+-]+'`),
  ],
);

/**
 * User lists table
 * @example
 * { id: 1, uuid: "12345678901234", name: "My List", description: "My List Description", is_public: false, created_by: 1, stations: [1, 2, 3], createdAt: new Date(), updatedAt: new Date() }
 */
export const userLists = pgTable(
  "user_lists",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    uuid: text("uuid")
      .notNull()
      .$defaultFn(() => nanoid(14))
      .unique(),
    name: text("name").notNull(),
    description: text("description"),
    is_public: boolean("is_public").default(false),
    created_by: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade", onUpdate: "cascade" }),
    stations: jsonb("stations").$type<{ internal: number[]; official: number[] }>().notNull(),
    notificationsEnabled: boolean("notifications_enabled").notNull().default(false),
    radiolines: jsonb("radiolines")
      .$type<number[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("user_lists_created_by_idx").on(t.created_by),
    unique("user_lists_creator_name_unique").on(t.created_by, t.name),
    check("user_lists_stations_is_object", sql`jsonb_typeof(${t.stations}) = 'object'`),
    index("user_lists_radiolines_gin").using("gin", t.radiolines),
    index("user_lists_stations_internal_gin").using("gin", sql`(${t.stations} -> 'internal')`),
    index("user_lists_stations_official_gin").using("gin", sql`(${t.stations} -> 'official')`),
    check("user_lists_radiolines_is_array", sql`jsonb_typeof(${t.radiolines}) = 'array'`),
  ],
);

export const stationWatches = pgTable(
  "station_watches",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stationId: integer("station_id")
      .notNull()
      .references(() => stations.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("station_watches_user_id_idx").on(t.userId),
    index("station_watches_station_id_idx").on(t.stationId),
    unique("station_watches_user_station_unique").on(t.userId, t.stationId),
  ],
);

export const officialSiteWatches = OfficialSchema.table(
  "site_watches",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    officialSiteId: integer("official_site_id")
      .notNull()
      .references(() => officialSites.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("site_watches_user_id_idx").on(t.userId),
    index("site_watches_official_site_id_idx").on(t.officialSiteId),
    unique("site_watches_user_official_site_unique").on(t.userId, t.officialSiteId),
  ],
);

export const officialImportRuns = OfficialSchema.table(
  "import_runs",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    sourceId: integer("source_id")
      .notNull()
      .references(() => officialSources.id, { onDelete: "restrict", onUpdate: "cascade" }),
    kind: OfficialRunKind("kind").notNull(),
    trigger: OfficialRunTrigger("trigger").notNull(),
    isDryRun: boolean("is_dry_run").notNull().default(false),
    state: OfficialRunState("state").notNull(),
    error: text("error"),
    claimToken: uuid("claim_token"),
    attempt: smallint("attempt").notNull().default(0),
    requestedById: uuid("requested_by_id").references(() => users.id, { onDelete: "set null" }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("import_runs_source_running_unique")
      .on(t.sourceId)
      .where(sql`${t.state} = 'running'`),
  ],
);

export const officialRemapRuns = OfficialSchema.table("remap_runs", {
  runId: uuid("run_id")
    .primaryKey()
    .references(() => officialImportRuns.id, { onDelete: "cascade" }),
  licenseeId: integer("licensee_id")
    .notNull()
    .references(() => licensees.id, { onDelete: "restrict", onUpdate: "cascade" }),
  fromOperatorId: integer("from_operator_id").references(() => operators.id, { onDelete: "restrict", onUpdate: "cascade" }),
  toOperatorId: integer("to_operator_id").references(() => operators.id, { onDelete: "restrict", onUpdate: "cascade" }),
});

export const officialImportRunDatasets = OfficialSchema.table(
  "import_run_datasets",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => officialImportRuns.id, { onDelete: "cascade" }),
    datasetId: integer("dataset_id")
      .notNull()
      .references(() => officialDatasets.id, { onDelete: "restrict", onUpdate: "cascade" }),
    error: text("error"),
  },
  (t) => [primaryKey({ columns: [t.runId, t.datasetId] })],
);

export const officialImportRunSlices = OfficialSchema.table(
  "import_run_slices",
  {
    runId: uuid("run_id").notNull(),
    datasetId: integer("dataset_id").notNull(),
    slice: varchar("slice", { length: 64 }).notNull(),
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => officialSnapshots.id, { onDelete: "restrict", onUpdate: "cascade" }),
    outcome: OfficialSliceOutcome("outcome").notNull(),
    stagedCount: integer("staged_count").notNull(),
    liveCount: integer("live_count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.datasetId, t.slice] }),
    foreignKey({
      name: "import_run_slices_run_dataset_fkey",
      columns: [t.runId, t.datasetId],
      foreignColumns: [officialImportRunDatasets.runId, officialImportRunDatasets.datasetId],
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    foreignKey({
      name: "import_run_slices_dataset_slice_fkey",
      columns: [t.datasetId, t.slice],
      foreignColumns: [officialDatasetSlices.datasetId, officialDatasetSlices.key],
    })
      .onDelete("restrict")
      .onUpdate("cascade"),
  ],
);

export const officialImportRunSkips = OfficialSchema.table(
  "import_run_skips",
  {
    runId: uuid("run_id").notNull(),
    datasetId: integer("dataset_id").notNull(),
    slice: varchar("slice", { length: 64 }).notNull(),
    reason: varchar("reason", { length: 64 }).notNull(),
    recordCount: integer("record_count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.datasetId, t.slice, t.reason] }),
    foreignKey({
      name: "import_run_skips_run_slice_fkey",
      columns: [t.runId, t.datasetId, t.slice],
      foreignColumns: [officialImportRunSlices.runId, officialImportRunSlices.datasetId, officialImportRunSlices.slice],
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
  ],
);

export const officialImportRunApprovals = OfficialSchema.table(
  "import_run_approvals",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => officialImportRuns.id, { onDelete: "cascade" }),
    datasetId: integer("dataset_id").notNull(),
    slice: varchar("slice", { length: 64 }).notNull(),
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => officialSnapshots.id, { onDelete: "restrict", onUpdate: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.datasetId, t.slice] }),
    foreignKey({
      name: "import_run_approvals_dataset_slice_fkey",
      columns: [t.datasetId, t.slice],
      foreignColumns: [officialDatasetSlices.datasetId, officialDatasetSlices.key],
    })
      .onDelete("restrict")
      .onUpdate("cascade"),
  ],
);

export const officialImportRunSteps = OfficialSchema.table(
  "import_run_steps",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => officialImportRuns.id, { onDelete: "cascade" }),
    step: OfficialRunStep("step").notNull(),
    lastSeq: bigint("last_seq", { mode: "number" }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [primaryKey({ columns: [t.runId, t.step] })],
);

export const officialImportChanges = OfficialSchema.table(
  "import_changes",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => officialImportRuns.id, { onDelete: "cascade" }),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    kind: OfficialChange("kind").notNull(),
    datasetId: integer("dataset_id"),
    slice: varchar("slice", { length: 64 }),
    officialSiteId: integer("official_site_id"),
    permitId: integer("permit_id"),
    stationId: integer("station_id"),
    microwaveLinkId: integer("microwave_link_id"),
    fromLocationId: integer("from_location_id"),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.seq] }),
    foreignKey({
      name: "import_changes_run_slice_fkey",
      columns: [t.runId, t.datasetId, t.slice],
      foreignColumns: [officialImportRunSlices.runId, officialImportRunSlices.datasetId, officialImportRunSlices.slice],
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    check(
      "import_changes_official_site_id_by_kind",
      sql`(${t.officialSiteId} IS NULL) = (${t.kind} IN ('microwave_link_added', 'microwave_link_renewed', 'microwave_link_archived'))`,
    ),
    check(
      "import_changes_permit_id_by_kind",
      sql`(${t.permitId} IS NULL) = (${t.kind} IN ('site_added', 'site_moved', 'site_remapped', 'station_linked', 'station_unlinked', 'microwave_link_added', 'microwave_link_renewed', 'microwave_link_archived'))`,
    ),
    check("import_changes_station_id_by_kind", sql`(${t.stationId} IS NOT NULL) = (${t.kind} IN ('station_linked', 'station_unlinked'))`),
    check(
      "import_changes_microwave_link_id_by_kind",
      sql`(${t.microwaveLinkId} IS NOT NULL) = (${t.kind} IN ('microwave_link_added', 'microwave_link_renewed', 'microwave_link_archived'))`,
    ),
    check("import_changes_from_location_id_by_kind", sql`(${t.fromLocationId} IS NOT NULL) = (${t.kind} = 'site_moved')`),
    check("import_changes_slice_complete", sql`(${t.datasetId} IS NULL) = (${t.slice} IS NULL)`),
  ],
);

/**
 * Station comments table
 * @example
 * { id: 1, station_id: 1, user_id: 1, attachments: [{ uuid: "12345678901234", type: "image/jpeg" }], content: "My Note", createdAt: new Date(), updatedAt: new Date() }
 */
export const stationComments = pgTable(
  "station_comments",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    station_id: integer("station_id")
      .references(() => stations.id, { onDelete: "cascade", onUpdate: "cascade" })
      .notNull(),
    user_id: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade", onUpdate: "cascade" })
      .notNull(),
    attachments: jsonb("attachments").$type<{ uuid: string; type: string }[]>(),
    content: text("content").notNull(),
    status: CommentStatus("status").notNull().default("approved"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("station_comments_station_id_idx").on(t.station_id),
    index("station_comments_user_id_idx").on(t.user_id),
    index("station_comments_station_created_idx").on(t.station_id, t.createdAt),
    check("station_comments_content_len", sql`char_length(${t.content}) BETWEEN 1 AND 10000`),
  ],
);

export const commentMentions = pgTable(
  "comment_mentions",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => stationComments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    username: varchar("username", { length: 25 }).notNull(),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId] }), index("comment_mentions_user_id_idx").on(t.userId)],
);

export const auditOperations = AuditSchema.table(
  "audit_operations",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    client_key: uuid("client_key").unique(),
    kind: varchar("kind", { length: 64 }).$type<AuditOperationKind>().notNull(),
    actor_id: uuid("actor_id").references(() => users.id, { onDelete: "set null", onUpdate: "cascade" }),
    performed_by: uuid("performed_by").references(() => users.id, { onDelete: "set null", onUpdate: "cascade" }),
    source: AuditSource("source").notNull().default("api"),
    ip_address: varchar("ip_address", { length: 60 }),
    user_agent: text("user_agent"),
    metadata: jsonb("metadata"),
    reverts_operation_id: integer("reverts_operation_id").references((): AnyPgColumn => auditOperations.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    reverted_by_operation_id: integer("reverted_by_operation_id").references((): AnyPgColumn => auditOperations.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    country_code: char("country_code", { length: 2 }).references(() => countries.code, { onDelete: "set null", onUpdate: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_operations_created_at_id_idx").on(table.createdAt, table.id),
    index("audit_operations_country_created_at_id_idx").on(table.country_code, table.createdAt, table.id),
    index("audit_operations_actor_id_idx").on(table.actor_id),
    index("audit_operations_performed_by_idx").on(table.performed_by),
    index("audit_operations_kind_idx").on(table.kind),
    index("audit_operations_reverts_operation_id_idx").on(table.reverts_operation_id),
  ],
);

export const auditLogs = AuditSchema.table(
  "audit_logs",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    operation_id: integer("operation_id")
      .references(() => auditOperations.id, { onDelete: "cascade", onUpdate: "cascade" })
      .notNull(),
    entity: varchar("entity", { length: 40 }).$type<AuditEntity>().notNull(),
    op: AuditOp("op").notNull(),
    station_id: integer("station_id"),
    record_id: text("record_id"),
    old_values: jsonb("old_values"),
    new_values: jsonb("new_values"),
    metadata: jsonb("metadata"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_operation_id_idx").on(table.operation_id),
    index("audit_logs_entity_op_idx").on(table.entity, table.op),
    index("audit_logs_entity_record_id_idx").on(table.entity, table.record_id),
    index("audit_logs_station_operation_idx").on(table.station_id, table.operation_id),
    index("audit_logs_date_created_idx").on(table.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: NotificationType("type").notNull(),
    title: text("title").notNull(),
    submissionId: uuid("submission_id"),
    stationId: integer("station_id").references(() => stations.id, { onDelete: "cascade" }),
    officialSiteId: integer("official_site_id").references(() => officialSites.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => stationComments.id, { onDelete: "cascade" }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    actionUrl: text("action_url"),
    readAt: timestamp({ withTimezone: true }),
    pushQueuedAt: timestamp("push_queued_at", { withTimezone: true }),
    pushSentAt: timestamp("push_sent_at", { withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_id_idx").on(t.userId),
    index("notifications_created_at_idx").on(t.createdAt),
    index("notifications_user_read_idx").on(t.userId, t.readAt),
    uniqueIndex("notifications_user_station_type_unread_unique")
      .on(t.userId, t.stationId, t.type)
      .where(
        sql`${t.readAt} IS NULL AND ${t.stationId} IS NOT NULL AND ${t.type} IN ('station_cells_changed', 'station_photos_added', 'station_comment_approved', 'station_official_permit_added')`,
      ),
    uniqueIndex("notifications_user_official_site_type_unread_unique")
      .on(t.userId, t.officialSiteId, t.type)
      .where(sql`${t.readAt} IS NULL AND ${t.officialSiteId} IS NOT NULL`),
    index("notifications_station_watch_push_queue_idx")
      .on(t.pushQueuedAt)
      .where(sql`${t.pushQueuedAt} IS NOT NULL AND ${t.pushSentAt} IS NULL`),
    index("notifications_comment_id_idx")
      .on(t.commentId)
      .where(sql`${t.commentId} IS NOT NULL`),
    index("notifications_official_site_id_idx")
      .on(t.officialSiteId)
      .where(sql`${t.officialSiteId} IS NOT NULL`),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    preferences: jsonb("preferences")
      .$type<{
        officialDataUpdates?: boolean;
        submissionUpdates?: boolean;
        newSubmission?: boolean;
        stationWatches?: boolean;
        commentMentions?: boolean;
      }>()
      .notNull()
      .default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_id_idx").on(t.userId)],
);

export const locationPhotos = pgTable(
  "location_photos",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    location_id: integer("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    attachment_id: integer("attachment_id")
      .notNull()
      .references(() => attachments.id, { onDelete: "cascade" }),
    submission_id: uuid("submission_id"),
    uploaded_by: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    note: varchar("note", { length: 100 }),
    taken_at: timestamp("taken_at", { withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("location_photos_location_id_idx").on(t.location_id),
    unique("location_photos_location_attachment_unique").on(t.location_id, t.attachment_id),
  ],
);

export const stationPhotoSelections = pgTable(
  "station_photo_selections",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    station_id: integer("station_id")
      .notNull()
      .references(() => stations.id, { onDelete: "cascade" }),
    location_photo_id: integer("location_photo_id")
      .notNull()
      .references(() => locationPhotos.id, { onDelete: "cascade" }),
    is_main: boolean("is_main").notNull().default(false),
  },
  (t) => [
    index("station_photo_selections_station_id_idx").on(t.station_id),
    unique("station_photo_selections_unique").on(t.station_id, t.location_photo_id),
  ],
);

export const userBlocks = AuthSchema.table(
  "user_blocks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedUserId: uuid("blocked_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.blockedUserId] }),
    index("user_blocks_blocked_user_id_idx").on(t.blockedUserId),
    check("user_blocks_not_self", sql`${t.userId} <> ${t.blockedUserId}`),
  ],
);

export const hiddenContent = pgTable(
  "hidden_content",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => stationComments.id, { onDelete: "cascade" }),
    listId: integer("list_id").references(() => userLists.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("hidden_content_user_comment_unique").on(t.userId, t.commentId),
    unique("hidden_content_user_list_unique").on(t.userId, t.listId),
    index("hidden_content_comment_id_idx").on(t.commentId),
    index("hidden_content_list_id_idx").on(t.listId),
    check("hidden_content_one_target", sql`num_nonnulls(${t.commentId}, ${t.listId}) = 1`),
  ],
);

export const reportedContent = pgTable(
  "reported_content",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    targetType: ReportTarget("target_type").notNull(),
    commentId: uuid("comment_id").references(() => stationComments.id, { onDelete: "set null" }),
    locationPhotoId: integer("location_photo_id").references(() => locationPhotos.id, { onDelete: "set null" }),
    listId: integer("list_id").references(() => userLists.id, { onDelete: "set null" }),
    reportedUserId: uuid("reported_user_id").references(() => users.id, { onDelete: "set null" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    stationId: integer("station_id").references(() => stations.id, { onDelete: "set null" }),
    excerpt: text("excerpt"),
    status: ReportedContentStatus("status").notNull().default("open"),
    resolvedById: uuid("resolved_by_id").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reported_content_open_comment_unique")
      .on(t.commentId)
      .where(sql`${t.status} = 'open'`),
    uniqueIndex("reported_content_open_photo_unique")
      .on(t.locationPhotoId)
      .where(sql`${t.status} = 'open'`),
    uniqueIndex("reported_content_open_list_unique")
      .on(t.listId)
      .where(sql`${t.status} = 'open'`),
    uniqueIndex("reported_content_open_user_unique")
      .on(t.reportedUserId)
      .where(sql`${t.status} = 'open'`),
    index("reported_content_status_created_at_idx").on(t.status, t.createdAt),
    index("reported_content_station_id_idx").on(t.stationId),
    index("reported_content_author_id_idx").on(t.authorId),
    check("reported_content_one_target", sql`num_nonnulls(${t.commentId}, ${t.locationPhotoId}, ${t.listId}, ${t.reportedUserId}) <= 1`),
    check("reported_content_resolved_at", sql`(${t.status} = 'open') = (${t.resolvedAt} IS NULL)`),
  ],
);

export const contentReports = pgTable(
  "content_reports",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`)
      .notNull(),
    reportedContentId: uuid("reported_content_id")
      .notNull()
      .references(() => reportedContent.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
    reason: ReportReason("reason").notNull(),
    note: varchar("note", { length: 500 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("content_reports_content_reporter_unique").on(t.reportedContentId, t.reporterId),
    index("content_reports_reporter_id_idx").on(t.reporterId),
  ],
);
