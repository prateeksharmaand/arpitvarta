const router = require('express').Router();
const ctrl = require('../controllers/professionalController');
const { authenticate } = require('../middleware/auth');

// Specific routes BEFORE wildcard /:id
router.get('/', ctrl.listProfessionals);
router.get('/locations', ctrl.listLocations); // before '/:id'
router.post('/register', authenticate, ctrl.registerAsProfessional);
router.patch('/availability', authenticate, ctrl.updateAvailability);
router.get('/me', authenticate, ctrl.getMyProfile);
router.put('/me', authenticate, ctrl.updateMyProfile);
router.patch('/me', authenticate, ctrl.updateMyProfile);
router.get('/me/dashboard', authenticate, ctrl.getProfessionalDashboard);
router.get('/me/wallet', authenticate, ctrl.getProfessionalWallet);
router.get('/me/transactions', authenticate, ctrl.getProfessionalTransactions);
router.get('/consultations/history', authenticate, ctrl.getConsultationHistory);
router.get('/consultations/:id/messages', authenticate, ctrl.getConsultationMessages);
router.get('/consultations/:id/transcript', authenticate, ctrl.getConsultationTranscript);
router.get('/me/blocked-users', authenticate, ctrl.listBlockedUsers);
router.post('/me/blocked-users/:userId', authenticate, ctrl.blockUser);
router.delete('/me/blocked-users/:userId', authenticate, ctrl.unblockUser);
router.get('/threads', authenticate, ctrl.getChatThreads);
// Professional tools: welcome message, saved_replies, sounds, performance
const tools = require('../controllers/professionalToolsController');
router.get('/me/chat-settings', authenticate, tools.getChatSettings);
router.put('/me/welcome', authenticate, tools.updateWelcome);
router.post('/me/saved-replies', authenticate, tools.createSavedReply);
router.put('/me/saved-replies/:id', authenticate, tools.updateSavedReply);
router.delete('/me/saved-replies/:id', authenticate, tools.deleteSavedReply);
router.get('/me/notification-prefs', authenticate, tools.getNotificationPrefs);
router.put('/me/notification-prefs', authenticate, tools.updateNotificationPrefs);
router.get('/me/performance', authenticate, tools.getPerformance);
router.get('/me/schedule', authenticate, tools.getSchedule);
router.put('/me/schedule', authenticate, tools.updateSchedule);
router.get('/threads/:userId/messages', authenticate, ctrl.getUserThreadMessages);

// Wildcard routes LAST
router.get('/:id', ctrl.getProfessional);
router.get('/:id/reviews', ctrl.getProfessionalReviews);
router.post('/:id/reviews', authenticate, ctrl.submitReview);

module.exports = router;
