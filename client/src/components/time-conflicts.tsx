import { useQuery } from "@tanstack/react-query";
import { apiRequest, apiErrorMessage } from "@/lib/queryClient";

export function useTimeConflicts(open: boolean, date: string, startTime?: string, endTime?: string,
  edit?: { source: "log" | "entry"; id: number }) {
  const valid = !!(open && date && startTime && endTime && startTime !== endTime);
  const input = { date, startTime, endTime, edit };
  const query = useQuery<{ conflicts: string[] }>({
    queryKey: ["/api/time-conflicts", input],
    enabled: valid,
    queryFn: async () => (await apiRequest("POST", "/api/time-conflicts", input)).json(),
    staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: "always", refetchInterval: 15000,
  });
  const conflicts = query.data?.conflicts ?? [];
  const blocked = !valid || !query.data || query.isError || conflicts.length > 0;
  const notice = !valid ? <p className="text-sm text-muted-foreground">Enter a date and different start and end times to check your schedule.</p>
    : query.isError ? <div role="alert" className="text-sm text-destructive">Schedule check failed. <button type="button" className="underline" onClick={() => query.refetch()}>Retry</button></div>
    : !query.data ? <p role="status" className="text-sm">Checking all projects…</p>
    : conflicts.length ? (
      <div role="alert" data-testid="time-conflicts" className="rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm break-words">
        <strong>Time already logged. Choose a different time.</strong>
        <ul className="mt-1 max-h-36 overflow-y-auto space-y-2">{conflicts.map(item => <li key={item}>{item}</li>)}</ul>
      </div>
    ) : <p role="status" className="text-sm text-muted-foreground">No conflicts across projects.{endTime! < startTime! ? " Ends the next day." : ""}</p>;
  return { blocked, notice };
}

export function timeSaveError(error: Error) {
  return error.message.startsWith("409:") ? apiErrorMessage(error) : "Unable to save time. Check the date and times and try again.";
}
