import { useTimeConflicts, timeSaveError } from "@/components/time-conflicts";
import { latestWorkFirst } from "@shared/work-duration";
import { matchesAddress } from "@shared/format-address";
import { buildTaskHierarchy } from "@/lib/task-hierarchy";
import { useWorkspacePage, WorkspacePagination } from "@/components/workspace-pagination";
import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { AIImproveButton } from "@/components/ai-improve-button";
import { Separator } from "@/components/ui/separator";
import { NotesHistoryList } from "@/components/notes-history-list";
import { AskAiTaskPanel } from "@/components/ask-ai-task-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Search,
  ClipboardList,
  Calendar,
  Users,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Clock,
  MoreHorizontal,
  MapPin,
  FileText,
  User as UserIcon,
  Save,
  X,
  StickyNote,
  Sparkles,
} from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton } from "@/components/loading-skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient, invalidateDashboardQueries, LIST_PAGE_REFETCH_INTERVAL_MS } from "@/lib/queryClient";
import { isUnauthorizedError } from "@/lib/authUtils";
import { useAuth } from "@/hooks/useAuth";
import { formatTimeRange12h, parseLocalDate, parseLocalDateFromISO, formatLocalDate, formatDateForInput, isDateOverdue } from "@/lib/dateUtils";
import { useLocation, useSearch } from "wouter";
import { format } from "date-fns";
import type { Task, Project, User, TimeEntry } from "@shared/schema";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

type TaskWithProject = Task & { project: Project; assignee?: User };
type TaskWithSubtasks = TaskWithProject & { subtasks?: TaskWithSubtasks[] };

const statusOptions = [
  { value: "all", label: "All Statuses" },
  { value: "overdue", label: "Due & Overdue" },
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "waiting", label: "Waiting" },
  { value: "done", label: "Done" },
];

const priorityOptions = [
  { value: "all", label: "All Priorities" },
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const locationOptions = [
  { value: "all", label: "All Locations" },
  { value: "office", label: "Office" },
  { value: "road", label: "Road" },
];

const timeEntryFormSchema = z.object({
  date: z.string().min(1, "Date is required"),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  totalMinutes: z.string().min(1, "Duration is required"),
  notes: z.string().optional(),
  isBillable: z.boolean().default(true),
});

type TimeEntryFormData = z.infer<typeof timeEntryFormSchema>;

const taskEditSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  status: z.string(),
  priority: z.string(),
  dueDate: z.string().optional(),
  internalNotes: z.string().optional(),
});

type TaskEditFormData = z.infer<typeof taskEditSchema>;

function flattenTasks(tasks: TaskWithSubtasks[]): TaskWithSubtasks[] {
  const result: TaskWithSubtasks[] = [];
  function traverse(task: TaskWithSubtasks) {
    result.push(task);
    if (task.subtasks) {
      task.subtasks.forEach(traverse);
    }
  }
  tasks.forEach(traverse);
  return result;
}

function TaskDetailDialog({
  task,
  isOpen,
  onClose,
  onPrevious,
  onNext,
  hasPrevious,
  hasNext,
  currentIndex,
  totalCount,
  onToggle,
}: {
  task: TaskWithSubtasks | null;
  isOpen: boolean;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
  hasPrevious: boolean;
  hasNext: boolean;
  currentIndex: number;
  totalCount: number;
  onToggle: (task: Task) => void;
}) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("details");
  const [isEditing, setIsEditing] = useState(false);
  const [notesValue, setNotesValue] = useState("");
  const [syncedNotes, setSyncedNotes] = useState<{ taskId: number; notes: string } | null>(null);

  const { data: freshTask } = useQuery<TaskWithSubtasks>({
    queryKey: ["/api/tasks", task?.id],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/tasks/${task?.id}`);
      return res.json();
    },
    enabled: !!task?.id && isOpen,
    staleTime: 0,
  });

  const effectiveTask = (freshTask ?? task) as TaskWithSubtasks | null;

  const { data: timeEntries } = useQuery<TimeEntry[]>({
    queryKey: ["/api/tasks", effectiveTask?.id, "time-entries"],
    refetchInterval: LIST_PAGE_REFETCH_INTERVAL_MS,
    refetchOnWindowFocus: "always",
    enabled: !!effectiveTask?.id,
  });

  const taskTimeEntries = timeEntries?.filter(te => te.taskId === effectiveTask?.id).sort(latestWorkFirst) || [];

  const taskForm = useForm<TaskEditFormData>({
    resolver: zodResolver(taskEditSchema),
    defaultValues: {
      title: "",
      description: "",
      status: "todo",
      priority: "normal",
      dueDate: "",
      internalNotes: "",
    },
  });

  const detailTimeLogForm = useForm<TimeEntryFormData>({
    resolver: zodResolver(timeEntryFormSchema),
    defaultValues: {
      date: format(new Date(), "yyyy-MM-dd"),
      startTime: "",
      endTime: "",
      totalMinutes: "",
      notes: "",
      isBillable: true,
    },
  });

  useEffect(() => {
    if (isOpen && task) {
      setIsEditing(false);
      setActiveTab("details");
      detailTimeLogForm.reset({
        date: format(new Date(), "yyyy-MM-dd"),
        startTime: "",
        endTime: "",
        totalMinutes: "",
        notes: "",
        isBillable: true,
      });
    }
    if (!isOpen) {
      setSyncedNotes(null);
    }
  }, [task?.id, isOpen]);

  // Sync local form/notes state from the freshly fetched task. On first arrival
  // for a given task we always reset; on subsequent updates (e.g. after notes
  // are saved in another dialog) we re-sync the textarea only if the user has
  // not made unsaved edits, so we never blow away in-progress typing.
  useEffect(() => {
    if (!isOpen || !freshTask) return;
    const freshNotes = freshTask.internalNotes || "";

    if (!syncedNotes || syncedNotes.taskId !== freshTask.id) {
      taskForm.reset({
        title: freshTask.title || "",
        description: freshTask.description || "",
        status: freshTask.status || "todo",
        priority: freshTask.priority || "normal",
        dueDate: freshTask.dueDate ? formatDateForInput(freshTask.dueDate) : "",
        internalNotes: freshNotes,
      });
      setNotesValue(freshNotes);
      setSyncedNotes({ taskId: freshTask.id, notes: freshNotes });
      return;
    }

    if (freshNotes !== syncedNotes.notes) {
      if (notesValue === syncedNotes.notes) {
        setNotesValue(freshNotes);
        taskForm.setValue("internalNotes", freshNotes);
      }
      setSyncedNotes({ taskId: freshTask.id, notes: freshNotes });
    }
  }, [freshTask, isOpen, syncedNotes, notesValue, taskForm]);

  const watchedDetailStartTime = detailTimeLogForm.watch("startTime");
  const watchedDetailEndTime = detailTimeLogForm.watch("endTime");
  const detailSchedule = useTimeConflicts(isOpen && activeTab === "timelog", detailTimeLogForm.watch("date"), watchedDetailStartTime, watchedDetailEndTime);

  useEffect(() => {
    if (watchedDetailStartTime && watchedDetailEndTime) {
      const [startHour, startMin] = watchedDetailStartTime.split(":").map(Number);
      const [endHour, endMin] = watchedDetailEndTime.split(":").map(Number);
      const startMinutes = startHour * 60 + startMin;
      const endMinutes = endHour * 60 + endMin;
      let diff = endMinutes - startMinutes;
      if (diff < 0) diff += 24 * 60;
      if (diff > 0) {
        detailTimeLogForm.setValue("totalMinutes", diff.toString());
      }
    }
  }, [watchedDetailStartTime, watchedDetailEndTime, detailTimeLogForm]);

  const updateTaskDetailMutation = useMutation({
    mutationFn: async (data: Partial<Task>) => {
      const res = await apiRequest("PATCH", `/api/tasks/${effectiveTask?.id}`, data);
      return res.json();
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", effectiveTask?.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar/events"] });
      invalidateDashboardQueries();
      if (effectiveTask?.projectId) {
        queryClient.invalidateQueries({ queryKey: ["/api/projects", effectiveTask.projectId.toString()] });
      }
      if ("internalNotes" in variables) {
        queryClient.invalidateQueries({ queryKey: ["/api/tasks", effectiveTask?.id, "notes-history"] });
      }
      toast({ title: "Task updated successfully" });
      setIsEditing(false);
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to update task", variant: "destructive" });
    },
  });

  const createDetailTimeEntryMutation = useMutation({
    mutationFn: async (data: TimeEntryFormData & { taskId: number; projectId: number }) => {
      const payload = {
        taskId: data.taskId,
        projectId: data.projectId,
        userId: user?.id,
        date: parseLocalDate(data.date),
        startTime: data.startTime || null,
        endTime: data.endTime || null,
        totalMinutes: parseInt(data.totalMinutes),
        notes: data.notes || null,
        isBillable: data.isBillable,
      };
      return await apiRequest("POST", "/api/time-entries", payload);
    },
    onSuccess: () => {
      invalidateDashboardQueries();
      toast({ title: "Time entry logged successfully" });
      detailTimeLogForm.reset({ date: format(new Date(), "yyyy-MM-dd"), isBillable: true });
    },
    onError: (error) => {
      toast({ title: "Error", description: timeSaveError(error), variant: "destructive" });
    },
  });

  const saveNotesMutation = useMutation({
    mutationFn: async (notes: string) => {
      const res = await apiRequest("PATCH", `/api/tasks/${effectiveTask?.id}`, { internalNotes: notes || null });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", effectiveTask?.id] });
      queryClient.invalidateQueries({ queryKey: ["/api/tasks", effectiveTask?.id, "notes-history"] });
      queryClient.invalidateQueries({ queryKey: ["/api/calendar/events"] });
      if (effectiveTask?.projectId) {
        queryClient.invalidateQueries({ queryKey: ["/api/projects", effectiveTask.projectId.toString()] });
      }
      taskForm.setValue("internalNotes", notesValue);
      toast({ title: "Notes saved successfully" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to save notes", variant: "destructive" });
    },
  });

  const handleSaveNotes = () => {
    if (!effectiveTask) return;
    saveNotesMutation.mutate(notesValue);
  };

  const onSubmitTaskEdit = (data: TaskEditFormData) => {
    if (!task) return;
    updateTaskDetailMutation.mutate({
      title: data.title,
      description: data.description || null,
      status: data.status as "todo" | "in_progress" | "waiting" | "done",
      priority: data.priority as "low" | "normal" | "high" | "urgent",
      dueDate: data.dueDate ? parseLocalDate(data.dueDate) : null,
      internalNotes: data.internalNotes || null,
    });
  };

  const onSubmitDetailTimeEntry = (data: TimeEntryFormData) => {
    if (!task) return;
    createDetailTimeEntryMutation.mutate({
      ...data,
      taskId: task.id,
      projectId: task.projectId,
    });
  };

  const toggleTaskStatus = () => {
    if (!task) return;
    const newStatus = task.status === "done" ? "todo" : "done";
    updateTaskDetailMutation.mutate({ status: newStatus });
  };

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours === 0) return `${mins}m`;
    if (mins === 0) return `${hours}h`;
    return `${hours}h ${mins}m`;
  };

  if (!task) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="!left-auto !right-0 !top-0 !translate-x-0 !translate-y-0 !h-[100dvh] !max-h-[100dvh] !w-full sm:!w-[520px] !max-w-none !rounded-none overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-chart-4" />
              <DialogTitle className="text-xl" data-testid="text-detail-dialog-title">Task Details</DialogTitle>
            </div>
            <DialogDescription className="sr-only">View and manage task details</DialogDescription>
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-sm text-muted-foreground" data-testid="text-task-position">
              Task {currentIndex + 1} of {totalCount}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={onPrevious}
                disabled={!hasPrevious}
                data-testid="button-previous-task"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={onNext}
                disabled={!hasNext}
                data-testid="button-next-task"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-4">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="details" className="gap-2" data-testid="tab-detail-details">
              <FileText className="h-4 w-4" />
              Details
            </TabsTrigger>
            <TabsTrigger value="notes" className="gap-2" data-testid="tab-detail-notes">
              <StickyNote className="h-4 w-4" />
              Notes
            </TabsTrigger>
            <TabsTrigger value="timelog" className="gap-2" data-testid="tab-detail-timelog">
              <Clock className="h-4 w-4" />
              Time Log
            </TabsTrigger>
            <TabsTrigger value="ask-ai" className="gap-2" data-testid="tab-detail-ask-ai">
              <Sparkles className="h-4 w-4" />
              Ask AI
            </TabsTrigger>
          </TabsList>

          <TabsContent value="details" className="space-y-6 pt-4">
            {isEditing ? (
              <Form {...taskForm}>
                <form onSubmit={taskForm.handleSubmit(onSubmitTaskEdit)} className="space-y-4">
                  <FormField
                    control={taskForm.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Title</FormLabel>
                        <FormControl>
                          <Input {...field} data-testid="input-detail-task-title" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={taskForm.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <div className="flex items-center justify-between">
                          <FormLabel>Description</FormLabel>
                          <AIImproveButton
                            getText={() => field.value || ""}
                            onImproved={(text) => taskForm.setValue("description", text, { shouldDirty: true })}
                            context="task-description"
                          />
                        </div>
                        <FormControl>
                          <Textarea {...field} data-testid="input-detail-task-description" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={taskForm.control}
                      name="status"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Status</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger data-testid="select-detail-task-status">
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="todo">To Do</SelectItem>
                              <SelectItem value="in_progress">In Progress</SelectItem>
                              <SelectItem value="waiting">Waiting</SelectItem>
                              <SelectItem value="done">Done</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={taskForm.control}
                      name="priority"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Priority</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger data-testid="select-detail-task-priority">
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="low">Low</SelectItem>
                              <SelectItem value="normal">Normal</SelectItem>
                              <SelectItem value="high">High</SelectItem>
                              <SelectItem value="urgent">Urgent</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={taskForm.control}
                    name="dueDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Due Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} data-testid="input-detail-task-due-date" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="flex gap-2 pt-4">
                    <Button type="submit" disabled={updateTaskDetailMutation.isPending} data-testid="button-detail-save-task">
                      <Save className="h-4 w-4 mr-2" />
                      Save Changes
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setIsEditing(false)} data-testid="button-detail-cancel-edit">
                      <X className="h-4 w-4 mr-2" />
                      Cancel
                    </Button>
                  </div>
                </form>
              </Form>
            ) : (
              <>
                <div>
                  <h3 className="text-lg font-semibold" data-testid="text-detail-task-title">{task.title}</h3>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <Badge variant="outline">{task.type?.replace(/_/g, ' ') || 'task'}</Badge>
                    <Badge
                      variant={task.priority === 'urgent' ? 'destructive' : task.priority === 'high' ? 'default' : 'secondary'}
                    >
                      {task.priority || 'normal'}
                    </Badge>
                    <StatusBadge status={task.status} type="task" />
                    <Badge variant="outline">
                      <MapPin className="h-3 w-3 mr-1" />
                      {task.locationType || 'office'}
                    </Badge>
                  </div>
                </div>

                {task.description && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium flex items-center gap-2">
                      <FileText className="h-4 w-4" />
                      Description
                    </h4>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{task.description}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <h4 className="text-sm font-medium flex items-center gap-2">
                      <ExternalLink className="h-4 w-4" />
                      Project
                    </h4>
                    <Link
                      href={`/projects/${task.projectId}`}
                      className="text-sm text-primary hover:underline"
                      data-testid={`link-task-detail-project-${task.projectId}`}
                    >
                      P-{task.projectId}{task.project?.name ? " · " + task.project.name : task.project?.address ? " · " + task.project.address : ""}
                    </Link>
                  </div>

                  {task.assignee && (
                    <div className="space-y-1">
                      <h4 className="text-sm font-medium flex items-center gap-2">
                        <UserIcon className="h-4 w-4" />
                        Assignee
                      </h4>
                      <p className="text-sm text-muted-foreground">
                        {task.assignee.firstName} {task.assignee.lastName || ''}
                      </p>
                    </div>
                  )}

                  {task.dueDate && (
                    <div className="space-y-1">
                      <h4 className="text-sm font-medium flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        Due Date
                      </h4>
                      <p className="text-sm text-muted-foreground">{formatLocalDate(task.dueDate)}</p>
                    </div>
                  )}

                  {task.subtasks && task.subtasks.length > 0 && (
                    <div className="space-y-1">
                      <h4 className="text-sm font-medium">Subtasks</h4>
                      <p className="text-sm text-muted-foreground">
                        {task.subtasks.filter(s => s.status === 'done').length} of {task.subtasks.length} completed
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-4 border-t">
                  <Button
                    variant={task.status === "done" ? "outline" : "default"}
                    onClick={toggleTaskStatus}
                    data-testid="button-toggle-task-status"
                  >
                    <Checkbox
                      checked={task.status === "done"}
                      className="mr-2"
                      onCheckedChange={() => {}}
                    />
                    {task.status === "done" ? "Mark Incomplete" : "Mark Complete"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setIsEditing(true)}
                    data-testid="button-detail-edit-task"
                  >
                    Edit Task
                  </Button>
                  <Button variant="outline" asChild>
                    <Link href={`/projects/${task.projectId}`} data-testid="link-view-project-detail">
                      <ExternalLink className="h-4 w-4 mr-2" />
                      View Project
                    </Link>
                  </Button>
                </div>
              </>
            )}
          </TabsContent>

          <TabsContent value="notes" className="space-y-4 pt-4">
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Internal Notes</label>
                  <AIImproveButton
                    getText={() => notesValue}
                    onImproved={(text) => setNotesValue(text)}
                    context="task-internal-notes"
                  />
                </div>
                <Textarea
                  value={notesValue}
                  onChange={(e) => setNotesValue(e.target.value)}
                  placeholder="Add internal notes about this task..."
                  className="min-h-[200px]"
                  data-testid="input-detail-internal-notes"
                />
              </div>
              <Button onClick={handleSaveNotes} disabled={saveNotesMutation.isPending} data-testid="button-detail-save-notes">
                <Save className="h-4 w-4 mr-2" />
                Save Notes
              </Button>
            </div>

            <NotesHistoryList
              taskId={effectiveTask?.id}
              enabled={activeTab === "notes"}
              testIdPrefix="detail-notes-history"
            />
          </TabsContent>

          <TabsContent value="timelog" className="space-y-6 pt-4">
            <div className="space-y-4">
              <h4 className="text-sm font-medium">Log Time</h4>
              <Form {...detailTimeLogForm}>
                <form onSubmit={detailTimeLogForm.handleSubmit(data => { if (!detailSchedule.blocked) onSubmitDetailTimeEntry(data); })} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={detailTimeLogForm.control}
                      name="date"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Date</FormLabel>
                          <FormControl>
                            <Input type="date" {...field} data-testid="input-detail-time-date" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={detailTimeLogForm.control}
                      name="totalMinutes"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Duration (minutes)</FormLabel>
                          <FormControl>
                            <Input type="number" min="1" {...field} data-testid="input-detail-time-duration" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={detailTimeLogForm.control}
                      name="startTime"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Start Time (optional)</FormLabel>
                          <FormControl>
                            <Input type="time" {...field} data-testid="input-detail-time-start" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={detailTimeLogForm.control}
                      name="endTime"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>End Time (optional)</FormLabel>
                          <FormControl>
                            <Input type="time" {...field} data-testid="input-detail-time-end" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={detailTimeLogForm.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <div className="flex items-center justify-between">
                          <FormLabel>Notes (optional)</FormLabel>
                          <AIImproveButton
                            getText={() => field.value || ""}
                            onImproved={(text) => detailTimeLogForm.setValue("notes", text, { shouldDirty: true })}
                            context="task-time-notes"
                          />
                        </div>
                        <FormControl>
                          <Textarea {...field} placeholder="What did you work on?" data-testid="input-detail-time-notes" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={detailTimeLogForm.control}
                    name="isBillable"
                    render={({ field }) => (
                      <FormItem className="flex items-center gap-2">
                        <FormControl>
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            data-testid="checkbox-detail-billable"
                          />
                        </FormControl>
                        <FormLabel className="!mt-0">Billable</FormLabel>
                      </FormItem>
                    )}
                  />

                  {detailSchedule.notice}
                  <Button type="submit" disabled={detailSchedule.blocked || createDetailTimeEntryMutation.isPending} data-testid="button-detail-log-time">
                    <Clock className="h-4 w-4 mr-2" />
                    Log Time
                  </Button>
                </form>
              </Form>
            </div>

            <Separator />

            <div className="space-y-4">
              <h4 className="text-sm font-medium">Time Entries for this Task</h4>
              {taskTimeEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No time entries yet.</p>
              ) : (
                <div className="space-y-2">
                  {taskTimeEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between p-3 rounded-md bg-muted/50"
                      data-testid={`detail-time-entry-${entry.id}`}
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-medium">
                          {entry.date ? formatLocalDate(entry.date) : "-"}
                          {entry.startTime && entry.endTime && (
                            <span className="text-muted-foreground ml-2">
                              {formatTimeRange12h(entry.startTime, entry.endTime)}
                            </span>
                          )}
                        </p>
                        {entry.notes && (
                          <p className="text-sm text-muted-foreground">{entry.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={entry.isBillable ? "default" : "secondary"}>
                          {formatDuration(entry.totalMinutes)}
                        </Badge>
                        {entry.isBillable && (
                          <Badge variant="outline">Billable</Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent
            value="ask-ai"
            forceMount
            className="space-y-4 pt-4 data-[state=inactive]:hidden"
          >
            <AskAiTaskPanel
              taskId={effectiveTask?.id}
              testIdPrefix="detail-ask-ai"
            />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}


function TaskHierarchyItem({ 
  task, 
  level = 0, 
  onToggle,
  onLogTime,
  onOpenDetail,
  expandedTasks,
  toggleExpand,
}: { 
  task: TaskWithSubtasks; 
  level?: number;
  onToggle: (task: Task) => void;
  onLogTime: (task: Task) => void;
  onOpenDetail: (task: TaskWithSubtasks) => void;
  expandedTasks: Set<number>;
  toggleExpand: (taskId: number) => void;
}) {
  const hasSubtasks = task.subtasks && task.subtasks.length > 0;
  const isExpanded = expandedTasks.has(task.id);

  return (
    <div className="space-y-2">
      <Card 
        className={`hover-elevate ${level > 0 ? 'ml-6 border-l-2 border-l-muted' : ''}`}
        data-testid={`card-task-${task.id}`}
      >
        <CardContent className="py-4">
          <div className="flex items-start gap-3">
            <div className="flex items-center gap-2">
              {hasSubtasks && (
                <Button 
                  variant="ghost" 
                  size="icon"
                  onClick={() => toggleExpand(task.id)}
                  data-testid={`button-expand-task-${task.id}`}
                >
                  {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </Button>
              )}
              <Checkbox
                checked={task.status === "done"}
                onCheckedChange={() => onToggle(task)}
                className="mt-1"
                data-testid={`checkbox-task-${task.id}`}
              />
            </div>
            <div 
              className="flex-1 min-w-0 cursor-pointer"
              onClick={() => onOpenDetail(task)}
              data-testid={`button-open-task-${task.id}`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <p className={`text-sm font-medium hover:text-primary transition-colors ${task.status === "done" ? "line-through text-muted-foreground" : ""}`}>
                  {task.title}
                </p>
                <Badge variant="outline">{task.type?.replace(/_/g, ' ') || 'task'}</Badge>
                <Badge 
                  variant={task.priority === 'urgent' ? 'destructive' : task.priority === 'high' ? 'default' : 'secondary'}
                >
                  {task.priority || 'normal'}
                </Badge>
                {task.status !== "done" && task.status !== "todo" && (
                  <StatusBadge status={task.status} type="task" />
                )}
                {hasSubtasks && (
                  <Badge variant="outline">
                    {task.subtasks?.filter(s => s.status === 'done').length}/{task.subtasks?.length} subtasks
                  </Badge>
                )}
              </div>
              {task.description && (
                <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{task.description}</p>
              )}
              <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground flex-wrap">
                <Link 
                  href={`/projects/${task.projectId}`}
                  className="flex items-center gap-1.5 font-medium text-foreground hover:text-primary transition-colors"
                  data-testid={`link-project-${task.projectId}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  P-{task.projectId}{task.project?.name ? " · " + task.project.name : task.project?.address ? " · " + task.project.address : ""}
                </Link>
                {task.assignee && (
                  <span className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {task.assignee.firstName || task.assignee.email}
                  </span>
                )}
                {task.dueDate && (
                  <span 
                    className="flex items-center gap-1 cursor-pointer hover:text-primary transition-colors"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(task);
                    }}
                    data-testid={`button-due-date-${task.id}`}
                  >
                    <Calendar className="h-3 w-3" />
                    {formatLocalDate(task.dueDate)}
                  </span>
                )}
                <Badge variant="outline">{task.locationType || 'office'}</Badge>
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" data-testid={`button-task-menu-${task.id}`}>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onLogTime(task)}>
                  <Clock className="h-4 w-4 mr-2" />
                  Log Time
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={`/projects/${task.projectId}`}>
                    <ExternalLink className="h-4 w-4 mr-2" />
                    View Project
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardContent>
      </Card>
      {hasSubtasks && isExpanded && (
        <div className="space-y-2">
          {task.subtasks?.map((subtask) => (
            <TaskHierarchyItem
              key={subtask.id}
              task={subtask}
              level={level + 1}
              onToggle={onToggle}
              onLogTime={onLogTime}
              onOpenDetail={onOpenDetail}
              expandedTasks={expandedTasks}
              toggleExpand={toggleExpand}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Tasks() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { user } = useAuth();
  const searchString = useSearch();
  const searchParams = new URLSearchParams(searchString);
  const initialStatusFilter = searchParams.get("filter") || "all";
  
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [expandedTasks, setExpandedTasks] = useState<Set<number>>(new Set());
  const [isTimeLogDialogOpen, setIsTimeLogDialogOpen] = useState(false);
  const [selectedTaskForTimeLog, setSelectedTaskForTimeLog] = useState<Task | null>(null);
  const [isTaskDetailOpen, setIsTaskDetailOpen] = useState(false);
  const [selectedTaskIndex, setSelectedTaskIndex] = useState(0);

  const { data: tasks, isLoading } = useQuery<TaskWithProject[]>({
    queryKey: ["/api/tasks"],
    refetchInterval: LIST_PAGE_REFETCH_INTERVAL_MS,
    refetchOnWindowFocus: "always",
  });

  const timeLogForm = useForm<TimeEntryFormData>({
    resolver: zodResolver(timeEntryFormSchema),
    defaultValues: {
      date: format(new Date(), "yyyy-MM-dd"),
      startTime: "",
      endTime: "",
      totalMinutes: "",
      notes: "",
      isBillable: true,
    },
  });

  const watchedStartTime = timeLogForm.watch("startTime");
  const watchedEndTime = timeLogForm.watch("endTime");
  const schedule = useTimeConflicts(isTimeLogDialogOpen, timeLogForm.watch("date"), watchedStartTime, watchedEndTime);

  useEffect(() => {
    if (watchedStartTime && watchedEndTime) {
      const [startHour, startMin] = watchedStartTime.split(":").map(Number);
      const [endHour, endMin] = watchedEndTime.split(":").map(Number);
      
      const startMinutes = startHour * 60 + startMin;
      const endMinutes = endHour * 60 + endMin;
      
      let diff = endMinutes - startMinutes;
      if (diff < 0) diff += 24 * 60;
      
      if (diff > 0) {
        timeLogForm.setValue("totalMinutes", diff.toString());
      }
    }
  }, [watchedStartTime, watchedEndTime, timeLogForm]);

  const updateTaskMutation = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: number; status: string }) => {
      return await apiRequest("PATCH", `/api/tasks/${taskId}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      invalidateDashboardQueries();
      queryClient.invalidateQueries({ queryKey: ["/api/calendar/events"] });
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
        description: "Failed to update task",
        variant: "destructive",
      });
    },
  });

  const createTimeEntryMutation = useMutation({
    mutationFn: async (data: TimeEntryFormData & { taskId: number; projectId: number }) => {
      const payload = {
        taskId: data.taskId,
        projectId: data.projectId,
        userId: user?.id,
        date: parseLocalDate(data.date),
        startTime: data.startTime || null,
        endTime: data.endTime || null,
        totalMinutes: parseInt(data.totalMinutes),
        notes: data.notes || null,
        isBillable: data.isBillable,
      };
      return await apiRequest("POST", "/api/time-entries", payload);
    },
    onSuccess: () => {
      invalidateDashboardQueries();
      toast({ title: "Time entry logged successfully" });
      setIsTimeLogDialogOpen(false);
      setSelectedTaskForTimeLog(null);
      timeLogForm.reset({ date: format(new Date(), "yyyy-MM-dd"), isBillable: true });
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({ title: "Unauthorized", description: "You are logged out. Logging in again...", variant: "destructive" });
        setTimeout(() => { setLocation("/auth"); }, 500);
        return;
      }
      toast({ title: "Error", description: timeSaveError(error), variant: "destructive" });
    },
  });

  const toggleTaskStatus = (task: Task) => {
    const newStatus = task.status === "done" ? "todo" : "done";
    updateTaskMutation.mutate({ taskId: task.id, status: newStatus });
  };

  const handleLogTime = (task: Task) => {
    setSelectedTaskForTimeLog(task);
    setIsTimeLogDialogOpen(true);
  };

  const onSubmitTimeEntry = (data: TimeEntryFormData) => {
    if (!selectedTaskForTimeLog) return;
    createTimeEntryMutation.mutate({
      ...data,
      taskId: selectedTaskForTimeLog.id,
      projectId: selectedTaskForTimeLog.projectId,
    });
  };

  const toggleExpand = (taskId: number) => {
    setExpandedTasks(prev => {
      const newSet = new Set(prev);
      if (newSet.has(taskId)) {
        newSet.delete(taskId);
      } else {
        newSet.add(taskId);
      }
      return newSet;
    });
  };

  const filteredTasks = useMemo(() => tasks?.filter(Boolean).filter((task) => {
    const matchesSearch =
      (task.project && matchesAddress(task.project, searchQuery)) ||
      task.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.project?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.description?.toLowerCase().includes(searchQuery.toLowerCase());
    
    let matchesStatus = false;
    if (statusFilter === "all") {
      matchesStatus = true;
    } else if (statusFilter === "overdue") {
      matchesStatus = isDateOverdue(task.dueDate) && task.status !== "done" && task.status !== "cancelled";
    } else {
      matchesStatus = task.status === statusFilter;
    }
    
    const matchesPriority = priorityFilter === "all" || task.priority === priorityFilter;
    const matchesLocation = locationFilter === "all" || task.locationType === locationFilter;
    return matchesSearch && matchesStatus && matchesPriority && matchesLocation;
  }), [tasks, searchQuery, statusFilter, priorityFilter, locationFilter]);

  const taskHierarchy = useMemo(() => filteredTasks ? buildTaskHierarchy(filteredTasks) : [], [filteredTasks]);
  const taskPage = useWorkspacePage(taskHierarchy, 6, `${searchQuery}:${statusFilter}:${priorityFilter}:${locationFilter}`);
  const flatTaskList = useMemo(() => flattenTasks(taskHierarchy), [taskHierarchy]);

  const handleOpenTaskDetail = (task: TaskWithSubtasks) => {
    const index = flatTaskList.findIndex(t => t.id === task.id);
    if (index !== -1) {
      setSelectedTaskIndex(index);
      setIsTaskDetailOpen(true);
    }
  };

  const handlePreviousTask = () => {
    if (selectedTaskIndex > 0) {
      setSelectedTaskIndex(selectedTaskIndex - 1);
    }
  };

  const handleNextTask = () => {
    if (selectedTaskIndex < flatTaskList.length - 1) {
      setSelectedTaskIndex(selectedTaskIndex + 1);
    }
  };

  const selectedTask = flatTaskList[selectedTaskIndex] || null;

  useEffect(() => {
    if (isTaskDetailOpen && flatTaskList.length === 0) {
      setIsTaskDetailOpen(false);
    } else if (isTaskDetailOpen && selectedTaskIndex >= flatTaskList.length) {
      setSelectedTaskIndex(Math.max(0, flatTaskList.length - 1));
    }
  }, [flatTaskList.length, isTaskDetailOpen, selectedTaskIndex]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-foreground">Tasks</h1>
            <p className="text-muted-foreground mt-1">View all tasks across projects</p>
          </div>
        </div>
        <ListSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-foreground" data-testid="text-page-title">Tasks</h1>
        <p className="text-muted-foreground mt-1">View all tasks across projects</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 flex-wrap">
        <div className="relative flex-1 min-w-48 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
            data-testid="input-search-tasks"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-40" data-testid="select-task-status-filter">
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            {statusOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-full sm:w-40" data-testid="select-task-priority-filter">
            <SelectValue placeholder="Filter by priority" />
          </SelectTrigger>
          <SelectContent>
            {priorityOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={locationFilter} onValueChange={setLocationFilter}>
          <SelectTrigger className="w-full sm:w-40" data-testid="select-task-location-filter">
            <SelectValue placeholder="Filter by location" />
          </SelectTrigger>
          <SelectContent>
            {locationOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {tasks && tasks.length > 0 && (
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <span data-testid="text-task-count">{filteredTasks?.length} tasks</span>
          <span>{filteredTasks?.filter(t => t.status === 'done').length} completed</span>
        </div>
      )}

      {taskHierarchy.length > 0 ? (
        <div className="space-y-3">
          {taskPage.items.map((task) => (
            <TaskHierarchyItem
              key={task.id}
              task={task}
              onToggle={toggleTaskStatus}
              onLogTime={handleLogTime}
              onOpenDetail={handleOpenTaskDetail}
              expandedTasks={expandedTasks}
              toggleExpand={toggleExpand}
            />
          ))}
          <WorkspacePagination {...taskPage} />
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={ClipboardList}
              title="No tasks found"
              description={searchQuery || statusFilter !== "all" || priorityFilter !== "all" || locationFilter !== "all"
                ? "Try adjusting your filters"
                : "Tasks will appear here when you add them to projects"}
            />
          </CardContent>
        </Card>
      )}

      <Dialog open={isTimeLogDialogOpen} onOpenChange={setIsTimeLogDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Time for Task</DialogTitle>
            <DialogDescription className="sr-only">Log time spent on this task</DialogDescription>
          </DialogHeader>
          {selectedTaskForTimeLog && (
            <div className="mb-4 p-3 bg-muted rounded-lg">
              <p className="font-medium text-sm">{selectedTaskForTimeLog.title}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Project P-{selectedTaskForTimeLog.projectId} · {(selectedTaskForTimeLog as TaskWithProject).project?.name || (selectedTaskForTimeLog as TaskWithProject).project?.address}
              </p>
            </div>
          )}
          <Form {...timeLogForm}>
            <form onSubmit={timeLogForm.handleSubmit(data => { if (!schedule.blocked) onSubmitTimeEntry(data); })} className="space-y-4">
              <FormField
                control={timeLogForm.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} data-testid="input-time-entry-date" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={timeLogForm.control}
                  name="startTime"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Start Time (optional)</FormLabel>
                      <FormControl>
                        <Input type="time" {...field} data-testid="input-time-entry-start" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={timeLogForm.control}
                  name="endTime"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>End Time (optional)</FormLabel>
                      <FormControl>
                        <Input type="time" {...field} data-testid="input-time-entry-end" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={timeLogForm.control}
                name="totalMinutes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Duration (minutes)</FormLabel>
                    <FormControl>
                      <Input 
                        type="number" 
                        placeholder="e.g., 60 for 1 hour" 
                        {...field} 
                        data-testid="input-time-entry-duration" 
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={timeLogForm.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes (optional)</FormLabel>
                    <FormControl>
                      <Input 
                        placeholder="What did you work on?" 
                        {...field} 
                        data-testid="input-time-entry-notes" 
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={timeLogForm.control}
                name="isBillable"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        data-testid="checkbox-time-entry-billable"
                      />
                    </FormControl>
                    <FormLabel className="!mt-0">Billable</FormLabel>
                  </FormItem>
                )}
              />
              {schedule.notice}
              <Button 
                type="submit" 
                className="w-full" 
                disabled={schedule.blocked || createTimeEntryMutation.isPending}
                data-testid="button-submit-time-entry"
              >
                {createTimeEntryMutation.isPending ? "Logging..." : "Log Time"}
              </Button>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <TaskDetailDialog
        task={selectedTask}
        isOpen={isTaskDetailOpen}
        onClose={() => setIsTaskDetailOpen(false)}
        onPrevious={handlePreviousTask}
        onNext={handleNextTask}
        hasPrevious={selectedTaskIndex > 0}
        hasNext={selectedTaskIndex < flatTaskList.length - 1}
        currentIndex={selectedTaskIndex}
        totalCount={flatTaskList.length}
        onToggle={toggleTaskStatus}
      />
    </div>
  );
}
