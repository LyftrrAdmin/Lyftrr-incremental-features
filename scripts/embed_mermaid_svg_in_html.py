#!/usr/bin/env python3
"""Replace <pre class="mermaid"> blocks with inline HD SVG (mmdc)."""

import re
import subprocess
import tempfile
from pathlib import Path

MMDC = "/Users/saran/.nvm/versions/node/v22.16.0/bin/mmdc"
WIDTH = 1400
SCALE = 2


def render_svg(source: str) -> str:
    with tempfile.NamedTemporaryFile(suffix=".mmd", mode="w", encoding="utf-8", delete=False) as mmd:
        # Avoid HTML entity issues in browser; mmdc handles raw text
        text = source.strip()
        text = text.replace("Assessment & Questionnaire", "Assessment and Questionnaire")
        mmd.write(text + "\n")
        mmd_path = mmd.name

    svg_path = mmd_path.replace(".mmd", ".svg")
    cmd = [
        MMDC,
        "-i",
        mmd_path,
        "-o",
        svg_path,
        "-t",
        "dark",
        "-b",
        "transparent",
        "-w",
        str(WIDTH),
        "-s",
        str(SCALE),
    ]
    subprocess.run(cmd, check=True, capture_output=True)
    svg = Path(svg_path).read_text(encoding="utf-8")
    Path(mmd_path).unlink(missing_ok=True)
    Path(svg_path).unlink(missing_ok=True)
    # Ensure responsive scaling
    svg = re.sub(r"<svg ", '<svg style="max-width:100%;height:auto;display:block;margin:0 auto;" ', svg, count=1)
    return svg


def process_html(html_path: Path) -> None:
    content = html_path.read_text(encoding="utf-8")
    pattern = re.compile(
        r'<div class="mermaid-wrap">\s*<pre class="mermaid">\s*(.*?)\s*</pre>\s*(<div class="fig-cap">.*?</div>)\s*</div>',
        re.DOTALL,
    )

    def replacer(match: re.Match) -> str:
        mermaid_src = match.group(1)
        caption = match.group(2)
        try:
            svg = render_svg(mermaid_src)
        except subprocess.CalledProcessError as e:
            print(f"WARN: mmdc failed: {e.stderr.decode() if e.stderr else e}")
            return match.group(0)
        return (
            f'<div class="mermaid-wrap">\n'
            f'<div class="diagram-embed">{svg}</div>\n'
            f"{caption}\n"
            f"</div>"
        )

    new_content, n = pattern.subn(replacer, content)
    if n == 0:
        raise SystemExit("No mermaid blocks replaced")

    # Remove CDN mermaid + broken tab re-run script; use simple tab switch
    new_content = new_content.replace(
        '<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>\n',
        "",
    )
    new_content = re.sub(
        r"  \.mermaid-wrap \.mermaid \{ display: flex; justify-content: center; \}\n",
        "  .mermaid-wrap .diagram-embed { display: flex; justify-content: center; width: 100%; }\n"
        "  .mermaid-wrap .diagram-embed svg { max-width: 100%; height: auto; }\n",
        new_content,
        count=1,
    )
    new_content = re.sub(
        r"<script>\s*mermaid\.initialize\([\s\S]*?</script>\s*",
        """<script>
  function show(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav a').forEach(a => a.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    const links = document.querySelectorAll('.nav a');
    links.forEach(a => {
      if (a.getAttribute('onclick') && a.getAttribute('onclick').includes("'" + id + "'")) {
        a.classList.add('active');
      }
    });
  }
</script>
""",
        new_content,
        count=1,
    )
    new_content = new_content.replace(
        "Diagrams: Mermaid 11 (SVG render in browser — zoom without blur).",
        "Diagrams: Pre-rendered vector SVG (mmdc) — zoom without blur; no CDN required.",
    )
    html_path.write_text(new_content, encoding="utf-8")
    print(f"Embedded {n} diagrams into {html_path}")


if __name__ == "__main__":
    process_html(Path("/Users/saran/Downloads/Lyftrr_Assessment_Questionnaire_Business_Plan.html"))
