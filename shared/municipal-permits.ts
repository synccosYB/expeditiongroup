import { z } from "zod";

export const permitTypeSuggestions = ["Building", "Demolition", "Road Opening"];

export function normalizePermitType(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export const permitTypeSchema = z.string()
  .transform(normalizePermitType)
  .pipe(z.string().min(1, "Enter a permit type").max(100));

export const permitChecklistItemsSchema = z.array(z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1, "Enter a checklist item"),
  completed: z.boolean().default(false),
})).min(1, "Add at least one checklist item");
