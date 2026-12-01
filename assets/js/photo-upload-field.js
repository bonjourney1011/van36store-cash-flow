// Photo field of the "Đăng máy" form. Photos upload one at a time as soon as they are picked, so a weak
// 4G link only retries the photo that failed. The field's value is the ordered list of saved Drive ids;
// the first one is the cover. Saved photos (editing a listing) load back as thumbnails through "xem_anh".
import { el } from './dom-and-format-helpers.js';
import { callApi } from './api-client-with-token.js';
import { resizeMachinePhoto } from './photo-image-resizer.js';

const MAX_PHOTOS = 8;
const RETRY_DELAY_MS = 2000;
const READ_ERROR = { 'too-large': 'Ảnh quá lớn.', decode: 'Không đọc được ảnh này, chọn ảnh khác.' };

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Fills f.body / f.refresh / f.pending for action-form-controller.js. */
export function buildPhotoField(f, ctx) {
  const { spec } = f;
  const { values } = ctx;
  // status: saved (already on Drive) | resizing | uploading | error | done
  const items = (values[spec.name] || []).map((id) => ({ id, status: 'saved', preview: '' }));
  const grid = el('div', { class: 'photo-grid' });
  const note = el('p', { class: 'field__preview' });
  let queue = Promise.resolve();
  // One failed photo must never stall the photos queued after it.
  const enqueue = (job) => { queue = queue.then(job).catch((err) => console.warn('Ảnh lỗi', err)); };

  const sync = () => {
    values[spec.name] = items.filter((item) => item.id).map((item) => item.id);
    render();
    ctx.changed(false);
  };

  async function upload(item) {
    for (let attempt = 0; attempt < 2; attempt++) {
      item.status = 'uploading';
      render();
      const result = await callApi('tai_anh', { ma_may: values.ma_may, mime: item.photo.mime, base64: item.photo.base64 });
      if (result.ok) {
        Object.assign(item, { id: result.id, status: 'done', photo: null });
        return sync();
      }
      item.error = result.error;
      if (attempt === 0) await wait(RETRY_DELAY_MS);
    }
    item.status = 'error';
    return sync();
  }

  async function prepare(item, file) {
    try {
      item.photo = await resizeMachinePhoto(file);
      item.preview = item.photo.dataUrl;
    } catch (err) {
      Object.assign(item, { status: 'error', error: READ_ERROR[err.message] || READ_ERROR.decode, unreadable: true });
      return sync();
    }
    return upload(item);
  }

  function addFiles(fileList) {
    const room = MAX_PHOTOS - items.length;
    const files = Array.from(fileList || []).slice(0, Math.max(0, room));
    note.textContent = fileList && fileList.length > files.length ? `Tối đa ${MAX_PHOTOS} ảnh, đã bỏ bớt ảnh thừa.` : '';
    for (const file of files) {
      const item = { id: '', status: 'resizing', preview: '' };
      items.push(item);
      enqueue(() => prepare(item, file));
    }
    sync();
  }

  async function loadSavedThumbnails() {
    for (const item of items.filter((i) => i.status === 'saved' && !i.preview)) {
      const result = await callApi('xem_anh', { id: item.id });
      if (!grid.isConnected) return;
      if (result.ok) item.preview = `data:${result.mime};base64,${result.base64}`;
      else item.missing = true;
      render();
    }
  }

  const move = (item, toFront) => {
    items.splice(items.indexOf(item), 1);
    if (toFront) items.unshift(item); else items.push(item);
    sync();
  };

  function tile(item, index) {
    const busy = item.status === 'resizing' || item.status === 'uploading';
    const label = busy ? (item.status === 'resizing' ? 'Đang thu nhỏ…' : 'Đang tải lên…')
      // A long network message does not fit a thumbnail; short reasons ("Ảnh quá lớn.") stay.
      : item.status === 'error' ? (item.error && item.error.length <= 40 ? item.error : 'Chưa tải được')
        : item.missing ? 'Không mở được ảnh' : '';
    return el('div', { class: `photo-tile${item.status === 'error' ? ' photo-tile--error' : ''}` },
      item.preview ? el('img', { src: item.preview, alt: `Ảnh ${index + 1}` }) : el('span', { class: 'photo-tile__blank', text: '📷' }),
      index === 0 && item.id ? el('span', { class: 'photo-tile__cover', text: 'Bìa' }) : null,
      label ? el('span', { class: 'photo-tile__status', text: label }) : null,
      el('div', { class: 'photo-tile__actions' },
        item.status === 'error' && !item.unreadable
          ? el('button', { type: 'button', text: 'Thử lại', onclick: () => retry(item) }) : null,
        index > 0 && item.id ? el('button', { type: 'button', text: 'Bìa', onclick: () => move(item, true) }) : null,
        busy ? null : el('button', { type: 'button', 'aria-label': `Xoá ảnh ${index + 1}`, text: '✕', onclick: () => { items.splice(items.indexOf(item), 1); sync(); } })));
  }

  /** The button turns into "Đang tải lên…" at once, so a double tap cannot queue the same photo twice. */
  function retry(item) {
    if (item.status !== 'error' || !item.photo) return;
    item.status = 'uploading';
    render();
    enqueue(() => upload(item));
  }

  // Built once: iOS only reports the picked files to the very input that opened the picker,
  // so re-rendering (e.g. a thumbnail arriving) must not replace it.
  const picker = el('input', { type: 'file', accept: 'image/*', multiple: true, class: 'photo-picker', onchange: (event) => { addFiles(event.target.files); event.target.value = ''; } });
  const addLabel = el('small');
  const add = el('label', { class: 'photo-tile photo-tile--add' }, picker, el('span', { text: '＋' }), addLabel);

  function render() {
    addLabel.textContent = items.length ? 'Thêm ảnh' : 'Chọn / chụp ảnh';
    const tiles = items.map(tile);
    if (items.length < MAX_PHOTOS) tiles.push(add);
    grid.replaceChildren(...tiles);
  }

  f.body = el('div', {}, grid, note);
  f.refresh = render;
  f.pending = () => {
    if (items.some((i) => i.status === 'resizing' || i.status === 'uploading')) return 'Ảnh đang tải lên, đợi xong rồi lưu nhé.';
    if (items.some((i) => i.status === 'error')) return 'Có ảnh chưa tải được: bấm "Thử lại" hoặc xoá ảnh đó.';
    return '';
  };
  render();
  loadSavedThumbnails();
}
