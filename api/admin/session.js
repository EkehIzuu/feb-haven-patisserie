const { handleSession, sendJson } = require('../../lib/backend');

module.exports = async function handler(req, res) {
  try {
    await handleSession(req, res);
  } catch (err) {
    console.error('session error:', err);
    sendJson(res, 500, { error: 'Internal server error' });
  }
};
