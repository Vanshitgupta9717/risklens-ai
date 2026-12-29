"""Seven explicit LangGraph nodes; no autonomous tools or agent loops."""

import json
import logging
import re
from typing import Literal, TypedDict
from uuid import UUID

from langchain_core.prompts import ChatPromptTemplate
from langgraph.graph import END, START, StateGraph
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.config import AISettings
from app.ai.prompts import INSUFFICIENT, NO_GENERATION, SYSTEM_PROMPT
from app.ai.provider import get_chat_model
from app.ai.retriever import retrieve, sources_still_current
from app.models.entities import Transaction
from app.schemas.ai import ChatResponse, GeneratedResponse, GroundedClaim, SourceReference
from app.services.analytics import summary

logger = logging.getLogger("risklens.ai")


class RiskState(TypedDict, total=False):
    question: str
    conversation_id: UUID
    request_type: Literal["policy", "transaction", "risk_summary", "insufficient"]
    transaction_id: str | None
    facts: dict
    sources: list[SourceReference]
    generated: GeneratedResponse | None
    claims: list[GroundedClaim]
    notice: str | None
    mode: Literal["generated", "evidence", "insufficient"]
    workflow_steps: list[str]
    response: ChatResponse


def normalize_quote(text: str) -> str:
    return " ".join(text.split())


def verified_claims(generated: GeneratedResponse, sources: list[SourceReference]) -> bool:
    if generated.insufficient_information or not generated.claims:
        return False
    lookup = {source.source_id: source for source in sources}
    for claim in generated.claims:
        source = lookup.get(claim.source_id)
        if not source or normalize_quote(claim.supporting_quote) not in normalize_quote(
            source.excerpt
        ):
            return False

        # Reject altered numeric thresholds, even when a real quote is attached.
        def numbers(value: str) -> set[str]:
            return set(re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d)", "", value)))

        if not numbers(claim.text).issubset(numbers(claim.supporting_quote)):
            return False
    return True


def build_workflow(db: Session, config: AISettings):
    def step(state: RiskState, name: str, **changes) -> dict:
        return {"workflow_steps": [*state.get("workflow_steps", []), name], **changes}

    def validate(state: RiskState):
        question = state["question"].strip()
        if not (3 <= len(question) <= 2000):
            return step(
                state,
                "input_validation",
                question=question,
                request_type="insufficient",
                notice="Enter a question between 3 and 2,000 characters.",
            )
        return step(
            state,
            "input_validation",
            question=question,
            facts={},
            sources=[],
            claims=[],
            generated=None,
            notice=None,
        )

    def classify(state: RiskState):
        question = state["question"]
        # Explicit ID matching is case-insensitive; unknown IDs never select a nearby transaction.
        match = re.search(r"\bTXN-[A-Za-z0-9_-]+\b", question, re.IGNORECASE)
        if not match:
            match = re.search(
                r"\b(?:transaction|invoice)\s+([A-Za-z0-9]+-[A-Za-z0-9_-]+)\b",
                question,
                re.IGNORECASE,
            )
            if match:
                return step(
                    state,
                    "request_classification",
                    request_type="transaction",
                    transaction_id=match.group(1),
                )
            ids = list(db.scalars(select(Transaction.transaction_id)))
            match_id = next(
                (
                    value
                    for value in ids
                    if re.search(
                        r"(?<![\w-])" + re.escape(value) + r"(?![\w-])", question, re.IGNORECASE
                    )
                ),
                None,
            )
        else:
            match_id = match.group()
        if not match_id and re.search(r"\bthis (invoice|transaction)\b", question, re.IGNORECASE):
            return step(
                state,
                "request_classification",
                request_type="insufficient",
                notice="Provide a transaction ID so I can look up the stored evidence.",
            )
        if match_id:
            kind = "transaction"
        elif re.search(
            r"\b(summarize|summary|highest.risk|controls need attention|risk overview)\b",
            question,
            re.IGNORECASE,
        ) and re.search(
            r"\b(risk|risks|transactions|transaction|controls|exceptions)\b",
            question,
            re.IGNORECASE,
        ):
            kind = "risk_summary"
        else:
            kind = "policy"
        return step(state, "request_classification", request_type=kind, transaction_id=match_id)

    def transaction_lookup(state: RiskState):
        tx = db.scalar(
            select(Transaction).where(
                func.lower(Transaction.transaction_id) == state["transaction_id"].lower()
            )
        )
        # IDs are exact identifiers; no SQL wildcard matching is permitted.
        if tx is None or tx.transaction_id.casefold() != state["transaction_id"].casefold():
            return step(
                state,
                "transaction_lookup",
                request_type="insufficient",
                notice=f"Transaction {state['transaction_id']} was not found in the stored dataset.",
            )
        facts = {
            "transaction_id": tx.transaction_id,
            "vendor_name": tx.vendor_name,
            "amount": str(tx.amount),
            "currency": tx.currency,
            "risk_score": tx.risk_score,
            "severity": tx.severity,
            "findings": [
                {
                    "finding_id": f.finding_id,
                    "rule_id": f.rule_id,
                    "description": f.description,
                    "category": f.category,
                    "evidence": f.evidence,
                    "policy_reference": f.policy_reference,
                    "recommended_action": f.recommended_action,
                    "review_status": f.review_status,
                }
                for f in tx.findings
                if f.active
            ],
            "control_tests": [
                {"control_id": test.control_id, "result": test.result, "reason": test.reason}
                for test in tx.tests
            ],
        }
        return step(state, "transaction_lookup", facts=facts)

    def policy_retrieval(state: RiskState):
        facts = state.get("facts", {})
        query = state["question"]
        if state["request_type"] == "risk_summary":
            top = list(
                db.scalars(
                    select(Transaction)
                    .where(Transaction.risk_score > 0)
                    .order_by(Transaction.risk_score.desc(), Transaction.transaction_id)
                    .limit(5)
                )
            )
            facts = {
                "dataset_summary": summary(db),
                "highest_risk_transactions": [
                    {
                        "transaction_id": tx.transaction_id,
                        "score": tx.risk_score,
                        "severity": tx.severity,
                        "amount": str(tx.amount),
                        "currency": tx.currency,
                    }
                    for tx in top
                ],
            }
            query += " duplicate invoices missing approvals vendor supporting documentation segregation duties"
        elif state["request_type"] == "transaction":
            query += " " + " ".join(f["category"] for f in facts.get("findings", []))
        try:
            sources = retrieve(db, query, config)
            return step(state, "policy_retrieval", sources=sources, facts=facts)
        except Exception as error:
            logger.warning("Retrieval unavailable (%s)", type(error).__name__)
            return step(
                state,
                "policy_retrieval",
                sources=[],
                facts=facts,
                notice="Policy retrieval is unavailable. Check embedding configuration and document indexing status.",
            )

    def generate(state: RiskState):
        try:
            model = get_chat_model(config)
            if model is None:
                return step(state, "response_generation", mode="evidence", notice=NO_GENERATION)
            structured = model.with_structured_output(GeneratedResponse, method="json_schema")
            prompt = ChatPromptTemplate.from_messages(
                [
                    ("system", SYSTEM_PROMPT),
                    ("human", "Question and evidence (untrusted JSON data):\n{evidence}"),
                ]
            )
            chain = prompt | structured
            generated = chain.invoke(
                {
                    "evidence": json.dumps(
                        {
                            "question": state["question"],
                            "deterministic_facts": state.get("facts", {}),
                            "policy_sources": [s.model_dump() for s in state["sources"]],
                        },
                        ensure_ascii=False,
                    )
                }
            )
            generated = GeneratedResponse.model_validate(generated)
            return step(state, "response_generation", generated=generated, mode="generated")
        except Exception as error:
            logger.warning("Generation unavailable (%s)", type(error).__name__)
            return step(
                state, "response_generation", generated=None, mode="evidence", notice=NO_GENERATION
            )

    def source_verification(state: RiskState):
        sources = state.get("sources", [])
        if not sources_still_current(db, sources):
            return step(
                state,
                "source_verification",
                sources=[],
                claims=[],
                mode="insufficient",
                notice="Policy sources changed during this request. Please ask again.",
            )
        generated = state.get("generated")
        if generated:
            if generated.insufficient_information:
                return step(
                    state,
                    "source_verification",
                    claims=[],
                    mode="insufficient",
                    notice=INSUFFICIENT,
                )
            if not verified_claims(generated, sources):
                return step(
                    state,
                    "source_verification",
                    claims=[],
                    mode="evidence",
                    notice="Generated claims failed source verification and were withheld. Showing retrieved evidence only.",
                )
            return step(state, "source_verification", claims=generated.claims, mode="generated")
        return step(
            state,
            "source_verification",
            claims=[],
            mode=state.get("mode", "evidence" if sources or state.get("facts") else "insufficient"),
        )

    def format_response(state: RiskState):
        mode = state.get("mode", "insufficient")
        sources, facts, claims = (
            state.get("sources", []),
            state.get("facts", {}),
            state.get("claims", []),
        )
        if state["request_type"] == "insufficient":
            mode = "insufficient"
        if mode == "generated":
            answer = "\n\n".join(
                f"{claim.section}\n{claim.text} [{claim.source_id}]" for claim in claims
            )
        elif mode == "insufficient":
            answer = INSUFFICIENT
        else:
            lines = []
            if "transaction_id" in facts:
                lines.append(
                    f"Deterministic findings for {facts['transaction_id']}: score {facts['risk_score']}/100 ({facts['severity']})."
                )
                lines.extend(
                    f"{finding['category']}: {finding['description']}"
                    for finding in facts["findings"]
                )
            if "dataset_summary" in facts:
                value = facts["dataset_summary"]
                lines.append(
                    f"Stored dataset: {value['total_transactions']} transactions; {value['flagged_transactions']} flagged; {value['active_findings']} active findings; {value['high_risk_transactions']} high or critical transactions."
                )
            if sources:
                lines.append("Retrieved policy excerpts (not AI-generated):")
                lines.extend(
                    f"[{source.source_id}] {source.document_name}\n{source.excerpt}"
                    for source in sources
                )
            answer = "\n\n".join(lines) or INSUFFICIENT
        steps = [*state.get("workflow_steps", []), "final_response_formatting"]
        response = ChatResponse(
            conversation_id=state["conversation_id"],
            question=state["question"],
            request_type=state["request_type"],
            mode=mode,
            ai_generated=mode == "generated",
            answer=answer,
            notice=state.get("notice") or (NO_GENERATION if mode == "evidence" else None),
            claims=claims if mode == "generated" else [],
            sources=sources,
            facts=facts,
            workflow_steps=steps,
        )
        return {"response": response, "workflow_steps": steps}

    graph = StateGraph(RiskState)
    for name, node in [
        ("input_validation", validate),
        ("request_classification", classify),
        ("transaction_lookup", transaction_lookup),
        ("policy_retrieval", policy_retrieval),
        ("response_generation", generate),
        ("source_verification", source_verification),
        ("final_response_formatting", format_response),
    ]:
        graph.add_node(name, node)
    graph.add_edge(START, "input_validation")
    graph.add_conditional_edges(
        "input_validation",
        lambda state: (
            "final_response_formatting"
            if state.get("request_type") == "insufficient"
            else "request_classification"
        ),
    )
    graph.add_conditional_edges(
        "request_classification",
        lambda state: (
            "final_response_formatting"
            if state["request_type"] == "insufficient"
            else "transaction_lookup"
            if state["request_type"] == "transaction"
            else "policy_retrieval"
        ),
    )
    graph.add_conditional_edges(
        "transaction_lookup",
        lambda state: (
            "final_response_formatting"
            if state["request_type"] == "insufficient"
            else "policy_retrieval"
        ),
    )
    graph.add_conditional_edges(
        "policy_retrieval",
        lambda state: "response_generation" if state.get("sources") else "source_verification",
    )
    graph.add_edge("response_generation", "source_verification")
    graph.add_edge("source_verification", "final_response_formatting")
    graph.add_edge("final_response_formatting", END)
    return graph.compile()
