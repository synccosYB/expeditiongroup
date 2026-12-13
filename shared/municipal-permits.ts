import { z } from "zod";

export const permitTypeSuggestions = ["Building", "Demolition", "Road Opening"];

export function normalizePermitType(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

// Treat the common label variants as the same permit, without changing saved
// labels or conflating unrelated custom permit types.
export function permitTypeKey(value: string): string {
  const key = normalizePermitType(value).toLowerCase();
  return /^(building|demolition|road opening)( permit)?$/.test(key)
    ? key.replace(/ permit$/, "") : key;
}

export function findPermitDefault<T extends { permitType: string | null }>(
  templates: T[], permitType: string,
): T | undefined {
  const exact = templates.find(t => t.permitType != null &&
    normalizePermitType(t.permitType).toLowerCase() === normalizePermitType(permitType).toLowerCase());
  if (exact) return exact;
  const matches = templates.filter(t => t.permitType != null && permitTypeKey(t.permitType) === permitTypeKey(permitType));
  return matches.length === 1 ? matches[0] : undefined;
}

export const permitTypeSchema = z.string()
  .transform(normalizePermitType)
  .pipe(z.string().min(1, "Enter a permit type").max(100));

export const permitChecklistItemsSchema = z.array(z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1, "Enter a checklist item"),
  kind: z.enum(["item", "document"]).optional(),
  referenceId: z.number().int().positive().optional(),
  completed: z.boolean().default(false),
})).min(1, "Add at least one checklist item");
