// This module only checks the trusted host's projection of a complete lookup.
// No journal, transport, execution, or authority to issue another attempt.
const fields = ['operation', 'round', 'nonce', 'sha256'];
const label = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(s);
const exact = (o, keys) => o && Object.getPrototypeOf(o) === Object.prototype &&
  Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
const report = (status, code) => ({schemaVersion:1, status, ready:status === 'passed', code});

export function checkEffect(expected, rows) {
  if (!exact(expected, fields) || !label(expected.operation) || !label(expected.round) ||
      typeof expected.nonce !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(expected.nonce) ||
      typeof expected.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(expected.sha256))
    return report('unverified', 'INVALID_BINDING');
  if (!Array.isArray(rows) || rows.length !== 1)
    return report('unverified', 'NEED_ONE_RECEIPT');
  const row = rows[0];
  if (!exact(row, [...fields, 'outcome']) || fields.some(k => row[k] !== expected[k]))
    return report('unverified', 'UNBOUND_RECEIPT');
  if (row.outcome === 'applied') return report('passed', 'APPLIED');
  if (row.outcome === 'not-applied') return report('failed', 'NOT_APPLIED');
  return report('unverified', 'UNKNOWN_OUTCOME');
}

export function checkEffectInput(request) {
  return exact(request, ['schemaVersion','expected','rows']) && request.schemaVersion === 1
    ? checkEffect(request.expected, request.rows)
    : report('unverified', 'INVALID_REQUEST');
}
