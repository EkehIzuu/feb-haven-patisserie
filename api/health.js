const { handleHealth, sendJson } = require('../lib/backend');

module.exports = async function handler(req, res) {
  try {
    await handleHealth(req, res);
  } catch (err) {
    console.error('health error:', err);
    sendJson(res, 500, { error: 'Internal server error' });
  }
};
