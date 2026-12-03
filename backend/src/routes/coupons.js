const router = require('express').Router();
const ctrl = require('../controllers/couponController');
const { authenticate, optionalAuthenticate } = require('../middleware/auth');

router.get('/home', optionalAuthenticate, ctrl.homeBanner);
router.get('/', authenticate, ctrl.listForUser);
router.post('/validate', authenticate, ctrl.validate);

module.exports = router;
