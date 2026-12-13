import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Search,
  UserCog,
  Mail,
  Phone,
  Building2,
  MoreHorizontal,
  Pencil,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { AssociateTypeBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/loading-skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, apiRequest, queryClient } from "@/lib/queryClient";
import { isUnauthorizedError } from "@/lib/authUtils";
import { associateTypeEnum, type Associate } from "@shared/schema";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const associateFormSchema = z.object({
  name: z.string().min(1, "Name is required"),
  type: z.enum(associateTypeEnum.enumValues),
  parentAssociateId: z.number().int().positive().nullable(),
  company: z.string().optional(),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

type AssociateFormData = z.infer<typeof associateFormSchema>;

const typeOptions = [
  { value: "engineer", label: "Engineer" },
  { value: "architect", label: "Architect" },
  { value: "surveyor", label: "Surveyor" },
  { value: "village_contact", label: "Village Contact" },
  { value: "consultant", label: "Consultant" },
  { value: "lawyer", label: "Lawyer" },
  { value: "contractor", label: "Contractor" },
  { value: "dob_contact", label: "Building Department Contact" },
  { value: "other", label: "Other" },
  { value: "municipality", label: "Municipality" },
];

export default function Associates() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingAssociate, setEditingAssociate] = useState<Associate | null>(null);
  const [deletingAssociate, setDeletingAssociate] = useState<Associate | null>(null);

  const { data: associates, isLoading } = useQuery<Associate[]>({
    queryKey: ["/api/associates"],
  });

  const form = useForm<AssociateFormData>({
    resolver: zodResolver(associateFormSchema),
    defaultValues: {
      name: "",
      type: "engineer",
      parentAssociateId: null,
      company: "",
      email: "",
      phone: "",
      notes: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: AssociateFormData) => {
      return await apiRequest("POST", "/api/associates", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/associates"] });
      toast({ title: "Associate created successfully" });
      setIsDialogOpen(false);
      form.reset();
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "You are logged out. Logging in again...",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/auth");
        }, 500);
        return;
      }
      toast({
        title: "Error",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: AssociateFormData }) => {
      return await apiRequest("PATCH", `/api/associates/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/associates"] });
      toast({ title: "Associate updated successfully" });
      setIsDialogOpen(false);
      setEditingAssociate(null);
      form.reset();
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "You are logged out. Logging in again...",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/auth");
        }, 500);
        return;
      }
      toast({
        title: "Error",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const dependencies = useQuery<{ links: { label: string; href: string }[] }>({
    queryKey: ["/api/associates", deletingAssociate?.id, "deletion-review"],
    enabled: !!deletingAssociate,
    staleTime: 0,
    queryFn: async () => (await apiRequest("GET", "/api/associates/" + deletingAssociate!.id)).json(),
  });
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      return await apiRequest("DELETE", `/api/associates/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/associates"] });
      toast({ title: "Associate deleted successfully" });
      setDeletingAssociate(null);
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "You are logged out. Logging in again...",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/auth");
        }, 500);
        return;
      }
      toast({
        title: "Error",
        description: apiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const handleOpenDialog = (associate?: Associate) => {
    if (associate) {
      setEditingAssociate(associate);
      form.reset({
        name: associate.name,
        type: associate.type,
        parentAssociateId: associate.parentAssociateId ?? null,
        company: associate.company || "",
        email: associate.email || "",
        phone: associate.phone || "",
        notes: associate.notes || "",
      });
    } else {
      setEditingAssociate(null);
      form.reset();
    }
    setIsDialogOpen(true);
  };

  const onSubmit = (data: AssociateFormData) => {
    if (editingAssociate) {
      updateMutation.mutate({ id: editingAssociate.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const municipalities = (associates ?? []).filter((associate) => associate.type === "municipality");
  const municipalityNames = new Map(municipalities.map(({ id, name }) => [id, name]));
  const formType = form.watch("type");

  const filteredAssociates = associates?.filter((associate) => {
    const matchesSearch =
      associate.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      associate.company?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      associate.email?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = typeFilter === "all" || associate.type === typeFilter;
    return matchesSearch && matchesType;
  }).sort((a, b) => {
    const group = (associate: Associate) => municipalityNames.get(associate.parentAssociateId ?? associate.id) ?? associate.name;
    const municipal = (associate: Associate) => associate.type === "municipality" || associate.parentAssociateId != null;
    return Number(municipal(b)) - Number(municipal(a)) ||
      group(a).localeCompare(group(b)) ||
      Number(b.type === "municipality") - Number(a.type === "municipality") ||
      a.name.localeCompare(b.name);
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-foreground">Associates</h1>
            <p className="text-muted-foreground mt-1">Manage external professionals</p>
          </div>
        </div>
        <ListSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-foreground">Associates</h1>
          <p className="text-muted-foreground mt-1">Manage external professionals</p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => handleOpenDialog()} data-testid="button-add-associate">
              <Plus className="h-4 w-4 mr-2" />
              Add Associate
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {editingAssociate ? "Edit Associate" : "Add New Associate"}
              </DialogTitle>
              <DialogDescription className="sr-only">{editingAssociate ? "Edit associate details" : "Add a new associate"}</DialogDescription>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Name *</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter name"
                          {...field}
                          data-testid="input-associate-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Type *</FormLabel>
                      <Select
                        onValueChange={(value) => {
                          field.onChange(value);
                          if (value === "municipality") form.setValue("parentAssociateId", null);
                        }}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-associate-type">
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {typeOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {formType !== "municipality" && (
                  <FormField
                    control={form.control}
                    name="parentAssociateId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Parent Municipality</FormLabel>
                        <Select
                          value={field.value?.toString() ?? "none"}
                          onValueChange={(value) => field.onChange(value === "none" ? null : Number(value))}
                        >
                          <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            {municipalities.filter((municipality) => municipality.id !== editingAssociate?.id).map((municipality) => (
                              <SelectItem value={String(municipality.id)} key={municipality.id}>{municipality.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                <FormField
                  control={form.control}
                  name="company"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Company</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Company name"
                          {...field}
                          data-testid="input-associate-company"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            placeholder="email@example.com"
                            {...field}
                            data-testid="input-associate-email"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="(555) 555-5555"
                            {...field}
                            data-testid="input-associate-phone"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Notes</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Additional notes"
                          className="resize-none"
                          {...field}
                          data-testid="textarea-associate-notes"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end gap-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={createMutation.isPending || updateMutation.isPending}
                    data-testid="button-save-associate"
                  >
                    {createMutation.isPending || updateMutation.isPending
                      ? "Saving..."
                      : editingAssociate
                      ? "Update"
                      : "Create"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search associates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
            data-testid="input-search-associates"
          />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-44" data-testid="select-associate-type-filter">
            <SelectValue placeholder="Filter by type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {typeOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filteredAssociates && filteredAssociates.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAssociates.map((associate) => (
            <Card key={associate.id} className="hover-elevate" data-testid={`card-associate-${associate.id}`}>
              <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
                <div className="flex-1 min-w-0">
                  <CardTitle className="text-lg font-semibold truncate">
                    <Link className="hover:underline" href={`/associates/${associate.id}`}>{associate.name}</Link>
                  </CardTitle>
                  <div className="mt-1">
                    <AssociateTypeBadge type={associate.type} />
                  </div>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="ghost">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link href={`/associates/${associate.id}`}>
                        <ExternalLink className="h-4 w-4 mr-2" />
                        View Details
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => handleOpenDialog(associate)}>
                      <Pencil className="h-4 w-4 mr-2" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive"
                      onSelect={() => setDeletingAssociate(associate)}
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </CardHeader>
              <CardContent className="space-y-2">
                {associate.type === "municipality" && (
                  <Link href={`/associates/${associate.id}`} className="text-sm text-muted-foreground hover:underline">
                    {(associates ?? []).filter(child => child.parentAssociateId === associate.id).length} linked departments · Default checklists
                  </Link>
                )}
                {associate.parentAssociateId != null && (
                  <Link className="text-sm text-muted-foreground hover:underline" href={`/associates/${associate.parentAssociateId}`}>
                    Department of {municipalityNames.get(associate.parentAssociateId)}
                  </Link>
                )}
                {associate.company && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Building2 className="h-4 w-4" />
                    <span className="truncate">{associate.company}</span>
                  </div>
                )}
                {associate.email && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Mail className="h-4 w-4" />
                    <span className="truncate">{associate.email}</span>
                  </div>
                )}
                {associate.phone && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Phone className="h-4 w-4" />
                    <span>{associate.phone}</span>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={UserCog}
              title="No associates yet"
              description="Add engineers, architects, surveyors, and other professionals"
              actionLabel="Add Associate"
              onAction={() => handleOpenDialog()}
            />
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!deletingAssociate} onOpenChange={() => setDeletingAssociate(null)}>
        <AlertDialogContent className="max-h-[85dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Associate</AlertDialogTitle>
            <AlertDialogDescription>
              {dependencies.isFetching ? "Checking linked records…" : dependencies.isError ? "Could not verify links. Reopen to retry." :
                dependencies.data?.links?.length ? "Unlink these records before deleting this associate." :
                `Delete "${deletingAssociate?.name}"? This action cannot be undone.`}

            </AlertDialogDescription>
          </AlertDialogHeader>
          {dependencies.data?.links?.map((link, i) => <Link key={i} className="underline text-sm" href={link.href}>{link.label}</Link>)}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={dependencies.isFetching || dependencies.isError || dependencies.data?.links?.length !== 0 || deleteMutation.isPending}
              onClick={() => deletingAssociate && deleteMutation.mutate(deletingAssociate.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
