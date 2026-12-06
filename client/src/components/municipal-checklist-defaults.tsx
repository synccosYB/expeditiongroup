import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { permitChecklistItemsSchema, permitTypeSchema, permitTypeSuggestions } from "@shared/municipal-permits";
import type { ChecklistTemplate } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, apiRequest, queryClient } from "@/lib/queryClient";

export function MunicipalChecklistDefaults({ municipalityId }: { municipalityId: number }) {
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<ChecklistTemplate[]>({ queryKey: ["/api/checklist-templates"] });
  const [draft, setDraft] = useState<{ id?: number; name: string; permitType: string; items: string } | null>(null);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async (value: NonNullable<typeof draft>) => {
      const items = value.items.split("\n").map((line) => line.trim()).filter(Boolean)
        .map((text, index) => ({ id: String(index + 1), text, completed: false }));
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

  const edit = (template?: ChecklistTemplate) => {
    const items = template ? permitChecklistItemsSchema.safeParse(template.items) : null;
    setError("");
    setDraft({
      id: template?.id,
      name: template?.name ?? "",
      permitType: template?.permitType ?? "",
      items: items?.success ? items.data.map(({ text }) => text).join("\n") : "",
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || save.isPending) return;
    if (!draft.name.trim() || !draft.permitType.trim() || !draft.items.trim()) {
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
          <p className="text-sm text-muted-foreground">No defaults set for this municipality.</p>
        )}
        {defaults.map((template) => (
          <div key={template.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">{template.name}</p>
              <p className="text-sm text-muted-foreground">{template.permitType}</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => edit(template)} aria-label={`Edit ${template.name}`}>Edit</Button>
          </div>
        ))}
      </CardContent>
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open && !save.isPending) setDraft(null); }}>
        {draft && (
          <DialogContent>
            <DialogTitle>{draft.id ? "Edit Default Checklist" : "Add Default Checklist"}</DialogTitle>
            <DialogDescription>New projects get a copy when their municipality and permit type match.</DialogDescription>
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
                <Label htmlFor="permit-checklist-items">Required Documents and Items</Label>
                <Textarea id="permit-checklist-items" value={draft.items} rows={6} required
                  aria-describedby="permit-checklist-item-instructions"
                  onChange={(event) => setDraft({ ...draft, items: event.target.value })} />
                <p id="permit-checklist-item-instructions" className="text-sm text-muted-foreground">Enter one item per line.</p>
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
