import ReactMarkdown from "react-markdown";
const API_URL = import.meta.env.VITE_API_URL || "";

const TOOL_LABELS = {
  rag: "Knowledge base",
  data_agent: "Data agent",
};

export default function MessageBubble({ message }) {
  const isUser = message.role === "user";

  return (
    <div className={"bubble-row " + (isUser ? "from-user" : "from-assistant")}>
      <div className={"bubble " + (message.isError ? "is-error" : "")}>
        {isUser ? (
          <p>{message.content}</p>
        ) : (
          <>
            <ReactMarkdown>{message.content}</ReactMarkdown>

            {message.chartUrl && (
              <img
                className="chart-image"
                src={API_URL + message.chartUrl}
                alt="Generated chart"
              />
            )}

            {message.toolsUsed && message.toolsUsed.length > 0 && (
              <div className="tool-badges">
                {message.toolsUsed.map((t) => (
                  <span key={t} className="tool-badge">
                    {TOOL_LABELS[t] || t}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
