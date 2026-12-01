/**
 * Web app entry points. Deploy: Execute as "Me", Who has access "Anyone" (the token guards the data).
 * Every path returns JSON; an uncaught error would come back as an HTML page,
 * which the browser reports as a CORS failure.
 */
var REQUEST_REPLAY_SECONDS = 21600;
var BUSY_MESSAGE = 'Hệ thống đang bận, thử lại sau ít phút nhé.';

/**
 * Plain GET only confirms the deployment works. ?view=catalog|photo&k=<BUILD_KEY> serves the VPS that
 * builds the website (catalog-build-endpoints.gs); nothing private is reachable on GET.
 */
function doGet(e) {
  return respondJson_(function () {
    var params = (e && e.parameter) || {};
    if (params.view) return handleBuildView_(params);
    return { ok: true, service: 'dong-tien-may-cu' };
  });
}

/**
 * Body (text/plain JSON):
 * - customers: { kind: 'public', data: {...} } -> public-request-handler.gs (checked BEFORE the token);
 * - owner: { t: token, action: 'dashboard' | 'tai_anh' | 'xem_anh' | <planner name>, data: {...}, requestId }.
 */
function doPost(e) {
  return respondJson_(function () {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var payload = JSON.parse(raw);
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'Dữ liệu không hợp lệ.' };
    if (payload.kind === 'public') return handlePublicRequest_(payload, raw.length);
    var auth = checkAccessToken_(payload.t);
    if (!auth.ok) return auth;

    var action = cleanText(payload.action, 20);
    var now = new Date();
    if (action === 'dashboard') return buildDashboardPayload(readState(), startOfDay(now), now);
    if (action === 'tai_anh') return uploadListingPhoto_(payload.data, now);
    if (action === 'xem_anh') return viewListingPhoto_(payload.data);
    return runAction_(action, payload);
  });
}

/** One photo per call, so a weak 4G link only retries the photo that failed. Returns { ok, id }. */
function uploadListingPhoto_(data, now) {
  try {
    return { ok: true, id: savePhoto_(readPhotoPayload(data), now) };
  } catch (err) {
    if (err && err.userError) return { ok: false, error: err.userError };
    throw err;
  }
}

/** The owner's page shows saved photos again when editing a listing. Only files in the photo folder. */
function viewListingPhoto_(data) {
  var id = String((data && data.id) || '');
  if (!DRIVE_ID_PATTERN.test(id)) return { ok: false, error: 'Mã ảnh không hợp lệ.' };
  var photo = readPhotoForBuild_(id);
  return photo ? { ok: true, id: id, mime: photo.mime, base64: photo.base64 } : { ok: false, error: 'Không tìm thấy ảnh.' };
}

function runAction_(action, payload) {
  // One id per filled form: a retry after a timeout gets the first answer back instead of a duplicate.
  var requestId = typeof payload.requestId === 'string' ? payload.requestId.replace(/[^\w-]/g, '').slice(0, 64) : '';
  var cache = CacheService.getScriptCache();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: BUSY_MESSAGE };
  try {
    var replay = requestId && cache.get('req_' + requestId);
    if (replay) return JSON.parse(replay);

    var state = readState();
    var now = new Date();
    var today = startOfDay(now);
    var createsMachine = ACTIONS_CREATING_MACHINE.indexOf(action) !== -1;
    var ctx = {
      machines: state.machines, ledger: state.ledger, config: state.config,
      listings: state.listings, requests: state.requests, services: state.services, actions: state.actions,
      today: today, now: now, newCode: createsMachine ? peekNextMachineCode(state.machines) : ''
    };
    var result = planAction(action, payload.data, ctx);
    if (!result.ok) return result;
    // Cash-book actions are logged with their "before" state, so a mistake can be undone (action-history-log.gs).
    var logOp = buildActionLogOp(action, result, ctx);
    if (logOp) result.plan.rowOps.push(logOp);

    applyPlan(result.plan, state.machines, now);
    if (createsMachine) commitMachineCode(ctx.newCode);
    SpreadsheetApp.flush();
    // The full dashboard is too big for the cache; a replayed request just tells the page to reload.
    if (requestId) cache.put('req_' + requestId, JSON.stringify({ ok: true, message: result.message, replayed: true }), REQUEST_REPLAY_SECONDS);

    var response = buildDashboardPayload(readState(), today, now);
    response.message = result.message;
    if (result.slug) response.slug = result.slug;
    return response;
  } finally {
    lock.releaseLock();
  }
}

function respondJson_(handler) {
  var body;
  try {
    body = handler();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    body = { ok: false, error: BUSY_MESSAGE };
  }
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
