"use client";
import { useEffect, useState } from "react";
import { api } from "./utils";

// Associate results with their request so old records never masquerade as a new search.
export function useApi<T>(path: string | null, revision = 0, delay = 0, retainData = false) {
  const [attempt, setAttempt] = useState(0);
  // Reopening a closed dialog is a new request, even when its URL is unchanged.
  const [request, setRequest] = useState({ path, sequence: 0 });
  if (request.path !== path) {
    setRequest({ path, sequence: request.sequence + 1 });
  }
  const key = JSON.stringify([path, revision, attempt, request.sequence]);
  const [result, setResult] = useState<{
    key: string;
    path: string;
    data?: T;
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<T>(path, { signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key, path, data });
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) {
            setResult((previous) => ({
              key, path, error: error.message,
              data: retainData && previous?.path === path ? previous.data : undefined,
            }));
          }
        });
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, key, delay, retainData]);
  const current = result?.key === key ? result : null;
  return {
    data: current?.data ?? (retainData && result?.path === path ? result.data : undefined),
    error: current?.error || "",
    loading: path !== null && !current,
    retry: () => setAttempt((value) => value + 1),
  };
}
