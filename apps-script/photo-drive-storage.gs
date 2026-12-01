/**
 * Machine photos live in one private Drive folder of the deploying account. Nothing is shared publicly:
 * the VPS fetches a photo through the build endpoint, and only if a visible listing names it.
 */
var PHOTO_FOLDER_PROPERTY = 'PHOTO_FOLDER_ID';
var PHOTO_FOLDER_NAME = 'Van36Store - Ảnh máy (riêng tư)';

/** Returns the folder, creating it only when asked (setupStorefront). */
function getPhotoFolder_(createIfMissing) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PHOTO_FOLDER_PROPERTY);
  if (id) {
    try {
      var existing = DriveApp.getFolderById(id);
      // A folder in the trash still opens, but Drive deletes what is inside after 30 days.
      if (!existing.isTrashed()) return existing;
      console.warn('Photo folder is in the trash');
    } catch (err) {
      console.warn('Photo folder missing', err);
    }
  }
  if (!createIfMissing) return null;
  var folder = DriveApp.createFolder(PHOTO_FOLDER_NAME);
  props.setProperty(PHOTO_FOLDER_PROPERTY, folder.getId());
  return folder;
}

/** photo = readPhotoPayload(...) result. Returns the Drive file id. */
function savePhoto_(photo, now) {
  var folder = getPhotoFolder_(false);
  if (!folder) throw { userError: 'Chưa cài thư mục ảnh. Nhờ người quản trị chạy lệnh cài đặt (cai-dat).' };
  var name = buildPhotoFileName(photo.machineCode, now, Utilities.getUuid(), photo.extension);
  var blob = Utilities.newBlob(Utilities.base64Decode(photo.base64), photo.mime, name);
  return folder.createFile(blob).getId();
}

/** Only files inside the photo folder can be read, even if a wrong id slipped into a listing. */
function readPhotoForBuild_(fileId) {
  var folder = getPhotoFolder_(false);
  if (!folder) return null;
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (err) {
    return null;
  }
  var parents = file.getParents();
  var inFolder = false;
  while (parents.hasNext()) {
    if (parents.next().getId() === folder.getId()) inFolder = true;
  }
  if (!inFolder) return null;
  var blob = file.getBlob();
  return { mime: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()), updated: file.getLastUpdated().toISOString() };
}
