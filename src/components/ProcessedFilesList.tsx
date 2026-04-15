import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Trash2, FileText, Clock } from "lucide-react";
import type { HistoryEntry } from "@/lib/types";

interface ProcessedFilesListProps {
  history: HistoryEntry[];
  onRemove: (id: string) => void;
  onClear: () => void;
}

export function ProcessedFilesList({
  history,
  onRemove,
  onClear,
}: ProcessedFilesListProps) {
  const navigate = useNavigate();

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center text-muted-foreground">
        <FileText className="h-8 w-8 opacity-40" />
        <p className="text-sm">No processed files yet</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-muted-foreground">
          Recent ({history.length})
        </h3>
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear all
        </Button>
      </div>
      <ScrollArea className="h-64">
        <div className="flex flex-col gap-1 pr-2">
          {history.map((entry, i) => (
            <div key={entry.id}>
              {i > 0 && <Separator className="my-1" />}
              <div
                className="flex cursor-pointer items-start justify-between gap-2 rounded-md p-2 transition-colors hover:bg-muted"
                onClick={() =>
                  navigate("/viewer", {
                    state: { rawOutput: entry.rawOutput, entry },
                  })
                }
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="truncate text-sm font-medium">
                    {entry.inputLabel}
                  </p>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-xs">
                      {entry.detectedType}
                    </Badge>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(entry.id);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
