import { apiRequest } from './api';
import {
  listOfflineReports,
  OfflineEmergencyReport,
  updateOfflineReport,
} from './offlineDb';

export interface SyncBatchSummary {
  attempted: number;
  synced: number;
  failed: number;
  deduplicated: number;
}

let syncInFlight = false;

export async function probeBackendConnectivity(simulatedOffline = false): Promise<boolean> {
  if (simulatedOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function syncQueuedOfflineReports(
  simulatedOffline = false
): Promise<SyncBatchSummary> {
  if (syncInFlight) {
    return { attempted: 0, synced: 0, failed: 0, deduplicated: 0 };
  }
  const online = await probeBackendConnectivity(simulatedOffline);
  if (!online) {
    return { attempted: 0, synced: 0, failed: 0, deduplicated: 0 };
  }

  syncInFlight = true;
  const summary: SyncBatchSummary = { attempted: 0, synced: 0, failed: 0, deduplicated: 0 };

  try {
    const all = await listOfflineReports();
    const queue: OfflineEmergencyReport[] = all.filter(
      (r) => r.sync_status === 'PENDING SYNC' || r.sync_status === 'SYNC FAILED'
    );

    for (const item of queue) {
      summary.attempted += 1;
      await updateOfflineReport(item.client_report_id, {
        sync_status: 'SYNCING',
        sync_error: null,
      });

      try {
        const res = await apiRequest<{
          incident: { id: number; report_code: string };
          already_synced?: boolean;
        }>('/api/incidents/sync', {
          method: 'POST',
          body: JSON.stringify({
            title: item.title,
            description: item.description,
            original_language: item.original_language,
            hazard_type: item.hazard_type,
            urgency: item.urgency,
            source_channel: item.source_channel,
            is_simulated: item.is_simulated,
            is_sos: item.is_sos,
            reporter_name: item.reporter_name,
            reporter_phone: item.reporter_phone,
            reporter_lat: item.reporter_lat,
            reporter_lng: item.reporter_lng,
            affected_population_estimate: item.affected_population_estimate,
            assistance_requested: item.assistance_requested,
            client_report_id: item.client_report_id,
            recorded_offline_at: item.recorded_offline_at,
            location: item.location,
            run_agents: true,
          }),
        });

        await updateOfflineReport(item.client_report_id, {
          sync_status: 'SYNCED',
          sync_error: null,
          server_incident_id: res.incident.id,
          server_report_code: res.incident.report_code,
          synced_at: new Date().toISOString(),
        });
        summary.synced += 1;
        if (res.already_synced) {
          summary.deduplicated += 1;
        }
      } catch (err: any) {
        // Preserve full offline report in IndexedDB on sync failure
        await updateOfflineReport(item.client_report_id, {
          sync_status: 'SYNC FAILED',
          sync_error: err?.message || 'Network or server error during synchronization',
        });
        summary.failed += 1;
      }
    }
  } finally {
    syncInFlight = false;
  }

  return summary;
}
