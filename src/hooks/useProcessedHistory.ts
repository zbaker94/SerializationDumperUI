import { useState, useEffect, useRef, useCallback } from "react";
import { readTextFile, writeTextFile, exists } from "@tauri-apps/plugin-fs";
import { BaseDirectory } from "@tauri-apps/plugin-fs";
import type { HistoryEntry } from "../lib/types";

const HISTORY_FILE = "history.json";
const MAX_HISTORY = 50;
const BASE = { baseDir: BaseDirectory.AppData };

async function readHistory(): Promise<HistoryEntry[]> {
  try {
    if (!(await exists(HISTORY_FILE, BASE))) return [];
    const text = await readTextFile(HISTORY_FILE, BASE);
    return JSON.parse(text) as HistoryEntry[];
  } catch {
    return [];
  }
}

/** Fire-and-forget — the Promise outlives any component unmount. */
function persistHistory(entries: HistoryEntry[]): void {
  writeTextFile(HISTORY_FILE, JSON.stringify(entries), BASE).catch(() => {});
}

export function useProcessedHistory() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  // Ref keeps a synchronous view of current history so callbacks can compute
  // the next state and persist it eagerly, before React processes the update.
  const historyRef = useRef<HistoryEntry[]>([]);

  useEffect(() => {
    readHistory().then((entries) => {
      historyRef.current = entries;
      setHistory(entries);
    });
  }, []);

  const addEntry = useCallback((entry: HistoryEntry) => {
    const next = [entry, ...historyRef.current].slice(0, MAX_HISTORY);
    historyRef.current = next;
    persistHistory(next);   // synchronous call — fires the write before navigate
    setHistory(next);
  }, []);

  const removeEntry = useCallback((id: string) => {
    const next = historyRef.current.filter((e) => e.id !== id);
    historyRef.current = next;
    persistHistory(next);
    setHistory(next);
  }, []);

  const clearHistory = useCallback(() => {
    historyRef.current = [];
    persistHistory([]);
    setHistory([]);
  }, []);

  return { history, addEntry, removeEntry, clearHistory };
}
