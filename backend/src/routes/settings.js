const router = require('express').Router();
const settings = require('../utils/platformSettings');

// GET /api/settings/public: switches the apps and websites need (no sign-in), e.g. video_call_enabled.
router.get('/public', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await settings.getPublic() });
});

module.exports = router;
