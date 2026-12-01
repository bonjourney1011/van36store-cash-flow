#!/usr/bin/env bash
# Downloads a fresh copy of the shop database to _db/van36store-moi-nhat.sqlite for DBeaver (read-only viewing).
# Always the same file name, so one DBeaver connection keeps working: Disconnect in DBeaver, run this, Connect.
# The copy has no owner token or VPS key, and one plain table per tab: May, SoTien, Config, DangBan...
# Usage (Git Bash, from 5_dong_tien_may_cu): bash tools/tai-ban-sao-db-xem-dbeaver.sh
set -euo pipefail
KEY="${V36_SSH_KEY:-$HOME/.ssh/mobeauty_vps}"
VPS="mo@103.195.237.102"
NAME="van36store-$(date +%Y%m%d-%H%M%S).sqlite"
TARGET="_db/van36store-moi-nhat.sqlite"
ssh -i "$KEY" "$VPS" "docker exec van36store-van36store-api-1 node --disable-warning=ExperimentalWarning vps-runtime/cli.mjs xuat-db /data/export/$NAME >/dev/null"
mkdir -p _db
scp -q -i "$KEY" "$VPS:van36store/shop-data/export/$NAME" "_db/$NAME.tai"
ssh -i "$KEY" "$VPS" "rm -f ~/van36store/shop-data/export/$NAME"
# Windows locks a file DBeaver has open: then the new copy stays beside it under a dated name.
if mv -f "_db/$NAME.tai" "$TARGET" 2>/dev/null; then
  echo "Đã cập nhật $TARGET ($(date '+%H:%M %d/%m')). Trong DBeaver bấm Connect (hoặc F5) để xem số mới."
else
  mv -f "_db/$NAME.tai" "_db/$NAME"
  echo "DBeaver đang giữ $TARGET nên chưa ghi đè được. Bản mới nằm ở _db/$NAME."
  echo "Lần sau: trong DBeaver bấm Disconnect trước, rồi chạy lại lệnh này."
fi
