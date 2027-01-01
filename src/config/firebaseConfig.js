// Firebase Spark (free tier, zero Cloud Functions) REST configuration.
// Populate via Vite env vars (VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID)
// or directly fill the fallback strings below after creating your Firebase project.
// See docs/CLOUD_SAVE_SETUP.md for step-by-step instructions.

const envApiKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_FIREBASE_API_KEY || ''
    : '';

const envProjectId =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_FIREBASE_PROJECT_ID || ''
    : '';

export const FIREBASE_CONFIG = Object.freeze({
  apiKey: String(envApiKey || '').trim(),
  projectId: String(envProjectId || '').trim(),
});

export function isCloudConfigured(cfg = FIREBASE_CONFIG) {
  return Boolean(cfg && String(cfg.apiKey || '').trim() && String(cfg.projectId || '').trim());
}

export function isSingleFileOfflineEnv() {
  return typeof window !== 'undefined' && window.location?.protocol === 'file:';
}
