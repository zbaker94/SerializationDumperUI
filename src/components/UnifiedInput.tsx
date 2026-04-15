import { useState, useRef } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Upload,
  File,
  X,
  CheckCircle,
  AlertCircle,
  Loader,
} from "lucide-react";
import { detectTextInput } from "@/lib/detector";

export type UnifiedInputValue =
  | { kind: "file"; path: string }
  | { kind: "text"; hex: string }
  | { kind: "empty" };

interface UnifiedInputProps {
  onChange: (value: UnifiedInputValue) => void;
}

export function UnifiedInput({ onChange }: UnifiedInputProps) {
  const [filePath, setFilePath] = useState<string | null>(null);
  const [textValue, setTextValue] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const detection = textValue ? detectTextInput(textValue) : null;

  function setFile(path: string) {
    setFilePath(path);
    setTextValue("");
    onChange({ kind: "file", path });
  }

  function clearFile() {
    setFilePath(null);
    onChange(
      detection?.ready
        ? { kind: "text", hex: detection.value }
        : { kind: "empty" }
    );
  }

  function handleTextChange(raw: string) {
    setTextValue(raw);
    setFilePath(null);
    if (!raw.trim()) {
      onChange({ kind: "empty" });
      return;
    }
    const result = detectTextInput(raw);
    if (result.ready) {
      onChange({ kind: "text", hex: result.value });
    } else {
      onChange({ kind: "empty" });
    }
  }

  async function handleBrowse() {
    const selected = await open({
      multiple: false,
      filters: [{ name: "All Files", extensions: ["*"] }],
    });
    if (selected && typeof selected === "string") {
      setFile(selected);
    }
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      const path = (file as File & { path?: string }).path;
      if (path) setFile(path);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* File drop zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 transition-colors ${
          isDragging
            ? "border-primary bg-primary/5"
            : "border-muted-foreground/25 hover:border-muted-foreground/40"
        }`}
      >
        {filePath ? (
          <div className="flex w-full items-center gap-3">
            <File className="h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {filePath.split(/[\\/]/).pop()}
              </p>
              <p className="truncate text-xs text-muted-foreground">{filePath}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0"
              onClick={clearFile}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center">
            <Upload className="h-7 w-7 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">
                Drop a file here
              </p>
              <p className="text-xs text-muted-foreground">
                Raw binary (.ser, .bin) or hex-encoded (.hex, .txt) — format auto-detected
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={handleBrowse}>
              Browse files
            </Button>
          </div>
        )}
      </div>

      {/* Divider */}
      <div className="flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-xs text-muted-foreground">or paste hex below</span>
        <Separator className="flex-1" />
      </div>

      {/* Text paste area */}
      <div className="flex flex-col gap-2">
        <textarea
          ref={textareaRef}
          disabled={!!filePath}
          className={`min-h-[110px] w-full rounded-md border bg-background px-3 py-2 font-mono text-sm outline-none transition-colors focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
            detection && !detection.ready && detection.detected
              ? "border-destructive focus:ring-destructive"
              : "border-input"
          }`}
          placeholder={
            filePath
              ? "Clear the file above to type here"
              : "aced0005...  or  \\xac\\xed\\x00\\x05..."
          }
          value={textValue}
          onChange={(e) => handleTextChange(e.target.value)}
          spellCheck={false}
        />

        {/* Validation feedback */}
        {detection && detection.detected && (
          <div
            className={`flex items-start gap-1.5 text-xs ${
              detection.ready ? "text-emerald-700" : "text-destructive"
            }`}
          >
            {detection.ready ? (
              <>
                <CheckCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Valid Java serialized data · {detection.byteCount} bytes · will be passed to SerializationDumper
                </span>
              </>
            ) : (
              <>
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{detection.error}</span>
              </>
            )}
          </div>
        )}

        {filePath && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader className="h-3 w-3" />
            <span>
              File format will be auto-detected when processing
            </span>
          </div>
        )}
      </div>

      {/* Detected type hint for file */}
      {filePath && (
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className="gap-1">
            <CheckCircle className="h-3 w-3 text-emerald-600" />
            Auto-detect: raw binary or hex file
          </Badge>
        </div>
      )}
    </div>
  );
}
