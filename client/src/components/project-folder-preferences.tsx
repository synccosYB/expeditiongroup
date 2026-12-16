import { useAuth } from "@/hooks/useAuth";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FolderPlus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, apiErrorMessage, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { defaultFolderPreferenceSchema, projectFolderPreferencesKey, type DefaultFolderPreference, type ProjectFolderPreferences as Preferences } from "@shared/project-folder-defaults";

export function ProjectFolderPreferences() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [folders, setFolders] = useState("");
  const [creating, setCreating] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery<Preferences>({
    queryKey: [projectFolderPreferencesKey, user?.id], enabled: !!user,
    queryFn: async () => (await apiRequest("GET", projectFolderPreferencesKey)).json(),
  });
  const selection = selected ?? (data?.templateId ? String(data.templateId) : "none");
  const preset = data?.templates.find(template => String(template.id) === selection);
  const save = useMutation({
    mutationFn: async (preference: DefaultFolderPreference) => {
      const res = await apiRequest("PUT", projectFolderPreferencesKey, preference);
      return await res.json() as Preferences;
    },
    onSuccess: data => {
      queryClient.setQueryData([projectFolderPreferencesKey, user?.id], data);
      queryClient.invalidateQueries({ queryKey: [projectFolderPreferencesKey] });
      queryClient.invalidateQueries({ queryKey: ["/api/folder-templates"] });
      setSelected(null);
      setCreating(false);
      setName("");
      setFolders("");
      toast({ title: "Default project folders saved" });
    },
    onError: error => toast({ title: "Could not save default folders", description: apiErrorMessage(error), variant: "destructive" }),
  });
  const submit = () => {
    const preference = creating
      ? { name, folderNames: folders.split(/\r?\n/).map(s => s.trim()).filter(Boolean) }
      : { templateId: selection === "none" ? null : Number(selection) };
    const result = defaultFolderPreferenceSchema.safeParse(preference);
    if (!result.success) {
      toast({ title: "Check folder preset", description: result.error.issues[0]?.message ?? "Enter a name and unique folder names.", variant: "destructive" });
      return;
    }
    save.mutate(result.data);
  };
  return (
    <Card data-testid="project-folder-preferences">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><FolderPlus className="h-5 w-5" />Default Project Folders</CardTitle>
        <CardDescription>Choose a shared folder preset for projects you create. Your selection is personal and never changes existing projects.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <p className="text-sm text-muted-foreground">Loading folder presets…</p>
          : isError ? <div className="space-y-2"><p className="text-sm text-destructive">Could not load folder presets.</p><Button variant="outline" onClick={() => refetch()}>Retry</Button></div>
          : <>
            {creating ? <div className="space-y-3">
              <div><Label htmlFor="preset-name">Preset name</Label><Input id="preset-name" value={name} onChange={e => setName(e.target.value)} maxLength={255} placeholder="Standard project folders" /></div>
              <div><Label htmlFor="preset-folders">Folder names (one per line)</Label><Textarea id="preset-folders" rows={5} value={folders} onChange={e => setFolders(e.target.value)} placeholder={"Plans\nPermits\nCorrespondence\nInvoices"} /><p className="text-xs text-muted-foreground mt-1">Creates a reusable shared preset and selects it for your account.</p></div>
            </div> : <div className="space-y-2">
              <Label htmlFor="default-folder-preset">My default preset</Label>
              <select id="default-folder-preset" className="w-full h-10 rounded-md border bg-background px-3 text-sm" value={selection} onChange={e => setSelected(e.target.value)}>
                <option value="none">No default folders</option>
                {data?.templates.map(template => <option key={template.id} value={String(template.id)}>{template.name}</option>)}
              </select>
              {preset && <div className="flex flex-wrap gap-2 py-1">{preset.folderNames.map(folder => <span key={folder} className="rounded-md border bg-muted/40 px-2 py-1 text-sm">{folder}</span>)}</div>}
            </div>}
            <div className="flex flex-wrap gap-2">
              <Button disabled={save.isPending} onClick={submit}>{save.isPending ? "Saving…" : creating ? "Create and use preset" : "Save default"}</Button>
              <Button variant="outline" disabled={save.isPending} onClick={() => setCreating(value => !value)}>{creating ? "Cancel" : "Create folder preset"}</Button>
            </div>
          </>}
      </CardContent>
    </Card>
  );
}
