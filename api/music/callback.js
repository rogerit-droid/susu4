// Optional callback receiver for API.box (polling is the primary mechanism).
// Configure API.box to call: https://<your-domain>/api/music/callback
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  // Acknowledge receipt. Status is finalized via polling (/api/jobs/status) which
  // also settles credits; keeping callback side-effect free avoids double-settlement.
  return res.status(200).json({ ok: true });
};
