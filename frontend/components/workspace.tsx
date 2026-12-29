"use client";
import { AccountMenu } from "./account-menu";
import { Brand } from "@/components/brand";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  ChevronRight,
  FileBarChart2,
  LayoutDashboard,
  Layers,
  ListChecks,
  LoaderCircle,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  ShieldCheck,
  ShieldHalf,
  Sparkles,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { api } from "@/lib/utils";
import { Button } from "./ui/button";
const AIAssistant = dynamic(() => import("./ai-assistant").then((module) => module.AIAssistant));
const PolicyLibrary = dynamic(() => import("./policy-library").then((module) => module.PolicyLibrary));
import { TransactionDrawer, FindingDrawer } from "./transaction-drawer";
const Dashboard = dynamic(() => import("./dashboard").then((module) => module.Dashboard));
const TransactionReview = dynamic(() => import("./transaction-review").then((module) => module.TransactionReview));
const RiskRegister = dynamic(() => import("./risk-register").then((module) => module.RiskRegister));
const InternalControls = dynamic(() => import("./internal-controls").then((module) => module.InternalControls));
const WorkspaceTools = dynamic(() => import("./workspace-tools").then((module) => module.WorkspaceTools));
import { ImportDialog } from "./import-dialog";
import { GlobalSearch } from "./global-search";
import type {
  Charts,
  Control,
  ControlResult,
  Finding,
  Policy,
  Summary,
  WorkspaceData,
} from "@/types";

const navigation = [
  { id: "overview", title: "Overview", icon: LayoutDashboard },
  { id: "transactions", title: "Transaction Review", icon: Layers },
  { id: "risks", title: "Risk Register", icon: ShieldHalf },
  { id: "controls", title: "Internal Controls", icon: ListChecks },
  { id: "policies", title: "Policy Library", icon: BookOpen },
  { id: "assistant", title: "AI Risk Assistant", icon: Sparkles },
  { id: "reports", title: "Reports", icon: FileBarChart2 },
  { id: "settings", title: "Settings", icon: Settings2 },
];
const headings: Record<string, [string, string]> = {
  overview: [
    "Risk Overview",
    "Monitor operational risks, control exceptions and compliance insights across your organization.",
  ],
  transactions: [
    "Transaction Review",
    "Follow the evidence. Review transactions, control tests and potential exceptions.",
  ],
  risks: [
    "Risk Register",
    "A clear view of observed exceptions, with human judgment at every step.",
  ],
  controls: [
    "Internal Controls",
    "Understand the controls behind your review. Effectiveness reflects this dataset only.",
  ],
  policies: [
    "Policy Library",
    "The documents behind your decisions. Search, read and manage your policy evidence.",
  ],
  assistant: [
    "Your Intelligent Risk Partner",
    "Ask about transactions, internal controls, compliance requirements and organizational policies.",
  ],
  reports: [
    "Review Reports",
    "Export observed findings and transaction data for your assessment.",
  ],
  settings: [
    "Workspace Settings",
    "Configure your review thresholds and manage the synthetic demo workspace.",
  ],
};
async function allFindings(signal: AbortSignal): Promise<Finding[]> {
  const items: Finding[] = [];
  let total = 1;
  while (items.length < total) {
    const batch = await api<{ items: Finding[]; total: number }>(
      `/risks?limit=1000&offset=${items.length}`,
      { signal },
    );
    total = batch.total;
    items.push(...batch.items);
    if (!batch.items.length) break;
  }
  return items;
}
export function Workspace({ section, name }: { section: string; name: string }) {
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const params = useSearchParams(),
    reduceMotion = useReducedMotion();
  const [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [dark, setDark] = useState(false),
    [searchOpen, setSearchOpen] = useState(false);
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState<{ text: string; error: boolean } | null>(
      null,
    );
  const [data, setData] = useState<WorkspaceData | null>(null);
  const loadKey = String(revision);
  const [loadState, setLoadState] = useState({ key: "", error: "" });
  const refreshing = loadState.key !== loadKey;
  const error = refreshing ? "" : loadState.error;
  const [selected, setSelected] = useState<string | null>(null),
    [findingId, setFindingId] = useState<string | null>(null),
    [importOpen, setImportOpen] = useState(false),
    [importKey, setImportKey] = useState(0);
  const reload = useCallback(() => setRevision((r) => r + 1), []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setDark(localStorage.getItem("risklens-theme") === "dark");
      setCollapsed(localStorage.getItem("risklens-sidebar") === "collapsed");
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([
      api<Summary>("/dashboard/summary", options),
      api<Charts>("/dashboard/charts", options),
      allFindings(controller.signal),
      api<Control[]>("/controls", options),
      api<ControlResult[]>("/controls/results", options),
      api<Policy[]>("/policies", options),
    ])
      .then(([summary, charts, findings, controls, results, policies]) => {
        if (controller.signal.aborted) return;
        setData({ summary, charts, findings, controls, results, policies });
        setLoadState({ key: loadKey, error: "" });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadState({ key: loadKey, error: e.message });
      });
    return () => controller.abort();
  }, [loadKey]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  function theme() {
    setDark((d) => {
      localStorage.setItem("risklens-theme", d ? "light" : "dark");
      return !d;
    });
  }
  function collapse() {
    setCollapsed((c) => {
      localStorage.setItem("risklens-sidebar", c ? "expanded" : "collapsed");
      return !c;
    });
  }
  async function action(path: string, options?: RequestInit) {
    setBusy(true);
    setMessage(null);
    try {
      await api(path, options || { method: "POST" });
      reload();
      setMessage({
        text:
          path === "/risks/analyze"
            ? "Analysis complete. Refreshing findings and dashboard metrics."
            : "Changes saved. Refreshing workspace data.",
        error: false,
      });
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }
  const onTransaction = (id: string) => {
    setFindingId(null);
    setSelected(id);
  };
  const sidebar = (
    <>
      <Brand />
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Workspace navigation">
        {navigation.map((item) => (
          <Link
            key={item.id}
            href={`/workspace/${item.id}`}
            onClick={() => setMobile(false)}
            className={`nav-item ${section === item.id ? "active" : ""}`}
            title={item.title}
            aria-label={item.title}
            aria-current={section === item.id ? "page" : undefined}
          >
            <item.icon size={19} />
            <span>{item.title}</span>
          </Link>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="oversight">
          <ShieldCheck size={21} />
          <strong>Built for human judgment</strong>
          <p>Evidence informs. You decide.</p>
        </div>
        <div className="workspace-label">
          <span className="workspace-symbol">D</span>
          <div>
            Private Workspace<small>Your data · Isolated review</small>
          </div>
        </div>
        <div className="system">
          <span className={`status-dot ${data && !error ? "online" : ""}`} />
          <span>
            {error
              ? "Connection unavailable"
              : data
                ? "Backend connected"
                : "Connecting…"}
          </span>
          <small>Local</small>
        </div>
        <button
          className="sidebar-collapse"
          onClick={collapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} />
          ) : (
            <PanelLeftClose size={18} />
          )}
          <span>Collapse sidebar</span>
        </button>
      </div>
    </>
  );
  return (
    <div
      id="workspace-root"
      className={`app-shell ${dark ? "dark" : ""} ${collapsed ? "is-collapsed" : ""}`}
    >
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar desktop-sidebar">{sidebar}</aside>
      <Dialog.Root open={mobile} onOpenChange={setMobile}>
        <Dialog.Portal
          container={
            typeof document === "undefined"
              ? undefined
              : document.getElementById("workspace-root")
          }
        >
          <Dialog.Overlay className="dialog-overlay mobile-nav-overlay" />
          <Dialog.Content
            className="sidebar mobile-sidebar"
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              mobileTrigger.current?.focus();
            }}
          >
            <Dialog.Title className="sr-only">
              Workspace navigation
            </Dialog.Title>
            <Dialog.Description className="sr-only">
              Navigate between RiskLens modules.
            </Dialog.Description>
            <Dialog.Close asChild>
              <Button
                className="mobile-nav-close"
                variant="ghost"
                size="icon"
                aria-label="Close navigation"
              >
                <X size={20} />
              </Button>
            </Dialog.Close>
            {sidebar}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="workspace-main">
        <header className="topbar">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <button
              ref={mobileTrigger}
              className="mobile-menu"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
              aria-expanded={mobile}
              aria-haspopup="dialog"
            >
              <Menu size={21} />
            </button>
            <Link href="/workspace/overview">Workspace</Link>
            <ChevronRight size={14} />
            <strong aria-current="page">
              {navigation.find((n) => n.id === section)?.title}
            </strong>
          </nav>
          <div className="topbar-tools">
            <button
              className="search-trigger"
              onClick={() => setSearchOpen(true)}
              aria-label="Search transactions and policies ⌘ K"
              aria-haspopup="dialog"
              aria-expanded={searchOpen}
              aria-keyshortcuts="Control+k Meta+k"
            >
              <Search size={18} />
              <span>Search transactions and policies</span>
              <kbd aria-hidden="true">⌘ K</kbd>
            </button>
            <Button
              variant="ghost"
              size="icon"
              onClick={theme}
              aria-label={
                dark ? "Switch to light theme" : "Switch to dark theme"
              }
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </Button>
            <AccountMenu name={name} />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                INTELLIGENT RISK. INFORMED DECISIONS.
              </div>
              <h1>{headings[section][0]}</h1>
              <p>{headings[section][1]}</p>
            </div>
            {["overview", "transactions"].includes(section) && (
              <div className="heading-actions">
                <Button
                  variant="outline"
                  onClick={() => action("/risks/analyze")}
                  disabled={busy || refreshing || !!error || !data}
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Activity size={16} />
                  )}
                  Run analysis
                </Button>
                <Button
                  onClick={() => {
                    setImportKey((k) => k + 1);
                    setImportOpen(true);
                  }}
                  disabled={busy}
                >
                  <Upload size={16} />
                  Import CSV
                </Button>
              </div>
            )}
          </div>
          {message && (
            <div
              className={`notice split ${message.error ? "error-notice" : "success-notice"}`}
              role={message.error ? "alert" : "status"}
            >
              <span className="preserve-lines">{message.text}</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMessage(null)}
                aria-label="Dismiss message"
              >
                <X size={16} />
              </Button>
            </div>
          )}
          {refreshing && data && <p className="notice" role="status"><LoaderCircle className="spin" size={16} />Refreshing workspace data…</p>}
          {error ? (
            <div className="error-panel" role="alert">
              <AlertTriangle />
              <h2>Unable to refresh workspace</h2>
              <p>{error}</p>
              <Button onClick={reload}>Try again</Button>
            </div>
          ) : null}
          {!data ? (!error && (
            <div
              aria-label="Loading workspace"
              role="status"
              className="loading-grid"
            >
              <p>The workspace is connecting. A cold start may take a moment. <Link href="/demo">Explore the synthetic demo</Link> while you wait.</p>
              {Array.from({ length: 6 }, (_, i) => (
                <div className="skeleton" key={i} />
              ))}
            </div>
          )) : (
            <motion.div
              key={section}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
            >
              {section === "overview" && (
                <Dashboard data={data} onFinding={setFindingId} />
              )}
              {section === "transactions" && (
                <TransactionReview
                  key={params.get("q") || "transactions"}
                  charts={data.charts}
                  revision={revision}
                  initialQuery={params.get("q") || ""}
                  onSelect={onTransaction}
                />
              )}
              {section === "risks" && (
                <RiskRegister
                  key={params.toString()}
                  findings={data.findings}
                  controls={data.controls}
                  initial={Object.fromEntries(params.entries())}
                  onSelect={setFindingId}
                />
              )}
              {section === "controls" && (
                <InternalControls
                  controls={data.controls}
                  results={data.results}
                  notEvaluated={data.summary.not_evaluated}
                />
              )}
              {section === "policies" && (
                <PolicyLibrary
                  key={`${params.get("q") || ""}-${params.get("document") || ""}`}
                  policies={data.policies}
                  onChange={reload}
                  initialQuery={params.get("q") || ""}
                  documentId={params.get("document") || ""}
                />
              )}
              {section === "assistant" && (
                <AIAssistant
                  key={params.get("q") || "assistant"}
                  initialQuestion={params.get("q") || ""}
                />
              )}
              {["reports", "settings"].includes(section) && (
                <WorkspaceTools
                  section={section}
                  data={data}
                  action={action}
                  busy={busy || refreshing}
                />
              )}
            </motion.div>
          )}
          <footer className="workspace-footer">
            <span>
              <ShieldCheck size={15} />
              Human oversight by design
            </span>
            <span>
              Independent educational project. Not affiliated with PwC or Apple.
            </span>
          </footer>
        </main>
      </div>
      <TransactionDrawer
        id={selected}
        workspaceRevision={revision}
        controls={data?.controls || []}
        onClose={() => setSelected(null)}
        onChange={reload}
      />
      <FindingDrawer
        finding={data?.findings.find((f) => f.finding_id === findingId) || null}
        controls={data?.controls || []}
        onClose={() => setFindingId(null)}
        onChange={reload}
        onTransaction={onTransaction}
      />
      <ImportDialog
        key={importKey}
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={reload}
      />
      <GlobalSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        onTransaction={onTransaction}
      />
    </div>
  );
}
