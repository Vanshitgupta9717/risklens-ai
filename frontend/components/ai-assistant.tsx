"use client";
import Link from "next/link";
import { useApi } from "@/lib/use-api";
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  LoaderCircle,
  Plus,
  Send,
  Sparkles,
} from "lucide-react";
import { api, money } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type Source = {
  source_id: string;
  document_id: string;
  document_name: string;
  chunk_id: string;
  page_number: number | null;
  section: string | null;
  excerpt: string;
  similarity: number;
};
type Claim = {
  section: string;
  text: string;
  source_id: string;
  supporting_quote: string;
};
type Facts = {
  transaction_id?: string;
  vendor_name?: string;
  amount?: string;
  currency?: string;
  risk_score?: number;
  severity?: string;
  findings?: {
    finding_id: string;
    category: string;
    description: string;
    recommended_action: string;
    review_status: string;
    policy_reference: string;
  }[];
  control_tests?: { control_id: string; result: string; reason: string }[];
  dataset_summary?: {
    total_transactions: number;
    flagged_transactions: number;
    active_findings: number;
    high_risk_transactions: number;
  };
  highest_risk_transactions?: {
    transaction_id: string;
    score: number;
    severity: string;
    amount: string;
    currency: string;
  }[];
};
type Answer = {
  conversation_id: string;
  question: string;
  request_type: string;
  mode: "generated" | "evidence" | "insufficient";
  ai_generated: boolean;
  answer: string;
  notice: string | null;
  claims: Claim[];
  sources: Source[];
  facts: Facts;
  workflow_steps: string[];
};
type Status = {
  llm_provider: string;
  llm_model: string | null;
  generation_configured: boolean;
  embedding_provider: string;
  indexed_documents: number;
  indexed_chunks: number;
  stale_chunks: number;
  notice: string;
};
const prompts = [
  "Summarize the highest-risk transactions.",
  "Why was transaction TXN-001 flagged?",
  "What approval is required for purchases above INR 50,000?",
  "What does our procurement policy say about approvals?",
  "Which policy applies to inactive vendors?",
  "Recommend controls to reduce duplicate payment risk.",
];
export function AIAssistant({
  initialQuestion = "",
}: {
  initialQuestion?: string;
}) {
  const responseStart = useRef<HTMLElement>(null),
    sending = useRef(false);
  const [historyLoading, setHistoryLoading] = useState(true),
    [pending, setPending] = useState("");
  const configuration = useApi<Status>("/ai/status");
  const status = configuration.data;
  const [historyError, setHistoryError] = useState("");
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [question, setQuestion] = useState(initialQuestion),
    [conversation, setConversation] = useState<string | null>(null),
    [answers, setAnswers] = useState<Answer[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    const id = localStorage.getItem("risklens-conversation");
    const history = id
      ? api<Answer[]>(`/chat/history?conversation_id=${encodeURIComponent(id)}`)
      : Promise.resolve([]);
    history
      .then((rows) => {
        if (active) {
          setConversation(id);
          setAnswers(rows);
          setHistoryError("");
        }
      })
      .catch((e) => {
        if (active) setHistoryError(e.message);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [historyAttempt]);
  async function ask(text: string) {
    if (
      sending.current ||
      historyLoading || historyError ||
      text.trim().length < 3 ||
      text.length > 2000
    )
      return;
    sending.current = true;
    setBusy(true);
    setError("");
    setPending(text);
    setQuestion(text);
    try {
      const result = await api<Answer>("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, conversation_id: conversation }),
      });
      setConversation(result.conversation_id);
      localStorage.setItem("risklens-conversation", result.conversation_id);
      setAnswers((current) => [...current, result]);
      setQuestion("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
      setPending("");
      requestAnimationFrame(() =>
        responseStart.current?.scrollIntoView({
          block: "start",
          behavior: "instant",
        }),
      );
    }
  }
  async function copy(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
    } catch {
      setError("Copy was unavailable. Select the response text to copy it.");
    }
  }
  function newConversation() {
    localStorage.removeItem("risklens-conversation");
    setConversation(null);
    setAnswers([]);
    setQuestion("");
    setError("");
    setCopied(null);
    setHistoryError("");
  }
  return (
    <section className="ai-workspace">
      <div className="notice split">
        <span>
          <Sparkles size={16} />{" "}
          {status
            ? `${status.indexed_documents} indexed policies · ${status.embedding_provider === "local_hash" ? "Local lexical retrieval" : status.embedding_provider + " embeddings"} · ${status.generation_configured ? `${status.llm_provider} configured (availability checked per request)` : "Evidence mode — no LLM configured"}`
            : configuration.error ? "AI configuration unavailable" : "Checking AI configuration…"}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={newConversation}
          disabled={busy || historyLoading}
        >
          <Plus size={14} />
          New conversation
        </Button>
      </div>
      {configuration.error && <div className="notice error" role="alert">{configuration.error}<Button variant="outline" size="sm" onClick={configuration.retry}>Retry AI configuration</Button></div>}
      {historyError && <div className="notice error" role="alert">Conversation history could not be loaded: {historyError}<Button variant="outline" size="sm" onClick={() => { setHistoryLoading(true); setHistoryError(""); setHistoryAttempt((n) => n + 1); }}>Retry history</Button><span>You can also start a new conversation.</span></div>}
      {status?.stale_chunks ? (
        <p className="notice">
          {status.stale_chunks} chunks use earlier embedding settings. Reindex
          those policies before retrieval.
        </p>
      ) : null}
      {historyLoading && (
        <p className="notice" role="status">
          Loading conversation history…
        </p>
      )}
      {!historyLoading && !historyError && !answers.length && (
        <div className="assistant-welcome">
          <div className="assistant-symbol">
            <Sparkles size={30} />
          </div>
          <h2>
            Clarity begins with
            <br />a better question.
          </h2>
          <p>
            Explore your transactions and policies. Every generated explanation
            is labeled, and its source excerpts are available to inspect.
          </p>
          <div className="prompt-grid">
            {prompts.map((prompt) => (
              <button
                key={prompt}
                onClick={() => ask(prompt)}
                disabled={busy || historyLoading}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="conversation" aria-live="polite" aria-busy={busy}>
        {answers.map((answer, index) => (
          <article
            ref={index === answers.length - 1 ? responseStart : null}
            className="conversation-turn"
            key={`${index}-${answer.question}`}
          >
            <div className="user-question">
              <span className="eyebrow">YOUR QUESTION</span>
              <p>{answer.question}</p>
            </div>
            <div className="panel assistant-answer">
              <div className="split">
                <span className="answer-label">
                  <Sparkles size={17} />
                  {answer.ai_generated
                    ? "AI-generated explanation"
                    : answer.mode === "insufficient"
                      ? "Insufficient policy evidence"
                      : "Retrieved evidence & deterministic facts"}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Copy response"
                  onClick={() => copy(answer.answer, index)}
                >
                  {copied === index ? <Check size={16} /> : <Copy size={16} />}
                </Button>
              </div>
              {answer.notice && <p className="ai-notice">{answer.notice}</p>}
              {answer.ai_generated ? (
                <div className="grounded-claims">
                  {answer.claims.map((claim, i) => (
                    <section key={i}>
                      <h3>{claim.section}</h3>
                      <p>
                        {claim.text}{" "}
                        <a
                          className="text-link"
                          onClick={() => {
                            const source = document.getElementById(
                              `source-${index}-${claim.source_id}`,
                            );
                            if (source instanceof HTMLDetailsElement)
                              source.open = true;
                          }}
                          href={`#source-${index}-${claim.source_id}`}
                        >
                          [{claim.source_id}]
                        </a>
                      </p>
                      <blockquote>{claim.supporting_quote}</blockquote>
                    </section>
                  ))}
                </div>
              ) : (
                <p className="answer-text">
                  {answer.mode === "insufficient" ||
                  (!answer.sources.length && !Object.keys(answer.facts).length)
                    ? answer.answer
                    : null}
                </p>
              )}
              <FactSummary facts={answer.facts} />
              {answer.sources.length > 0 && (
                <div className="source-cards">
                  <h3>
                    <BookOpen size={16} />
                    Source references
                  </h3>
                  {answer.sources.map((source) => (
                    <details
                      className="source-card"
                      open={
                        answer.mode === "evidence" && source.source_id === "S1"
                          ? true
                          : undefined
                      }
                      id={`source-${index}-${source.source_id}`}
                      key={source.source_id}
                    >
                      <summary>
                        [{source.source_id}] {source.document_name}
                        {source.page_number
                          ? ` · page ${source.page_number}`
                          : ""}
                      </summary>
                      <small>
                        {source.section || "Policy excerpt"} · chunk{" "}
                        {source.chunk_id.slice(0, 10)} · similarity{" "}
                        {source.similarity.toFixed(2)}
                      </small>
                      <p>{source.excerpt}</p>
                      <Link className="text-link" href={`/workspace/policies?document=${encodeURIComponent(source.document_id)}`}>Read full policy</Link>
                    </details>
                  ))}
                </div>
              )}
              <details className="workflow-trace">
                <summary>Inspect workflow</summary>
                <p>{answer.workflow_steps.join(" → ")}</p>
              </details>
              <small className="muted">
                Source checks verify references and quotes, not the truth of
                every interpretation. Human review remains required.
              </small>
            </div>
          </article>
        ))}
        {busy && (
          <>
            <div className="user-question">
              <span className="eyebrow">YOUR QUESTION</span>
              <p>{pending}</p>
            </div>
            <div className="notice" role="status">
              <LoaderCircle size={17} className="spin" />
              Retrieving policies and checking the response…
            </div>
          </>
        )}
      </div>
      {error && (
        <div className="error notice" role="alert">
          {error}
        </div>
      )}
      <form
        className="assistant-input"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label htmlFor="risk-question" className="eyebrow">
          ASK RISKLENS
        </label>
        <div>
          <textarea
            id="risk-question"
            readOnly={busy}
            required
            minLength={3}
            maxLength={2000}
            placeholder="Ask about a transaction, control or policy…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                ask(question);
              }
            }}
          />
          <Button
            disabled={busy || historyLoading || !!historyError || question.trim().length < 3}
            aria-label="Send question"
          >
            {busy ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <Send size={18} />
            )}
          </Button>
        </div>
        <div className="composer-meta">
          <small>Fictional data only · Human judgment required</small>
          <small>{question.length}/2000 · Ctrl/⌘ + Enter</small>
        </div>
      </form>
    </section>
  );
}

function FactSummary({ facts }: { facts: Facts }) {
  const summary = facts.dataset_summary;
  if (!facts.transaction_id && !summary) return null;
  return (
    <div className="fact-summary">
      {summary && (
        <>
          <h3>Dataset summary</h3>
          <p>
            Of {summary.total_transactions} transactions,{" "}
            {summary.flagged_transactions} were flagged and{" "}
            {summary.high_risk_transactions} scored high or critical. Reviewers
            have {summary.active_findings} active findings to inspect.
          </p>
          {!!facts.highest_risk_transactions?.length && (
            <>
              <h3>Highest-scoring transactions</h3>
              {facts.highest_risk_transactions.map((t) => (
                <div key={t.transaction_id} className="fact-row">
                  <Link className="text-link mono" href={`/workspace/transactions?q=${encodeURIComponent(t.transaction_id)}`}>{t.transaction_id}</Link>
                  <span>{money(t.amount, t.currency)}</span>
                  <strong>
                    {t.score}/100 · {t.severity}
                  </strong>
                </div>
              ))}
            </>
          )}
        </>
      )}
      {facts.transaction_id && (
        <>
          <h3>
            <Link className="text-link" href={`/workspace/transactions?q=${encodeURIComponent(facts.transaction_id)}`}>{facts.transaction_id}</Link> · {facts.vendor_name}
          </h3>
          <p>
            {facts.amount && money(facts.amount, facts.currency)} · Score{" "}
            {facts.risk_score}/100 · {facts.severity}
          </p>
          {facts.findings?.map((f) => (
            <section key={f.finding_id}>
              <h4>
                {f.category} · {f.review_status}
              </h4>
              <p>{f.description}</p>
              <p>
                <strong>Recommended control</strong> · {f.recommended_action}
              </p>
              <small>{f.policy_reference}</small>
            </section>
          ))}
          {!!facts.control_tests?.length && (
            <details className="source-card">
              <summary>Inspect control tests</summary>
              {facts.control_tests.map((t) => (
                <p key={t.control_id}>
                  <strong>
                    {t.control_id} · {t.result}
                  </strong>{" "}
                  · {t.reason}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </div>
  );
}
