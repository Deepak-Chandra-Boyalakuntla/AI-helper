import React, { useEffect, useState } from 'react';
import { Tent, Users } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export const ShelterManagementPage: React.FC = () => {
  const { addToast } = useApp();
  const [shelters, setShelters] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', district: 'NTR / Krishna', capacity: 200, latitude: 16.51, longitude: 80.64 });

  const load = async () => {
    try {
      const res = await apiRequest('/api/shelters');
      setShelters(res.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createShelter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/shelters', {
        method: 'POST',
        body: JSON.stringify({ ...form, facilities: ['Drinking Water', 'First Aid'], is_simulated: true }),
      });
      setForm({ ...form, name: '' });
      addToast('Shelter added to database', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const adjustOccupancy = async (s: any, delta: number) => {
    try {
      await apiRequest(`/api/shelters/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ occupancy: Math.max(0, Math.min(s.capacity, s.occupancy + delta)) }),
      });
      addToast(`Updated ${s.name} occupancy`, 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Tent className="w-6 h-6 text-emerald-400" />
          Evacuation Shelter Management
        </h1>
        <p className="text-xs text-slate-400">Monitor capacity, occupancy, facilities, and standby availability.</p>
      </div>

      <form onSubmit={createShelter} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid sm:grid-cols-5 gap-3">
        <input placeholder="Shelter Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="sm:col-span-2 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <input placeholder="District" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <input type="number" min={10} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <button type="submit" className="py-2 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold">Add Shelter</button>
      </form>

      <div className="grid md:grid-cols-2 gap-4">
        {shelters.map((s) => {
          const pct = Math.round((s.occupancy / Math.max(1, s.capacity)) * 100);
          return (
            <div key={s.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white text-sm">{s.name}</span>
                <StatusBadge value={s.is_simulated ? 'simulated' : 'official'} />
              </div>
              <div className="text-slate-400">{s.address} • {s.district}</div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Occupancy: <b>{s.occupancy}/{s.capacity}</b> ({s.available_beds} beds free)</span>
                <div className="flex gap-1.5">
                  <button onClick={() => adjustOccupancy(s, 10)} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700">+10</button>
                  <button onClick={() => adjustOccupancy(s, -10)} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700">-10</button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(s.facilities || []).map((f: string) => (
                  <span key={f} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-300">{f}</span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const VolunteerManagementPage: React.FC = () => {
  const { addToast } = useApp();
  const [volunteers, setVolunteers] = useState<any[]>([]);
  const [form, setForm] = useState({ full_name: '', phone: '', skills: 'First Aid, Telugu', district: 'NTR / Krishna' });

  const load = async () => {
    try {
      const res = await apiRequest('/api/volunteers');
      setVolunteers(res.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const registerVol = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/volunteers', {
        method: 'POST',
        body: JSON.stringify({
          full_name: form.full_name,
          phone: form.phone,
          skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
          district: form.district,
        }),
      });
      setForm({ ...form, full_name: '', phone: '' });
      addToast('Volunteer registered (phone masked for PII protection)', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const toggleStatus = async (v: any) => {
    const next = v.availability === 'Available' ? 'Assigned' : 'Available';
    try {
      await apiRequest(`/api/volunteers/${v.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ availability: next, task_status: next === 'Assigned' ? 'Active Relief Task' : 'Standby' }),
      });
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Users className="w-6 h-6 text-cyan-400" />
          Volunteer Coordination & Registration
        </h1>
        <p className="text-xs text-slate-400">Personal phone numbers are masked automatically in API responses to protect PII.</p>
      </div>

      <form onSubmit={registerVol} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid sm:grid-cols-5 gap-3">
        <input placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <input placeholder="Phone (masked on save)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <input placeholder="Skills (comma-separated)" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <input placeholder="District" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs" />
        <button type="submit" className="py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold">Register Volunteer</button>
      </form>

      <div className="grid md:grid-cols-3 gap-4">
        {volunteers.map((v) => (
          <div key={v.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">{v.full_name}</span>
              <StatusBadge value={v.availability} />
            </div>
            <div className="text-slate-400">Contact: {v.phone_masked} • {v.district}</div>
            <div className="text-slate-300">Task: {v.task_status}</div>
            <div className="flex flex-wrap gap-1">
              {(v.skills || []).map((sk: string) => (
                <span key={sk} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px]">{sk}</span>
              ))}
            </div>
            <button onClick={() => toggleStatus(v)} className="mt-1 px-3 py-1 rounded bg-slate-800 hover:bg-slate-700">
              Toggle Assignment
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
