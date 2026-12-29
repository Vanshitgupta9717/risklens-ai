"use client";
import { useState, type ComponentProps } from "react";
import { ArrowDownToLine, LoaderCircle } from "lucide-react";
import { apiResponse } from "@/lib/utils";
import { Button } from "./ui/button";

export function DownloadButton({ path, filename, children, ...props }: {
  path: string;
  filename: string;
} & Omit<ComponentProps<typeof Button>, "onClick" | "asChild">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  async function download() {
    if (busy) return;
    setBusy(true);
    setError("");
    setDone(false);
    try {
      const response = await apiResponse(path);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="download-control">
      <Button {...props} onClick={download} disabled={busy || props.disabled} aria-busy={busy}>
        {busy ? <LoaderCircle size={16} className="spin" /> : <ArrowDownToLine size={16} />}
        {busy ? "Preparing download…" : children}
      </Button>
      {error && <p className="error" role="alert">{error} Select the download button to retry.</p>}
      {done && <span className="sr-only" role="status">Download ready: {filename}</span>}
    </div>
  );
}
