import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { DailyMetrics } from "../metrics";

export type SharingKey = "sleep" | "recovery" | "stress" | "activity" | "heart";

export type UserSettings = {
  units?: "us" | "metric";
  /** Nightly sleep target in minutes. Unset = estimated from your own data. */
  sleepTargetMin?: number;
  stepGoal?: number;
  /** What this user lets their partner see. Everything is off until they turn it on. */
  sharing?: Partial<Record<SharingKey, boolean>>;
};

export type UserProfile = { age?: number | null; weight?: number | null; height?: number | null; biological_sex?: string | null };

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  ouraUserId: text("oura_user_id").unique(),
  email: text("email"),
  name: text("name").notNull().default(""),
  isDemo: boolean("is_demo").notNull().default(false),
  householdId: uuid("household_id"),
  settings: jsonb("settings").$type<UserSettings>().notNull().default({}),
  profile: jsonb("profile").$type<UserProfile>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const households = pgTable("households", {
  id: uuid("id").primaryKey().defaultRandom(),
  inviteCode: text("invite_code").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const oauthTokens = pgTable("oauth_tokens", {
  userId: uuid("user_id").primaryKey(),
  accessEnc: text("access_enc").notNull(),
  refreshEnc: text("refresh_enc"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  scope: text("scope").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Raw API documents, stored as returned. The source of truth everything else is derived from. */
export const documents = pgTable(
  "documents",
  {
    userId: uuid("user_id").notNull(),
    type: text("type").notNull(),
    docId: text("doc_id").notNull(),
    day: text("day").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.type, t.docId] }), index("documents_user_type_day").on(t.userId, t.type, t.day)],
);

/** One row per person per day: the flattened metrics every chart reads. */
export const daily = pgTable(
  "daily",
  {
    userId: uuid("user_id").notNull(),
    day: text("day").notNull(),
    m: jsonb("m").$type<DailyMetrics>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Heart rate, bucketed to 5 minutes of local time. samples: [minuteOfDay, bpm, sourceCode][] */
export const heartDays = pgTable(
  "heart_days",
  {
    userId: uuid("user_id").notNull(),
    day: text("day").notNull(),
    samples: jsonb("samples").$type<[number, number, number][]>().notNull(),
    hourly: jsonb("hourly").$type<(number | null)[]>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** Ring battery, bucketed to 15 minutes of local time. samples: [minuteOfDay, level, onCharger 0|1][] */
/** Read-only keys for the phone app's widgets. Only a hash is stored. */
export const deviceTokens = pgTable("device_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  name: text("name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
});

export const batteryDays = pgTable(
  "battery_days",
  {
    userId: uuid("user_id").notNull(),
    day: text("day").notNull(),
    samples: jsonb("samples").$type<[number, number, number][]>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

export const syncState = pgTable("sync_state", {
  userId: uuid("user_id").primaryKey(),
  /** Backfill walks backwards; this is the exclusive end day of the next window. Null = not started. */
  backfillCursor: text("backfill_cursor"),
  backfillDone: boolean("backfill_done").notNull().default(false),
  emptyStreak: integer("empty_streak").notNull().default(0),
  earliestDay: text("earliest_day"),
  /** Oldest ring setup date, when the API tells us. Backfill stops shortly before it. */
  floorDay: text("floor_day"),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastError: text("last_error"),
  /** Types the API refused (missing scope, no membership) so we stop asking every time. */
  skipped: jsonb("skipped").$type<Record<string, string>>().notNull().default({}),
  lockUntil: timestamp("lock_until", { withTimezone: true }),
});

export const experiments = pgTable(
  "experiments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    startDay: text("start_day").notNull(),
    endDay: text("end_day"),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("experiments_user").on(t.userId)],
);

export const webhookSubs = pgTable("webhook_subs", {
  id: text("id").primaryKey(),
  dataType: text("data_type").notNull(),
  eventType: text("event_type").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
});
