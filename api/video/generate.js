const { proxyGenerate } = require('../_lib/provider');
const { getUser } = require('../_lib/auth');
module.exports = async (req, res) => {
  if (!await getUser(req).catch(() => null)) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
  return proxyGenerate(req, res, 'video');
};
