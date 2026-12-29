'use strict';

// Hosted PR 427 TEST acceptance checks. The caller owns browser sessions, deploy
// receipts, the independent fixtures (post, avatar, roster), and evidence files.
const {C1, C3} = require('./signed-metrics.cjs');
const {C2} = require('./signed-ping.cjs');
const {C4, C5, C6} = require('./signed-checks.cjs');
module.exports = {C1, C2, C3, C4, C5, C6};
