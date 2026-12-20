import { useState } from "react";
import ChatWindow from "./components/ChatWindow";
import "./App.css";
const API = import.meta.env.VITE_API_URL || "";

export default function App() {
  // Un id di sessione per questa conversazione: il back end lo usa per la memoria
  const [sessionId] = useState(() => "s-" + Math.random().toString(36).slice(2, 10));
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Hello! I'm the Atelier Stories assistant. Ask me about internal policies " +
        "(late check-out, service recovery, authorisation limits) or about the guest " +
        "feedback data (scores, response times, trends).",
      toolsUsed: [],
    },
  ]);
  const [loading, setLoading] = useState(false);

  async function sendMessage(text) {
    const userMsg = { role: "user", content: text, toolsUsed: [] };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await fetch(API + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: text }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.error || "Request failed (" + res.status + ")");
      }

      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          chartUrl: data.chartUrl,
          toolsUsed: data.toolsUsed || [],
        },
      ]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Sorry, something went wrong: " + e.message,
          toolsUsed: [],
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Atelier Stories Hotels</h1>
        <p className="subtitle">Guest Relations &amp; Data Assistant</p>
      </header>
      <ChatWindow
        messages={messages}
        loading={loading}
        onSend={sendMessage}
      />
    </div>
  );
}
