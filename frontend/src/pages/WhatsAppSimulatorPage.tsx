import React, { useEffect, useState } from 'react';
import { CheckCheck, CloudOff, MapPin, MessageSquare, Send } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';

export const WhatsAppSimulatorPage: React.FC = () => {
  const { addToast, lastEventTick, isOnline } = useApp();
  const [phone, setPhone] = useState('+91-98888-77777');
  const [messages, setMessages] = useState<any[]>([]);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [inputText, setInputText] = useState('');
  const [simLat, setSimLat] = useState(16.5015);
  const [simLng, setSimLng] = useState(80.6392);
  const [sending, setSending] = useState(false);

  const loadMessages = async () => {
    try {
      const res = await apiRequest(`/api/whatsapp/messages?phone=${encodeURIComponent(phone)}`);
      setMessages(res.items || []);
      setCloudConnected(Boolean(res.cloud_api_connected));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMessages();
  }, [phone, lastEventTick]);

  const sendMessage = async (payload: any) => {
    if (!isOnline) {
      addToast('WhatsApp messaging requires internet connectivity. Use Report or Offline Hub instead.', 'error');
      return;
    }
    setSending(true);
    try {
      const res = await apiRequest('/api/whatsapp/simulator', {
        method: 'POST',
        body: JSON.stringify({ phone, ...payload }),
      });
      if (res.created_report_code) {
        addToast(`WhatsApp created Incident ${res.created_report_code} in DB!`, 'success');
      }
      await loadMessages();
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const text = inputText.trim();
    setInputText('');
    sendMessage({ message_type: 'text', text });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-emerald-400" />
            WhatsApp Emergency Simulator & Cloud Webhook
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Connected to the exact same backend & SQLite/PostgreSQL database as web reports.{' '}
            <span className="text-amber-400 font-semibold">
              {cloudConnected ? 'WhatsApp Business Cloud API Connected' : 'SIMULATOR MODE (Cloud API credentials not configured)'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-400">Session Phone:</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 w-44"
          />
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200 flex items-center gap-2">
          <CloudOff className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>WhatsApp messages require connectivity and cannot be sent offline. Switch to Offline Emergency Mode or Report Emergency to queue a local report in IndexedDB.</span>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Guided E2E Demo Controls */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="text-sm font-bold text-white">End-to-End Demo Quick Actions</div>
          <p className="text-xs text-slate-400">
            Click step-by-step to demonstrate the complete Telugu flood emergency workflow:
          </p>
          <div className="space-y-2">
            <button
              onClick={() => sendMessage({ message_type: 'text', text: 'HI' })}
              disabled={sending}
              className="w-full text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
            >
              1. Send "HI" (Welcome & Menu)
            </button>
            <button
              onClick={() => sendMessage({ message_type: 'text', text: 'Telugu' })}
              disabled={sending}
              className="w-full text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
            >
              2. Select Language: "Telugu"
            </button>
            <button
              onClick={() => sendMessage({ message_type: 'text', text: '1' })}
              disabled={sending}
              className="w-full text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
            >
              3. Choose Menu "1" (Report Emergency)
            </button>
            <button
              onClick={() =>
                sendMessage({
                  message_type: 'text',
                  text: 'మా కాలనీలో వరద నీరు ఇళ్లలోకి వస్తోంది, బోటు సహాయం కావాలి.',
                })
              }
              disabled={sending}
              className="w-full text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
            >
              4. Report Flood in Telugu
            </button>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 space-y-2">
              <div className="text-[11px] text-slate-400">Simulated Affected Coordinates:</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.0001"
                  value={simLat}
                  onChange={(e) => setSimLat(Number(e.target.value))}
                  className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                />
                <input
                  type="number"
                  step="0.0001"
                  value={simLng}
                  onChange={(e) => setSimLng(Number(e.target.value))}
                  className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs"
                />
              </div>
              <button
                onClick={() => sendMessage({ message_type: 'location', latitude: simLat, longitude: simLng })}
                disabled={sending}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
              >
                <MapPin className="w-3.5 h-3.5" /> 5. Share Simulated Location
              </button>
            </div>
            <button
              onClick={() => sendMessage({ message_type: 'text', text: 'YES', confirm_location: true })}
              disabled={sending}
              className="w-full text-left px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              6. Confirm Affected Location ("YES") & Run AI Agents
            </button>
            <button
              onClick={() => sendMessage({ message_type: 'text', text: '6' })}
              disabled={sending}
              className="w-full text-left px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
            >
              7. Check Report Status ("6")
            </button>
          </div>
        </div>

        {/* WhatsApp Chat Window */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900 flex flex-col h-[600px] overflow-hidden">
          <div className="bg-emerald-900/40 border-b border-slate-800 px-4 py-3 flex items-center justify-between">
            <div>
              <div className="font-bold text-sm text-white">ResQNet AI WhatsApp Assistant</div>
              <div className="text-[11px] text-emerald-300">
                {cloudConnected ? 'Live Cloud API' : 'Simulated WhatsApp Webhook (/api/whatsapp/simulator)'}
              </div>
            </div>
            <button onClick={loadMessages} className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700">
              Refresh
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/70">
            {messages.length === 0 && (
              <div className="text-center text-xs text-slate-500 py-12">
                No messages yet for {phone}. Send "HI" to begin!
              </div>
            )}
            {messages.map((m) => {
              const inbound = m.direction === 'inbound';
              return (
                <div key={m.id} className={`flex ${inbound ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap shadow ${
                      inbound
                        ? 'bg-emerald-700/80 text-white rounded-br-none'
                        : 'bg-slate-800 text-slate-100 rounded-bl-none border border-slate-700'
                    }`}
                  >
                    <div>{m.raw_text}</div>
                    {m.shared_lat != null && (
                      <div className="mt-1 text-[10px] text-cyan-200 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {m.shared_lat}, {m.shared_lng}
                      </div>
                    )}
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
                      <span>{m.language?.toUpperCase()}</span>
                      {inbound && <CheckCheck className="w-3 h-3" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="p-3 border-t border-slate-800 flex gap-2 bg-slate-900">
            <input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type a WhatsApp message (HI, Telugu, Hindi, 1..6, emergency text)..."
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
