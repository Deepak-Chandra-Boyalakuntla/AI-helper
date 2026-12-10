import React, { useEffect, useState } from 'react';
import { Activity, CloudOff, CloudRain, Map as MapIcon, Search } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { loadOperationalSnapshot } from '../services/offlineSafetyCache';
import { DisasterMap, MapIncident } from '../components/DisasterMap';
import { StatusBadge } from '../components/StatusBadge';

export const DisasterMapPage: React.FC = () => {
  const { lastEventTick } = useApp();
  const [incidents, setIncidents] = useState<MapIncident[]>([]);
  const [shelters, setShelters] = useState<any[]>([]);
  const [resources, setResources] = useState<any>(null);
  const [hazardFilter, setHazardFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<MapIncident | null>(null);

  const loadMap = async () => {
    try {
      const [incR, shR, resR] = await Promise.all([
        apiRequest('/api/map/incidents'),
        apiRequest('/api/map/shelters'),
        apiRequest('/api/map/resources'),
      ]);
      setIncidents(incR.items || []);
      setShelters(shR.items || []);
      setResources(resR);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMap();
  }, [lastEventTick]);

  const filtered = incidents.filter((i) => {
    if (hazardFilter !== 'all' && i.hazard_type !== hazardFilter) return false;
    if (search && !`${i.report_code} ${i.title} ${i.location_name}`.toLowerCase().includes(search.toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <MapIcon className="w-6 h-6 text-blue-400" />
            Interactive Multi-Hazard Disaster Map
          </h1>
          <p className="text-xs text-slate-400">
            OpenStreetMap + Leaflet visualization of reported incidents, shelters, warehouses, simulated vehicles, and road closures.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or area..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs"
            />
          </div>
          <select
            value={hazardFilter}
            onChange={(e) => setHazardFilter(e.target.value)}
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs"
          >
            <option value="all">All Hazards</option>
            <option value="flood">Flood</option>
            <option value="cyclone">Cyclone</option>
            <option value="fire">Fire</option>
            <option value="earthquake">Earthquake</option>
            <option value="landslide">Landslide</option>
          </select>
        </div>
      </div>

      <div className="grid lg:grid-cols-4 gap-4">
        <div className="lg:col-span-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
          <DisasterMap
            incidents={filtered}
            shelters={shelters}
            resources={resources}
            heightClass="h-[540px]"
            onSelectIncident={(inc) => setSelected(inc)}
          />
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 overflow-y-auto max-h-[580px]">
          <div className="text-sm font-bold text-white">Incident Inspector</div>
          {selected ? (
            <div className="p-3 rounded-lg bg-slate-950/70 border border-blue-500/40 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-400">{selected.report_code}</span>
                <StatusBadge value={selected.urgency} />
              </div>
              <div className="font-semibold text-white">{selected.title}</div>
              <div className="text-slate-400">{selected.location_name}</div>
              <div className="text-slate-400">
                Coords: {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <StatusBadge value={selected.status} />
                <StatusBadge value={selected.is_simulated ? 'simulated' : 'official'} />
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Click any map marker or select an incident below.</p>
          )}

          <div className="text-xs font-semibold text-slate-300 pt-2">Plotted Incidents ({filtered.length})</div>
          <div className="space-y-2">
            {filtered.map((inc) => (
              <button
                key={inc.id}
                onClick={() => setSelected(inc)}
                className="w-full text-left p-2.5 rounded-lg bg-slate-950/50 hover:bg-slate-800 border border-slate-800 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-cyan-400">{inc.report_code}</span>
                  <StatusBadge value={inc.urgency} />
                </div>
                <div className="truncate text-slate-200">{inc.title}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LiveMonitoringPage: React.FC = () => {
  const { lastEventTick, isOnline } = useApp();
  const [weather, setWeather] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);

  const load = async () => {
    if (!isOnline) {
      const snap = loadOperationalSnapshot();
      if (snap) setAlerts(snap.alerts || []);
      return;
    }
    try {
      const [w, a, i] = await Promise.all([
        apiRequest('/api/weather'),
        apiRequest('/api/alerts'),
        apiRequest('/api/incidents'),
      ]);
      setWeather(w);
      setAlerts(a.items || []);
      setIncidents(i.items || []);
    } catch {
      const snap = loadOperationalSnapshot();
      if (snap) setAlerts(snap.alerts || []);
    }
  };

  useEffect(() => {
    load();
  }, [lastEventTick, isOnline]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Activity className="w-6 h-6 text-emerald-400" />
            Live Multi-Hazard Monitoring Dashboard
          </h1>
          <p className="text-xs text-slate-400">
            Weather telemetry, seismic observation status, active warnings, and incoming incident stream.
          </p>
        </div>
        <button onClick={load} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs">
          Refresh Feeds
        </button>
      </div>

      {!isOnline && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-center gap-2">
          <CloudOff className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <span>Real-time weather monitoring, live map updates, and live incident streaming require connectivity. Showing last cached alerts where available.</span>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="font-bold text-sm flex items-center gap-2">
              <CloudRain className="w-4 h-4 text-cyan-400" /> Meteorology Snapshot
            </div>
            <StatusBadge value={weather?.weather?.mode || 'simulated'} />
          </div>
          <div className="text-xs text-slate-400">Source: {weather?.weather?.source}</div>
          <div className="grid grid-cols-3 gap-3 pt-2 text-center">
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Temp</div>
              <div className="text-lg font-bold">{weather?.weather?.temperature_c ?? '—'} °C</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Rainfall</div>
              <div className="text-lg font-bold">{weather?.weather?.rain_mm ?? '—'} mm</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Wind</div>
              <div className="text-lg font-bold">{weather?.weather?.wind_speed_kmh ?? '—'} km/h</div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="font-bold text-sm">Seismic Monitoring Policy</div>
            <StatusBadge value={weather?.seismic?.mode || 'simulated'} />
          </div>
          <div className="text-xs text-slate-400">Source: {weather?.seismic?.source}</div>
          <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 p-3 rounded-lg">
            {weather?.seismic?.note || 'Earthquakes cannot be accurately predicted by AI. Only observational data and preparedness guidance are shown.'}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <h2 className="font-bold text-sm">Active Alerts ({alerts.length})</h2>
          <div className="space-y-2.5">
            {alerts.map((a) => (
              <div key={a.id} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{a.title}</span>
                  <div className="flex gap-1.5">
                    <StatusBadge value={a.source_type} />
                    <StatusBadge value={a.severity} />
                  </div>
                </div>
                <p className="text-slate-300">{a.message}</p>
                <div className="text-[11px] text-slate-500">{a.source_name} • {a.area_name}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <h2 className="font-bold text-sm">Recent Incidents ({incidents.length})</h2>
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-400">{inc.report_code} • {inc.hazard_type.toUpperCase()}</span>
                  <div className="flex gap-1.5">
                    <StatusBadge value={inc.urgency} />
                    <StatusBadge value={inc.status} />
                  </div>
                </div>
                <div className="text-white font-medium">{inc.title}</div>
                <div className="text-slate-400">{inc.translated_text}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
