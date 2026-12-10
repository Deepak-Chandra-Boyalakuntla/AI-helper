import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapIncident {
  id: number;
  report_code: string;
  title: string;
  hazard_type: string;
  urgency: string;
  status: string;
  verification_state: string;
  is_simulated: boolean;
  latitude: number;
  longitude: number;
  location_name: string;
  confirmed_by_user: boolean;
  affected_population_estimate?: number;
}

export interface MapShelter {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  capacity: number;
  occupancy: number;
  available_beds: number;
  status: string;
  is_simulated: boolean;
}

export interface MapResources {
  warehouses: any[];
  vehicles: any[];
  road_closures: any[];
  routes: any[];
}

interface DisasterMapProps {
  incidents?: MapIncident[];
  shelters?: MapShelter[];
  resources?: MapResources;
  heightClass?: string;
  center?: [number, number];
  zoom?: number;
  onSelectIncident?: (inc: MapIncident) => void;
  onPickLocation?: (lat: number, lng: number) => void;
  pickedCoords?: [number, number] | null;
}

const URGENCY_COLORS: Record<string, string> = {
  critical: '#ef4444',
  high: '#f97316',
  medium: '#f59e0b',
  low: '#38bdf8',
};

export const DisasterMap: React.FC<DisasterMapProps> = ({
  incidents = [],
  shelters = [],
  resources,
  heightClass = 'h-[480px]',
  center = [16.512, 80.635],
  zoom = 12,
  onSelectIncident,
  onPickLocation,
  pickedCoords,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (e: L.LeafletMouseEvent) => {
      if (onPickLocation) {
        onPickLocation(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
      }
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onPickLocation]);

  useEffect(() => {
    const group = layerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    // Incidents + affected zones
    incidents.forEach((inc) => {
      const color = URGENCY_COLORS[inc.urgency] || '#f59e0b';
      L.circle([inc.latitude, inc.longitude], {
        radius: inc.urgency === 'critical' ? 1200 : 800,
        color,
        fillColor: color,
        fillOpacity: 0.14,
        weight: 1.5,
      }).addTo(group);

      const marker = L.circleMarker([inc.latitude, inc.longitude], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(group);

      marker.bindPopup(
        `<div style="min-width:190px;color:#0f172a">
          <strong>${inc.report_code}</strong> (${inc.hazard_type.toUpperCase()})<br/>
          <span>${inc.title}</span><br/>
          <small>Urgency: <b>${inc.urgency}</b> | Status: ${inc.status}</small><br/>
          <small>${inc.is_simulated ? 'SIMULATED / DEMO' : 'Reported'} | ${inc.confirmed_by_user ? 'Location Confirmed' : 'Unconfirmed'}</small>
        </div>`
      );
      if (onSelectIncident) {
        marker.on('click', () => onSelectIncident(inc));
      }
    });

    // Shelters
    shelters.forEach((sh) => {
      const m = L.circleMarker([sh.latitude, sh.longitude], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 0.9,
      }).addTo(group);
      m.bindPopup(
        `<div style="color:#0f172a">
          <strong>Shelter: ${sh.name}</strong><br/>
          <small>Beds Free: ${sh.available_beds}/${sh.capacity} | ${sh.is_simulated ? 'SIMULATED' : 'Live'}</small>
        </div>`
      );
    });

    // Warehouses
    resources?.warehouses?.forEach((w) => {
      const m = L.circleMarker([w.latitude, w.longitude], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#6366f1',
        fillOpacity: 0.95,
      }).addTo(group);
      m.bindPopup(
        `<div style="color:#0f172a"><strong>Warehouse (${w.code})</strong><br/><small>${w.name}</small></div>`
      );
    });

    // Vehicles
    resources?.vehicles?.forEach((v) => {
      const m = L.circleMarker([v.latitude, v.longitude], {
        radius: 6,
        color: '#0f172a',
        weight: 2,
        fillColor: '#06b6d4',
        fillOpacity: 0.95,
      }).addTo(group);
      m.bindPopup(
        `<div style="color:#0f172a"><strong>${v.vehicle_code} (${v.vehicle_type})</strong><br/><small>Status: ${v.status} | ${v.is_simulated ? 'SIMULATED VEHICLE' : ''}</small></div>`
      );
    });

    // Road closures
    resources?.road_closures?.forEach((rc) => {
      if (rc.lat && rc.lng) {
        const m = L.circleMarker([rc.lat, rc.lng], {
          radius: 7,
          color: '#fef2f2',
          weight: 2,
          fillColor: '#e11d48',
          fillOpacity: 0.95,
        }).addTo(group);
        m.bindPopup(`<div style="color:#0f172a"><strong>Road Closure</strong><br/><small>${rc.road}: ${rc.reason}</small></div>`);
      }
    });

    // Recommended Routes
    resources?.routes?.forEach((r) => {
      if (Array.isArray(r.waypoints) && r.waypoints.length >= 2) {
        L.polyline(r.waypoints, {
          color: '#3b82f6',
          weight: 3,
          dashArray: '6 6',
        })
          .bindPopup(`<div style="color:#0f172a"><strong>Route ${r.route_code}</strong><br/><small>${r.origin_name} → ${r.dest_name}</small></div>`)
          .addTo(group);
      }
    });

    // Picked coordinate marker
    if (pickedCoords) {
      L.circleMarker(pickedCoords, {
        radius: 9,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#ec4899',
        fillOpacity: 1,
      })
        .bindPopup(`<div style="color:#0f172a"><strong>Selected Location</strong><br/><small>${pickedCoords[0]}, ${pickedCoords[1]}</small></div>`)
        .addTo(group);
    }
  }, [incidents, shelters, resources, pickedCoords, onSelectIncident]);

  return (
    <div className="space-y-2">
      <div ref={containerRef} className={`${heightClass} w-full rounded-xl border border-slate-700/60 overflow-hidden`} />
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 px-1">
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Critical/High Incident</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Medium Incident</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Shelter</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Warehouse</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-cyan-500" /> Simulated Vehicle</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Road Closure</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-blue-500" /> Safe Route</span>
      </div>
    </div>
  );
};
