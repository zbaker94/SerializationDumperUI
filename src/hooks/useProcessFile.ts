import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ProcessRequest, ProcessResult } from "../lib/types";

export function useProcessFile() {
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ProcessResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function process(request: ProcessRequest): Promise<ProcessResult | null> {
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await invoke<ProcessResult>("process_serialization", {
        request,
      });
      if (!res.success) {
        setError(res.error ?? "Unknown error");
      } else {
        setResult(res);
      }
      return res;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      return null;
    } finally {
      setIsLoading(false);
    }
  }

  function reset() {
    setResult(null);
    setError(null);
  }

  return { process, isLoading, result, error, reset };
}
