import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { StreamSection } from "@/components/StreamSection";
import { parseOutput } from "@/lib/parser";
import { ArrowLeft, Copy, Check } from "lucide-react";
import { useState } from "react";
import type { HistoryEntry } from "@/lib/types";

interface ViewerLocationState {
  rawOutput: string;
  entry?: HistoryEntry;
}

export default function ViewerPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as ViewerLocationState | null;
  const [copied, setCopied] = useState(false);

  const rawOutput = state?.rawOutput ?? "";
  const entry = state?.entry;

  const parsed = useMemo(() => parseOutput(rawOutput), [rawOutput]);

  async function handleCopy() {
    await navigator.clipboard.writeText(rawOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!rawOutput) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">No data to display.</p>
        <Button onClick={() => navigate("/")}>Go back</Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top bar */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-6 py-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/")}
          >
            <ArrowLeft className="mr-1 h-4 w-4" />
            Back
          </Button>
          <Separator orientation="vertical" className="h-5" />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono">
              magic: {parsed.magic} &nbsp; version: {parsed.version}
            </span>
            <Badge variant="outline" className="text-xs">
              {parsed.sections.length} object
              {parsed.sections.length !== 1 ? "s" : ""}
            </Badge>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {entry && (
            <Badge variant="secondary" className="text-xs">
              {entry.detectedType}
            </Badge>
          )}
          <Button variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="mr-1 h-3.5 w-3.5 text-green-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="mr-1 h-3.5 w-3.5" />
                Copy raw
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Content */}
      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-6xl px-6 py-6">
          {entry && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium">{entry.inputLabel}</span>
              <span>·</span>
              <span>
                {new Date(entry.timestamp).toLocaleString()}
              </span>
            </div>
          )}

          {parsed.sections.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <Skeleton className="h-24 w-full max-w-md" />
              <p className="text-sm text-muted-foreground">
                No parseable objects found in the output.
              </p>
              <details className="w-full max-w-2xl text-left">
                <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                  Show raw output
                </summary>
                <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-4 font-mono text-xs">
                  {rawOutput}
                </pre>
              </details>
            </div>
          ) : (
            <div className="flex flex-col gap-8">
              {parsed.sections.map((section, i) => (
                <StreamSection key={section.id} section={section} index={i} />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
