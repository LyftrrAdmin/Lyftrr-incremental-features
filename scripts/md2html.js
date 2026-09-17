// docs/*.md -> self-contained HTML (marked + mermaid via cdnjs), then print to PDF with headless Edge:
//   node scripts/md2html.js docs/X.md out.html
//   "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless --disable-gpu --no-pdf-header-footer \
//       --virtual-time-budget=20000 --print-to-pdf=out.pdf file:///path/to/out.html
//   cp out.pdf docs/X.pdf      (PDFs are gitignored; only the .md is tracked)
// virtual-time-budget must be long enough for mermaid diagrams to render (8000 for plain docs, 20000 with diagrams).

const fs = require('fs');
const md = fs.readFileSync(process.argv[2], 'utf8');
const out = process.argv[3];
// Embed markdown verbatim in a non-executing script block (no escaping needed; content has no </script>).
// ```mermaid fences are rendered client-side (marked -> <pre class="mermaid"> -> mermaid.run) so
// headless Edge needs a --virtual-time-budget long enough for the diagrams to draw.
const html = `<!doctype html><html><head><meta charset="utf-8">
<script src="https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.1/mermaid.min.js"></script>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font: 11pt/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif; color:#1a1a2e; max-width: 860px; margin: 0 auto; }
  h1 { font-size: 22pt; color:#4338ca; border-bottom:3px solid #4338ca; padding-bottom:6px; }
  h2 { font-size: 15pt; color:#3730a3; margin-top: 22px; border-bottom:1px solid #ddd; padding-bottom:3px; }
  h3 { font-size: 12.5pt; color:#4f46e5; }
  blockquote { border-left:4px solid #a5b4fc; background:#f5f6ff; margin:0 0 14px; padding:8px 14px; color:#333; font-size:10pt; border-radius:4px; }
  table { border-collapse: collapse; width: 100%; font-size: 9.2pt; margin: 10px 0; }
  th,td { border:1px solid #cbd0e0; padding:5px 8px; text-align:left; vertical-align:top; }
  th { background:#eef0fb; color:#3730a3; }
  tr:nth-child(even) td { background:#fafbff; }
  code { background:#eef0f6; padding:1px 5px; border-radius:3px; font-family:Consolas,monospace; font-size:9pt; }
  pre { background:#f6f7fb; padding:10px; border-radius:6px; overflow:auto; }
  pre.mermaid { background:#fff; border:1px solid #e3e6f0; text-align:center; page-break-inside: avoid; }
  pre.mermaid svg { max-width:100%; height:auto; }
  a { color:#4338ca; text-decoration:none; }
  hr { border:none; border-top:1px solid #ddd; margin:20px 0; }
  h2 { page-break-after: avoid; } table,tr { page-break-inside: avoid; }
</style></head><body>
<div id="content"></div>
<script id="src" type="text/markdown">
${md}
</script>
<script>
  const tmp = document.createElement('div');
  tmp.innerHTML = marked.parse(document.getElementById('src').textContent);
  // marked emits <pre><code class="language-mermaid">…</code></pre>; mermaid wants <pre class="mermaid">raw</pre>
  tmp.querySelectorAll('pre > code.language-mermaid').forEach(code => {
    const pre = document.createElement('pre');
    pre.className = 'mermaid';
    pre.textContent = code.textContent;
    code.parentElement.replaceWith(pre);
  });
  document.getElementById('content').replaceChildren(...tmp.childNodes);
  mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' });
  mermaid.run({ querySelector: '.mermaid' })
    .catch(e => console.error('mermaid', e))
    .finally(() => { document.title = 'rendered'; });
</script>
</body></html>`;
fs.writeFileSync(out, html);
console.log('wrote', out, html.length, 'bytes');
