/**
 * Read-only views for the VPS that builds van36store.com:
 *   GET /exec?view=catalog&k=<BUILD_KEY>          -> { ok, version, generatedAt, catalog }
 *   GET /exec?view=photo&id=<fileId>&k=<BUILD_KEY> -> { ok, id, mime, base64, updated }
 * The key is a separate secret from the owner's token: leaking it shows only what the website shows anyway.
 */
var BUILD_KEY_PROPERTY = 'BUILD_KEY';
var MAX_BAD_BUILD_KEYS = 10;
var BAD_BUILD_KEY_WINDOW_SECONDS = 600;

function checkBuildKey_(key) {
  var expected = PropertiesService.getScriptProperties().getProperty(BUILD_KEY_PROPERTY);
  if (!expected) return { ok: false, error: 'build-key-not-set' };
  // The right key always passes, so junk traffic on the public /exec URL can never freeze the website.
  if (typeof key === 'string' && key === expected) return { ok: true };
  var cache = CacheService.getScriptCache();
  var badCount = Number(cache.get('bad_build_key_count') || 0);
  if (badCount >= MAX_BAD_BUILD_KEYS) return { ok: false, error: 'locked' };
  cache.put('bad_build_key_count', String(badCount + 1), BAD_BUILD_KEY_WINDOW_SECONDS);
  return { ok: false, error: 'unauthorized' };
}

function rotateBuildKey_() {
  var key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 48);
  PropertiesService.getScriptProperties().setProperty(BUILD_KEY_PROPERTY, key);
  CacheService.getScriptCache().remove('bad_build_key_count');
  return key;
}

function handleBuildView_(params) {
  var auth = checkBuildKey_(params.k);
  if (!auth.ok) return auth;
  var state = readState();
  // A missing or renamed tab must not look like "the shop sold everything": the VPS keeps the last good site.
  if (!state.listings) return { ok: false, error: 'storefront-not-installed' };
  var catalog = buildPublicCatalog(state, startOfDay(new Date()));
  if (params.view === 'catalog') {
    return { ok: true, version: catalogVersion(catalog), generatedAt: new Date().toISOString(), catalog: catalog };
  }
  if (params.view === 'photo') {
    var id = String(params.id || '');
    if (!isPublicPhotoId(catalog, id)) return { ok: false, error: 'not-found' };
    var photo = readPhotoForBuild_(id);
    if (!photo) return { ok: false, error: 'not-found' };
    return { ok: true, id: id, mime: photo.mime, base64: photo.base64, updated: photo.updated };
  }
  return { ok: false, error: 'unknown-view' };
}
