import { ChatComposer } from "./components/ChatComposer";

/**
 * The dashboard's single chat entry point. Sending hands the message to the
 * assistant sheet; the conversation itself never unfolds inline here.
 */
export function DashboardHero({
  greeting,
  userName,
  todayDate,
  value,
  onChange,
  onSend,
  sending,
  suggestions,
}: {
  greeting: string;
  userName: string;
  todayDate: string;
  value: string;
  onChange: (value: string) => void;
  onSend: (text?: string) => void;
  sending: boolean;
  suggestions: string[];
}) {
  return (
    <section className="hero-chat" aria-label="Ask Scaly">
      <div>
        <p className="header-subtitle">Overview · {todayDate}</p>
        <h1 className="header-title">
          {greeting}, <em>{userName || "there"}</em>
        </h1>
      </div>

      <div className="card hero-chat-card">
        <ChatComposer
          value={value}
          onChange={onChange}
          onSend={() => onSend()}
          disabled={sending}
          placeholder="Describe an invoice, or ask about your numbers…"
        />
      </div>

      {suggestions.length > 0 && (
        <div className="hero-chips" aria-label="Try asking">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              className="hero-chip"
              type="button"
              disabled={sending}
              onClick={() => onSend(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
