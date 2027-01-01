import type { Account } from "~/types/superadmin";

/** A plan as a person reads it: the stored words are `team` for Premium and `lapsed` for ended. */
export const PLANS = [
  { id: "free", label: "Free" },
  { id: "solo", label: "Solo" },
  { id: "team", label: "Premium" },
  { id: "lapsed", label: "Ended" },
] as const;
/** How long a plan is usually given for, offered over the calendar. */
export const GIFT_LENGTHS = [
  { label: "1 month", months: 1 },
  { label: "3 months", months: 3 },
  { label: "1 year", months: 12 },
];

/** Whether a plan set by hand costs them anything. */
export const PAYMENT = [
  { value: "free", label: "Free" },
  { value: "invoice", label: "Invoice" },
];

export const planName = (id: string) => PLANS.find((p) => p.id === id)?.label ?? id;

/** Somebody who gave no name is their email, and somebody who gave neither is their id. */
export const accountName = (a: Pick<Account, "name" | "email" | "id">) =>
  a.name || a.email || `Account ${a.id}`;

/** Every read here starts with this, so one refresh after a change covers them all. */
export const SUPERADMIN_KEY = "superadmin";

/** One look for every table there, so they can't drift apart. */
export const TABLE_HEAD =
  "border-0 border-b border-b-line bg-transparent px-0 py-2 pe-4 text-left font-ui text-sm font-medium text-muted";
export const TABLE_CELL =
  "border-0 border-b border-b-line px-0 py-3 pe-4 align-middle font-ui text-sm";
