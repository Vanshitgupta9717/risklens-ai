"use client";
import { useRef, useState } from "react";
import {
  CheckCircle2,
  FileSpreadsheet,
  LoaderCircle,
  Upload,
} from "lucide-react";
import { DownloadButton } from "./download-button";
import { api } from "@/lib/utils";
import { Modal } from "./ui/workspace-ui";
import { Button } from "./ui/button";
export function ImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [dragging, setDragging] = useState(false),
    [imported, setImported] = useState<number | null>(null);
  function choose(next?: File) {
    setError("");
    setImported(null);
    setFile(null);
    if (!next) return;
    if (!next.name.toLowerCase().endsWith(".csv")) {
      setError("Choose a .csv file.");
      return;
    }
    if (next.size > 5 * 1024 * 1024) {
      setError("This file exceeds the 5 MiB upload limit.");
      return;
    }
    setFile(next);
  }
  async function upload() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await api<{ imported: number }>("/transactions/upload", {
        method: "POST",
        body,
      });
      setImported(result.imported);
      setFile(null);
      onImported();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!busy) {
          onOpenChange(v);
          if (!v) {
            setFile(null);
            setError("");
            setImported(null);
          }
        }
      }}
      title="Import transaction data"
      description="Validate a synthetic CSV and screen its transactions against the configured controls."
    >
      <div className="import-body">
        {imported !== null ? (
          <div className="import-success" role="status">
            <CheckCircle2 size={34} />
            <h3>{imported} transactions imported</h3>
            <p>Your data was saved. Workspace metrics refresh automatically.</p>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </div>
        ) : (
          <>
            <button
              className={`upload-dropzone ${dragging ? "is-dragging" : ""}`}
              disabled={busy}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!busy) choose(e.dataTransfer.files[0]);
              }}
            >
              {file ? <FileSpreadsheet size={32} /> : <Upload size={32} />}
              <strong>
                {file ? file.name : "Choose a CSV or drop it here"}
              </strong>
              <span>
                {file
                  ? `${(file.size / 1024).toFixed(1)} KB · ready to validate`
                  : "UTF-8 · up to 5 MiB · up to 10,000 rows"}
              </span>
            </button>
            <input
              hidden
              type="file"
              ref={input}
              accept=".csv,text/csv"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="import-guidance">
              <h3>Before you import</h3>
              <p>
                Use the sample column names, ISO dates (YYYY-MM-DD) and unique
                transaction IDs. Imports append rows; existing records are not
                overwritten. Validation errors leave the dataset unchanged.
              </p>
              <DownloadButton variant="ghost" size="sm" path="/sample.csv" filename="risklens-sample.csv">Download sample CSV</DownloadButton>
            </div>
            {error && (
              <div role="alert" className="validation-errors">
                <strong>No rows were imported</strong>
                <p className="preserve-lines">{error}</p>
              </div>
            )}
            <div className="modal-actions">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button disabled={!file || busy} onClick={upload}>
                {busy ? (
                  <LoaderCircle size={17} className="spin" />
                ) : (
                  <Upload size={17} />
                )}{" "}
                {busy ? "Validating & importing…" : "Import & analyze"}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
