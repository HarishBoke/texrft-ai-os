import { useState } from 'react';
import { Sparkles, X, Send, Wrench, Loader2 } from 'lucide-react';
import { api } from '../api/client';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  tools?: string[];
  source?: string;
}

const SUGGESTIONS = [
  'Which dye batches need corrective dosing right now?',
  'What is causing our top end-line rejections on the floor?',
  'Which fabric rolls did 4-Point Vision block before cutting?',
  'Give me a full Plant RFT executive briefing.',
];

export function CopilotDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'Ask me about live Plant RFT, CIELAB ΔE shade drift, 4-point vision holds, line DHU Pareto, or AQL 2.5 readiness. Every answer queries live FastAPI + MCP factory telemetry.',
      tools: ['get_plant_rft_overview'],
    },
  ]);

  if (!open) return null;

  async function submit(q: string) {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = await api.askCopilot(trimmed);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.answer, tools: res.tools_used, source: res.source },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: `Failed to query TexRFT Copilot: ${String(err)}` },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">Ask TexRFT AI</div>
              <div className="text-xs text-slate-500">Live RFT Telemetry &amp; MCP Copilot</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'ml-8 bg-blue-700 text-white'
                  : 'mr-4 border border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              <div className="whitespace-pre-line">{m.text}</div>
              {m.tools && m.tools.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
                  <Wrench className="h-3 w-3 text-slate-400" />
                  {m.tools.map((t) => (
                    <span
                      key={t}
                      className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
              Running live RFT telemetry queries…
            </div>
          )}

          {messages.length <= 2 && (
            <div className="space-y-1.5 pt-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Suggested Questions
              </div>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(input);
          }}
          className="border-t border-slate-200 p-4"
        >
          <div className="flex items-center gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about ΔE drift, roll quarantine, DHU, AQL…"
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white transition hover:bg-blue-800 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
