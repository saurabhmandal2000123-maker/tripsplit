import { z } from "zod";

export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const currencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code");

export const travelModeSchema = z.enum([
  "car",
  "bus",
  "train",
  "flight",
  "bike",
  "walk",
]);

export const expenseCategorySchema = z.enum([
  "stay",
  "food",
  "transport",
  "activities",
  "shopping",
  "other",
]);

export const splitTypeSchema = z.enum(["equal", "exact"]);

export const createTripSchema = z
  .object({
    name: z.string().trim().min(1, "Trip name is required").max(120),
    origin_name: z.string().trim().min(1, "Origin is required").max(120),
    origin_lat: z.number().min(-90).max(90).nullable().optional(),
    origin_lng: z.number().min(-180).max(180).nullable().optional(),
    destination_name: z
      .string()
      .trim()
      .min(1, "Destination is required")
      .max(120),
    destination_lat: z.number().min(-90).max(90).nullable().optional(),
    destination_lng: z.number().min(-180).max(180).nullable().optional(),
    start_date: dateOnlySchema,
    end_date: dateOnlySchema,
    base_currency: currencyCodeSchema.default("INR"),
    timezone: z.string().trim().min(1).max(64).default("Asia/Kolkata"),
    creator_name: z.string().trim().min(1, "Your name is required").max(60),
    creator_upi_id: z.string().trim().max(100).nullable().optional(),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: "End date must be on or after start date",
    path: ["end_date"],
  });

export const joinTripSchema = z
  .object({
    join_code: z
      .string()
      .trim()
      .toUpperCase()
      .min(4)
      .max(12),
    name: z.string().trim().min(1).max(60).optional(),
    existing_member_id: z.string().uuid().optional(),
    upi_id: z.string().trim().max(100).nullable().optional(),
  })
  .refine((d) => Boolean(d.name) || Boolean(d.existing_member_id), {
    message: "Provide your name or choose an existing member",
  });

export const updateTripSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    start_date: dateOnlySchema.optional(),
    end_date: dateOnlySchema.optional(),
    base_currency: currencyCodeSchema.optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    budget_minor: z.number().int().positive().nullable().optional(),
    category_budgets: z.record(z.string(), z.number().int().nonnegative()).nullable().optional(),
  })
  .refine(
    (d) => !d.start_date || !d.end_date || d.end_date >= d.start_date,
    { message: "End date must be on or after start date", path: ["end_date"] }
  );

export const saveExpenseSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1, "Title is required").max(160),
  amount_minor: z.number().int().positive("Amount must be greater than zero"),
  category: expenseCategorySchema,
  expense_date: dateOnlySchema,
  payer_id: z.string().uuid(),
  split_type: splitTypeSchema,
  is_fixed_cost: z.boolean().default(false),
  notes: z.string().trim().max(1000).default(""),
  receipt_url: z
    .string()
    .trim()
    .max(500)
    .url("Receipt URL must be a valid URL")
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null)),
  expected_version: z.number().int().positive().nullable().optional(),
  participants: z
    .array(
      z.object({
        member_id: z.string().uuid(),
        share_minor: z.number().int().nonnegative().optional(),
        admin_override: z.boolean().optional(),
      })
    )
    .min(1, "Select at least one participant"),
});

export const createStopSchema = z.object({
  name: z.string().trim().min(1, "Stop name is required").max(160),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  after_stop_id: z.string().uuid().optional(),
  arrival_at: z.string().datetime({ offset: true }).nullable().optional(),
  departure_at: z.string().datetime({ offset: true }).nullable().optional(),
  stay_minutes: z.number().int().min(0).max(525600).nullable().optional(),
  notes: z.string().trim().max(1000).default(""),
  mode_to_next: travelModeSchema.nullable().optional(),
});

export const updateStopSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  arrival_at: z.string().datetime({ offset: true }).nullable().optional(),
  departure_at: z.string().datetime({ offset: true }).nullable().optional(),
  stay_minutes: z.number().int().min(0).max(525600).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  mode_to_next: travelModeSchema.nullable().optional(),
  expected_version: z.number().int().positive(),
});

export const moveStopSchema = z.object({
  target_index: z.number().int().min(0),
  expected_version: z.number().int().positive(),
});

export const updateMemberSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  role: z.enum(["admin", "member"]).optional(),
  joined_at: z.string().datetime({ offset: true }).optional(),
  left_at: z.string().datetime({ offset: true }).nullable().optional(),
  upi_id: z.string().trim().max(100).nullable().optional(),
  rejoin: z.boolean().optional(),
});

export const createMemberByAdminSchema = z.object({
  name: z.string().trim().min(1).max(60),
  role: z.enum(["admin", "member"]).default("member"),
  joined_at: z.string().datetime({ offset: true }).optional(),
  upi_id: z.string().trim().max(100).nullable().optional(),
});

export const settlementPaymentSchema = z.object({
  from_member: z.string().uuid(),
  to_member: z.string().uuid(),
  amount_minor: z.number().int().positive(),
});
