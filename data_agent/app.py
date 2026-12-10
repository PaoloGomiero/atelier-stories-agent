from pathlib import Path

import chromadb
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from agent import analyze, CHARTS_DIR

app = FastAPI(title="Data Agent - Atelier Stories")
app.mount("/charts", StaticFiles(directory=Path(CHARTS_DIR)), name="charts")

_chroma = chromadb.HttpClient(host="localhost", port=8000)
_collection = _chroma.get_collection("policy_guest_relations")


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


class SearchQuery(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    k: int = 4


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
