"""PDF export service using WeasyPrint."""

from __future__ import annotations

import html

from app.models.schema import PipelineResult


def _build_html(result: PipelineResult) -> str:
    """Build an HTML document representing the Investigation File."""
    cards_html = ""
    source_map = {s.id: s for s in result.sources}

    for card in result.cards:
        source = source_map.get(card.source_id)
        source_url = source.url if source else "Unknown"
        source_excerpt = source.excerpt if source else ""
        turning = " <span class='stamp'>TURNING POINT</span>" if card.is_turning_point else ""
        cards_html += f"""
        <div class="card {'turning-point' if card.is_turning_point else ''}">
            <h3>{card.title}{turning}</h3>
            <p class="meta">{card.type.upper()} {'· ' + card.date if card.date else ''}</p>
            {f'<p>{card.body}</p>' if card.body else ''}
            <p class="source"><a href="{source_url}">{source_url}</a></p>
            {f'<blockquote>{source_excerpt}</blockquote>' if source_excerpt else ''}
        </div>
        """

    sources_html = ""
    for source in result.sources:
        sources_html += f"""
        <div class="source-item">
            <p><strong><a href="{source.url}">{source.url}</a></strong>
            {f' — {source.publication_date}' if source.publication_date else ''}</p>
            <blockquote>{source.excerpt}</blockquote>
        </div>
        """

    card_map = {c.id: c for c in result.cards}
    notes_html = ""
    if result.notes:
        items = ""
        for note in result.notes:
            linked = card_map.get(note.card_id) if note.card_id else None
            if linked:
                attach = f"Attached to card: {html.escape(linked.title)}"
            else:
                attach = "Not attached to a card"
            items += f"""
        <div class="note-item">
            <p class="meta">{attach}</p>
            <p class="note-text">{html.escape(note.text)}</p>
        </div>
        """
        notes_html = f"""
<h2>My notes <span class="user-tag">user-written</span></h2>
<p class="meta">These notes were written by the user. They are not sourced evidence.</p>
{items}
"""

    tp = result.turning_point
    tp_source = source_map.get(tp.source_id)
    turning_point_html = f"""
    <div class="turning-point-section">
        <h2>Turning Point</h2>
        <p>{tp.explanation}</p>
        {f'<p class="source"><a href="{tp_source.url}">{tp_source.url}</a></p>' if tp_source else ''}
    </div>
    """

    return f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Rabbit Hole — Investigation File</title>
<style>
  body {{ font-family: serif; color: #1a1a1a; max-width: 800px; margin: 0 auto; padding: 2rem; }}
  h1 {{ font-size: 2rem; border-bottom: 3px solid #B33A35; padding-bottom: 0.5rem; }}
  h2 {{ color: #B33A35; }}
  h3 {{ margin-bottom: 0.25rem; }}
  .card {{ border: 1px solid #ccc; padding: 1rem; margin-bottom: 1rem; border-radius: 4px; }}
  .turning-point {{ border-color: #D9A441; background: #fffbf0; }}
  .stamp {{ background: #B33A35; color: white; font-size: 0.75rem; padding: 2px 6px; border-radius: 2px; }}
  .meta {{ font-size: 0.8rem; color: #666; font-family: monospace; }}
  .source {{ font-size: 0.8rem; }}
  blockquote {{ border-left: 3px solid #B33A35; margin: 0.5rem 0; padding-left: 1rem; color: #555; font-style: italic; }}
  .source-item {{ margin-bottom: 1.5rem; }}
  .note-item {{ background: #fff8b8; border: 1px solid #d9c84a; padding: 0.75rem; margin-bottom: 0.75rem; }}
  .note-text {{ white-space: pre-wrap; }}
  .user-tag {{ font-size: 0.75rem; font-family: monospace; color: #555; border: 1px solid #555; padding: 1px 6px; }}
  .turning-point-section {{ background: #fffbf0; border: 2px solid #D9A441; padding: 1rem; margin-bottom: 2rem; border-radius: 4px; }}
</style>
</head>
<body>
<h1>Investigation File</h1>
<p>Session: {result.session_id}</p>

{turning_point_html}

<h2>Board Cards</h2>
{cards_html}

<h2>All Sources</h2>
{sources_html}
{notes_html}
</body>
</html>"""


def render_pdf(result: PipelineResult) -> bytes:
    """Render the investigation file to PDF bytes."""
    import weasyprint  # type: ignore[import-untyped]

    html = _build_html(result)
    pdf_bytes: bytes = weasyprint.HTML(string=html).write_pdf()
    return pdf_bytes
