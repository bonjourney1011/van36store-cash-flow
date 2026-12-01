// Entry point: token gate, tab switching, load/refresh, and the submit → re-render loop.
import { el, newRequestId } from './dom-and-format-helpers.js';
import { isApiConfigured, captureToken, forgetToken, setToken, callApi } from './api-client-with-token.js';
import { renderOverview } from './overview-renderers.js';
import { renderLists } from './machine-and-order-lists.js';
import { renderInputTab, specFor } from './input-tab-renderer.js';
import { openActionForm } from './action-form-controller.js';
import { renderSharePanel } from './listing-share-panel.js';

const views = {
  overview: document.getElementById('view-overview'),
  input: document.getElementById('view-input'),
  lists: document.getElementById('view-lists')
};
const gate = document.getElementById('gate');
const tabbar = document.getElementById('tabbar');
const dateLabel = document.getElementById('today-label');
let payload = null;
let formHost = null;
let toastTimer = null;

function showGate(title, text) {
  gate.replaceChildren(el('h2', { text: title }), el('p', { class: 'muted', text }));
  gate.hidden = false;
  tabbar.hidden = true;
  Object.values(views).forEach((view) => { view.hidden = true; });
}

function toast(message, isError) {
  const box = document.getElementById('toast');
  box.textContent = message;
  box.className = `toast${isError ? ' toast--error' : ''}`;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, isError ? 6000 : 4000);
}

function selectTab(name) {
  for (const [key, view] of Object.entries(views)) view.hidden = key !== name;
  tabbar.querySelectorAll('button').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.tab === name)));
  window.scrollTo({ top: 0 });
}

function openAction(action, prefill) {
  selectTab('input');
  const spec = specFor(action);
  openActionForm(formHost, action, spec, payload, prefill, {
    onSubmit: async (serverAction, data, requestId) => {
      const result = await submitAction(serverAction, data, requestId);
      if (result.ok && spec.repeatWith) {
        openAction(action, Object.fromEntries(spec.repeatWith.filter((key) => data[key] != null).map((key) => [key, data[key]])));
      }
      if (result.ok && spec.share) share(data.ma_may);
      return result;
    },
    onClose: () => formHost.replaceChildren(),
    onReopen: (nextPrefill) => openAction(action, nextPrefill)
  });
}

/** Facebook post + link of a listed machine, shown where forms open. */
function share(code) {
  const panel = renderSharePanel(payload, code, { toast, onClose: () => formHost.replaceChildren() });
  if (!panel) return;
  selectTab('input');
  formHost.replaceChildren(panel);
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** One-tap actions from the lists (call a customer back, hide a listing): the page stays on the lists tab. */
async function quick(action, data) {
  const result = await submitAction(action, data, newRequestId(), 'lists');
  if (!result.ok) toast(result.error, true);
  return result;
}

/**
 * keepForm: a refresh or a one-tap action from the lists leaves a half-filled form (and its uploaded
 * photos) where it is. Saving a form rebuilds everything.
 */
function renderAll(keepForm = false) {
  gate.hidden = true;
  tabbar.hidden = false;
  const [y, m, d] = payload.dashboard.today.split('-');
  dateLabel.textContent = `${d}/${m}/${y}`;
  renderOverview(views.overview, payload);
  renderLists(views.lists, payload, { openAction, quick, share });
  if (!(keepForm && formHost?.querySelector('form'))) formHost = renderInputTab(views.input, payload, openAction);
}

function handleFailure(result) {
  if (result.unauthorized) {
    forgetToken();
    showGate('Cần link riêng', result.error);
    return true;
  }
  return false;
}

async function load() {
  const result = await callApi('dashboard');
  if (!result.ok) {
    if (!handleFailure(result)) {
      if (payload) toast(result.error, true);
      else showGate('Chưa tải được', result.error);
    }
    return;
  }
  payload = result;
  const current = Object.keys(views).find((key) => !views[key].hidden) || 'overview';
  renderAll(true);
  selectTab(current);
}

async function submitAction(action, data, requestId, stayOn = 'input') {
  const result = await callApi(action, data, requestId);
  if (!result.ok) {
    handleFailure(result);
    return result;
  }
  toast(result.message || 'Đã lưu.');
  if (result.dashboard) {
    payload = result;
    renderAll(stayOn !== 'input');
    selectTab(stayOn);
  } else {
    await load();
  }
  return result;
}

function init() {
  tabbar.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tab]');
    if (button) selectTab(button.dataset.tab);
  });
  document.getElementById('refresh').addEventListener('click', () => { toast('Đang tải lại…'); load(); });
  if (!isApiConfigured()) {
    showGate('Chưa kết nối', 'Điền apiUrl trong assets/js/site-config.js.');
    return;
  }
  const token = captureToken();
  if (!token) {
    showGate('Cần link riêng', 'Mở trang bằng link riêng (có #t=…) được gửi qua tin nhắn. Mở 1 lần là điện thoại tự nhớ.');
    return;
  }
  setToken(token);
  views.overview.replaceChildren(el('p', { class: 'loading', text: 'Đang tải số liệu…' }));
  views.overview.hidden = false;
  load();
}

init();
