# Atelier Stories Hotels — Hybrid AI Agent (RAG + Data Agent)

A hybrid AI assistant for the management of a small hotel group. It answers
qualitative questions about internal policies (RAG on ChromaDB) and quantitative
questions about guest feedback data (a Python pandas agent), deciding on its own
which tool to use.

> All data, policies and figures are **synthetic**, created for this project.

## Scenario

A hotel group with two properties:
- **Atelier Stories Centro** — 104 rooms, urban boutique hotel
- **Atelier Stories Riviera** — 120 rooms, with restaurant and spa

The users are internal: General Manager, Guest Relations Manager and department
heads. The two needs the project addresses:

- policy, procedure and service-recovery information is scattered across documents;
- extracting insight from guest feedback data is slow and manual.

## Architecture
React chat (5173) | v Node.js orchestrator (3001) <-- the LLM decides which tool to call | +---> ChromaDB (embedded in the data agent) policy retrieval (RAG) | +---> Python data agent (8001) pandas analysis + charts



| Folder | What it is |
|---|---|
| `frontend/` | React chat (Vite). Conversation memory, typing indicator, Markdown and chart rendering. |
| `backend/` | Node.js + Express. Session state, function calling, RAG retrieval, tool orchestration. |
| `backend/docs/` | Knowledge base: the Guest Relations manual. |
| `data_agent/` | FastAPI + pandas. Deterministic cleaning, analysis, chart generation, RAG search. |
| `data_agent/data/` | The guest feedback CSV (~1500 rows, with deliberate anomalies). |

## Requirements

- Node.js 20+
- Python 3.12 (for the data agent and ChromaDB)
- A model API key (any OpenAI-compatible provider)

## Setup

### 1. Environment variables

The `.env` file is **not included** in this repository, for security reasons:
it holds an API key.

Create your own by copying `.env.example` to `.env` in the project root:
GEMINI_API_KEY=your_key_here LLM_MODEL=gemini-3.7-flash LLM_BASE_URL=
generativelanguage.googleapis.com
 CHROMA_URL=
localhost
 DATA_AGENT_URL=
localhost
 BACKEND_PORT=3001 FRONTEND_ORIGIN=
localhost



Any OpenAI-compatible provider works: change `LLM_MODEL` and `LLM_BASE_URL`
and nothing else. Never commit `.env`.




### 3. Backend
cd backend npm install



### 4. Frontend
cd frontend npm install



## Running (three terminals)

**Terminal 1 — data agent** (also serves ChromaDB)
cd data_agent ../venv-chroma/Scripts/Activate.ps1 python -m uvicorn app:app --port 8001



Wait for `Uvicorn running on http://127.0.0.1:8001` and, shortly after,
`[startup] indicizzati 11 chunk`. The policy index is rebuilt at every start.

On low-memory machines, set `$env:OPENBLAS_NUM_THREADS = "1"` before starting.
On Render, `MPLCONFIGDIR=/tmp/mpl` avoids rebuilding the matplotlib font cache.

**Terminal 2 — backend**
cd backend npm start



Wait for `Backend listening on http://localhost:3001`.

**Terminal 3 — frontend**
cd frontend npm run dev



Open `http://localhost:5173`.

## Example questions

Policy (RAG):
- `Come funziona il late check-out?`
- `What is the maximum gesture the front office manager can authorise?`

Data (data agent):
- `Qual è il punteggio medio per reparto nelle due strutture? Fai un grafico.`
- `What is the median complaint response time per property?`

Mixed (both tools):
- `Rispettiamo il tempo di risposta ai reclami previsto dalla policy, e in quale struttura peggio?`

## Ports

| Service | Port |
|---|---|
| Data agent (+ ChromaDB) | 8001 |
| Backend | 3001 |
| Frontend | 5173 |

## Design decisions

- **Hybrid orchestration.** The LLM decides which tool to call. Mixed questions
  call RAG first (the rule) and the data agent second (the measurement).
- **Chroma in Python only.** The Node client did not resolve the local embedding
  function reliably, so retrieval moved into the Python service, exposed as
  `POST /search`. Node orchestrates, Python executes.
- **Deterministic cleaning.** Data cleaning is a Python function executed before
  the agent loop (`load_clean_df`); the model receives a clean dataframe and is
  not asked to write the cleaning code. More reliable and fewer tokens.
- **Code-interpreter agent.** Native function calling was not reliable with the
  first models tried, so the agent uses a code-block loop: the model returns
  Python, the service executes it and returns the output. Results come from the
  computed table, not from the model's memory.
- **The chart of the current request.** The service returns the chart it created
  for that request (`chart_name`), not the most recent file in the folder.
- **Chart housekeeping.** Old PNGs are pruned automatically, so the folder does
  not grow unbounded.

## Logging and cost estimation

Both services emit **structured JSON logs**, one line per event, each with an id
so a single turn can be traced across the chain.

| Event | Service | Key fields |
|---|---|---|
| `chat_done` | backend | `requestId`, `sessionId`, `steps`, `tools`, `tokens`, `duration_s`, `chart` |
| `tool_error` | backend | `requestId`, `tool`, `error` |
| `analyze_done` | data agent | `request_id`, `steps`, `tokens`, `duration_s`, `chart` |

```json
{"service":"backend","event":"chat_done","requestId":"a1b2c3d4","sessionId":"s-x9y8z7","steps":3,"tools":["rag","data_agent"],"tokens":4820,"duration_s":41.3,"chart":true}
{"service":"data_agent","event":"analyze_done","request_id":"7f3e91ab","steps":2,"tokens":3910,"duration_s":38.7,"chart":true}
tokens is the total reported by the provider for that turn, so the cost per request is:



cost_per_request = tokens / 1_000_000 × price_per_million_tokens
Because the value is already recorded per request, a budget policy can be added later without touching the data flow: a monthly cap on aggregated tokens, or a warning threshold written to the same log stream.

Live deployment
Service	URL
Frontend (static site)	https://atelier-frontend-1r5y.onrender.com/
Backend	https://atelier-backend-q827.onrender.com
Data agent	https://atelier-stories-agent.onrender.com
Environment variables on Render:

Backend — GEMINI_API_KEY, LLM_MODEL, LLM_BASE_URL, DATA_AGENT_URL, BACKEND_PORT=10000, FRONTEND_ORIGIN=*

Data agent — CHROMA_PATH=/tmp/chroma_db, PYTHON_VERSION=3.12.7, MPLCONFIGDIR=/tmp/mpl

Frontend — VITE_API_URL=https://atelier-backend-q827.onrender.com

Known limitations
The application is fully functional and verified locally.

The live demo depends on free tiers, whose limits are outside the control of this project:

Render free plan. Services sleep after inactivity; the first request can take 30-60 seconds, and may return 503 while an instance starts. To use the demo, wake the backend and the data agent first:
https://atelier-backend-q827.onrender.com/api/health
https://atelier-stories-agent.onrender.com/health Data lives in /tmp/chroma_db, which is not persistent: the index is rebuilt at every start.
Model provider free tier. Rate limits are low and every agent step consumes requests, so a 429 can appear after a few questions. During testing the provider also returned 503 (provider-side availability), independent of this code.
Other limitations:

The data agent executes model-generated code without sandboxing: it must stay on localhost or behind authentication.
Session memory is in-process; a restart clears it.
The dataset is synthetic: patterns are realistic, not real.
Repository contents



Author
Paolo Gomiero — Guest Relations Manager, hospitality (hotels and cruise ships).