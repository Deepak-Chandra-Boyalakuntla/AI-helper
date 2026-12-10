import React, { useEffect, useState } from 'react';
import { CheckCircle2, Play, ShieldAlert, Trash2, Truck } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { DisasterMap } from '../components/DisasterMap';
import { StatusBadge } from '../components/StatusBadge';

export const AdminCommandCentrePage: React.FC = () => {
  const { user, t, addToast, lastEventTick } = useApp();
  const [analytics, setAnalytics] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [mapIncidents, setMapIncidents] = useState<any[]>([]);
  const [shelters, setShelters] = useState<any[]>([]);
  const [resources, setResources] = useState<any>(null);
  const [comms, setComms] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);

  const loadAll = async () => {
    try {
      const [an, inc, mInc, mSh, mRes, cm, act] = await Promise.all([
        apiRequest('/api/analytics'),
        apiRequest('/api/incidents'),
        apiRequest('/api/map/incidents'),
        apiRequest('/api/map/shelters'),
        apiRequest('/api/map/resources'),
        apiRequest('/api/communications'),
        apiRequest('/api/agents/activity?limit=10'),
      ]);
      setAnalytics(an);
      setIncidents(inc.items || []);
      setMapIncidents(mInc.items || []);
      setShelters(mSh.items || []);
      setResources(mRes);
      setComms(cm.items || []);
      setLogs(act.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [lastEventTick]);

  const approveDispatch = async (commId: number) => {
    try {
      await apiRequest(`/api/communications/${commId}/approve`, { method: 'POST' });
      addToast('Simulated dispatch approved & WhatsApp status updated!', 'success');
      loadAll();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const verifyIncident = async (id: number) => {
    try {
      await apiRequest(`/api/incidents/${id}/verify`, { method: 'POST' });
      addToast('Incident verified!', 'success');
      loadAll();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const k = analytics?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('navAdmin')}</h1>
          <p className="text-xs text-slate-400">
            Unified command view backed by FastAPI + persistent SQLite/PostgreSQL database.
          </p>
        </div>
        <button onClick={loadAll} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs">
          Sync Command Data
        </button>
      </div>

      {!user && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          {t('noAuthWarning')}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Total Incidents', val: k.total_incidents ?? 0 },
          { label: 'Active Emergencies', val: k.active_emergencies ?? 0 },
          { label: 'Pending Verification', val: k.pending_reports ?? 0 },
          { label: 'Active Warnings', val: k.active_warnings ?? 0 },
          { label: 'Inventory Shortages', val: k.inventory_shortages ?? 0 },
          { label: 'Relief Orders', val: k.relief_orders_total ?? 0 },
          { label: 'Vehicles Available', val: `${k.vehicles_available ?? 0}/${k.vehicles_total ?? 0}` },
          { label: 'Shelter Occupancy', val: `${k.shelter_occupancy ?? 0}/${k.shelter_capacity ?? 0}` },
          { label: 'Pending Approvals', val: k.pending_dispatch_approvals ?? 0 },
          { label: 'AI Agent Runs', val: k.agent_executions ?? 0 },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] text-slate-400">{c.label}</div>
            <div className="text-xl font-bold text-white mt-1">{c.val}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="font-bold text-sm">Live Command Map</div>
          <DisasterMap incidents={mapIncidents} shelters={shelters} resources={resources} heightClass="h-[380px]" />
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 overflow-y-auto max-h-[450px]">
          <div className="font-bold text-sm">Dispatch Approval Queue (Human-in-the-Loop)</div>
          {comms.length === 0 && <div className="text-xs text-slate-500">No communication briefs queued.</div>}
          {comms.map((c) => (
            <div key={c.id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-400">{c.report_code}</span>
                <StatusBadge value={c.status} />
              </div>
              <div className="font-semibold text-white">{c.target_organization}</div>
              <div className="text-slate-400">
                {c.payload?.hazard_type?.toUpperCase()} • {c.payload?.location}
              </div>
              {c.status === 'Awaiting Authorisation' && (
                <button
                  onClick={() => approveDispatch(c.id)}
                  className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  Approve Simulated Dispatch
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="font-bold text-sm">Recent Incidents & Quick Verification</div>
          <div className="space-y-2 max-h-[320px] overflow-y-auto">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-bold text-cyan-400">
                    {inc.report_code} ({inc.original_language?.toUpperCase()}) — {inc.hazard_type.toUpperCase()}
                  </div>
                  <div className="text-white truncate">{inc.translated_text}</div>
                  <div className="text-slate-400 text-[11px]">{inc.location?.name}</div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <StatusBadge value={inc.status} />
                  {inc.verification_state !== 'verified' && (
                    <button
                      onClick={() => verifyIncident(inc.id)}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                    >
                      Verify
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="font-bold text-sm">Latest AI Agent Activity</div>
          <div className="space-y-2 max-h-[320px] overflow-y-auto">
            {logs.map((l) => (
              <div key={l.id} className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{l.agent_name}</span>
                  <span className="text-[11px] text-slate-400">{l.duration_ms}ms</span>
                </div>
                <div className="text-slate-400 mt-0.5">{l.reasoning}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const RescueTeamDashboardPage: React.FC = () => {
  const { addToast, lastEventTick } = useApp();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<Record<number, string>>({});

  const load = async () => {
    try {
      const [inc, veh] = await Promise.all([apiRequest('/api/incidents'), apiRequest('/api/vehicles')]);
      setIncidents(inc.items || []);
      setVehicles(veh.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [lastEventTick]);

  const assignVehicle = async (incidentId: number) => {
    const vId = selectedVehicle[incidentId] || vehicles.find((v) => v.status === 'Available')?.id;
    try {
      await apiRequest(`/api/incidents/${incidentId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ vehicle_id: vId ? Number(vId) : null, notes: 'Assigned from Rescue Team Ops' }),
      });
      addToast('Rescue team & simulated vehicle assigned!', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const updateStatus = async (incidentId: number, status: string) => {
    try {
      await apiRequest(`/api/incidents/${incidentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      addToast(`Incident updated to ${status}`, 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-orange-400" />
          Rescue Team Field Operations Dashboard
        </h1>
        <p className="text-xs text-slate-400">
          Assign simulated rescue boats/vehicles, update field response status, and coordinate survivor evacuation.
        </p>
      </div>

      <div className="grid gap-4">
        {incidents.map((inc) => (
          <div key={inc.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-cyan-400">{inc.report_code}</span>
                  <StatusBadge value={inc.hazard_type} />
                  <StatusBadge value={inc.urgency} />
                  <StatusBadge value={inc.status} />
                </div>
                <div className="font-semibold text-white mt-1">{inc.title}</div>
                <div className="text-xs text-slate-400">{inc.translated_text}</div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedVehicle[inc.id] || ''}
                  onChange={(e) => setSelectedVehicle({ ...selectedVehicle, [inc.id]: e.target.value })}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs"
                >
                  <option value="">Auto-pick Available Vehicle</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vehicle_code} ({v.vehicle_type} - {v.status})
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => assignVehicle(inc.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                >
                  <Truck className="w-3.5 h-3.5" /> Assign Rescue
                </button>
                <button
                  onClick={() => updateStatus(inc.id, 'in_progress')}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                >
                  In Progress
                </button>
                <button
                  onClick={() => updateStatus(inc.id, 'resolved')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Resolve
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const IncidentManagementPage: React.FC = () => {
  const { addToast, lastEventTick } = useApp();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);

  const load = async () => {
    try {
      const res = await apiRequest(`/api/incidents${search ? `?search=${encodeURIComponent(search)}` : ''}`);
      setIncidents(res.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [lastEventTick]);

  const runAgentsOnIncident = async (id: number) => {
    try {
      await apiRequest('/api/agents/run', { method: 'POST', body: JSON.stringify({ incident_id: id }) });
      addToast('AI Coordinator ran on incident!', 'success');
      load();
      const updated = await apiRequest(`/api/incidents/${id}`);
      setSelected(updated);
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const verifyInc = async (id: number) => {
    try {
      const updated = await apiRequest(`/api/incidents/${id}/verify`, { method: 'POST' });
      addToast('Incident verified!', 'success');
      setSelected(updated);
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const deleteInc = async (id: number) => {
    try {
      await apiRequest(`/api/incidents/${id}`, { method: 'DELETE' });
      addToast('Incident deleted from database', 'info');
      setSelected(null);
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Incident Management & Timelines</h1>
        <div className="flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search report code or text..."
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs"
          />
          <button onClick={load} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold">
            Filter
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-2.5">
          {incidents.map((inc) => (
            <div
              key={inc.id}
              onClick={() => setSelected(inc)}
              className={`cursor-pointer rounded-xl border p-4 space-y-1.5 transition ${
                selected?.id === inc.id ? 'border-blue-500 bg-slate-900' : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-400 text-xs">
                  {inc.report_code} • {inc.source_channel.toUpperCase()} ({inc.original_language.toUpperCase()})
                </span>
                <div className="flex gap-1.5">
                  <StatusBadge value={inc.urgency} />
                  <StatusBadge value={inc.status} />
                </div>
              </div>
              <div className="font-semibold text-sm text-white">{inc.title}</div>
              <div className="text-xs text-slate-300">EN: {inc.translated_text}</div>
              {inc.original_language !== 'en' && (
                <div className="text-xs text-slate-400">Original: {inc.original_text}</div>
              )}
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4">
          {selected ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-400">{selected.report_code}</span>
                <StatusBadge value={selected.verification_state} />
              </div>
              <div className="text-sm font-bold text-white">{selected.title}</div>
              <div className="text-xs text-slate-300 space-y-1">
                <div>Location: {selected.location?.name}</div>
                <div>Confidence: {Math.round((selected.confidence_score || 0) * 100)}%</div>
                <div>Est. Affected: {selected.affected_population_estimate ?? 'Unknown'}</div>
                <div>Assistance: {selected.assistance_requested || '—'}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => verifyInc(selected.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                </button>
                <button
                  onClick={() => runAgentsOnIncident(selected.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" /> Re-run AI
                </button>
                <button
                  onClick={() => deleteInc(selected.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
              <div className="border-t border-slate-800 pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-300">Incident Timeline</div>
                <div className="space-y-2 max-h-[260px] overflow-y-auto">
                  {(selected.timeline || []).map((tItem: any) => (
                    <div key={tItem.id} className="p-2 rounded bg-slate-950/70 border border-slate-800 text-[11px]">
                      <div className="font-semibold text-white">{tItem.title}</div>
                      <div className="text-slate-400">{tItem.description}</div>
                      <div className="text-slate-500 mt-0.5">By {tItem.actor}</div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-400">Select an incident to inspect details, verify, or view timeline.</div>
          )}
        </div>
      </div>
    </div>
  );
};
