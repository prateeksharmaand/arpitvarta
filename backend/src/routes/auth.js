const router = require('express').Router();
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const multer = require('multer');
const path = require('path');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');

const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../../uploads/avatars');
    require('fs').mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `user_${req.user.id}_${Date.now()}${ext}`);
  },
});
const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => (/^image\//.test(file.mimetype) || file.mimetype === 'application/octet-stream')
    ? cb(null, true) : cb(new Error('Only images are allowed')),
});

router.post('/register', [
  body('email').trim().isEmail().withMessage('Enter a valid email address').normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2–100 characters'),
  body('date_of_birth').optional({ values: 'falsy' }).isISO8601().withMessage('Date of birth must be a valid date')
    .custom((v) => new Date(v).getTime() <= Date.now()).withMessage('Date of birth cannot be in the future'),
], validate, authController.register);

router.post('/login', [
  body('email').trim().isEmail().withMessage('Enter a valid email address').normalizeEmail(),
  body('password').isString().notEmpty().withMessage('Password is required'),
], validate, authController.login);

// Forgot password: a 6-digit code by email, then a new password
router.post('/forgot-password', [
  body('email').trim().isEmail().withMessage('Enter a valid email address').normalizeEmail(),
], validate, authController.forgotPassword);
router.post('/reset-password', [
  body('email').trim().isEmail().withMessage('Enter a valid email address').normalizeEmail(),
  body('code').trim().matches(/^\d{6}$/).withMessage('Enter the 6-digit code from the email'),
  body('new_password').isString().isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
], validate, authController.resetPassword);

router.get('/profile', authenticate, authController.getProfile);
router.put('/profile', authenticate, authController.updateProfile);
router.patch('/profile', authenticate, authController.updateProfile);
router.post('/avatar', authenticate, (req, res, next) => {
  uploadAvatar.single('avatar')(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 5 MB)' : (err.message || 'Upload failed');
    return res.status(400).json({ success: false, message });
  });
}, authController.uploadAvatar);
router.post('/change-password', authenticate, authController.changePassword);

module.exports = router;
