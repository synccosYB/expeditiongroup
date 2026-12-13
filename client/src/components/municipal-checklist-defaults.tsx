import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { permitChecklistItemsSchema, permitTypeSchema, permitTypeSuggestions } from "@shared/municipal-permits";
import type { ChecklistTemplate } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Document } from "@shared/schema";
type Requirement = ReturnType<typeof permitChecklistItemsSchema.parse>[number];
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, apiRequest, queryClient } from "@/lib/queryClient";

export function MunicipalChecklistDefaults({ municipalityId, department, files }: { municipalityId: number; department: boolean; files: Document[] }) {
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<ChecklistTemplate[]>({ queryKey: ["/api/checklist-templates"] });
  const [draft, setDraft] = useState<{ id?: number; name: string; permitType: string; items: Requirement[] } | null>(null);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async (value: NonNullable<typeof draft>) => {
      const items = value.items;
      const payload = {
        name: value.name.trim(),
        municipalityId,
        permitType: permitTypeSchema.parse(value.permitType),
        items: permitChecklistItemsSchema.parse(items),
      };
      return apiRequest(value.id ? "PATCH" : "POST",
        value.id ? `/api/checklist-templates/${value.id}` : "/api/checklist-templates", payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/checklist-templates"] });
      setDraft(null);
      toast({ title: "Default checklist saved" });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  function change(index: number, patch: Partial<Requirement>) {
    if (draft) setDraft({ ...draft, items: draft.items.map((item,i) => i === index ? { ...item, ...patch } : item) });
  }
  const remove = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", "/api/checklist-templates/" + id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/checklist-templates"] }),
    onError: err => toast({ title: apiErrorMessage(err), variant: "destructive" }),
  });
  const edit = (template?: ChecklistTemplate) => {
    const items = template ? permitChecklistItemsSchema.safeParse(template.items) : null;
    setError("");
    setDraft({
      id: template?.id,
      name: template?.name ?? "",
      permitType: template?.permitType ?? "",
      items: items?.success ? items.data : [],
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || save.isPending) return;
    if (!draft.name.trim() || !draft.permitType.trim() || !draft.items.length || draft.items.some(item => !item.text.trim())) {
      setError("Enter a checklist name, a permit type, and at least one item.");
      return;
    }
    setError("");
    save.mutate(draft);
  };

  const defaults = data?.filter((template) => template.municipalityId === municipalityId) ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">Default Permit Checklists</CardTitle>
        <Button size="sm" onClick={() => edit()} disabled={isLoading || isError}>Add Default Checklist</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <p className="text-sm text-muted-foreground">Loading checklists…</p>}
        {isError && <p role="alert" className="text-sm text-destructive">Could not load default checklists.</p>}
        {!isLoading && !isError && defaults.length === 0 && (
          <p className="text-sm text-muted-foreground">No defaults set for this associate.</p>
        )}
        {defaults.map((template) => (
          <div key={template.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">{template.name}</p>
              <p className="text-sm text-muted-foreground">{template.permitType}</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => edit(template)} aria-label={`Edit ${template.name}`}>Edit</Button>
            <Button variant="destructive" size="sm" disabled={remove.isPending} onClick={() => {
              if (window.confirm(`Delete “${template.name}”? Existing project copies will be preserved.`)) remove.mutate(template.id);
            }}>Delete</Button>
          </div>
        ))}
      </CardContent>
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !save.isPending) setDraft(null); }}>
        {draft && (
          <DialogContent className="max-h-[85dvh] overflow-y-auto">
            <DialogTitle>{draft.id ? "Edit Default Checklist" : "Add Default Checklist"}</DialogTitle>
            <DialogDescription>{department ? "Select this department when adding a default to a project." : "New projects get a copy when their municipality and permit type match."}</DialogDescription>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="permit-checklist-name">Checklist Name</Label>
                <Input id="permit-checklist-name" value={draft.name} required maxLength={255}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="default-checklist-permit-type">Permit Type</Label>
                <Input id="default-checklist-permit-type" list="default-checklist-permit-types"
                  value={draft.permitType} required maxLength={100}
                  onChange={(event) => setDraft({ ...draft, permitType: event.target.value })} />
                <datalist id="default-checklist-permit-types">
                  {permitTypeSuggestions.map((type) => <option key={type} value={type} />)}
                </datalist>
              </div>
              <div className="space-y-2">
                <Label>Required Documents and Items</Label>
                {draft.items.map((item, i) => (
                  <div key={item.id} className="space-y-2 rounded-md border p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm">{i+1}. {item.kind === "document" ? "Required document" : "Item"}</span>
                      <div className="ml-auto flex gap-1">
                        {[-1, 1].map(offset => (
                          <Button key={offset} type="button" size="sm" variant="outline"
                            aria-label={`Move requirement ${i+1} ${offset < 0 ? "up" : "down"}`}
                            disabled={!draft.items[i+offset]} onClick={() => {
                              const items = draft.items.slice();
                              items.splice(i+offset, 0, ...items.splice(i, 1));
                              setDraft({ ...draft, items });
                            }}>{offset < 0 ? "↑" : "↓"}</Button>
                        ))}
                        <Button type="button" size="sm" variant="ghost" onClick={() =>
                          setDraft({ ...draft, items: draft.items.filter(row => row !== item) })}>Remove</Button>
                      </div>
                    </div>
                    <Input required aria-label={`Requirement ${i+1}`} value={item.text} placeholder="Requirement name"
                      onChange={e => change(i, { text: e.target.value })} />
                    <select className="w-full rounded border bg-background p-2 text-sm" aria-label={`Reference file ${i+1}`}
                      value={item.referenceId ?? ""} onChange={e => change(i, { referenceId: Number(e.target.value) || undefined })}>
                      <option value="">No reference file</option>
                      {item.referenceId && !files.some(f => f.id === item.referenceId) && <option value={item.referenceId}>Unavailable file</option>}
                      {files.map(f => <option key={f.id} value={f.id}>{f.fileName}</option>)}
                    </select>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  {(["item","document"] as const).map(kind => (
                    <Button key={kind} type="button" variant="outline" onClick={() => setDraft({ ...draft,
                      items: [...draft.items, { id: crypto.randomUUID(), kind, text: "", completed: false }] })}>
                      {kind === "item" ? "+ Add item" : "+ Add document"}
                    </Button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Upload reusable reference files in this associate’s Folders tab.</p>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDraft(null)} disabled={save.isPending}>Cancel</Button>
                <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save Default"}</Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}
