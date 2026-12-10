import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAgent } from "./agent.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: path.join(ROOT, ".env") });

const app = express();
app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "[localhost](http://localhost:5173)" }));
app.use(express.json({ limit: "1mb" }));

// sessionId -> cronologia messaggi
const sessions = new Map();

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/chat", async (req, res) => {
  const { sessionId, message } = req.body || {};

  if (!sessionId || typeof sessionId !== "string") {
    return res.status(400).json({ error: "sessionId is required" });
  }
  if (!message || typeof message !== "string" || message.trim().length < 2) {
    return res.status(400).json({ error: "message is required" });
  }

  try {
    const result = await runAgent(sessionId, message.trim(), sessions);
    res.json(result);
  } catch (e) {
    console.error("Agent error:", e);
    res.status(500).json({
      error: "The agent could not process the request.",
      detail: e.message,
    });
  }
});

const PORT = process.env.BACKEND_PORT || 3001;
app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});
