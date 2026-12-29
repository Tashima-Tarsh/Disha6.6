#!/usr/bin/env python3
"""Generate the DISHA 6.6 project verification certificate (PDF + Markdown)."""
from __future__ import annotations

import hashlib
import json
from datetime import date
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "reports" / "certificates"
OUT_DIR.mkdir(parents=True, exist_ok=True)

REPO = "Tashima-Tarsh/Disha6.6"
COMMIT = "56fb878812a05b455b9947c1ab050345e9a72298"
VERIFY_DATE = date(2026, 12, 29)
CI_RUNS = ["52530222044", "52530222069"]
CERT_ID = "DISHA-" + hashlib.sha256(
    f"{REPO}|{COMMIT}|{VERIFY_DATE.isoformat()}|{','.join(CI_RUNS)}".encode()
).hexdigest()[:16].upper()

EVIDENCE = [
    ("Repository CI", "Fast CI + E2E Constitutional Spine passed on main"),
    ("Web tests", "663 passed, 4 skipped"),
    ("Static quality", "ESLint 0 warnings; full TypeScript check passed"),
    ("Production build", "Passed; npm audit 0 vulnerabilities"),
    ("Python and schema", "116 tests + 10 subtests; 17 migrations verified"),
    ("Runtime flow", "Login, mission, evidence export and chain verification passed"),
    ("OSINT certification", "7 of 544 tools executable-verified (6 new + OSIRIS)"),
    ("Skill assets", "1,805 of 1,805 instruction assets verified; 0 specialist executors claimed"),
]

SCOPE_NOTE = (
    "Scope: repository CI and local runtime evidence only. This is not a production-deployment "
    "certification, a guarantee of future behavior, or a claim that all catalogued tools/skills "
    "are operational."
)


def register_fonts() -> tuple[str, str]:
    regular = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    bold = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    if Path(regular).exists() and Path(bold).exists():
        pdfmetrics.registerFont(TTFont("DVS", regular))
        pdfmetrics.registerFont(TTFont("DVS-Bold", bold))
        return "DVS", "DVS-Bold"
    return "Helvetica", "Helvetica-Bold"


def draw_centered(c: canvas.Canvas, text: str, y: float, font: str, size: int, color: HexColor) -> None:
    c.setFont(font, size)
    c.setFillColor(color)
    c.drawCentredString(A4[1] / 2, y, text)


def generate_pdf(path: Path) -> None:
    regular, bold = register_fonts()
    navy = HexColor("#102A43")
    accent = HexColor("#F97316")
    ink = HexColor("#243B53")
    muted = HexColor("#627D98")
    paper = HexColor("#F7F4EF")

    width, height = landscape(A4)
    c = canvas.Canvas(str(path), pagesize=(width, height))
    c.setTitle(f"DISHA 6.6 Verification Certificate {CERT_ID}")
    c.setAuthor("Tashima-Tarsh / DISHA 6.6")
    c.setSubject("Repository CI and local runtime verification evidence")

    c.setFillColor(paper)
    c.rect(0, 0, width, height, fill=1, stroke=0)
    c.setStrokeColor(navy)
    c.setLineWidth(4)
    c.rect(24, 24, width - 48, height - 48, fill=0, stroke=1)
    c.setStrokeColor(accent)
    c.setLineWidth(1.2)
    c.rect(34, 34, width - 68, height - 68, fill=0, stroke=1)

    center = width / 2
    c.setFont(bold, 11)
    c.setFillColor(accent)
    c.drawCentredString(center, height - 66, "DISHA 6.6  •  CONSTITUTIONAL EVIDENCE OPERATING SYSTEM")

    draw_centered(c, "CERTIFICATE OF VERIFICATION", height - 108, bold, 28, navy)
    draw_centered(c, "Repository CI and Local Runtime Evidence", height - 134, regular, 13, muted)

    c.setStrokeColor(accent)
    c.setLineWidth(1)
    c.line(center - 90, height - 148, center + 90, height - 148)

    draw_centered(c, "This certifies that", height - 176, regular, 12, muted)
    draw_centered(c, REPO, height - 204, bold, 22, navy)
    draw_centered(
        c,
        f"completed the verification activities listed below on {VERIFY_DATE.strftime('%d %B %Y')}.",
        height - 228,
        regular,
        12,
        ink,
    )

    grid_top = height - 275
    row_height = 44
    left_x = 72
    column_width = (width - 144) / 2

    for index, (label, value) in enumerate(EVIDENCE):
        column = index % 2
        row = index // 2
        x = left_x + column * column_width
        y = grid_top - row * row_height
        c.setFillColor(accent)
        c.circle(x, y + 4, 3, fill=1, stroke=0)
        c.setFont(bold, 10.5)
        c.setFillColor(navy)
        c.drawString(x + 12, y, label)
        c.setFont(regular, 9.3)
        c.setFillColor(ink)
        lines = simpleSplit(value, regular, 9.3, column_width - 34)
        for line_index, line in enumerate(lines[:2]):
            c.drawString(x + 12, y - 13 - line_index * 11, line)

    scope_y = 126
    c.setFillColor(muted)
    c.setFont(regular, 8.7)
    scope_lines = simpleSplit(SCOPE_NOTE, regular, 8.7, width - 170)
    for line in scope_lines:
        c.drawCentredString(center, scope_y, line)
        scope_y -= 13

    footer_y = 74
    c.setStrokeColor(HexColor("#D9E2EC"))
    c.setLineWidth(0.8)
    c.line(72, footer_y + 32, width - 72, footer_y + 32)

    c.setFont(bold, 9)
    c.setFillColor(navy)
    c.drawString(72, footer_y, f"Certificate ID: {CERT_ID}")
    c.setFont(regular, 9)
    c.setFillColor(muted)
    c.drawString(72, footer_y - 16, f"Commit: {COMMIT}")
    c.drawString(72, footer_y - 32, "Repository: https://github.com/Tashima-Tarsh/Disha6.6")

    c.setFont(regular, 9)
    c.setFillColor(muted)
    c.drawRightString(width - 72, footer_y, f"CI runs: {', '.join(CI_RUNS)}")
    c.drawRightString(width - 72, footer_y - 16, "Verified by: SageMaker Agent / OpenCode")
    c.setStrokeColor(navy)
    c.line(width - 250, footer_y - 36, width - 72, footer_y - 36)
    c.drawRightString(width - 72, footer_y - 50, "Authorized verification record")

    c.showPage()
    c.save()


def generate_markdown(path: Path) -> None:
    lines = [
        f"# DISHA 6.6 — Certificate of Verification", "",
        f"**Certificate ID:** `{CERT_ID}`  ",
        f"**Repository:** https://github.com/{REPO}  ",
        f"**Commit:** `{COMMIT}`  ",
        f"**Verification date:** {VERIFY_DATE.isoformat()}  ",
        f"**CI runs:** {', '.join(CI_RUNS)}", "",
        "## Verified evidence", "",
        "| Area | Result |", "| --- | --- |",
    ]
    lines.extend(f"| {label} | {value} |" for label, value in EVIDENCE)
    lines.extend(["", "## Scope", "", SCOPE_NOTE, ""])
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    pdf_path = OUT_DIR / f"DISHA-6.6-verification-certificate-{VERIFY_DATE.isoformat()}.pdf"
    md_path = OUT_DIR / f"DISHA-6.6-verification-certificate-{VERIFY_DATE.isoformat()}.md"
    evidence_path = OUT_DIR / f"DISHA-6.6-verification-evidence-{VERIFY_DATE.isoformat()}.json"
    generate_pdf(pdf_path)
    generate_markdown(md_path)
    evidence_path.write_text(json.dumps({
        "certificateId": CERT_ID,
        "repository": REPO,
        "commit": COMMIT,
        "date": VERIFY_DATE.isoformat(),
        "ciRuns": CI_RUNS,
        "evidence": dict(EVIDENCE),
        "scope": SCOPE_NOTE,
    }, indent=2) + "\n", encoding="utf-8")
    print(pdf_path)
    print(md_path)
    print(evidence_path)


if __name__ == "__main__":
    main()