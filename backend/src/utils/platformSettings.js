// Platform-wide switches stored in platform_settings and changed from the admin panel.
// Values are cached for a few seconds so hot paths (socket requests, listings) stay cheap.
const db = require('../config/database');

// Every known setting with its default and who may read it.
const DEFINITIONS = {
  video_call_enabled: { default: false, type: 'boolean', public: true, label: 'Video calling' },
  // Store links the user app opens for "Join as a Professional" when CounselA Pro is not installed
  pro_app_android_url: { default: 'https://play.google.com/store/apps/details?id=com.arpitvarta.pro', type: 'string', public: true, label: 'Professional app – Play Store link' },
  pro_app_ios_url: { default: '', type: 'string', public: true, label: 'Professional app – App Store link' },
};

const TTL_MS = 10 * 1000;
let cache = null;
let cachedAt = 0;

async function loadAll() {
  if (cache && Date.now() - cachedAt < TTL_MS) return cache;
  const values = {};
  for (const [k, d] of Object.entries(DEFINITIONS)) values[k] = d.default;
  try {
    const r = await db.query('SELECT key, value FROM platform_settings');
    for (const row of r.rows) if (row.key in DEFINITIONS) values[row.key] = row.value;
  } catch (err) {
    console.error('[settings] load failed, using defaults:', err.message);
  }
  cache = values;
  cachedAt = Date.now();
  return values;
}

async function get(key) {
  return (await loadAll())[key];
}

async function getPublic() {
  const all = await loadAll();
  return Object.fromEntries(Object.entries(all).filter(([k]) => DEFINITIONS[k]?.public));
}

/** Validates and stores the given settings; unknown keys or wrong types throw. */
async function update(changes, adminEmail) {
  const entries = Object.entries(changes || {});
  for (const [k, v] of entries) {
    const d = DEFINITIONS[k];
    if (!d) throw Object.assign(new Error(`Unknown setting: ${k}`), { status: 400 });
    if (typeof v !== d.type) throw Object.assign(new Error(`${d.label} must be a ${d.type}`), { status: 400 });
    if (d.type === 'string' && v && !/^https:\/\/\S+$/.test(v)) throw Object.assign(new Error(`${d.label} must be an https:// link`), { status: 400 });
  }
  for (const [k, v] of entries) {
    await db.query(
      `INSERT INTO platform_settings (key, value, updated_at, updated_by) VALUES ($1, $2::jsonb, NOW(), $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW(), updated_by = EXCLUDED.updated_by`,
      [k, JSON.stringify(v), adminEmail || null]
    );
  }
  cache = null;
  return loadAll();
}

const videoEnabled = () => get('video_call_enabled').then(Boolean);

const getAll = () => loadAll().then(v => ({ ...v }));

module.exports = { DEFINITIONS, get, getAll, getPublic, update, videoEnabled };
