const { handleLogout, sendJson } = require('../../lib/backend');

module.exports = async function handler(req, res) {
  try {
    await handleLogout(req, res);
  } catch (err) {
    console.error('logout error:', err);
    sendJson(res, 500, { error: 'Internal server error' });
  }
};
