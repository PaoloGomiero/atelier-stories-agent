import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import OpenAI from "openai";
import { searchKnowledgeBase } from "./rag.js";
import { analyzeData } from "./pythonClient.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: path.join(ROOT, ".env") });

const client = new OpenAI({
  apiKey: process.env.GEMINI_API_KEY,
  baseURL: process.env.LLM_BASE_URL,
});

const MODEL = process.env.LLM_MODEL || "openai/gpt-oss-120b";

const SYSTEM_PROMPT = `
You are the decision-making assistant for the management of Atelier Stories Hotels,
a small hotel group with two properties: "Atelier Stories Centro" (104 rooms) and
"Atelier Stories Riviera" (120 rooms, with restaurant and spa).

Your users are the General Manager, the Guest Relations Manager and department heads.
Respond in the same language as the user's question (Italian question -> Italian answer,
English question -> English answer).

You have exactly two tools. Choose the right one autonomously:

1. search_knowledge_base(query)
   Use it for questions about internal policies, procedures, SLAs, service recovery
   rules, authorisation limits, late check-out, VIP guests, loyalty programme, or any
   qualitative information contained in the company policy document.
   NEVER answer policy questions from your own general knowledge: always search.
   When you use it, cite the section you relied on (e.g. "per policy 4, Service recovery").

2. analyze_data(question)
   Use it for questions that need numbers, trends, averages, distribution, comparisons
   between the two properties, or anything requiring a chart. It runs a Python pandas
   agent on the guest feedback dataset and returns a written summary plus one chart.

If a question needs BOTH (e.g. "are we meeting the SLA stated in the policy?"), call
search_knowledge_base first to retrieve the rule, then analyze_data to measure reality.

Always be explicit about which source you used, and never invent numbers or policy
clauses. If a tool fails, say so plainly and answer with what you have.
`.trim();

const tools = [
  {
    type: "function",
    function: {
      name: "search_knowledge_base",
      description:
        "Search the internal policy document (guest relations manual, SLAs, service recovery rules, authorisation limits, loyalty programme). Use for qualitative/policy questions.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "The search query in natural language" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "analyze_data",
      description:
        "Run a Python pandas analysis on the guest feedback CSV (scores, response times, resolution times, complaint categories, gestures). Returns a written summary and optionally a chart URL. Use for any question needing numbers or charts.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string", description: "The analytical question to answer" },
        },
        required: ["question"],
      },
    },
  },
];

function logEvent(event, fields) {
  console.log(JSON.stringify({ service: "backend", event, ...fields }));
}

export async function runAgent(sessionId, userMessage, sessions) {
  const requestId = Math.random().toString(36).slice(2, 10);
  const t0 = Date.now();

  const history = sessions.get(sessionId) ?? [];
  history.push({ role: "user", content: userMessage });

  // Loop ReAct: Reason + Act, finché il modello non risponde senza tool
  const messages = [{ role: "system", content: SYSTEM_PROMPT }, ...history];
  const toolsUsed = [];
  let chartUrl = null;
  let reply = "";
  let tokens = 0;
  let steps = 0;
  const MAX_STEPS = 6;

  for (let step = 0; step < MAX_STEPS; step++) {
    const resp = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0,
    });

    if (resp.usage) tokens += resp.usage.total_tokens || 0;
    const msg = resp.choices[0].message;
    messages.push(msg);

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      reply = msg.content || "";
      break;
    }

    for (const call of msg.tool_calls) {
      const args = JSON.parse(call.function.arguments || "{}");
      let result = "";

      try {
        if (call.function.name === "search_knowledge_base") {
          toolsUsed.push("rag");
          const chunks = await searchKnowledgeBase(args.query, 4);
          result = chunks
            .map((c, i) => `[${i + 1}] (${c.section})\n${c.content}`)
            .join("\n\n---\n\n");
        } else if (call.function.name === "analyze_data") {
          toolsUsed.push("data_agent");
          const out = await analyzeData(args.question);
          result = out.summary;
          if (out.chartUrl) chartUrl = out.chartUrl;
        } else {
          result = `Unknown tool: ${call.function.name}`;
        }
      } catch (e) {
        logEvent("tool_error", { requestId, tool: call.function.name, error: e.message });
        result = `TOOL ERROR: ${e.message}`;
      }

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: result.slice(0, 8000),
      });
    }

    steps = step + 1;
  }

  if (!reply) {
    reply = "I could not complete the request within the allowed steps. Please rephrase the question.";
  }

  history.push({ role: "assistant", content: reply });
  sessions.set(sessionId, history.slice(-12)); // memoria conversazionale, ultimi 6 scambi

  logEvent("chat_done", {
    requestId,
    sessionId,
    steps: steps + 1,
    tools: [...new Set(toolsUsed)],
    tokens,
    duration_s: Number(((Date.now() - t0) / 1000).toFixed(1)),
    chart: Boolean(chartUrl),
  });

  return { reply, chartUrl, toolsUsed: [...new Set(toolsUsed)] };
}
