import React, { useState } from 'react';
import { Bot, CloudOff, Send, ShieldCheck } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import {
  loadOperationalSnapshot,
  OFFLINE_SAFETY_GUIDES,
  OFFICIAL_HELPLINES,
} from '../services/offlineSafetyCache';

export const AssistantPage: React.FC = () => {
  const { language, addToast, isOnline } = useApp();
  const [question, setQuestion] = useState('');
  const [hazardFocus, setHazardFocus] = useState('flood');
  const [history, setHistory] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const buildOfflineReply = (q: string, topic: string) => {
    const lower = q.toLowerCase();
    let matched = OFFLINE_SAFETY_GUIDES.find((g) => g.hazard === topic) || OFFLINE_SAFETY_GUIDES[0];
    for (const g of OFFLINE_SAFETY_GUIDES) {
      if (lower.includes(g.hazard)) {
        matched = g;
        break;
      }
    }
    const snap = loadOperationalSnapshot();
    return {
      source_label: `OFFLINE CACHED SAFETY GUIDANCE (${matched.sourceNote}) — Online AI services require connectivity`,
      reply: matched.steps[language].join(' '),
      checklist: OFFICIAL_HELPLINES.map((h) => `${h.label}: ${h.number}`),
      open_shelters: snap?.shelters?.slice(0, 3) || [],
    };
  };

  const askAssistant = async (promptText?: string, overrideTopic?: string) => {
    const q = (promptText ?? question).trim();
    const topic = overrideTopic || hazardFocus;
    if (!q) return;
    setBusy(true);
    if (!promptText) setQuestion('');
    setHistory((prev) => [...prev, { role: 'user', text: q }]);

    if (!isOnline) {
      setHistory((prev) => [...prev, { role: 'assistant', data: buildOfflineReply(q, topic) }]);
      setBusy(false);
      return;
    }

    try {
      const res = await apiRequest('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({ message: q, language, hazard_focus: topic }),
      });
      setHistory((prev) => [...prev, { role: 'assistant', data: res }]);
    } catch (err: any) {
      if (err instanceof TypeError || String(err?.message).includes('Failed to fetch') || !navigator.onLine) {
        setHistory((prev) => [...prev, { role: 'assistant', data: buildOfflineReply(q, topic) }]);
      } else {
        addToast(err.message, 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Bot className="w-6 h-6 text-violet-400" />
          Multilingual AI Personal Safety Assistant
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Provides preparedness instructions, hazard safety steps, open shelters, and official helplines in English, Telugu, and Hindi.
        </p>
      </div>

      {!isOnline && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-center gap-2">
          <CloudOff className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>
            Offline Mode: Online AI services are unavailable. Responses below use locally cached multilingual emergency safety instructions and last-known shelter snapshots.
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {['flood', 'cyclone', 'fire', 'earthquake', 'general'].map((h) => (
          <button
            key={h}
            onClick={() => {
              setHazardFocus(h);
              askAssistant(`What should I do to stay safe during a ${h}?`, h);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
              hazardFocus === h
                ? 'bg-violet-600 border-violet-500 text-white'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {h.toUpperCase()} Safety Guide
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4 min-h-[380px] flex flex-col justify-between">
        <div className="space-y-3 overflow-y-auto max-h-[450px]">
          {history.length === 0 && (
            <div className="text-xs text-slate-400 p-4 rounded-lg bg-slate-950/60 border border-slate-800">
              Ask any preparedness question in English, Telugu, or Hindi (or click a quick hazard button above).
            </div>
          )}
          {history.map((item, idx) =>
            item.role === 'user' ? (
              <div key={idx} className="flex justify-end">
                <div className="bg-blue-600 text-white px-3.5 py-2 rounded-xl text-xs max-w-[80%]">{item.text}</div>
              </div>
            ) : (
              <div key={idx} className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-violet-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {item.data.source_label}
                </div>
                <p className="text-slate-100 leading-relaxed">{item.data.reply}</p>
                <div className="grid sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="font-semibold text-slate-300 mb-1">Checklist & Official Helplines</div>
                    <ul className="list-disc list-inside text-slate-400 space-y-0.5">
                      {(item.data.checklist || []).map((c: string, i: number) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="font-semibold text-slate-300 mb-1">Verified/Cached Shelters</div>
                    <ul className="text-slate-400 space-y-0.5">
                      {(item.data.open_shelters || []).map((s: any) => (
                        <li key={s.id}>{s.name} ({s.available_beds} beds free)</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAssistant();
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about flood evacuation, emergency kit, shelters, or alerts..."
            className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> Ask
          </button>
        </form>
      </div>
    </div>
  );
};
