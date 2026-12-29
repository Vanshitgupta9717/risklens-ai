"""Read-only assessment snapshots and locally generated, escaped PDF reports."""

import io
import json
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, selectinload

from app.models.entities import ControlTest, InternalControl, RiskFinding
from app.schemas.responses import ControlOut, FindingOut
from app.schemas.transactions import TransactionOut
from app.services.analytics import summary

FONT_DIRECTORY = Path(reportlab.__file__).parent / "fonts"
pdfmetrics.registerFont(TTFont("RiskLens", str(FONT_DIRECTORY / "Vera.ttf")))
pdfmetrics.registerFont(TTFont("RiskLens-Bold", str(FONT_DIRECTORY / "VeraBd.ttf")))
pdfmetrics.registerFontFamily("RiskLens", normal="RiskLens", bold="RiskLens-Bold")
GLYPHS = pdfmetrics.getFont("RiskLens").face.charToGlyph
INK = colors.HexColor("#252525")
MUTED = colors.HexColor("#5d625d")
ACCENT = colors.HexColor("#ad3c02")


def report_snapshot(db: Session, detailed: bool) -> dict:
    # SQLite's legacy driver does not start a read transaction for SELECT alone.
    # An explicit snapshot keeps totals, findings and reviews mutually consistent.
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN"))
    result = {
        "generated_at": datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "summary": summary(db),
        "controls": [
            ControlOut.model_validate(c).model_dump()
            for c in db.scalars(select(InternalControl).order_by(InternalControl.control_id))
        ],
        "tests": {
            (control, outcome): count
            for control, outcome, count in db.execute(
                select(ControlTest.control_id, ControlTest.result, func.count()).group_by(
                    ControlTest.control_id, ControlTest.result
                )
            )
        },
        "findings": [],
    }
    if detailed:
        findings = db.scalars(
            select(RiskFinding)
            .where(RiskFinding.active)
            .options(selectinload(RiskFinding.notes), selectinload(RiskFinding.transaction))
            .order_by(RiskFinding.risk_score.desc(), RiskFinding.finding_id)
        )
        result["findings"] = [
            {
                "finding": FindingOut.model_validate(f).model_dump(mode="json"),
                "transaction": TransactionOut.model_validate(f.transaction).model_dump(mode="json"),
            }
            for f in findings
        ]
    return result


def safe_text(value) -> str:
    """Escape report markup and preserve unsupported glyphs as visible code points."""
    value = str(value if value is not None else "Not supplied")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    value = "".join(
        char if ord(char) in GLYPHS or char in "\n\t" else f"[U+{ord(char):04X}]" for char in value
    )
    return escape(value).replace("\n", "<br/>").replace("\t", "    ")


def money_values(values: dict) -> str:
    return (
        "; ".join(
            f"{currency} {Decimal(amount):,.2f}" for currency, amount in sorted(values.items())
        )
        or "None"
    )


def assessment_pdf(snapshot: dict, detailed: bool) -> bytes:
    output = io.BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=42,
        leftMargin=42,
        topMargin=52,
        bottomMargin=48,
        title="RiskLens AI - Transaction screening assessment",
        author="RiskLens AI",
    )
    styles = getSampleStyleSheet()
    styles.add(
        ParagraphStyle(
            "Body",
            fontName="RiskLens",
            fontSize=9,
            leading=14,
            textColor=INK,
            spaceAfter=8,
            splitLongWords=True,
        )
    )
    styles.add(ParagraphStyle("Cell", parent=styles["Body"], fontSize=8, leading=12, spaceAfter=0))
    styles.add(
        ParagraphStyle(
            "Heading",
            parent=styles["Body"],
            fontName="RiskLens-Bold",
            fontSize=15,
            leading=20,
            spaceBefore=18,
            spaceAfter=10,
            keepWithNext=True,
        )
    )
    styles.add(ParagraphStyle("Finding", parent=styles["Heading"], fontSize=11, leading=16))
    styles.add(
        ParagraphStyle("Cover", parent=styles["Heading"], fontSize=28, leading=34, spaceBefore=16)
    )
    styles.add(
        ParagraphStyle("Caption", parent=styles["Body"], fontSize=8, leading=12, textColor=MUTED)
    )

    def p(value, style="Body"):
        return Paragraph(safe_text(value), styles[style])

    def table(headers, rows, widths):
        cells = [[p(value, "Cell") for value in headers]]
        cells.extend([[p(value, "Cell") for value in row] for row in rows])
        result = Table(cells, colWidths=widths, repeatRows=1, hAlign="LEFT")
        result.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#efece5")),
                    (
                        "ROWBACKGROUNDS",
                        (0, 1),
                        (-1, -1),
                        [colors.white, colors.HexColor("#f8f8f5")],
                    ),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("ALIGN", (0, 0), (-1, -1), "LEFT"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 9),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LINEBELOW", (0, 0), (-1, 0), 0.6, colors.HexColor("#c9c7c0")),
                ]
            )
        )
        return result

    def footer(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#dedbd4"))
        canvas.line(42, 35, A4[0] - 42, 35)
        canvas.setFont("RiskLens", 8)
        canvas.setFillColor(MUTED)
        canvas.drawString(42, 22, "RiskLens AI | Fictional data | Human review required")
        canvas.drawRightString(A4[0] - 42, 22, f"Page {document.page}")
        if document.page > 1:
            canvas.setFillColor(ACCENT)
            canvas.drawString(42, A4[1] - 30, "RISKLENS / TRANSACTION SCREENING ASSESSMENT")
        canvas.restoreState()

    s = snapshot["summary"]
    scope = "Detailed assessment" if detailed else "Executive summary"
    story = [
        p("RISKLENS AI", "Caption"),
        p("Transaction screening\nassessment", "Cover"),
        p(scope, "Heading"),
        p(f"Generated {snapshot['generated_at']}", "Caption"),
    ]
    story.append(
        p(
            "A point-in-time record of the stored dataset, configured controls and human review decisions. This report does not run a new analysis or make AI-generated audit conclusions."
        )
    )
    story.append(p("Dataset overview", "Heading"))
    metrics = [
        ("Transactions", s["total_transactions"]),
        ("Flagged transactions", s["flagged_transactions"]),
        ("High / critical transactions", s["high_risk_transactions"]),
        ("Active findings", s["active_findings"]),
        ("Unresolved findings", s["unresolved_findings"]),
        ("Evaluated control tests", s["control_tests"]),
        ("Not evaluated tests", s["not_evaluated"]),
        (
            "Control pass rate",
            "Not evaluated" if s["control_pass_rate"] is None else f"{s['control_pass_rate']}%",
        ),
    ]
    story.append(table(["Measure", "Stored result"], metrics, [320, doc.width - 320]))
    story.append(p("Financial exposure", "Heading"))
    story.extend(
        [
            p(f"Total transaction value: {money_values(s['total_value'])}"),
            p(f"Flagged transaction value: {money_values(s['flagged_value'])}"),
            p(f"Potential duplicate exposure: {money_values(s['duplicate_exposure'])}"),
            p(
                "Amounts are kept separate by currency, without exchange-rate conversion. Duplicate exposure is the sum of each matching invoice group less its largest amount; it is potential excess, not confirmed loss.",
                "Caption",
            ),
            PageBreak(),
            p("Controls & human review", "Heading"),
            p(
                f"{len(snapshot['controls'])} configured deterministic controls. Pass rate excludes tests marked Not evaluated. Human review status does not change the rule observation."
            ),
        ]
    )
    rows = []
    for c in snapshot["controls"]:
        threshold = (
            "No monetary threshold"
            if c["threshold_minor"] is None
            else f"Above {c['currency']} {Decimal(c['threshold_minor']) / 100:,.2f}"
        )
        rows.append(
            [
                f"{c['control_id']} / {c['title']}\n{threshold}",
                c["weight"],
                *[
                    snapshot["tests"].get((c["control_id"], result), 0)
                    for result in ("Passed", "Exception identified", "Not evaluated")
                ],
            ]
        )
    story.append(
        table(
            ["Control / threshold", "Weight", "Passed", "Exception", "Not evaluated"],
            rows,
            [doc.width - 228, 48, 54, 60, 66],
        )
    )
    story.append(p("Review decisions", "Heading"))
    story.append(
        table(
            ["Status", "Active findings"],
            list(s["review_status_counts"].items()),
            [320, doc.width - 320],
        )
    )
    story.append(p("Methodology & limitations", "Heading"))
    story.append(
        p(
            "A finding's severity reflects its individual rule weight. A transaction score combines its triggered checks and is capped at 100. Neither score is a probability of fraud. Only active findings are included; resolved and false-positive decisions remain visible when the underlying rule still triggers. Inactive historical findings are excluded."
        )
    )
    story.append(
        p(
            "Likelihood and impact are optional human ratings on a 1-5 ordinal scale. Reviewer names are unauthenticated labels. Supporting document references and fictional policies have not been independently verified. This educational report is not a certification or substitute for an audit."
        )
    )
    story.append(
        p(
            "Text is embedded using Bitstream Vera. Characters outside its coverage are preserved as visible [U+XXXX] code points; CSV exports retain original Unicode text. The PDF is not PDF/UA tagged; the Reports screen provides an HTML summary.",
            "Caption",
        )
    )
    if detailed:
        story.extend(
            [
                PageBreak(),
                p("Finding evidence & review notes", "Heading"),
                p(
                    f"{len(snapshot['findings'])} active findings, ordered by individual rule score descending and finding ID. Each finding has its own policy reference and recommended action."
                ),
            ]
        )
        if not snapshot["findings"]:
            story.append(p("No active findings in this dataset."))
        for row in snapshot["findings"]:
            f, tx = row["finding"], row["transaction"]
            story.append(p(f"{f['finding_id']} / {f['category']}", "Finding"))
            story.append(
                p(
                    f"{tx['transaction_id']} | {tx['vendor_name']} | {tx['currency']} {Decimal(tx['amount']):,.2f}"
                )
            )
            story.append(
                p(
                    f"Rule score: {f['risk_score']} / {f['severity']} | Review: {f['review_status']} | Reviewer: {f['assigned_reviewer'] or 'Unassigned'}"
                )
            )
            story.append(
                p(
                    f"Likelihood: {f['likelihood'] or 'Not assessed'} | Impact: {f['impact'] or 'Not assessed'} | Updated: {f['updated_at']}",
                    "Caption",
                )
            )
            story.append(p(f"Observation: {f['description']}"))
            story.append(
                p(f"Evidence: {json.dumps(f['evidence'], ensure_ascii=False, sort_keys=True)}")
            )
            story.append(p(f"Recommended action: {f['recommended_action']}"))
            story.append(p(f"Policy reference: {f['policy_reference']}"))
            for note in f["notes"]:
                story.append(p(f"Review note / {note['author']} / {note['created_at']}", "Caption"))
                story.append(p(note["text"]))
            story.append(Spacer(1, 6))
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()
