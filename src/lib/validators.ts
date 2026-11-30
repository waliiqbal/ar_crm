import { z } from "zod";
import { ROLES } from "@/lib/roles";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Please pick a valid option");

export const campusInput = z.object({
  name: z.string().trim().min(2, "Please enter the campus name"),
  city: z.string().trim().min(2, "Please enter the city"),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,5}$/, "Code should be 2 to 5 letters, like KHI"),
  note: z.string().trim().max(200).default(""),
  active: z.boolean().default(true),
});

/** Students are created from Registration, not from Settings. */
export const STAFF_ROLES = ROLES.filter((r) => r !== "student");

const userBase = z.object({
  name: z.string().trim().min(2, "Please enter the full name"),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address"),
  phone: z.string().trim().max(20).default(""),
  roles: z
    .array(z.enum(STAFF_ROLES as [string, ...string[]]))
    .min(1, "Please pick at least one role"),
  campusId: objectId.nullable().default(null),
  active: z.boolean().default(true),
});

function campusRule<T extends { roles: string[]; campusId: string | null }>(v: T, ctx: z.RefinementCtx) {
  const needsCampus = v.roles.some((r) => r !== "super_admin");
  if (needsCampus && !v.campusId) {
    ctx.addIssue({ code: "custom", path: ["campusId"], message: "Please pick the campus this person works at" });
  }
}

export const userCreateInput = userBase
  .extend({ password: z.string().min(6, "Password should be at least 6 characters") })
  .superRefine(campusRule);

export const userUpdateInput = userBase.superRefine(campusRule);

export const passwordInput = z.object({
  password: z.string().min(6, "Password should be at least 6 characters"),
});

export const settingsInput = z.object({
  instituteName: z.string().trim().min(2, "Please enter the institute name"),
  logoUrl: z
    .string()
    .max(300_000, "Logo is too large. Please use an image under 200 KB.")
    .refine((v) => v === "" || v.startsWith("data:image/") || v.startsWith("https://"), "Please upload an image")
    .default(""),
  discountLimitPct: z.number().min(0).max(100, "Discount limit must be between 0 and 100"),
  feeDueDay: z.number().int().min(1, "Due day must be between 1 and 28").max(28, "Due day must be between 1 and 28"),
  graceMinutes: z.number().int().min(0).max(180, "Grace time must be 0 to 180 minutes"),
  classStartTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Please enter a time like 09:00"),
  absentCutoffTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Please enter a time like 11:00"),
  staffStartTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Please enter a time like 09:00"),
  halfDayLateHours: z.number().min(0).max(12),
  absentLateHours: z.number().min(0).max(12),
  requiredHours: z.number().int().min(1, "Required hours must be at least 1").max(400),
  /** Paisa */
  expenseApprovalLimit: z.number().int().min(0),
});
