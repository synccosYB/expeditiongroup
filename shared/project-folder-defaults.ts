import { z } from "zod";

export const folderNamesSchema = z.array(z.string().trim().min(1).max(255))
  .min(1, "Add at least one folder.").max(100, "Use no more than 100 folders.")
  .refine(names => new Set(names.map(name => name.toLowerCase())).size === names.length,
    "Folder names must be unique.");

export const defaultFolderPreferenceSchema = z.union([
  z.object({ templateId: z.number().int().positive().nullable() }).strict(),
  z.object({ name: z.string().trim().min(1).max(255), folderNames: folderNamesSchema }).strict(),
]);

export type DefaultFolderPreference = z.infer<typeof defaultFolderPreferenceSchema>;
export type ProjectFolderPreset = { id: number; name: string; folderNames: string[] };
export type ProjectFolderPreferences = { templateId: number | null; templates: ProjectFolderPreset[] };
export const projectFolderPreferencesKey = "/api/settings/default-project-folders";
