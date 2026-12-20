import os
from pathlib import Path

import chromadb

BASE_DIR = Path(__file__).parent
DOCS_DIR = BASE_DIR / "docs"
CHROMA_PATH = os.getenv("CHROMA_PATH", str(BASE_DIR / "chroma_db"))
COLLECTION = "policy_guest_relations"

_chroma = chromadb.PersistentClient(path=CHROMA_PATH)
_collection = _chroma.get_or_create_collection(COLLECTION)


def _chunk_by_section(text, filename):
    parts = [p for p in text.split("\n## ") if p.strip()]
    chunks = []
    for i, part in enumerate(parts):
        body = part if i == 0 else "## " + part
        title = body.split("\n")[0].replace("#", "").strip()
        chunks.append({
            "id": f"{filename}-{i}",
            "content": body.strip(),
            "source": filename,
            "section": title,
        })
    return chunks


def index_documents():
    """Legge i documenti e ricostruisce l'indice. Idempotente."""
    docs = []
    for f in sorted(DOCS_DIR.glob("*")):
        if f.suffix.lower() in (".md", ".txt"):
            docs.extend(_chunk_by_section(f.read_text(encoding="utf-8"), f.name))

    if not docs:
        raise RuntimeError(f"Nessun documento in {DOCS_DIR}")

    existing = _collection.get()
    if existing and existing.get("ids"):
        _collection.delete(ids=existing["ids"])

    _collection.add(
        ids=[d["id"] for d in docs],
        documents=[d["content"] for d in docs],
        metadatas=[{"source": d["source"], "section": d["section"]} for d in docs],
    )
    return len(docs)
