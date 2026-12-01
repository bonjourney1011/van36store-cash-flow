// "Thao tác gần đây": the last cash-book actions, each with a "Huỷ" button while it can still be undone.
// Undoing writes reversing rows (nothing is deleted), so the cash book keeps the whole trail.
import { el, card } from './dom-and-format-helpers.js';
import { ACTION_SPECS } from './main-action-form-specs.js';

const whenText = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

function historyItem(entry, quick) {
  const title = entry.thao_tac === 'huy_thao_tac' ? '↩️ Huỷ thao tác' : `${ACTION_SPECS[entry.thao_tac]?.icon || ''} ${ACTION_SPECS[entry.thao_tac]?.title || entry.thao_tac}`;
  const undone = entry.trang_thai === 'Đã huỷ';
  const undo = entry.canUndo
    ? el('button', {
      class: 'btn btn--ghost', type: 'button', text: 'Huỷ',
      onclick: async (event) => {
        const ok = window.confirm(`Huỷ thao tác này?\n\n${entry.tom_tat}\n\nSổ sẽ ghi dòng đảo để trả tiền và máy về như trước. Không dòng nào bị xoá.`);
        if (!ok) return;
        event.currentTarget.disabled = true;
        await quick('huy_thao_tac', { ma_tt: entry.ma_tt });
      }
    })
    : null;
  return el('article', { class: `item${undone ? ' item--done' : ''}` },
    el('div', { class: 'item__head' },
      el('div', {}, el('p', { class: 'item__name', text: title.trim() }), el('span', { class: 'item__code', text: `${whenText(entry.thoi_gian)} · ${entry.ma_tt}` })),
      undone ? el('span', { class: 'chip', text: 'Đã huỷ' }) : null),
    el('p', { class: 'item__advice', text: entry.tom_tat }),
    undo ? el('div', { class: 'item__actions' }, undo)
      : (!undone && entry.thao_tac !== 'huy_thao_tac' && entry.reason ? el('p', { class: 'card__hint', text: entry.reason }) : null));
}

/** null before the action log exists on this database. */
export function actionHistoryCard(payload, quick) {
  if (!payload.history) return null;
  return card('Thao tác gần đây · nhập nhầm thì bấm Huỷ',
    payload.history.length ? payload.history.map((entry) => historyItem(entry, quick))
      : el('p', { class: 'muted', text: 'Chưa có thao tác nào từ khi chuyển sang hệ thống mới.' }),
    el('p', { class: 'card__hint', text: 'Huỷ thao tác mới nhất trước. Sửa tên, IMEI, tình trạng máy thì dùng "Sửa thông tin máy".' }));
}
