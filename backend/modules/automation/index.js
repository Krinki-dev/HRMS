const express = require('express');
const router  = express.Router();

// Shared automation task routes (GET /tasks, GET /task/:id etc.)
// This route was missing, causing 404s for /api/v1/automation/tasks.
router.use('/', require('./automation.routes'));

// Sub-module routers
// Each sub-module handles its specific automation tasks (e.g., KYC, GST management).
// Canonical KYC routes are owned by automation.routes.js. Do not mount the legacy
// duplicate router: it shadowed routes and accepted client-supplied KYC payloads.
router.use('/management', require('./management/management.routes'));
router.use('/gst', require('./gst/gst.routes'));

module.exports = router;

