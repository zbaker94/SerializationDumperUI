import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Loader2, AlertCircle, Binary } from "lucide-react";
import { UnifiedInput, type UnifiedInputValue } from "@/components/UnifiedInput";
import { ProcessedFilesList } from "@/components/ProcessedFilesList";
import { useProcessFile } from "@/hooks/useProcessFile";
import { useProcessedHistory } from "@/hooks/useProcessedHistory";

export default function HomePage() {
  const navigate = useNavigate();
  const [inputValue, setInputValue] = useState<UnifiedInputValue>({
    kind: "empty",
  });
  const { process, isLoading, error } = useProcessFile();
  const { history, addEntry, removeEntry, clearHistory } =
    useProcessedHistory();

  const isJavaError = error?.includes("Java is not installed");
  const canSubmit = !isLoading && inputValue.kind !== "empty";

  async function handleProcess() {
    if (!canSubmit) return;

    const request =
      inputValue.kind === "file"
        ? { file_path: inputValue.path }
        : { text_hex: inputValue.hex };

    const result = await process(request);

    if (result?.success) {
      const label =
        inputValue.kind === "file"
          ? inputValue.path.split(/[\\/]/).pop() ?? inputValue.path
          : inputValue.hex.slice(0, 24) +
            (inputValue.hex.length > 24 ? "…" : "");

      const entry = {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        detectedType: result.detected_type ?? "Unknown",
        inputLabel: label,
        outputFilePath: result.output_file_path,
        rawOutput: result.raw_output,
      };

      addEntry(entry);

      navigate("/viewer", {
        state: { rawOutput: result.raw_output, entry },
      });
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-start gap-6 p-6">
      <div className="flex w-full max-w-2xl flex-col gap-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Binary className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">SerializationDumper</h1>
            <p className="text-sm text-muted-foreground">
              Inspect Java serialized data — upload a file or paste hex below
            </p>
          </div>
        </div>

        {/* Input card */}
        <Card>
          <CardHeader>
            <CardTitle>Input</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <UnifiedInput onChange={setInputValue} />

            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>
                  {isJavaError ? "Java Not Found" : "Processing Failed"}
                </AlertTitle>
                <AlertDescription className="flex flex-col gap-1">
                  <span>{error}</span>
                  {isJavaError && (
                    <span className="text-xs">
                      Download Java from{" "}
                      <span className="font-mono">adoptium.net</span> and ensure
                      it is in your system PATH, then restart this application.
                    </span>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <Button
              onClick={handleProcess}
              disabled={!canSubmit}
              className="w-full"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processing…
                </>
              ) : (
                "Process"
              )}
            </Button>
          </CardContent>
        </Card>

        {/* History */}
        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <Separator className="mb-4" />
            <ProcessedFilesList
              history={history}
              onRemove={removeEntry}
              onClear={clearHistory}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
