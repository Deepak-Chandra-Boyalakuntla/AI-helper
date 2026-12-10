import React, { useEffect, useState } from 'react';
import { CheckCircle2, FlaskConical, PhoneCall, Play } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export const CommunicationCentrePage: React.FC = () => {
  const { addToast, lastEventTick } = useApp();
  const [contacts, setContacts] = useState<any[]>([]);
  const [comms, setComms] = useState<any[]>([]);

  const load = async () => {
    try {
      const [ct, cm] = await Promise.all([apiRequest('/api/emergency-contacts'), apiRequest('/api/communications')]);
      setContacts(ct.items || []);
      setComms(cm.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [lastEventTick]);

  const approve = async (id: number) => {
    try {
      await apiRequest(`/api/communications/${id}/approve`, { method: 'POST' });
      addToast('Simulated dispatch approved & sent!', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <PhoneCall className="w-6 h-6 text-emerald-400" />
          Emergency Communication Centre & Verified Contacts
        </h1>
        <p className="text-xs text-slate-400">
          Real emergency services are NEVER called automatically. Dispatch briefs require Admin authorization and operate in simulated mode for the hackathon.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="font-bold text-sm">Dispatch Approval Queue ({comms.length})</h2>
        <div className="grid md:grid-cols-2 gap-3">
          {comms.map((c) => (
            <div key={c.id} className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-400">{c.report_code} • {c.target_category.toUpperCase()}</span>
                <StatusBadge value={c.status} />
              </div>
              <div className="font-semibold text-white">{c.target_organization}</div>
              <div className="text-slate-400">
                Hazard: {c.payload?.hazard_type} | Urgency: {c.payload?.urgency} | Location: {c.payload?.location}
              </div>
              {c.status === 'Awaiting Authorisation' && (
                <button
                  onClick={() => approve(c.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve Simulated Dispatch
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h2 className="font-bold text-sm">Emergency Contact Directory</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2">Category</th>
                <th className="py-2">Organization</th>
                <th className="py-2">Phone</th>
                <th className="py-2">Jurisdiction</th>
                <th className="py-2">Source & Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {contacts.map((ct) => (
                <tr key={ct.id}>
                  <td className="py-2 uppercase font-semibold text-cyan-400">{ct.category}</td>
                  <td className="py-2 font-medium text-white">{ct.organization_name}</td>
                  <td className="py-2 font-mono">{ct.phone} {ct.alt_phone ? `(${ct.alt_phone})` : ''}</td>
                  <td className="py-2 text-slate-300">{ct.jurisdiction}</td>
                  <td className="py-2 text-slate-400">
                    {ct.source} ({ct.verification_date}) {ct.is_demo ? '• DEMO' : '• Official'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const DisasterSimulationLabPage: React.FC = () => {
  const { addToast } = useApp();
  const [hazard, setHazard] = useState('flood');
  const [area, setArea] = useState('Vijayawada Krishnalanka Basin');
  const [lat, setLat] = useState(16.5015);
  const [lng, setLng] = useState(80.6392);
  const [pop, setPop] = useState(300);
  const [blockedRoads, setBlockedRoads] = useState('Old Canal Underpass, Low Bund Bridge');
  const [shortageItem, setShortageItem] = useState('Thermal Blankets');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<any>(null);

  const runSim = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      const res = await apiRequest('/api/simulations/run', {
        method: 'POST',
        body: JSON.stringify({
          hazard_type: hazard,
          area_name: area,
          latitude: lat,
          longitude: lng,
          affected_population: pop,
          blocked_roads: blockedRoads.split(',').map((s) => s.trim()).filter(Boolean),
          warehouse_shortage_item: shortageItem || null,
        }),
      });
      setResult(res);
      addToast(`Simulation ${res.report_code} completed & persisted!`, 'success');
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FlaskConical className="w-6 h-6 text-amber-400" />
          Disaster Simulation Lab (What-If Scenario Engine)
        </h1>
        <p className="text-xs text-slate-400">
          Creates a clearly marked simulated incident, triggers all AI agents, updates the map, checks inventory shortages, plans bypass routes, and assigns a simulated vehicle.
        </p>
      </div>

      <form onSubmit={runSim} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 grid sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block text-slate-300 mb-1">Simulated Hazard</label>
          <select value={hazard} onChange={(e) => setHazard(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2">
            <option value="flood">Flood</option>
            <option value="fire">Fire</option>
            <option value="cyclone">Cyclone</option>
            <option value="earthquake">Earthquake (Post-event response only)</option>
            <option value="landslide">Landslide</option>
          </select>
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Scenario Area</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">What-If Blocked Roads (comma-separated)</label>
          <input value={blockedRoads} onChange={(e) => setBlockedRoads(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">What-If Warehouse Shortage Item</label>
          <input value={shortageItem} onChange={(e) => setShortageItem(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Affected Population</label>
          <input type="number" value={pop} onChange={(e) => setPop(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-slate-300 mb-1">Lat</label>
            <input type="number" step="0.0001" value={lat} onChange={(e) => setLat(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
          </div>
          <div>
            <label className="block text-slate-300 mb-1">Lng</label>
            <input type="number" step="0.0001" value={lng} onChange={(e) => setLng(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
          </div>
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold"
          >
            <Play className="w-4 h-4" /> {running ? 'Simulating Full Pipeline...' : 'Run End-to-End Disaster Simulation'}
          </button>
        </div>
      </form>

      {result && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-amber-300 text-sm">Simulation Report: {result.report_code} (SIMULATED)</span>
            <StatusBadge value="simulated" />
          </div>
          <div className="text-white">{result.orchestration.summary.situation_report}</div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400">Risk & Agents</div>
              <div className="font-semibold text-white mt-1">
                Risk {result.orchestration.summary.risk_score} • {result.orchestration.summary.selected_agents?.length} agents executed
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400">Vehicle & Route</div>
              <div className="font-semibold text-white mt-1">
                {result.orchestration.summary.recommended_vehicle?.vehicle_code || 'None'} (Simulated)
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="text-slate-400">Shortages Flagged</div>
              <div className="font-semibold text-rose-300 mt-1">
                {result.orchestration.summary.shortages_count} item shortage(s)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
