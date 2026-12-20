from pathlib import Path

import chromadb
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agent import analyze, CHARTS_DIR

app = FastAPI(title="Data Agent - Atelier Stories")


app.mount("/charts", StaticFiles(directory=Path(CHARTS_DIR)), name="charts")

import os

from indexer import _collection, index_documents




class Question(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


class SearchQuery(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    k: int = 4


class IngestDocument(BaseModel):
    id: str
    content: str
    source: str
    section: str


class IngestBody(BaseModel):
    documents: list[IngestDocument]


@app.post("/ingest")
def ingest(body: IngestBody):
    try:
        existing = _collection.get()
        if existing and existing.get("ids"):
            _collection.delete(ids=existing["ids"])
        _collection.add(
            ids=[d.id for d in body.documents],
            documents=[d.content for d in body.documents],
            metadatas=[{"source": d.source, "section": d.section} for d in body.documents],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Chroma error: {e}")
    return {"count": len(body.documents)}



@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/analyze")
def analyze_endpoint(body: Question):
    try:
        out = analyze(body.question)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Errore analisi: {e}")
    chart_url = f"/charts/{out['chart_file']}" if out["chart_file"] else None
    return {"summary": out["summary"], "chart_url": chart_url}


@app.post("/search")
def search(body: SearchQuery):
    try:
        res = _collection.query(query_texts=[body.query], n_results=body.k)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Chroma error: {e}")

    docs = res.get("documents", [[]])[0]
    metas = res.get("metadatas", [[]])[0]
    return {
        "results": [
            {
                "content": d,
                "source": (m or {}).get("source", "policy_guest_relations.md"),
                "section": (m or {}).get("section", ""),
            }
            for d, m in zip(docs, metas)
        ]
    }
def _index_if_needed():
    try:
        n = index_documents()
        print(f"[startup] indicizzati {n} chunk")
    except Exception as e:
        print(f"[startup] indicizzazione non riuscita: {e}")


def _index_if_needed():
    try:
        n = index_documents()
        print(f"[startup] indicizzati {n} chunk")
    except Exception as e:
        print(f"[startup] indicizzazione non riuscita: {e}")


@app.on_event("startup")
async def _startup():
    import asyncio
    asyncio.get_event_loop().run_in_executor(None, _index_if_needed)
