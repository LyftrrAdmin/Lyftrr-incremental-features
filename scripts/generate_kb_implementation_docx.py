#!/usr/bin/env python3
"""Generate Lyftrr KB Implementation Plan as DOCX with HD Mermaid diagrams."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = Path("/Users/saran/Downloads")
DIAGRAM_DIR = OUT_DIR / "_kb_docx_diagrams"
MMDC = "/Users/saran/.nvm/versions/node/v22.16.0/bin/mmdc"
OUTPUT_DOCX = OUT_DIR / "Lyftrr_KB_Implementation_Plan.docx"

# Vector SVG + high-DPI PNG fallback (Word embeds PNG crisply at display size)
RENDER_WIDTH = 3600
RENDER_SCALE = 2


DIAGRAMS: dict[str, str] = {
    "01_three_layer_kb": """flowchart TB
    subgraph L1["L1 Role Profiles — Graph Nodes"]
        R1["role_id, domain, stage"]
        R2["salary tiers, skills, AI risk"]
        R3["embedding_text + 768-dim vector"]
    end
    subgraph L2["L2 Transition Templates — Edge Types"]
        T1["vertical_growth"]
        T2["domain_switch"]
        T3["7 transition types total"]
    end
    subgraph L3["L3 Trajectory Summaries — Pre-computed Paths"]
        P1["salary_delta, timeline, difficulty"]
        P2["TOP-3 comparison — zero LLM"]
    end
    subgraph AI["AI Readiness — Cross-cutting"]
        A1["quarterly refresh per domain"]
    end
    L1 --> L3
    L2 --> L3
    AI --> L3
    L1 --> L2
""",
    "02_retrieval_router": """flowchart TD
    Q[User profile + aspirations] --> R{Retrieval Router}
    R -->|same domain / low switch openness| V[Vertical Path]
    R -->|cross-domain / high openness| D[Domain Switch Path]
    V --> V1[Embed profile]
    V1 --> V2[pgvector TOP-3 on L3 curated]
    V2 --> V3[Hydrate L1 + L2 + AI module]
    V3 --> C[Comparison UI — under 200ms — Rs 0 LLM]
    D --> D1[Structured L2 lookup by domains]
    D1 --> D2{Hit?}
    D2 -->|yes| D5[Hydrate + tier Curated or KB-Grounded]
    D2 -->|no| D3[Dual L1 embed source + aspiration]
    D3 --> D4[Adjacent L2 templates LIMIT 3]
    D4 --> D6[LLM compose if needed]
    D6 --> D7[Log candidate_trajectories]
    D5 --> C
    D7 --> C
    C --> SEL[User selects trajectory]
    SEL --> RM[RAG Roadmap — Gemini Pro]
""",
    "03_confidence_tiers": """flowchart LR
    subgraph T1["Tier 1 — Curated"]
        C1["Full L1 + L2 + L3"]
        C2["Expert reviewed"]
        C3["Default UX — no badge"]
    end
    subgraph T2["Tier 2 — KB-Grounded"]
        G1["L1 + adjacent L2 composed"]
        G2["Disclosure required"]
    end
    subgraph T3["Tier 3 — AI-Generated"]
        A1["Partial or no KB"]
        A2["Strong salary/timeline disclaimer"]
    end
    T1 --> T2 --> T3
""",
    "04_ingestion_pipeline": """flowchart LR
    A[Source connectors] --> B[Parse / structure extract]
    B --> C[Chunk + enrich metadata]
    C --> D[Dedup — exact → MinHash → semantic]
    D --> E[Embed + index]
    E --> F[Change detection / CDC]
    F -->|delta only| B
""",
    "05_agent_stack": """flowchart LR
    Client[FastAPI KB API] --> Router[Retrieval Router]
    Router --> PG[(PostgreSQL + pgvector + FTS)]
    Router --> Cache[(Redis 7d TTL)]
    Router --> Comp[Domain-switch Composer — Gemini Pro]
    Comp --> PG
    Client --> Roadmap[Roadmap Generator — Gemini Pro]
    Roadmap --> PG
    Client --> Pulse[Pulse — Gemini Flash]
    PG --> Roadmap
""",
    "06_security_layers": """flowchart TB
    IN[Ingestion] --> R1[PII redaction + classification tags]
    R1 --> ACL[Normalize ACL on chunks / roles]
    ACL --> IDX[Index — tenant isolated]
    Q[Query] --> PRE[Query-time pre-filter — ABAC]
    PRE --> RET[Retrieval — pgvector + FTS]
    RET --> LLM[LLM generation]
    LLM --> OUT[Output guardrail]
    AUD[Audit log — correlation_id per hop] --> Q
    AUD --> RET
    AUD --> LLM
""",
    "07_eval_ci_gates": """flowchart TD
    B[KB build] --> G1[Stage 1 — schema / chunk validation]
    G1 --> G2[Stage 2 — retrieval recall@3 vs baseline]
    G2 --> G3[Stage 3 — faithfulness + answer relevancy]
    G3 --> G4[Stage 4 — delta regression vs prod KB]
    G4 --> G5[Stage 5 — human sample review]
    G5 --> G6[Stage 6 — online observability]
    G6 --> P[Promote index / GA]
""",
    "08_implementation_phases": """flowchart LR
    P0[Phase 0 Discovery] --> P1[Phase 1 Foundation]
    P1 --> P2[Phase 2 Ingestion]
    P2 --> P3[Phase 3 Retrieval]
    P3 --> P4[Phase 4 Agents API]
    P4 --> P7[Phase 7 Release]
    P1 -.-> P5[Phase 5 Security]
    P3 -.-> P6[Phase 6 Eval]
    P5 -.-> P7
    P6 -.-> P7
""",
    "09_vendor_patterns": """flowchart TB
    subgraph Anthropic["Anthropic"]
        A1[In-context first — Projects]
        A2[Contextual Retrieval — hybrid + rerank]
        A3[MCP + tool retrieval]
    end
    subgraph OpenAI["OpenAI"]
        O1[Vector stores + file_search]
        O2[Company knowledge — connector ACLs]
    end
    subgraph Google["Google"]
        G1[Agent Search — hybrid + grounding]
        G2[RAG Engine DIY]
    end
    subgraph Lyftrr["Lyftrr differentiation"]
        L1[Structured L1/L2/L3 graph]
        L2[Retrieval router by segment]
        L3[Pre-computed L3 zero-LLM comparison]
    end
    Anthropic --> Lyftrr
    OpenAI --> Lyftrr
    Google --> Lyftrr
""",
}


def render_diagrams() -> dict[str, Path]:
    """Render each Mermaid diagram to SVG (vector) and PNG (HD embed)."""
    DIAGRAM_DIR.mkdir(parents=True, exist_ok=True)
    embed_paths: dict[str, Path] = {}

    for name, source in DIAGRAMS.items():
        mmd_path = DIAGRAM_DIR / f"{name}.mmd"
        svg_path = DIAGRAM_DIR / f"{name}.svg"
        png_path = DIAGRAM_DIR / f"{name}.png"
        mmd_path.write_text(source.strip() + "\n", encoding="utf-8")

        for out_path, extra in ((svg_path, ["-e", "svg"]), (png_path, [])):
            cmd = [
                MMDC,
                "-i",
                str(mmd_path),
                "-o",
                str(out_path),
                "-b",
                "white",
                "-w",
                str(RENDER_WIDTH),
                "-s",
                str(RENDER_SCALE),
                *extra,
            ]
            subprocess.run(cmd, check=True, capture_output=True)

        embed_paths[name] = png_path
    return embed_paths


def add_heading(doc: Document, text: str, level: int = 1) -> None:
    doc.add_heading(text, level=level)


def add_para(doc: Document, text: str, bold: bool = False) -> None:
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.font.size = Pt(11)
    if bold:
        run.bold = True


def add_bullets(doc: Document, items: list[str]) -> None:
    for item in items:
        p = doc.add_paragraph(item, style="List Bullet")
        for run in p.runs:
            run.font.size = Pt(11)


def add_diagram(doc: Document, title: str, image_path: Path, width_in: float = 5.0) -> None:
    add_heading(doc, title, level=2)
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    run.add_picture(str(image_path), width=Inches(width_in))
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cap.add_run(f"Figure: {title} (vector source: {image_path.with_suffix('.svg').name})")
    r.font.size = Pt(9)
    r.font.color.rgb = RGBColor(0x55, 0x55, 0x55)
    r.italic = True


def build_document(images: dict[str, Path]) -> Document:
    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(11)

    title = doc.add_heading("Lyftrr Career Trajectory Knowledge Base", 0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = sub.add_run("Implementation Plan & Research Synthesis")
    r.font.size = Pt(14)
    r.bold = True
    meta = doc.add_paragraph()
    meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
    m = meta.add_run(
        "Source: KB_Architecture_Strategy.html (May 29, 2026) | "
        "Research: alphaXiv, Context7, Anthropic, OpenAI, Google, Microsoft, AWS, Qwen"
    )
    m.font.size = Pt(10)
    m.italic = True

    doc.add_page_break()

    add_heading(doc, "Executive Summary", 1)
    add_para(
        doc,
        "This document consolidates the Lyftrr Career Trajectory KB architecture strategy with "
        "parallel research from academic literature (alphaXiv), current library documentation "
        "(Context7), and vendor implementation patterns (Anthropic, OpenAI, Google, Microsoft, "
        "AWS, Alibaba/Qwen). The KB is a three-layer graph (roles, transition templates, "
        "pre-computed trajectories) that grounds India-specific career guidance while keeping "
        "curated comparison under 200ms with zero LLM cost.",
    )

    add_heading(doc, "North-Star Metrics", 2)
    add_bullets(
        doc,
        [
            "Comparison latency: p95 < 200ms for curated L3 paths (Postgres read only)",
            "Roadmap faithfulness: claims bounded by L1/L2 context; schema validation post-LLM",
            "Coverage mix: 60–70% vertical, ~20% domain switch at launch, 10–20% long-tail",
            "Cost envelope: ~Rs 0.5–0.8/user (curated vertical) to Rs 1.8–2.7/user (rare generated)",
            "Cache hit rate target: 20–40% on roadmaps; prompt caching 30–50% input savings",
        ],
    )

    add_diagram(doc, "Three-Layer Knowledge Graph", images["01_three_layer_kb"], 6.0)
    add_diagram(doc, "Retrieval Router — Vertical vs Domain Switch", images["02_retrieval_router"], 6.5)
    add_diagram(doc, "Confidence Tiers", images["03_confidence_tiers"], 5.5)

    doc.add_page_break()
    add_heading(doc, "Cross-Cutting Research Conclusions", 1)

    table = doc.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    hdr = table.rows[0].cells
    hdr[0].text = "Theme"
    hdr[1].text = "Consensus"
    hdr[2].text = "Action for Lyftrr"
    rows = [
        (
            "Architecture",
            "L1/L2/L3 is GraphRAG; structured query first, vectors second",
            "Do not LLM-build the graph; schema-driven curation + periodic refresh",
        ),
        (
            "Hot path",
            "Pre-computed answers beat retrieval (IBM, Anthropic Projects)",
            "Invest in L3 corpus and embedding_text quality",
        ),
        (
            "Retrieval",
            "Hybrid BM25 + dense + rerank; dynamic fusion per query type",
            "FTS on metadata + pgvector; rerank top-50 to top-3",
        ),
        (
            "Agentic",
            "Route simple queries to static RAG; complex to multi-step (Microsoft)",
            "4-step domain-switch only; cap iterations",
        ),
        (
            "Security",
            "Authorization before retrieval, not output filtering",
            "Tenant/metadata pre-filter; audit correlation_id per hop",
        ),
        (
            "Eval",
            "RAGAS metrics + delta gates vs baseline (LangSmith, DeepEval)",
            "Golden set of real onboarding queries; block deploy on regression",
        ),
        (
            "Ingestion",
            "Structure-aware parse; chunk-hash CDC; tier-separated indexes",
            "Never embed AI-Generated content in curated vector index",
        ),
    ]
    for theme, consensus, action in rows:
        row = table.add_row().cells
        row[0].text = theme
        row[1].text = consensus
        row[2].text = action

    doc.add_page_break()
    add_heading(doc, "Vendor Implementation Patterns", 1)
    add_diagram(doc, "Vendor Patterns Mapped to Lyftrr", images["09_vendor_patterns"], 6.0)

    add_heading(doc, "Anthropic", 2)
    add_bullets(
        doc,
        [
            "Contextual Retrieval: chunk situating + hybrid embeddings/BM25 + rerank (~67% failure reduction cited)",
            "Projects: in-context until overflow, then project knowledge search tool",
            "MCP: tools as retrieval actions; prompt caching on static KB prefixes",
            "Apply: L3 as cached hot path; contextual headers in embedding_text; confidence labels",
        ],
    )

    add_heading(doc, "OpenAI & Google", 2)
    add_bullets(
        doc,
        [
            "OpenAI: vector stores + Responses file_search (migrate off Assistants); hybrid 800/400 chunks",
            "OpenAI Company Knowledge: federated connector search with source ACLs — not same as dev vector RAG",
            "Google Agent Search: managed hybrid + rerank + groundingMetadata",
            "Google RAG Engine: DIY corpus + Check Grounding API for eval",
        ],
    )

    add_heading(doc, "Microsoft, AWS, Qwen", 2)
    add_bullets(
        doc,
        [
            "Azure AI Search: document-level Entra ACLs at query time; metadata filters mandatory",
            "Bedrock KB: shared knowledge base + metadata filter — missing filter = cross-tenant leakage",
            "Qwen Model Studio: intelligent splitting + hybrid top-K + gte-rerank-hybrid (managed path)",
            "Qwen-Agent OSS: BM25-first — good for agents, not sole enterprise KB strategy",
        ],
    )

    doc.add_page_break()
    add_heading(doc, "Document Ingestion (Supporting Corpus)", 1)
    add_diagram(doc, "Ingestion Pipeline", images["04_ingestion_pipeline"], 6.5)
    add_bullets(
        doc,
        [
            "Baseline: recursive/header-aware 512–1024 tokens, 10–15% overlap before semantic chunking cost",
            "PDF-heavy: Docling HybridChunker or Unstructured Hi-Res; hierarchical parent-child for manuals",
            "Dedup funnel: exact hash → MinHash LSH → SemDeDup semantic representatives",
            "Incremental: chunk-level SHA-256 CDC; re-embed only changed chunks (85–90% savings cited)",
            "Core Lyftrr KB (L1/L2/L3) is schema-driven, not generic doc chunking",
        ],
    )

    add_heading(doc, "Technology Stack (Recommended)", 2)
    add_bullets(
        doc,
        [
            "Store: PostgreSQL hybrid (relational + JSONB + pgvector HNSW)",
            "Embeddings: Vertex AI text-embedding-004 @ 768-dim (lock dimension in migrations)",
            "LLM: Gemini 2.5 Pro (roadmap, composition); Gemini Flash (Pulse, 3/day cap)",
            "Cache: Redis 7-day TTL; semantic key = hash(profile + trajectory_id)",
            "Queue: BullMQ for ingest and burst control",
            "Orchestration: custom Python retrieval merge (Lyftrr pattern); optional LangGraph for agent loops",
        ],
    )

    add_diagram(doc, "Agent & API Stack", images["05_agent_stack"], 6.0)
    add_diagram(doc, "Security Layers", images["06_security_layers"], 6.0)

    doc.add_page_break()
    add_heading(doc, "Academic Anchors (alphaXiv)", 1)
    papers = [
        ("2410.12812", "IBM — Enterprise RAG content design beats algorithms"),
        ("2507.03226", "SAP — Practical GraphRAG at scale"),
        ("2605.05538", "Microsoft — AgenticRAG; route simple vs complex"),
        ("2602.03442", "A-RAG — Hierarchical retrieval tools"),
        ("2407.01219", "RAG best-practices ablation — hybrid + rerank"),
        ("2601.07711", "Agentic vs Enhanced RAG cost/quality"),
        ("2605.05287", "Multi-tenant retrieval security"),
        ("2501.09136", "Agentic RAG survey — adaptive routing"),
    ]
    for arxiv_id, desc in papers:
        doc.add_paragraph(f"arXiv:{arxiv_id} — {desc}", style="List Bullet")

    doc.add_page_break()
    add_heading(doc, "Implementation Phases", 1)
    add_diagram(doc, "Implementation Phase Flow", images["08_implementation_phases"], 6.5)

    phases = [
        (
            "Phase 0 — Discovery (1–2 weeks)",
            [
                "Resolve 7 open architecture decisions (hybrid storage, dual-embed, L3 auto-build, confidence UX, promotion thresholds)",
                "Gold set: ≥50 vertical + ≥30 domain-switch queries",
                "Confirm onboarding fields: aspirations, openness_to_domain_switch",
            ],
        ),
        (
            "Phase 1 — Foundation (2–3 weeks)",
            [
                "Deploy hybrid schema + pgvector HNSW + JSON Schema validators",
                "Deterministic L3 builder from L1+L2; curation MVP with audit trail",
            ],
        ),
        (
            "Phase 2 — Ingestion (1–2 weeks)",
            [
                "P0 corpus: 100–150 L1, 30–40 L2, 150–200 L3, 10 AI modules",
                "AI draft → salary validation (2+ sources) → Lifters review → embed",
            ],
        ),
        (
            "Phase 3 — Retrieval (2–3 weeks)",
            [
                "Retrieval router + vertical path + 4-step domain-switch",
                "BM25/FTS leg + rerank + diversity on TOP-3",
                "Corrective loop: L3 miss + L1 hit → adjacent L2 before AI-Generated",
            ],
        ),
        (
            "Phase 4 — Agents / API (2–3 weeks)",
            [
                "trajectories/search, roadmaps/generate, Pulse with caps",
                "Promotion pipeline: candidate → review → curated L3",
                "Gemini prompt caching on shared KB prefix",
            ],
        ),
        (
            "Phase 5 — Security (parallel)",
            [
                "Ingest redaction; query-time pre-filter; correlation IDs",
                "Tier gating; India DPDP discovery",
            ],
        ),
        (
            "Phase 6 — Eval / Observability (parallel)",
            [
                "CI gates: recall@3, faithfulness, delta ≤0.05 vs baseline",
                "Dashboards: tier mix, cost/MAU, promotion funnel",
            ],
        ),
        (
            "Phase 7 — Release (2–4 weeks rollout)",
            [
                "Dogfood Eng+Finance → beta domain-switch → GA P0",
                "No silent fallback to pure LLM — kill switch = error",
            ],
        ),
    ]
    for phase_title, items in phases:
        add_heading(doc, phase_title, 2)
        add_bullets(doc, items)

    add_diagram(doc, "Evaluation CI Gates", images["07_eval_ci_gates"], 6.0)

    doc.add_page_break()
    add_heading(doc, "Risk Register", 1)
    risks = [
        ("R1", "Missing onboarding intent fields", "High", "Block domain-switch until aspirations wired"),
        ("R2", "LLM salary hallucination", "High", "Schema validation + L1 numeric bounds"),
        ("R3", "Embedding pollution", "High", "Separate indexes per confidence tier"),
        ("R4", "Curator bottleneck", "Medium", "AI draft + aggressive early promotion thresholds"),
        ("R5", "Pulse cost at scale", "Medium", "Flash only; 3/day cap"),
    ]
    rt = doc.add_table(rows=1, cols=4)
    rt.style = "Table Grid"
    h = rt.rows[0].cells
    h[0].text = "ID"
    h[1].text = "Risk"
    h[2].text = "Severity"
    h[3].text = "Mitigation"
    for rid, risk, sev, mit in risks:
        row = rt.add_row().cells
        row[0].text = rid
        row[1].text = risk
        row[2].text = sev
        row[3].text = mit

    add_heading(doc, "Open Decisions Tracker", 2)
    decisions = [
        ("D1", "Embeddings", "A vertical + B domain-switch dual embed", "Phase 0"),
        ("D2", "L3 build", "Auto-build on deploy from L1+L2", "Phase 1"),
        ("D3", "Confidence", "User-facing tiers + internal numeric score", "Phase 3"),
        ("D4", "Storage", "Hybrid relational + JSONB + pgvector", "Phase 1"),
        ("D5", "Company types", "Archetype (examples)", "Phase 1"),
        ("D6", "Bridge roles", "L2 pattern + L3 override", "Phase 2"),
        ("D7", "Promotion", "Aggressive early → conservative at 20K users", "Phase 4"),
    ]
    dt = doc.add_table(rows=1, cols=4)
    dt.style = "Table Grid"
    dh = dt.rows[0].cells
    dh[0].text = "ID"
    dh[1].text = "Topic"
    dh[2].text = "Recommendation"
    dh[3].text = "Lock by"
    for did, topic, rec, lock in decisions:
        row = dt.add_row().cells
        row[0].text = did
        row[1].text = topic
        row[2].text = rec
        row[3].text = lock

    add_heading(doc, "Appendix — Diagram Assets", 2)
    add_para(
        doc,
        "Figures are embedded as HD PNG ("
        f"{RENDER_WIDTH}px render width, scale {RENDER_SCALE}, ~720 DPI at 5\" display width). "
        "For lossless zoom in Word 2019+, replace any figure with the matching .svg from the "
        f"companion folder via Insert → Pictures → select SVG: {DIAGRAM_DIR}",
    )
    for name in sorted(DIAGRAMS):
        doc.add_paragraph(f"• {name}.svg / {name}.png", style="List Bullet")

    return doc


def main() -> int:
    print("Rendering Mermaid diagrams (SVG + HD PNG)...")
    images = render_diagrams()
    print("Building DOCX...")
    doc = build_document(images)
    doc.save(OUTPUT_DOCX)
    print(f"Written: {OUTPUT_DOCX}")
    print(f"Diagrams: {DIAGRAM_DIR}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
