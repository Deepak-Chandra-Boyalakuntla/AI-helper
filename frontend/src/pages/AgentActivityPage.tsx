import React, { useEffect, useState } from 'react';
import { Bot, Play } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export const AgentActivityPage: React.FC = () => {
  const { addToast, lastEventTick } = useApp();
  const [agents, setAgents] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('');
  const [running, setRunning] = useState(false);

  const load = async () => {
    try {
      const [ag, act, inc] = await Promise.all([
        apiRequest('/api/agents'),
        apiRequest('/api/agents/activity?limit=60'),
        apiRequest('/api/incidents'),
      ]);
      setAgents(ag.items || []);
      setLogs(act.items || []);
      setIncidents(inc.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [lastEventTick]);

  const triggerOrchestration = async () => {
    setRunning(true);
    try {
      const res = await apiRequest('/api/agents/run', {
        method: 'POST',
        body: JSON.stringify({
          incident_id: selectedIncidentId ? Number(selectedIncidentId) : null,
        }),
      });
      addToast(`Orchestration ${res.run_id} completed (${res.summary.selected_agents.length} agents)`, 'success');
      await load();
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bot className="w-6 h-6 text-cyan-400" />
            Multi-Agent AI Orchestration & Activity ({agents.length} Agents)
          </h1>
          <p className="text-xs text-slate-400">
            Central Emergency Command Coordinator + 21 specialized agents with real DB-logged execution traces and rule-based fallback.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedIncidentId}
            onChange={(e) => setSelectedIncidentId(e.target.value)}
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs"
          >
            <option value="">General System Readiness Run</option>
            {incidents.map((i) => (
              <option key={i.id} value={i.id}>
                {i.report_code} — {i.hazard_type.toUpperCase()}
              </option>
            ))}
          </select>
          <button
            onClick={triggerOrchestration}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" /> {running ? 'Orchestrating...' : 'Run AI Coordinator'}
          </button>
        </div>
      </div>

      {/* 22 Agents Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {agents.map((a) => (
          <div
            key={a.id}
            className={`rounded-xl border p-3.5 space-y-1.5 ${
              a.agent_key === 'command_coordinator'
                ? 'border-cyan-500/50 bg-cyan-950/20 sm:col-span-2 lg:col-span-4'
                : 'border-slate-800 bg-slate-900/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-xs text-white">{a.name}</span>
              <StatusBadge value={a.status} />
            </div>
            <div className="text-[11px] text-cyan-400">{a.role_title} • {a.category}</div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{a.description}</p>
            <div className="text-[10px] text-slate-500 pt-1">Total DB Runs: {a.total_runs}</div>
          </div>
        ))}
      </div>

      {/* Execution Logs */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="font-bold text-sm">Recent Agent Execution Logs (Persisted in DB)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-3">Run ID</th>
                <th className="py-2 pr-3">Agent</th>
                <th className="py-2 pr-3">Mode</th>
                <th className="py-2 pr-3">Duration</th>
                <th className="py-2 pr-3">Reasoning & Output</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 font-mono text-[11px] text-cyan-400">{l.run_id}</td>
                  <td className="py-2 pr-3 font-medium text-white">{l.agent_name}</td>
                  <td className="py-2 pr-3"><StatusBadge value={l.mode} /></td>
                  <td className="py-2 pr-3 text-slate-400">{l.duration_ms} ms</td>
                  <td className="py-2 pr-3 text-slate-300">{l.reasoning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
