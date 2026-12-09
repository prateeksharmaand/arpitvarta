const db = require('../config/database');

// Website CMS (see migrations/048_site_content.sql). Pages without a saved row
// fall back to the defaults bundled with the website.
const PAGES = ['home', 'about', 'contact', 'footer', 'privacy', 'terms', 'becomePro', 'blog', 'topBar'];
const MAX_BYTES = 800 * 1024;
const MAX_SECTIONS = 60;

function validate(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return 'Content must be an object';
  if (!Array.isArray(content.sections)) return 'Content must have a sections list';
  if (content.sections.length > MAX_SECTIONS) return `At most ${MAX_SECTIONS} sections per page`;
  const ids = new Set();
  for (const s of content.sections) {
    if (!s || typeof s !== 'object' || typeof s.type !== 'string' || !s.type) return 'Every section needs a type';
    if (typeof s.id !== 'string' || !s.id) return 'Every section needs an id';
    if (ids.has(s.id)) return `Duplicate section id "${s.id}"`;
    ids.add(s.id);
  }
  if (content.articles != null) {
    if (!Array.isArray(content.articles)) return 'articles must be a list';
    const slugs = new Set();
    for (const a of content.articles) {
      if (!a || typeof a.slug !== 'string' || !/^[a-z0-9-]+$/.test(a.slug)) return 'Every article needs a web address (lowercase letters, numbers and dashes)';
      if (slugs.has(a.slug)) return `Two articles share the web address "${a.slug}"`;
      slugs.add(a.slug);
      if (typeof a.title !== 'string' || !a.title.trim()) return 'Every article needs a title';
    }
  }
  if (content.meta != null && (typeof content.meta !== 'object' || Array.isArray(content.meta))) return 'meta must be an object';
  if (Buffer.byteLength(JSON.stringify(content)) > MAX_BYTES) return 'Content is too large';
  return null;
}

// GET /api/site-content/:page — public
exports.getPublic = async (req, res) => {
  const { page } = req.params;
  if (!PAGES.includes(page)) return res.status(404).json({ success: false, message: 'Unknown page' });
  try {
    const r = await db.query('SELECT content, updated_at FROM site_content WHERE page = $1', [page]);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, data: r.rows[0] ? { content: r.rows[0].content, updated_at: r.rows[0].updated_at } : null });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// GET /api/admin/site-content — every saved page
exports.adminList = async (_req, res) => {
  try {
    const r = await db.query('SELECT page, content, updated_at FROM site_content');
    const data = {};
    for (const row of r.rows) data[row.page] = { content: row.content, updated_at: row.updated_at };
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// PUT /api/admin/site-content/:page { content }
exports.adminSave = async (req, res) => {
  const { page } = req.params;
  req.auditEntityId = page;
  req.auditSummary = `Edited website content: ${page}`;
  if (!PAGES.includes(page)) return res.status(404).json({ success: false, message: 'Unknown page' });
  const error = validate(req.body?.content);
  if (error) return res.status(400).json({ success: false, message: error });
  try {
    const r = await db.query(
      `INSERT INTO site_content (page, content, updated_by, updated_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (page) DO UPDATE SET content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = NOW()
       RETURNING page, content, updated_at`,
      [page, JSON.stringify(req.body.content), req.admin?.id || null]
    );
    res.json({ success: true, data: r.rows[0] });
  } catch (err) {
    console.error('[site-content] save failed:', err.message);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// DELETE /api/admin/site-content/:page — back to the built-in defaults
exports.adminReset = async (req, res) => {
  const { page } = req.params;
  req.auditEntityId = page;
  req.auditSummary = `Reset website page to default: ${page}`;
  if (!PAGES.includes(page)) return res.status(404).json({ success: false, message: 'Unknown page' });
  try {
    await db.query('DELETE FROM site_content WHERE page = $1', [page]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
