import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, Lock, Settings as SettingsIcon, UserPlus } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

export const AnalyticsPage: React.FC = () => {
  const { user } = useApp();
  const [data, setData] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  useEffect(() => {
    apiRequest('/api/analytics').then(setData).catch(() => {});
    if (user && (user.role === 'admin' || user.role === 'coordinator')) {
      apiRequest('/api/audit-logs').then((r) => setAuditLogs(r.items || [])).catch(() => {});
    }
  }, [user]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-blue-400" />
          Recovery Analytics, Reports & Audit Logs
        </h1>
        <p className="text-xs text-slate-400">Real-time aggregations computed from SQLite/PostgreSQL tables.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="font-bold text-sm">Incidents by Hazard Type</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.charts?.by_hazard || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <Bar dataKey="count" fill="#3b82f6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="font-bold text-sm">Incidents by Urgency</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data?.charts?.by_urgency || []} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                  {(data?.charts?.by_urgency || []).map((_: any, i: number) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 lg:col-span-2">
          <div className="font-bold text-sm">Shelter Capacity vs Occupancy</div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.charts?.shelter_utilization || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <Bar dataKey="occupancy" stackId="a" fill="#f59e0b" />
                <Bar dataKey="available" stackId="a" fill="#10b981" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {auditLogs.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <div className="font-bold text-sm">Security Audit Logs (Admin Only)</div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2">Action</th>
                  <th className="py-2">User</th>
                  <th className="py-2">Resource</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-1.5 font-mono text-cyan-400">{l.action}</td>
                    <td className="py-1.5">{l.user_email || 'anonymous'}</td>
                    <td className="py-1.5">{l.resource_type} #{l.resource_id}</td>
                    <td className="py-1.5 text-slate-400">{new Date(l.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export const LoginPage: React.FC = () => {
  const { login, addToast } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@resqnet.ai');
  const [password, setPassword] = useState('Admin@1234');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await login(email, password);
      navigate('/admin');
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
        <div className="flex items-center gap-2 text-xl font-bold">
          <Lock className="w-5 h-5 text-blue-400" /> Sign In to ResQNet AI
        </div>

        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-2">
          <div className="font-semibold text-cyan-400">Hackathon Demo Accounts (Click to Fill):</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { setEmail('admin@resqnet.ai'); setPassword('Admin@1234'); }}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700"
            >
              Admin (admin@resqnet.ai)
            </button>
            <button
              type="button"
              onClick={() => { setEmail('responder@resqnet.ai'); setPassword('Rescue@1234'); }}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700"
            >
              Responder (responder@resqnet.ai)
            </button>
            <button
              type="button"
              onClick={() => { setEmail('citizen@resqnet.ai'); setPassword('Citizen@1234'); }}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700"
            >
              Citizen (citizen@resqnet.ai)
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            required
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            required
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold"
          >
            {busy ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
        <div className="text-xs text-slate-400 text-center">
          New user? <Link to="/register" className="text-cyan-400 hover:underline">Register an account</Link>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register, addToast } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', full_name: '', password: '', phone: '', role_name: 'citizen', preferred_language: 'en' });
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await register(form);
      navigate('/');
    } catch (err: any) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
        <div className="flex items-center gap-2 text-xl font-bold">
          <UserPlus className="w-5 h-5 text-emerald-400" /> Create Account
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <input placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
          <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
          <input type="password" placeholder="Password (min 6 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
          <input placeholder="Phone (optional)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2" />
          <select value={form.role_name} onChange={(e) => setForm({ ...form, role_name: e.target.value })} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2">
            <option value="citizen">Citizen Reporter</option>
            <option value="volunteer">Community Volunteer</option>
          </select>
          <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
            {busy ? 'Creating...' : 'Register'}
          </button>
        </form>
        <div className="text-xs text-slate-400 text-center">
          Already have an account? <Link to="/login" className="text-cyan-400 hover:underline">Sign In</Link>
        </div>
      </div>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    health,
    language,
    setLanguage,
    theme,
    toggleTheme,
    user,
    swRegistered,
    pendingOfflineCount,
    autoSyncOnReconnect,
    setAutoSyncOnReconnect,
    isOnline,
  } = useApp();

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-slate-300" />
          Platform Settings & Integration Status
        </h1>
        <p className="text-xs text-slate-400">
          Inspect live vs. simulated service configuration without exposing API keys to the frontend.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4 text-xs">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-semibold text-white">Interface Language</div>
            <div className="text-slate-400">Switch globally between English, Telugu, and Hindi</div>
          </div>
          <select value={language} onChange={(e) => setLanguage(e.target.value as any)} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5">
            <option value="en">English</option>
            <option value="te">Telugu (తెలుగు)</option>
            <option value="hi">Hindi (हिंदी)</option>
          </select>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 pt-3">
          <div>
            <div className="font-semibold text-white">Color Theme</div>
            <div className="text-slate-400">Current: {theme.toUpperCase()}</div>
          </div>
          <button onClick={toggleTheme} className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
            Toggle Dark / Light
          </button>
        </div>

        <div className="border-t border-slate-800 pt-3 space-y-2">
          <div className="font-semibold text-white">Backend Health & Integration Mode</div>
          <div className="grid sm:grid-cols-2 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
              <span>Database Status</span>
              <StatusBadge value={health?.database === 'connected' ? 'verified' : 'reported'} />
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
              <span>AI Orchestration</span>
              <span className="text-cyan-400 font-medium">
                {health?.integrations?.llm_configured ? 'LLM + Rule Fallback' : 'Rule-Based Mode (22 Agents)'}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
              <span>WhatsApp Integration</span>
              <span className="text-amber-400 font-medium">
                {health?.integrations?.whatsapp_cloud_configured ? 'Cloud API Live' : 'Simulator Mode'}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
              <span>Speech-to-Text</span>
              <span className="text-cyan-400 font-medium">
                {health?.integrations?.openai_stt_configured ? 'Whisper + Browser' : 'Browser Web Speech + Manual'}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
              <span>PWA Service Worker & Offline Queue</span>
              <span className="text-emerald-400 font-medium">
                {swRegistered ? 'Registered' : 'Checking'} • {pendingOfflineCount} pending • {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
              <span>Preferences & Auto-Sync (LocalStorage)</span>
              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSyncOnReconnect}
                  onChange={(e) => setAutoSyncOnReconnect(e.target.checked)}
                />
                Auto-sync on reconnect
              </label>
            </div>
          </div>
          {user && (
            <div className="text-slate-400 pt-1">
              Signed in as: <b className="text-white">{user.email}</b> (Role: <b className="text-cyan-400">{user.role}</b>)
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
