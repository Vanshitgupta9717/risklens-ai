"use client";
import { useRef, useState } from "react";
import {
  BookOpen,
  FileText,
  LoaderCircle,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/lib/utils";
import { Button } from "./ui/button";
import { EmptyState, Modal } from "./ui/workspace-ui";
import type { Policy } from "@/types";
export function PolicyLibrary({
  policies,
  onChange,
  initialQuery = "",
  documentId = "",
}: {
  policies: Policy[];
  onChange: () => void;
  initialQuery?: string;
  documentId?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialQuery),
    [status, setStatus] = useState(""),
    [category, setCategory] = useState("");
  const [busy, setBusy] = useState<string | null>(null),
    [message, setMessage] = useState<{ text: string; error: boolean } | null>(
      null,
    );
  const [preview, setPreview] = useState(documentId),
    [deleting, setDeleting] = useState<Policy | null>(null),
    [uploadOpen, setUploadOpen] = useState(false),
    [file, setFile] = useState<File | null>(null),
    [uploadCategory, setUploadCategory] = useState("Uploaded fictional policy");
  const [uploadError, setUploadError] = useState("");
  async function upload() {
    if (!file) return;
    setBusy("upload");
    setUploadError("");
    const form = new FormData();
    form.append("file", file);
    form.append("category", uploadCategory);
    try {
      const result = await api<Policy>("/policies/upload", {
        method: "POST",
        body: form,
      });
      setMessage({
        text:
          result.indexing_status === "Indexed"
            ? `Indexed ${result.name}: ${result.chunk_count} chunks ready for retrieval.`
            : `Saved ${result.name}. Indexing failed; check configuration and retry.`,
        error: result.indexing_status !== "Indexed",
      });
      onChange();
      setUploadOpen(false);
      setFile(null);
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  function choose(file?: File) {
    setUploadError("");
    setFile(null);
    if (!file) return;
    if (!/\.(pdf|txt|md)$/i.test(file.name)) {
      setUploadError("Choose a PDF, TXT or Markdown file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Files must be 5 MiB or smaller.");
      return;
    }
    setFile(file);
  }
  async function index(policy: Policy) {
    setBusy(policy.document_id);
    setMessage(null);
    try {
      const result = await api<Policy>(
        `/policies/${policy.document_id}/index`,
        { method: "POST" },
      );
      setMessage({
        text:
          result.indexing_status === "Indexed"
            ? `Indexed ${result.chunk_count} chunks for ${policy.name}.`
            : result.indexing_error ||
              "Indexing failed. Check provider configuration.",
        error: result.indexing_status !== "Indexed",
      });
      onChange();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(deleting.document_id);
    setMessage(null);
    try {
      await api<void>(`/policies/${deleting.document_id}`, {
        method: "DELETE",
      });
      setMessage({
        text: `${deleting.name} removed from the policy library and future retrieval.`,
        error: false,
      });
      setDeleting(null);
      onChange();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
      setDeleting(null);
    } finally {
      setBusy(null);
    }
  }
  const filtered = policies.filter(
    (p) =>
      (!status || p.indexing_status === status) &&
      (!category || p.category === category) &&
      `${p.name} ${p.category} ${p.content}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const selected = policies.find((p) => p.document_id === preview);
  return (
    <>
      <div className="review-summary">
        <div>
          <strong>{policies.length}</strong>
          <span>Policy documents</span>
        </div>
        <div>
          <strong>
            {policies.filter((p) => p.indexing_status === "Indexed").length}
          </strong>
          <span>Indexed documents</span>
        </div>
        <div>
          <strong>{policies.reduce((n, p) => n + p.chunk_count, 0)}</strong>
          <span>Indexed chunks</span>
        </div>
      </div>
      <div className="policy-toolbar">
        <label className="table-search">
          <Search size={18} />
          <input
            aria-label="Search policies"
            placeholder="Search names, categories and content…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter policy category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {Array.from(new Set(policies.map((p) => p.category))).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter indexing status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {Array.from(new Set(policies.map((p) => p.indexing_status))).map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </select>
        <Button
          onClick={() => {
            setUploadError("");
            setFile(null);
            setUploadOpen(true);
          }}
          disabled={!!busy}
        >
          <Upload size={16} />
          Upload policy
        </Button>
      </div>
      <div className="notice">
        <BookOpen size={18} />
        <span>
          PDF, TXT or Markdown · 5 MiB maximum. Use fictional policies. Scanned
          PDFs need OCR before upload.
        </span>
      </div>
      {message && (
        <p
          className={`notice ${message.error ? "error-notice" : "success-notice"}`}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
      <div className="policy-grid">
        {filtered.map((policy) => (
          <article className="panel policy-card" key={policy.document_id}>
            <div className="split">
              <span className="document-icon">
                <FileText size={25} />
              </span>
              <span
                className={`badge ${policy.indexing_status === "Indexed" ? "severity-none" : policy.indexing_status === "Failed" ? "severity-critical" : "severity-medium"}`}
              >
                {policy.indexing_status}
              </span>
            </div>
            <h2>{policy.name}</h2>
            <p>{policy.category}</p>
            <dl className="policy-meta">
              <div>
                <dt>Uploaded</dt>
                <dd>
                  {new Date(policy.uploaded_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </dd>
              </div>
              <div>
                <dt>File size</dt>
                <dd>{(policy.size_bytes / 1024).toFixed(1)} KB</dd>
              </div>
              <div>
                <dt>Indexed chunks</dt>
                <dd>{policy.chunk_count}</dd>
              </div>
            </dl>
            {policy.indexing_error && (
              <p className="error">{policy.indexing_error}</p>
            )}
            <div className="heading-actions policy-actions">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPreview(policy.document_id)}
              >
                <BookOpen size={15} />
                Read policy
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => index(policy)}
                disabled={!!busy}
              >
                {busy === policy.document_id ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <RefreshCw size={15} />
                )}
                Reindex
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setDeleting(policy)}
                disabled={!!busy}
                aria-label={`Delete ${policy.name}`}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          </article>
        ))}
      </div>
      {!filtered.length && (
        <EmptyState
          title={
            policies.length
              ? "No policies match your search"
              : "Build your policy library"
          }
          action={
            policies.length ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setCategory("");
                  setStatus("");
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Button onClick={() => setUploadOpen(true)}>
                Upload a policy
              </Button>
            )
          }
        >
          Indexed policy documents provide the evidence for assistant responses.
        </EmptyState>
      )}
      <Modal
        open={!!preview}
        onOpenChange={(v) => {
          if (!v) setPreview("");
        }}
        title={selected?.name || "Policy unavailable"}
        description={`${selected?.category || ""} · ${selected?.indexing_status || ""}`}
        className="policy-preview-modal"
      >
        {selected ? <pre className="policy-document">{selected.content}</pre> : <p className="notice" role="alert">This policy is no longer in the library. Close this dialog to browse the available documents.</p>}
      </Modal>
      <Modal
        open={uploadOpen}
        onOpenChange={(v) => {
          if (!busy) setUploadOpen(v);
        }}
        title="Add a policy document"
        description="The document will be validated, split into chunks and indexed with your configured embedding provider."
      >
        <form
          className="policy-upload-form"
          onSubmit={(e) => {
            e.preventDefault();
            upload();
          }}
        >
          <label>
            Category
            <input
              value={uploadCategory}
              required
              maxLength={100}
              onChange={(e) => setUploadCategory(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="upload-dropzone"
            disabled={!!busy}
            onClick={() => input.current?.click()}
          >
            <Upload size={30} />
            <strong>{file?.name || "Choose a policy file"}</strong>
            <span>PDF, UTF-8 TXT or Markdown · up to 5 MiB</span>
          </button>
          <input
            hidden
            ref={input}
            type="file"
            accept=".pdf,.txt,.md"
            onChange={(e) => {
              choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {uploadError && (
            <p role="alert" className="error">
              {uploadError}
            </p>
          )}
          <div className="modal-actions">
            <Button
              type="button"
              variant="outline"
              disabled={!!busy}
              onClick={() => setUploadOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={!file || !!busy}>
              {busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Upload size={16} />
              )}{" "}
              {busy ? "Indexing…" : "Upload & index"}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={!!deleting}
        onOpenChange={(v) => {
          if (!v && !busy) setDeleting(null);
        }}
        title="Delete policy?"
        description={`${deleting?.name || "This policy"} and its indexed chunks will be removed from future retrieval. This cannot be undone.`}
      >
        <div className="modal-actions">
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() => setDeleting(null)}
          >
            Keep policy
          </Button>
          <Button className="button-danger" disabled={!!busy} onClick={remove}>
            {busy ? "Deleting…" : "Delete policy"}
          </Button>
        </div>
      </Modal>
    </>
  );
}
