"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, SearchX, X } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "./button";
import type { Severity } from "@/types";

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <span className={`badge severity-${severity.toLowerCase()}`}>
      {severity === "None" ? "No exception" : severity}
    </span>
  );
}
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <SearchX size={28} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
export function Pagination({
  page,
  total,
  size,
  onPage,
}: {
  page: number;
  total: number;
  size: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="pagination">
      <span role="status">
        {total
          ? `${(page - 1) * size + 1}–${Math.min(page * size, total)} of ${total.toLocaleString()}`
          : "No results"}
      </span>
      <div>
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft size={18} />
        </Button>
        <span>
          Page {page} of {Math.max(1, Math.ceil(total / size))}
        </span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next page"
          disabled={page * size >= total}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight size={18} />
        </Button>
      </div>
    </div>
  );
}
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  className = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal
        container={
          typeof document === "undefined"
            ? undefined
            : document.getElementById("workspace-root")
        }
      >
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className={`modal ${className}`}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement as HTMLElement;
            const initial = (event.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-autofocus]");
            if (initial) {
              event.preventDefault();
              initial.focus({ preventScroll: true });
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
          }}
        >
          <div className="modal-header">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>{description}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close dialog">
                <X size={20} />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
