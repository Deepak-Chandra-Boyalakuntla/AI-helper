import React, { useEffect, useState } from 'react';
import { Navigation, Truck } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { DisasterMap } from '../components/DisasterMap';
import { StatusBadge } from '../components/StatusBadge';

export const VehicleTrackingPage: React.FC = () => {
  const { addToast } = useApp();
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [form, setForm] = useState({ vehicle_code: '', name: '', vehicle_type: 'Rescue Boat', current_lat: 16.5193, current_lng: 80.6305 });

  const load = async () => {
    try {
      const res = await apiRequest('/api/vehicles');
      setVehicles(res.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/vehicles', {
        method: 'POST',
        body: JSON.stringify({ ...form, is_simulated: true }),
      });
      setForm({ ...form, vehicle_code: '', name: '' });
      addToast('Simulated vehicle added', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const updateVehicleStatus = async (v: any, status: string) => {
    try {
      await apiRequest(`/api/vehicles/${v.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, delivery_status: `${status} (Simulated)` }),
      });
      addToast(`Updated ${v.vehicle_code} -> ${status}`, 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Truck className="w-6 h-6 text-cyan-400" />
          Fleet & Vehicle Tracking (Simulated Positions)
        </h1>
        <p className="text-xs text-slate-400">
          All vehicle coordinates and travel states below are clearly labeled SIMULATED; no fake live GPS telemetry is claimed.
        </p>
      </div>

      <form onSubmit={addVehicle} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid sm:grid-cols-5 gap-3 items-end">
        <input placeholder="Code (e.g. RB-05)" value={form.vehicle_code} onChange={(e) => setForm({ ...form, vehicle_code: e.target.value })} required className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <input placeholder="Vehicle Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <select value={form.vehicle_type} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs">
          <option value="Rescue Boat">Rescue Boat</option>
          <option value="Relief Truck">Relief Truck</option>
          <option value="Medical Van">Medical Van</option>
          <option value="Fire Tender">Fire Tender</option>
        </select>
        <input type="number" step="0.0001" value={form.current_lat} onChange={(e) => setForm({ ...form, current_lat: Number(e.target.value) })} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <button type="submit" className="py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold">Add Simulated Vehicle</button>
      </form>

      <div className="grid md:grid-cols-2 gap-4">
        {vehicles.map((v) => (
          <div key={v.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-400">{v.vehicle_code} — {v.vehicle_type}</span>
              <div className="flex gap-1.5">
                <StatusBadge value={v.status} />
                {v.is_simulated && <StatusBadge value="simulated" />}
              </div>
            </div>
            <div className="font-semibold text-white text-sm">{v.name}</div>
            <div className="text-slate-400">
              Coords: {v.current_lat.toFixed(4)}, {v.current_lng.toFixed(4)} • {v.delivery_status}
            </div>
            {v.destination_name && <div className="text-emerald-300">Destination: {v.destination_name}</div>}
            <div className="flex gap-2 pt-1">
              {['Available', 'Assigned', 'In Transit'].map((st) => (
                <button
                  key={st}
                  onClick={() => updateVehicleStatus(v, st)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700"
                >
                  Set {st}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const RoutePlanningPage: React.FC = () => {
  const [routes, setRoutes] = useState<any[]>([]);
  const [resources, setResources] = useState<any>(null);

  useEffect(() => {
    Promise.all([apiRequest('/api/routes'), apiRequest('/api/map/resources')])
      .then(([r, res]) => {
        setRoutes(r.items || []);
        setResources(res);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Navigation className="w-6 h-6 text-blue-400" />
          Relief Route Planning & Road Closure Checks
        </h1>
        <p className="text-xs text-slate-400">
          Recommended simulated evacuation and relief supply corridors avoiding flooded or blocked roads.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <DisasterMap resources={resources} heightClass="h-[380px]" />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {routes.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-400">{r.route_code}</span>
              <StatusBadge value="simulated" />
            </div>
            <div className="font-semibold text-white">{r.origin_name} → {r.dest_name}</div>
            <div className="text-slate-300">{r.notes}</div>
            {r.road_closures?.length > 0 && (
              <div className="text-rose-300">
                Blocked Roads Avoided: {r.road_closures.map((c: any) => c.road).join(', ')}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
