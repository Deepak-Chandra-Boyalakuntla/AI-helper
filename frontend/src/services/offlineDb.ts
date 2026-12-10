import { LanguageCode } from '../translations';

export type OfflineSyncStatus = 'PENDING SYNC' | 'SYNCING' | 'SYNCED' | 'SYNC FAILED';

export interface OfflineEmergencyReport {
  client_report_id: string;
  title: string;
  description: string;
  original_language: string;
  hazard_type: string;
  local_confidence: number;
  local_indicators: string[];
  local_classification_note: string;
  urgency: 'critical' | 'high' | 'medium' | 'low';
  source_channel: string;
  is_simulated: boolean;
  is_sos: boolean;
  reporter_name?: string;
  reporter_phone?: string;
  reporter_lat?: number;
  reporter_lng?: number;
  affected_population_estimate?: number;
  assistance_requested?: string;
  location: {
    name: string;
    latitude: number;
    longitude: number;
    is_simulated: boolean;
    confirmed_by_user: boolean;
  };
  recorded_offline_at: string;
  sync_status: OfflineSyncStatus;
  sync_error: string | null;
  server_report_code: string | null;
  server_incident_id: number | null;
  synced_at: string | null;
}

const DB_NAME = 'resqnet_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'offline_reports';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'client_report_id' });
        store.createIndex('sync_status', 'sync_status', { unique: false });
        store.createIndex('recorded_offline_at', 'recorded_offline_at', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveOfflineReport(report: OfflineEmergencyReport): Promise<OfflineEmergencyReport> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(report);
    tx.oncomplete = () => {
      db.close();
      resolve(report);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save offline report'));
    };
  });
}

export async function listOfflineReports(): Promise<OfflineEmergencyReport[]> {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as OfflineEmergencyReport[];
        items.sort((a, b) => b.recorded_offline_at.localeCompare(a.recorded_offline_at));
        db.close();
        resolve(items);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to list offline reports'));
      };
    });
  } catch {
    return [];
  }
}

export async function updateOfflineReport(
  clientReportId: string,
  patch: Partial<OfflineEmergencyReport>
): Promise<OfflineEmergencyReport | null> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(clientReportId);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineEmergencyReport | undefined;
      if (!existing) {
        resolve(null);
        return;
      }
      const updated = { ...existing, ...patch };
      store.put(updated);
      tx.oncomplete = () => {
        db.close();
        resolve(updated);
      };
    };
    getReq.onerror = () => {
      db.close();
      reject(getReq.error || new Error('Failed to update offline report'));
    };
  });
}

export async function deleteOfflineReport(clientReportId: string): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(clientReportId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete offline report'));
    };
  });
}

// LocalStorage User Preferences
const PREFS_KEY = 'resqnet_user_prefs';

export interface UserPreferences {
  language: LanguageCode;
  theme: 'dark' | 'light';
  autoSyncOnReconnect: boolean;
}

const DEFAULT_PREFS: UserPreferences = {
  language: 'en',
  theme: 'dark',
  autoSyncOnReconnect: true,
};

export function loadUserPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      language: ['en', 'te', 'hi'].includes(parsed.language) ? parsed.language : 'en',
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      autoSyncOnReconnect: typeof parsed.autoSyncOnReconnect === 'boolean' ? parsed.autoSyncOnReconnect : true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function generateClientReportId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `OFF-${crypto.randomUUID()}`;
  }
  return `OFF-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}
