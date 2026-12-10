import contextlib
import io
import os
import re
import uuid
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from dotenv import load_dotenv
from openai import OpenAI

BASE_DIR = Path(__file__).parent
load_dotenv(BASE_DIR.parent / ".env")

CSV_PATH = BASE_DIR / "data" / "feedback_ospiti.csv"
CHARTS_DIR = BASE_DIR / "charts"
CHARTS_DIR.mkdir(exist_ok=True)

MAX_STEPS = 10

client = OpenAI(
    api_key=os.getenv("GROQ_API_KEY"),
    base_url=os.getenv("LLM_BASE_URL", "https://" + "api.groq.com/openai/v1"),
)
MODEL = os.getenv("LLM_MODEL", "openai/gpt-oss-120b")

SYSTEM_PROMPT = """
You are a data analyst for the management of Atelier Stories Hotels (properties:
Atelier Stories Centro and Atelier Stories Riviera). You work on a pandas
DataFrame `df`, already loaded from the guest feedback CSV. The data is DIRTY.

HOW YOU WORK
- To run code, reply ONLY with a ```python ... ``` block. It will be executed and
  I will send you the printed output. Available variables: df, pd, np, plt, sns.
  Variables persist between blocks.
- Inside code blocks write ONLY valid Python. Never paste file paths or plain text.
- When you are done, reply WITHOUT code blocks with the final analysis.
- Never invent numbers: use only values printed by your code.
- Never stop after the first exploratory step: continue until the requested
  analysis and chart are complete.
- Never print more than 20 rows at a time: use head(20) or aggregations.

MANDATORY CLEANING (build a clean df on the first run, then reuse it)
1. Drop exact duplicates.
2. `data_soggiorno`: mixed formats (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YY,
   '14 Jul 2025'). Convert each format with pd.to_datetime(..., format=...,
   errors='coerce') in several passes.
3. Labels: strip and consistent capitalisation for `reparto`; also fix `struttura`
   with .replace: 'Stories Centro' -> 'Atelier Stories Centro',
   'Stories Riviera' -> 'Atelier Stories Riviera'.
   nazionalita: Italy->Italia, Germany->Germania, UK->Regno Unito, USA->Stati Uniti.
4. `gesto_commerciale_euro`: remove the euro sign and convert to numeric.
5. Impossible values -> NaN: negative times, times == 999, scores outside 1-10.
6. TripAdvisor scores <= 5 may be on a 1-5 scale: state the assumption.
7. Empty times and gestures for compliments/suggestions are NORMAL.

CHARTS
Save ONE PNG with plt.savefig(PATH, dpi=130, bbox_inches='tight'), then
plt.close(). Chart titles and axis labels in English. Use the median as well as
the mean for times. Draw the chart from the SAME table you print as results:
never compute a second, different table for the chart.

FINAL ANSWER (for a manager, not technical)
- Key insights, what you cleaned (duplicates, anomalous values), assumptions made.
- Do NOT retype any table in the final answer. Write only: "See the computed
  results below." The application appends the real table, computed by your code.
- Report ONLY numbers printed by your code, never example or rounded values,
  and never department names that are not in the dataset.
- The only departments are: Reception, Housekeeping, F&B, Spa,
  Manutenzione, Concierge. Spa exists only at Riviera.
- Never write "data not available" for a department that has rows.
- Answer in the same language as the question: Italian question -> Italian
  answer, English question -> English answer. Never mix the two.
"""


def _extract_code(text: str):
    m = re.search(r"```(?:python)?\s*\n(.*?)```", text, re.DOTALL)
    return m.group(1) if m else None


def _run(code: str, env: dict) -> str:
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            exec(code, env)
    except Exception as e:
        buf.write(f"\nERRORE: {type(e).__name__}: {e}")
    out = buf.getvalue()
    if out and ("mean" in out or "median" in out):
        env["_last_table"] = out[:3000]
    return out[:3000] if out else "(nessun output: usa print per vedere i risultati)"


def analyze(question: str) -> dict:
    df = pd.read_csv(CSV_PATH)
    env = {"df": df, "pd": pd, "np": np, "plt": plt, "sns": sns}

    chart_name = f"chart_{uuid.uuid4().hex[:8]}.png"
    chart_path = (CHARTS_DIR / chart_name).as_posix()

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": (
            f"{question}\n\nIf a chart is useful, save it exactly here: {chart_path}"
        )},
    ]

    ran_code = False
    summary = ""

    for step in range(MAX_STEPS):
        resp = client.chat.completions.create(
            model=MODEL, messages=messages, temperature=0
        )
        text = resp.choices[0].message.content or ""
        messages.append({"role": "assistant", "content": text})

        code = _extract_code(text)
        if code is None:
            if not ran_code:
                messages.append({"role": "user", "content":
                    "You have not run any code yet. Run the analysis with a python block first."})
                continue
            last = env.get("_last_table") or ""
            summary = text.strip() + ("\n\n" + last if last else "")
            break

        print(f"\n--- Passo {step + 1}: codice ---\n{code}")
        output = _run(code, env)
        ran_code = True
        print(f"--- Output ---\n{output}")

        messages.append({"role": "user", "content": (
            f"Output:\n{output}\n\n"
            "Continue. If the analysis is not complete, send another python block. "
            "If you are done, write the final answer without code."
        )})
    else:
        summary = "Analisi non completata entro il numero massimo di passi."

    plt.close("all")
    pngs = sorted(CHARTS_DIR.glob("*.png"), key=lambda p: p.stat().st_mtime)
    chart_file = pngs[-1].name if pngs else None
    return {"summary": summary, "chart_file": chart_file}
