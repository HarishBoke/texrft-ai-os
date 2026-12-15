import { useEffect, useState } from 'react';
import { Bot, Play, Shield, CheckCircle2, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import type { AiAgent } from '../types';

export function AiWorkforce({ onGlobalRefresh }: { onGlobalRefresh: () => void }) {
  const [agents, setAgents] = useState<AiAgent[]>([]);
  const [guardrails, setGuardrails] = useState<string[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [lastRunOutput, setLastRunOutput] = useState<{
    agent_name: string;
    summary: string;
    findings: string[];
  } | null>(null);

  async function load() {
    const res = await api.getAgents();
    setAgents(res.agents);
    setGuardrails(res.guardrails);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRun(id: string) {
    setRunningId(id);
    try {
      const res = await api.runAgent(id);
      setLastRunOutput({
        agent_name: res.agent_name,
        summary: res.summary,
        findings: res.findings,
      });
      await load();
      onGlobalRefresh();
    } finally {
      setRunningId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-blue-700">
              Autonomous RFT AI Workforce
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              6 Named AI Employees Protecting Right-First-Time Output
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              Every agent operates over live FastAPI telemetry and is also callable externally via
              our Model Context Protocol (MCP) server — drafting actions and pausing at human
              sign-off gates.
            </p>
          </div>
          <div className="flex items-center gap-6">
            <div>
              <div className="font-mono text-2xl font-bold text-slate-900">6</div>
              <div className="text-xs text-slate-500">AI employees</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-blue-700">96–158</div>
              <div className="text-xs text-slate-500">hrs saved / mo</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-emerald-700">₹6.1–13.7 L</div>
              <div className="text-xs text-slate-500">rework saved / mo</div>
            </div>
          </div>
        </div>
      </div>

      {/* Latest Run Output Toast Card */}
      {lastRunOutput && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-blue-900">
            <CheckCircle2 className="h-4 w-4 text-blue-700" />
            {lastRunOutput.agent_name} completed live scan — {lastRunOutput.summary}
          </div>
          <ul className="mt-2 space-y-1 pl-6 text-xs text-blue-900/80 list-disc">
            {lastRunOutput.findings.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 6 Agent Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((a) => (
          <div
            key={a.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{a.name}</h2>
                    <div className="text-[11px] text-slate-400">Last run: {a.last_run_at}</div>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  {a.status}
                </span>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-600">{a.role}</p>

              <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-800">Trigger:</span> {a.trigger_desc}
              </div>

              <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
                {a.capabilities.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500">
                <strong className="text-slate-700">Latest:</strong> {a.last_summary}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
              <div className="text-[11px] text-slate-500">
                <div className="font-mono font-semibold text-slate-800">{a.inr_saved_range}</div>
                <div>{a.hours_saved_range}</div>
              </div>
              <button
                disabled={runningId === a.id}
                onClick={() => handleRun(a.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-40"
              >
                {runningId === a.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Run now
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Human-in-the-Loop Guardrails */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <Shield className="h-4 w-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">
            Human-in-the-Loop RFT Guardrails
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {guardrails.map((g, i) => (
            <div
              key={i}
              className="rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
            >
              {g}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
