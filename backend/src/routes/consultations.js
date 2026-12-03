const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const IMAGE_EXT = /^\.(jpe?g|png|gif|webp|heic|heif)$/i;
const safeImageExt = (file) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (IMAGE_EXT.test(ext)) return ext;
  const fromMime = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif' }[file.mimetype];
  return fromMime || '.jpg';
};
// Images only (SVG excluded — it can carry script). Some Android pickers send
// application/octet-stream, which is accepted only with an image extension.
const isAllowedImage = (file) =>
  (/^image\/(jpeg|png|gif|webp|heic|heif)$/.test(file.mimetype)) ||
  (file.mimetype === 'application/octet-stream' && IMAGE_EXT.test(path.extname(file.originalname || '')));
const { v4: uuidv4 } = require('uuid');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { recordEnd } = require('../utils/consultationEnd');
const { uploadUrl } = require('../utils/publicUrl');

const uploadDir = path.join(__dirname, '../../uploads/chat');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const chatUpload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadDir),
    filename: (_, file, cb) => cb(null, `${uuidv4()}${safeImageExt(file)}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (isAllowedImage(file)) cb(null, true);
    else cb(new Error('Only images are allowed'));
  },
});

router.post('/upload-image', authenticate, (req, res, next) => {
  chatUpload.single('image')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message });
    next();
  });
}, (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No image received' });
  const baseUrl = process.env.APP_URL || 'http://localhost:3000';
  res.json({ success: true, data: { url: `${baseUrl}/uploads/chat/${req.file.filename}` } });
});

// Encrypted chat images: the client encrypts the picture before upload, so the
// server only ever stores opaque bytes (.bin, always served as a download).
const encUpload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadDir),
    filename: (_, __, cb) => cb(null, `${uuidv4()}.bin`),
  }),
  limits: { fileSize: 12 * 1024 * 1024 },
});
// Voice notes in chats that are not end-to-end encrypted (encrypted chats send
// voice notes through /upload-encrypted like photos). AAC/M4A from the apps,
// MP4/WebM/Ogg from browsers.
const AUDIO_EXT = /^\.(m4a|aac|mp4|mp3|webm|ogg|oga|opus|wav)$/i;
const AUDIO_MIME = { 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/m4a': '.m4a', 'audio/aac': '.aac', 'audio/mpeg': '.mp3', 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/opus': '.opus', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'video/mp4': '.m4a', 'video/webm': '.webm' };
const audioExt = (file) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (AUDIO_EXT.test(ext)) return ext === '.mp4' ? '.m4a' : ext;
  return AUDIO_MIME[(file.mimetype || '').split(';')[0]] || null;
};
const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadDir),
    filename: (_, file, cb) => cb(null, `${uuidv4()}${audioExt(file)}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (audioExt(file)) cb(null, true);
    else cb(new Error('Only audio recordings are allowed'));
  },
});
router.post('/upload-audio', authenticate, (req, res, next) => {
  audioUpload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message });
    next();
  });
}, (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No recording received' });
  res.json({ success: true, data: { url: uploadUrl('chat', req.file.filename) } });
});

router.post('/upload-encrypted', authenticate, (req, res, next) => {
  encUpload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, message: err.message });
    next();
  });
}, (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No file received' });
  res.json({ success: true, data: { url: uploadUrl('chat', req.file.filename) } });
});

// Added for the website's user portal — no user-facing "list my
// consultations" endpoint existed before (only the professional-side
// equivalent in professionalController.getConsultationHistory). Read-only,
// reuses the existing consultations table, scoped to the caller's own id.
router.get('/history', authenticate, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;

    const [result, countResult] = await Promise.all([
      db.query(
        `SELECT c.*, a.display_name AS professional_name, a.avatar_url AS professional_avatar_url
         FROM consultations c
         JOIN professionals a ON a.id = c.professional_id
         WHERE c.user_id = $1
         ORDER BY c.created_at DESC
         LIMIT $2 OFFSET $3`,
        [req.user.id, limit, offset]
      ),
      db.query(`SELECT COUNT(*) FROM consultations WHERE user_id = $1`, [req.user.id]),
    ]);

    res.json({
      success: true,
      data: result.rows,
      total: parseInt(countResult.rows[0].count, 10),
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

router.patch('/:id/end', authenticate, async (req, res) => {
  try {
    await recordEnd(req.params.id, 'ended', 'user');
    await db.query(
      `UPDATE consultations SET status = 'completed', ended_at = NOW() WHERE id = $1 AND user_id = $2 AND status != 'completed'`,
      [req.params.id, req.user.id]
    );
    await db.query(
      `UPDATE consultation_queue SET status = 'cancelled' WHERE consultation_id = $1`,
      [req.params.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
