#!/usr/bin/env bash
# Smoke test of a real deployment (run against the COPY of the Sheet, not the live one).
# Usage:
#   export V36_API_URL='https://script.google.com/macros/s/<id>/exec'
#   export V36_BUILD_KEY='<key from Sheet menu "Khoá cho VPS">'
#   bash tests/smoke-storefront-endpoints.sh            # read-only checks + one spam request (writes nothing)
#   SEND_TEST_REQUEST=M0001 bash tests/smoke-storefront-endpoints.sh   # also sends one real "Giữ máy" for M0001
# Keys come from the environment so they never land in a file or a commit.
set -u
: "${V36_API_URL:?set V36_API_URL}"
: "${V36_BUILD_KEY:?set V36_BUILD_KEY}"
pass=0; fail=0
check() { if echo "$2" | grep -q "$3"; then echo "OK   $1"; pass=$((pass+1)); else echo "FAIL $1 -> $(echo "$2" | head -c 300)"; fail=$((fail+1)); fi; }
get() { curl -sSL --max-time 60 "$V36_API_URL?$1"; }
post() { curl -sSL --max-time 60 -H 'Content-Type: text/plain;charset=utf-8' --data "$1" "$V36_API_URL"; }

check "API is up" "$(get '')" '"service":"dong-tien-may-cu"'
check "wrong build key refused" "$(get 'view=catalog&k=wrong')" '"ok":false'

catalog="$(get "view=catalog&k=$V36_BUILD_KEY")"
check "catalog served" "$catalog" '"schema":2'
for field in gia_mua gia_san gia_ky_vong imei5 doi_tac sdt; do
  if echo "$catalog" | grep -q "\"$field\""; then echo "FAIL catalog leaks $field"; fail=$((fail+1)); else pass=$((pass+1)); fi
done
echo "     machines: $(echo "$catalog" | grep -o '"code":"M[0-9]*"' | wc -l), add-ons: $(echo "$catalog" | grep -o '"id":"[a-z0-9-]*"' | wc -l)"

photo_id="$(echo "$catalog" | grep -o '"photos":\["[A-Za-z0-9_-]*' | head -1 | sed 's/.*\["//')"
if [ -n "$photo_id" ]; then
  check "photo of a listed machine served" "$(get "view=photo&id=$photo_id&k=$V36_BUILD_KEY" | head -c 400)" '"mime":"image/'
else
  echo "SKIP photo (no machine posted yet)"
fi
check "unlisted photo refused" "$(get "view=photo&id=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&k=$V36_BUILD_KEY")" '"ok":false'

check "spam request refused" "$(post '{"kind":"public","data":{"loai":"Thu cũ","noi_dung":"iPhone 11","ten":"Test","sdt":"0900000000","fillMs":9000,"website":"x"}}')" '"ok":false'
check "owner action without token refused" "$(post '{"action":"dashboard"}')" '"ok":false'

if [ -n "${SEND_TEST_REQUEST:-}" ]; then
  body="{\"kind\":\"public\",\"data\":{\"loai\":\"Giữ máy\",\"ma_may\":\"$SEND_TEST_REQUEST\",\"ten\":\"Thử hệ thống\",\"sdt\":\"0900000001\",\"hinh_thuc\":\"Đến shop\",\"fillMs\":9000,\"website\":\"\"}}"
  check "real request saved (check tab YeuCau + email)" "$(post "$body")" '"code":"YC'
fi
echo "---- $pass passed, $fail failed"
[ "$fail" -eq 0 ]
