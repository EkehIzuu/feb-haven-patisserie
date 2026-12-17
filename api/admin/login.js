const { handleLogin, sendJson } = require('../../lib/backend');

module.exports = async function handler(req, res) {
  try {
    await handleLogin(req, res);
  } catch (err) {
    console.error('login error:', err);
    sendJson(res, 500, { error: 'Internal server error' });
  }
};
