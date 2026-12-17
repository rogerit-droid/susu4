const crypto = require('node:crypto');
const { db } = require('./auth');

async function reserve(userId, model, durationSeconds) {
  const requestId = crypto.randomUUID();
  const result = await db('rpc/reserve_generation_credits', {
    method: 'POST',
    body: JSON.stringify({ p_user_id: userId, p_request_id: requestId, p_model: model, p_duration_seconds: durationSeconds })
  });
  return { id: result.reservation_id || requestId, credits: Number(result.credits), status: result.status };
}
async function finish(userId, reservationId, success) {
  if (!reservationId) return null;
  return db('rpc/finish_generation_credits', {
    method: 'POST',
    body: JSON.stringify({ p_user_id: userId, p_request_id: reservationId, p_success: Boolean(success) })
  });
}
module.exports = { reserve, finish };
