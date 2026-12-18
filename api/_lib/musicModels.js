const FREE_MODELS = new Set(['ACE_STEP', 'ACESTEP', 'FREE', 'OPEN', 'SELF_HOST']);
const SUNO_MODELS = new Set(['V6_MINI', 'V6', 'V6_WILD']);
const PREMIUM_PLAN_MODELS = new Set(['V6', 'V6_WILD']);

function normalize(value) {
  return String(value || '').toUpperCase().replace(/[\s-]+/g, '_');
}
function isFreeModel(value) {
  const model = normalize(value);
  return FREE_MODELS.has(model) || model.startsWith('ACE_STEP');
}
function isSunoModel(value) {
  return SUNO_MODELS.has(normalize(value));
}
function requiresPremiumPlan(value) {
  return PREMIUM_PLAN_MODELS.has(normalize(value));
}
module.exports = { normalize, isFreeModel, isSunoModel, requiresPremiumPlan };
