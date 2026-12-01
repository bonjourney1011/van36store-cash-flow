/**
 * The only door customers use: requests from the website form (Giữ máy / Thu cũ / Đặt lịch).
 * Runs before the owner's token check, so junk here never counts against the owner's token lock.
 * Writes one YeuCau row at most and never changes a machine or what the website shows.
 */
var REQUEST_SEQ_PROPERTY = 'REQUEST_SEQ';
var PUBLIC_BURST_KEY = 'public_request_burst';
var PUBLIC_BURST_SECONDS = 600;
var PUBLIC_BUSY_MESSAGE = 'Shop đang nhận nhiều yêu cầu. Bạn gọi hoặc nhắn Messenger giúp shop nhé.';

function handlePublicRequest_(payload, rawLength) {
  if (rawLength > MAX_PUBLIC_BODY_CHARS) return { ok: false, error: 'Nội dung quá dài. Bạn rút gọn ghi chú giúp shop nhé.' };
  // Checks that need no Sheet run first, so junk never takes the lock or counts toward the burst limit.
  var early = quickRejectPublicRequest(payload.data);
  if (early) return early;
  var cache = CacheService.getScriptCache();
  // Fixed 10-minute window: the key changes every window instead of the timer restarting on each hit.
  var burstKey = PUBLIC_BURST_KEY + '_' + Math.floor(Date.now() / (PUBLIC_BURST_SECONDS * 1000));
  var burst = Number(cache.get(burstKey) || 0);
  if (burst >= MAX_PUBLIC_REQUESTS_PER_10_MIN) return { ok: false, error: PUBLIC_BUSY_MESSAGE };
  cache.put(burstKey, String(burst + 1), PUBLIC_BURST_SECONDS);

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: BUSY_MESSAGE };
  var saved = null;
  var config = null;
  var result;
  try {
    var state = readState();
    if (!state.listings) return { ok: false, error: 'Shop chưa mở nhận yêu cầu trên web. Bạn gọi shop giúp nhé.' };
    config = state.config;
    var props = PropertiesService.getScriptProperties();
    var now = new Date();
    var sequence = nextFreeRequestSequence(state.requests, now, Number(props.getProperty(REQUEST_SEQ_PROPERTY)) || 0);
    var ctx = {
      machines: state.machines, listings: state.listings, requests: state.requests, services: state.services,
      now: now, today: startOfDay(now), newRequestCode: buildRequestCode(now, sequence)
    };
    result = planPublicRequest(payload.data, ctx);
    if (result.ok && result.plan) {
      applyPlan(result.plan, state.machines, now);
      props.setProperty(REQUEST_SEQ_PROPERTY, String(sequence));
      SpreadsheetApp.flush();
      saved = result.plan.rowOps[0].values;
    }
  } finally {
    lock.releaseLock();
  }
  if (saved) notifyNewRequest_(saved, config);
  // Never send the plan back: the customer only needs the code and a message.
  return result.ok ? { ok: true, code: result.code, message: result.message } : { ok: false, error: result.error };
}
