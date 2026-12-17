module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // API.box sends progress and completion notifications here. The app still
  // polls record-info using the signed job ID, so callbacks are acknowledged
  // quickly and do not need to persist provider data in a serverless instance.
  const payload = req.body || {};
  const data = payload.data || {};
  if (!data.task_id || !data.callbackType) {
    return res.status(400).json({ error: 'Invalid API.box callback payload.' });
  }

  return res.status(200).json({ status: 'received' });
};
