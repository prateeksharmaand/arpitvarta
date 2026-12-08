// Public base URL for files served from /uploads. Falls back to the production
// API host (an old-brand default here used to produce broken avatar links).
const PUBLIC_BASE = (process.env.BASE_URL || process.env.APP_URL || 'https://arpitvartaapi.noushealthcare.online').replace(/\/+$/, '');

const uploadUrl = (subdir, filename) => `${PUBLIC_BASE}/uploads/${subdir}/${filename}`;

module.exports = { PUBLIC_BASE, uploadUrl };
