import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, CloudOff, MapPin, Navigation, Siren } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { classifyEmergencyOffline } from '../services/offlineClassifier';
import { generateClientReportId, OfflineEmergencyReport, saveOfflineReport } from '../services/offlineDb';
import { DisasterMap } from '../components/DisasterMap';
import { StatusBadge } from '../components/StatusBadge';

const HAZARDS = [
  'flood',
  'cyclone',
  'storm',
  'tornado',
  'fire',
  'earthquake',
  'landslide',
  'tsunami',
  'industrial_accident',
  'water_emergency',
];

export const ReportEmergencyPage: React.FC<{ sosMode?: boolean }> = ({ sosMode = false }) => {
  const { t, language, addToast, user, isOnline, refreshOfflineQueue, pendingOfflineCount } = useApp();
  const [description, setDescription] = useState(
    sosMode ? 'URGENT SOS: Floodwater rising rapidly around families trapped on roof. Immediate rescue boat needed.' : ''
  );
  const [hazardType, setHazardType] = useState('flood');
  const [urgency, setUrgency] = useState(sosMode ? 'critical' : 'high');
  const [locationName, setLocationName] = useState('Krishnalanka Bund Road, Vijayawada');
  const [lat, setLat] = useState(16.5015);
  const [lng, setLng] = useState(80.6392);
  const [reporterLat, setReporterLat] = useState<number | null>(null);
  const [reporterLng, setReporterLng] = useState<number | null>(null);
  const [confirmedLocation, setConfirmedLocation] = useState(false);
  const [affectedPop, setAffectedPop] = useState(40);
  const [assistance, setAssistance] = useState(sosMode ? 'Rescue boat, medical kit' : '');
  const [reporterName, setReporterName] = useState(user?.full_name || '');
  const [reporterPhone, setReporterPhone] = useState(user?.phone || '');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [offlineSaved, setOfflineSaved] = useState<OfflineEmergencyReport | null>(null);

  const requestBrowserGps = () => {
    if (!navigator.geolocation) {
      addToast('Browser geolocation is unavailable', 'warning');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const gLat = Number(pos.coords.latitude.toFixed(5));
        const gLng = Number(pos.coords.longitude.toFixed(5));
        setReporterLat(gLat);
        setReporterLng(gLng);
        setLat(gLat);
        setLng(gLng);
        addToast(`Captured GPS coordinates (${gLat}, ${gLng}). Please verify if this is the affected area.`, 'success');
      },
      (err) => {
        addToast(`Location permission declined or unavailable: ${err.message}`, 'warning');
      }
    );
  };

  const saveReportOffline = async () => {
    const cls = classifyEmergencyOffline(description, hazardType, sosMode);
    const clientReportId = generateClientReportId();
    const record: OfflineEmergencyReport = {
      client_report_id: clientReportId,
      title: `${sosMode ? 'SOS ' : ''}${cls.hazard_type.replace('_', ' ').toUpperCase()} at ${locationName}`,
      description,
      original_language: language,
      hazard_type: cls.hazard_type,
      local_confidence: cls.confidence,
      local_indicators: cls.indicators,
      local_classification_note: cls.note,
      urgency: (urgency as OfflineEmergencyReport['urgency']) || cls.urgency,
      source_channel: sosMode ? 'sos_offline_pwa' : 'web_offline_pwa',
      is_simulated: true,
      is_sos: sosMode,
      reporter_name: reporterName || user?.full_name || 'Offline Citizen Reporter',
      reporter_phone: reporterPhone || undefined,
      reporter_lat: reporterLat ?? undefined,
      reporter_lng: reporterLng ?? undefined,
      affected_population_estimate: affectedPop,
      assistance_requested: assistance || cls.assistance_requested,
      location: {
        name: locationName,
        latitude: lat,
        longitude: lng,
        is_simulated: true,
        confirmed_by_user: confirmedLocation,
      },
      recorded_offline_at: new Date().toISOString(),
      sync_status: 'PENDING SYNC',
      sync_error: null,
      server_report_code: null,
      server_incident_id: null,
      synced_at: null,
    };

    await saveOfflineReport(record);
    await refreshOfflineQueue();
    setResult(null);
    setOfflineSaved(record);
    addToast('Saved locally in IndexedDB (PENDING SYNC). Not yet delivered to emergency services.', 'warning');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      addToast('Please enter an emergency description', 'error');
      return;
    }
    setSubmitting(true);
    setOfflineSaved(null);

    if (!isOnline) {
      try {
        await saveReportOffline();
      } catch (err: any) {
        addToast(err.message || 'Failed to save offline report to IndexedDB', 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const clientReportId = generateClientReportId();
    try {
      const res = await apiRequest('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          description,
          original_language: language,
          hazard_type: hazardType,
          urgency,
          source_channel: sosMode ? 'sos_web' : 'web',
          is_simulated: true,
          is_sos: sosMode,
          reporter_name: reporterName || undefined,
          reporter_phone: reporterPhone || undefined,
          reporter_lat: reporterLat ?? undefined,
          reporter_lng: reporterLng ?? undefined,
          affected_population_estimate: affectedPop,
          assistance_requested: assistance || undefined,
          client_report_id: clientReportId,
          location: {
            name: locationName,
            latitude: lat,
            longitude: lng,
            is_simulated: true,
            confirmed_by_user: confirmedLocation,
          },
          run_agents: true,
        }),
      });
      setResult(res);
      addToast(`Report ${res.incident.report_code} saved & AI agents executed!`, 'success');
    } catch (err: any) {
      // Only fall back to IndexedDB on network/503 connectivity errors, never silently swallow 4xx validation errors
      const msg = String(err?.message || '');
      const isNetworkErr =
        err instanceof TypeError ||
        msg.includes('Failed to fetch') ||
        msg.includes('NetworkError') ||
        msg.includes('HTTP 503') ||
        !navigator.onLine;
      if (isNetworkErr) {
        await saveReportOffline();
      } else {
        addToast(msg || 'Failed to submit emergency report', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            {sosMode ? <Siren className="w-6 h-6 text-rose-500" /> : <AlertTriangle className="w-6 h-6 text-amber-400" />}
            {sosMode ? 'SOS Emergency Beacon' : t('navReport')}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isOnline
              ? 'Online: Reports are saved directly in the SQLite/PostgreSQL backend and triaged by the 22-agent AI Command Coordinator.'
              : 'OFFLINE MODE: Reports are classified locally via rules, saved in IndexedDB with PENDING SYNC status, and synced automatically on reconnect.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingOfflineCount > 0 && (
            <Link
              to="/offline"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold"
            >
              <CloudOff className="w-3.5 h-3.5" />
              {pendingOfflineCount} Queued Offline
            </Link>
          )}
          <button
            type="button"
            onClick={requestBrowserGps}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium"
          >
            <Navigation className="w-3.5 h-3.5 text-cyan-400" />
            Use My Current GPS (Ask Permission)
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={handleSubmit} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">{t('hazardType')}</label>
              <select
                value={hazardType}
                onChange={(e) => setHazardType(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              >
                {HAZARDS.map((h) => (
                  <option key={h} value={h}>
                    {h.replace(/_/g, ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">{t('urgencyLevel')}</label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              >
                <option value="critical">CRITICAL</option>
                <option value="high">HIGH</option>
                <option value="medium">MEDIUM</option>
                <option value="low">LOW</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t('descriptionLabel')} (English / తెలుగు / हिंदी)
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened, water/fire level, people needing rescue..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">{t('locationName')}</label>
              <input
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Est. People Affected</label>
              <input
                type="number"
                min={1}
                value={affectedPop}
                onChange={(e) => setAffectedPop(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Affected Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Affected Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <input
              placeholder="Reporter Name (optional)"
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
            />
            <input
              placeholder="Phone (optional)"
              value={reporterPhone}
              onChange={(e) => setReporterPhone(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
            />
            <input
              placeholder="Assistance needed (boat, water...)"
              value={assistance}
              onChange={(e) => setAssistance(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-300 bg-slate-950/60 p-3 rounded-lg border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedLocation}
              onChange={(e) => setConfirmedLocation(e.target.checked)}
              className="mt-0.5"
            />
            <span>{t('confirmLocationLabel')}</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className={`w-full py-2.5 rounded-xl font-semibold text-sm text-white transition ${
              !isOnline
                ? 'bg-amber-600 hover:bg-amber-500'
                : sosMode
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-blue-600 hover:bg-blue-500'
            } disabled:opacity-50`}
          >
            {submitting
              ? 'Saving...'
              : !isOnline
              ? 'Save Offline in IndexedDB (PENDING SYNC)'
              : sosMode
              ? 'SEND SOS BEACON NOW'
              : t('submitReport')}
          </button>
        </form>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-pink-400" />
              {isOnline
                ? 'Click anywhere on the map to pin the AFFECTED emergency location'
                : 'Offline Map View (only previously cached tiles are available; pin coordinates manually or click cached area)'}
            </div>
            <DisasterMap
              heightClass="h-[340px]"
              center={[lat, lng]}
              pickedCoords={[lat, lng]}
              onPickLocation={(newLat, newLng) => {
                setLat(newLat);
                setLng(newLng);
              }}
            />
          </div>

          {offlineSaved && (
            <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                  <CloudOff className="w-4 h-4" />
                  Saved Locally — PENDING SYNC
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                  {offlineSaved.sync_status}
                </span>
              </div>
              <div className="text-rose-200 font-semibold">
                Important: This report is stored ONLY on your device in IndexedDB and has NOT reached emergency services or authorised responders yet.
              </div>
              <div className="text-slate-300">
                Local Rule Classifier: <b>{offlineSaved.hazard_type.toUpperCase()}</b> ({Math.round(offlineSaved.local_confidence * 100)}% confidence, indicators: {offlineSaved.local_indicators.join(', ')}).
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="font-mono text-slate-400">{offlineSaved.client_report_id}</span>
                <Link to="/offline" className="text-cyan-400 font-semibold underline">
                  View Offline Queue & Cached Safety Guides →
                </Link>
              </div>
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  Received by Backend: {result.incident.report_code}
                </div>
                <StatusBadge value={result.incident.urgency} />
              </div>
              <div className="text-xs text-slate-300">
                Translated: {result.incident.translated_text}
              </div>
              {result.orchestration && (
                <div className="text-xs text-cyan-300 bg-slate-950/60 p-3 rounded-lg border border-slate-800 space-y-1">
                  <div className="font-semibold">AI Coordinator Summary ({result.orchestration.run_id}):</div>
                  <div>{result.orchestration.summary.situation_report}</div>
                  <div className="text-slate-400">
                    Agents run: {result.orchestration.summary.selected_agents?.length || 0} | Risk Score: {result.orchestration.summary.risk_score}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
