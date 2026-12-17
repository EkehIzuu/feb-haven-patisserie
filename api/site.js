const { handleSite, sendJson } = require('../lib/backend');

module.exports = async function handler(req, res) {
  try {
    await handleSite(req, res);
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') return sendJson(res, 413, { error: 'Payload too large.' });
    if (err.message === 'INVALID_JSON') return sendJson(res, 400, { error: 'Invalid JSON.' });
    console.error('site error:', err);
    sendJson(res, 500, { error: 'Internal server error' });
  }
};
