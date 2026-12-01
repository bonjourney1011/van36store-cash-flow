# Cài phần web bán hàng (van36store.com)

Phần này nối sổ dòng tiền với web van36store.com: đăng máy kèm ảnh, nhận yêu cầu giữ máy, thu cũ và đặt lịch của khách, gói kèm và bảng giá dịch vụ.

**Luôn thử trên bản sao Sheet trước.** Chỉ cài vào Sheet thật khi bản sao chạy đúng hết.

## 1. Tạo bản sao Sheet

1. Mở Sheet "Dòng tiền máy", chọn **Tệp → Tạo bản sao**, đặt tên "Dòng tiền máy (THỬ)".
2. Bản sao có sẵn dữ liệu và code Apps Script cũ, nhưng chưa có bản triển khai. Bước 3 sẽ tạo bản triển khai riêng cho nó.

## 2. Đưa code mới lên

### Cách nhanh: dùng clasp (đẩy cả 28 file một lần)

1. Trong bản sao, mở **Tiện ích mở rộng → Apps Script → Cài đặt dự án ⚙️**, copy **Mã tập lệnh** (Script ID).
2. Bật Apps Script API cho tài khoản Google: https://script.google.com/home/usersettings
3. Trong thư mục `5_dong_tien_may_cu`, chạy:
   ```bat
   npx @google/clasp login
   echo {"scriptId":"<Script ID>","rootDir":"apps-script"} > .clasp.json
   npx @google/clasp push --force
   ```
   - `login` mở trình duyệt. Đăng nhập đúng tài khoản sở hữu Sheet.
   - Lệnh `echo` trên dành cho **cmd** của Windows. Không bọc nháy đơn `'...'`: cmd ghi luôn dấu nháy vào file, và clasp báo "Project settings not found". Trong Git Bash thì giữ nháy đơn.
   - `push --force` ghi đè code trong bản sao bằng code ở `apps-script/`.
   File `.clasp.json` đã nằm trong `.gitignore`. Không commit file này.

### Cách tay: dán từng file

Với mỗi file trong `apps-script/` mà dự án chưa có, bấm **＋ → Tập lệnh**, đặt đúng tên (bỏ `.gs`) rồi dán nội dung. File đã có thì dán đè. Các file mới của phần web:

`storefront-constants`, `storefront-listing-planners`, `storefront-admin-payload`, `public-services-builder`, `public-catalog-builder`, `public-request-validation`, `public-request-handler`, `table-row-merge-planner`, `table-row-repository`, `photo-payload-validation`, `photo-drive-storage`, `catalog-build-endpoints`, `email-new-request-notify`, `setup-storefront-sheets`

Các file cũ đã sửa: `action-planner-common`, `action-planners-money-in-and-adjust`, `action-recommendation-rules`, `dashboard-payload-builder`, `domain-constants`, `main-web-app-handlers`, `owner-menu-and-daily-alert`, `setup-sheets-one-time`, `sheet-repository`.

## 3. Cài đặt và triển khai

1. Mở lại bản sao Sheet. Chọn **Dòng tiền → 🛒 Cài web bán hàng (chạy 1 lần)**.
   - Google hỏi thêm quyền **Google Drive** để lưu ảnh máy: bấm **Nâng cao → Đi tới… → Cho phép**.
   - Bước này tạo 3 tab `DangBan`, `YeuCau`, `DichVu` và thư mục Drive riêng "Van36Store - Ảnh máy (riêng tư)". Nó cũng thêm các dòng còn thiếu trong `Config`.
   - Hộp thoại cuối liệt kê ✅ và ❌. Mỗi dấu ❌ có ghi cách sửa.
2. **Triển khai → Tùy chọn triển khai mới → Ứng dụng web**:
   - Thực thi với tư cách: **Tôi**.
   - Ai có quyền truy cập: **Bất kỳ ai**.
   - Copy URL `/exec` của bản sao.
3. **Dòng tiền → 🔑 Tạo link mới** để lấy link quản lý của bản sao.
4. **Dòng tiền → 🗝 Khoá cho VPS lấy dữ liệu web**. Khoá này dùng ở phase 4, khi dán vào file cấu hình trên VPS. Không gửi khoá qua chat, không đưa lên GitHub.

**Khi cài vào Sheet thật (phase 5):** đẩy code xong, chạy **Cài web bán hàng** để cấp quyền Drive. Sau đó vào **Triển khai → Quản lý việc triển khai → ✏️ → Phiên bản: Mới** để giữ nguyên URL. Chưa tạo phiên bản mới thì API vẫn chạy code cũ. Chưa cấp quyền mới thì API trả về trang đăng nhập của Google thay cho JSON.

## 4. Kiểm tra bằng smoke test

```bash
export V36_API_URL='<URL /exec của bản sao>'
export V36_BUILD_KEY='<khoá ở bước 3.4>'
bash tests/smoke-storefront-endpoints.sh
```
Mọi dòng phải là `OK`. Script đọc dữ liệu và gửi 1 yêu cầu rác (bị chặn), không ghi gì vào Sheet. Khi đã có máy đăng (sau phase 3), chạy thêm `SEND_TEST_REQUEST=M0001 bash tests/smoke-storefront-endpoints.sh` để gửi 1 yêu cầu thật. Kiểm tra tab `YeuCau` và email báo.

## 5. Tab DichVu: gói kèm và bảng giá

| Cột | Gói kèm | Bảng giá dịch vụ |
|---|---|---|
| `ma` | mã không dấu, VD `pin-tron-doi`. Đừng đổi khi đã có khách chọn | để trống |
| `nhom` | `Gói kèm` | tên tab trên web, VD `Thay pin`, `Thay màn` |
| `ten` | tên gói | tên dịch vụ |
| `ap_dung` | nhóm máy được mua gói, VD `iPhone`. Trống = mọi máy | dòng máy, VD `iPhone 12` |
| `gia` | giá gói (đồng) | giá đã gồm công |
| `thoi_gian`, `bao_hanh` | để trống | VD `30 phút`, `6 tháng` |
| `dieu_kien` | điều kiện hiện dưới tên gói | để trống |
| `hien` | `Có` / `Không` | `Có` / `Không` |
| `thu_tu` | số nhỏ hiện trước | số nhỏ hiện trước |

Sửa xong là xong, không cần triển khai lại. Web cập nhật ở lần VPS lấy dữ liệu tiếp theo (phase 4).

## 6. Thử trang quản lý mới trên bản sao (đăng máy, khách đặt)

Trang quản lý thật trên GitHub Pages vẫn nối với Sheet thật. Để thử trên bản sao, chạy trang ngay trên máy tính của anh.

1. **Đẩy code mới và tạo phiên bản mới.**
   - Chạy `npx @google/clasp push --force` như ở bước 2.
   - Vào Apps Script, chọn **Triển khai → Quản lý việc triển khai → ✏️ → Phiên bản: Mới → Triển khai**. Bỏ qua bước này thì URL `/exec` vẫn chạy code cũ.
   - Chạy lại **Dòng tiền → 🛒 Cài web bán hàng**. Bước này thêm dòng `sdt_shop` vào `Config`.
2. **Điền Config của bản sao:**
   - `sdt_shop`: điền `0329828288`.
   - `site_url`: điền `http://localhost:4174/?api=<URL /exec của bản sao>`.
     - Muốn thử trên điện thoại, thay `localhost` bằng IP của máy tính trong mạng Wi-Fi. Lấy IP bằng lệnh `ipconfig` trong cmd, xem dòng **IPv4 Address** của Wi-Fi (VD `192.168.1.5`).
     - Điện thoại phải dùng chung Wi-Fi với máy tính.
3. **Chạy trang:** mở terminal trong thư mục `5_dong_tien_may_cu` và chạy `npm run serve`. Lần đầu Windows có thể hỏi tường lửa: chọn **Cho phép** trên mạng riêng.
4. **Lấy link:** chọn **Dòng tiền → 🔑 Tạo link mới**, rồi mở link đó trên máy tính hoặc điện thoại. Góc trên trang sẽ có nhãn vàng **BẢN THỬ**.
5. **Thử các bước sau:**
   - **Đăng máy lên web:** chụp 3 đến 6 ảnh, lưu bài, rồi sao chép bài Facebook.
   - **Thử lúc mạng yếu:** đang tải ảnh thì tắt Wi-Fi điện thoại. Tấm ảnh hiện **Thử lại**. Bật Wi-Fi lại rồi bấm Thử lại.
   - **Khách đặt:** trong Git Bash chạy `SEND_TEST_REQUEST=M0001 bash tests/smoke-storefront-endpoints.sh` (đổi `M0001` thành mã máy vừa đăng). Sau đó vào **Máy & đơn → Khách đặt**, bấm Giữ máy, Huỷ, Chốt bán.

Khi `site_url` của bản sao trỏ về máy anh, link trong email báo khách đặt của bản sao cũng mở trang thử. Sheet thật không bị ảnh hưởng.

