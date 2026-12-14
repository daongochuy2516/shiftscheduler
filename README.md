# Thinkmay Team Board

Ứng dụng xếp ca nội bộ cho nhân viên. React + Vite + TypeScript + Tailwind, backend là Supabase (Postgres + Auth + Realtime). Không có server riêng: trình duyệt nói chuyện thẳng với Supabase, các luật quan trọng nằm ở database.

Mô hình dữ liệu cốt lõi: **một ca chứa nhiều lượt phân công**, mỗi nhân viên trong ca có khung giờ, trạng thái (*chờ xác nhận* / *đã xác nhận*) và **nơi trực** (một hoặc nhiều, ví dụ Fanpage, Discord) riêng.

```
Ca: Sáng, 08:00–13:00
├── Huy    08:00–13:00   đã xác nhận    Fanpage, Discord
├── Thiên  10:00–13:00   đã xác nhận    Discord
└── An     08:00–11:00   chờ xác nhận   Fanpage
```

Các trang: **Lịch**, **Tất cả ca**, **Tổng kết**, **Ca của tôi**, **Chờ xác nhận**, **Nhật ký**, **Trạng thái**, **Hướng dẫn**, **Hồ sơ của tôi** (kèm tài khoản ngân hàng của bạn), và **Ops** (chỉ admin: tài khoản và thông tin ngân hàng của team).

Toàn bộ mã nguồn nằm trong [shift-management/](shift-management/). Mọi đường dẫn file trong tài liệu này (`src/…`, `supabase/…`, `public/…`) đều tính từ thư mục đó.

Tài liệu liên quan: [roadmap.md](shift-management/roadmap.md) (thiết kế phân quyền, luật điểm danh và phần còn chưa làm); trang **Hướng dẫn** trong ứng dụng là bản viết cho nhân viên, nội dung ở `src/help/content.ts`.

---

## Mục lục

- [1. Chạy dự án](#1-chạy-dự-án)
- [2. Đăng nhập và đăng xuất](#2-đăng-nhập-và-đăng-xuất)
- [3. Thanh điều hướng chung](#3-thanh-điều-hướng-chung)
- [4. Trang Lịch — ba chế độ xem](#4-trang-lịch--ba-chế-độ-xem)
- [5. Đọc timeline ngày](#5-đọc-timeline-ngày)
- [6. Tạo, sửa và xoá ca](#6-tạo-sửa-và-xoá-ca)
- [7. Ca mẫu và nhận ca nhanh](#7-ca-mẫu-và-nhận-ca-nhanh)
- [8. Ba trang lọc](#8-ba-trang-lọc)
- [8b. Chấm công và luật điểm danh](#8b-chấm-công-và-luật-điểm-danh)
- [8c. Trang Tổng kết](#8c-trang-tổng-kết)
- [9. Đa ngôn ngữ và cập nhật thời gian thực](#9-đa-ngôn-ngữ-và-cập-nhật-thời-gian-thực)
- [9b. Nhật ký thao tác](#9b-nhật-ký-thao-tác)
- [9c. Thông báo](#9c-thông-báo)
- [9d. Hướng dẫn và bài từng bước](#9d-hướng-dẫn-và-bài-từng-bước)
- [9e. Trang Trạng thái](#9e-trang-trạng-thái)
- [9f. Giao diện sáng / tối và chữ bôi đen](#9f-giao-diện-sáng--tối-và-chữ-bôi-đen)
- [9g. Cài ứng dụng và dùng khi mất mạng](#9g-cài-ứng-dụng-và-dùng-khi-mất-mạng)
- [10. Tra cứu nhanh](#10-tra-cứu-nhanh)
- [11. Dành cho quản trị viên](#11-dành-cho-quản-trị-viên)
- [12. Cấu trúc mã nguồn](#12-cấu-trúc-mã-nguồn)

---

## 1. Chạy dự án

Mọi lệnh chạy trong thư mục `shift-management/` (file `package.json` ở gốc repo không phải ứng dụng). Cần Node 22 (`.nvmrc`).

```bash
cd shift-management
npm ci           # cài đúng phiên bản trong package-lock.json
npm run dev      # http://localhost:5173
npm run build    # tsc -b && vite build: kiểm tra kiểu + build production
npm run lint     # oxlint
```

Không có test tự động: `build` và `lint` là toàn bộ phần máy kiểm tra, còn lại phải mở ứng dụng lên thử. `lint` hiện có sẵn 2 cảnh báo `set-state-in-effect` (`useActionLogs.ts`, `ScheduleContext.tsx`) — đã biết, không phải lỗi mới.

**Triển khai.** Ứng dụng là SPA tĩnh, đang deploy trên Netlify (`npm run build` ra thư mục `dist/`). `public/_redirects` đưa mọi đường dẫn về `index.html` để mở thẳng `/pending` hay `/shifts?...` không bị 404. `build` sinh thêm `sw.js` (service worker) và `manifest.webmanifest` cho phần cài ứng dụng / offline ([mục 9g](#9g-cài-ứng-dụng-và-dùng-khi-mất-mạng)). Đổi tên miền thì cập nhật **Site URL** và **Redirect URLs** của Supabase ([mục 11](#thiết-lập-auth-cần-thiết)).

### Biến môi trường

Tạo file `.env` trong thư mục `shift-management/` (xem mẫu ở `.env.example`):

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Dự án cũ dùng tên `VITE_SUPABASE_ANON_KEY` — ứng dụng chấp nhận cả hai tên.
Tuyệt đối **không** đặt `service_role` key vào đây: mọi biến `VITE_` đều được gửi xuống trình duyệt.

> Vite chỉ đọc `.env` lúc khởi động. Sửa xong phải khởi động lại `npm run dev`.

### SQL cần chạy trên Supabase

Chạy theo thứ tự trong **SQL Editor** của Supabase:

| File | Nội dung |
| --- | --- |
| `supabase/schema.sql` | 3 bảng `profiles` / `shifts` / `shift_assignments`, RLS, trigger tạo profile tự động, Realtime |
| `supabase/002_shift_templates.sql` | Bảng `shift_templates` + cột `shifts.template_id` cho tính năng ca mẫu |
| `supabase/003_action_logs.sql` | Bảng `action_logs` + trigger ghi nhật ký, quyền chỉ-đọc |
| `supabase/004_template_colors.sql` | Cột `shift_templates.color` — màu cho ca mẫu |
| `supabase/005_attendance.sql` | Chấm công: cột `profiles.role`, `shift_assignments.confirmed_at` và các trigger luật điểm danh ([mục 8b](#8b-chấm-công-và-luật-điểm-danh)) |
| `supabase/006_shift_rules.sql` | Nhân viên chỉ thao tác phần của mình: rời ca trong 30 phút, không thêm / sửa / gỡ người khác, không sửa / xoá ca có người khác ([mục 8b](#8b-chấm-công-và-luật-điểm-danh)). Cần 005 trước; thay luật "ca tạo quá 30 phút không xoá được" của 005 |
| `supabase/007_accounts.sql` | Tab Tài khoản của trang Ops: cột `profiles.displayed` (hiện / ẩn trên bảng), admin sửa được mọi tài khoản, người khác không sửa được ([mục 11](#trang-ops)). Cần 005 trước |
| `supabase/008_template_admin.sql` | Chỉ admin tạo / sửa / bật-tắt / xoá ca mẫu; nhân viên vẫn nhận ca mẫu bình thường ([mục 7](#quản-lý-ca-mẫu)). Cần 002 và 005 trước |
| `supabase/009_server_time.sql` | Hàm `server_now()` cho đồng hồ trên thanh trên chạy theo giờ máy chủ. Chưa chạy thì đồng hồ dùng giờ máy, có chấm vàng cạnh giờ. Không cần file nào trước |
| `supabase/010_harden_rules.sql` | Bịt các đường lách luật khi gọi thẳng Supabase API: mốc thời gian do máy chủ đặt, tới giờ điểm danh thì giờ đứng yên, điểm danh chỉ là đổi trạng thái, ca mẫu giữ giờ gốc, một người một lượt trong ca, thu quyền gọi hàm của anon ([mục 8b](#8b-chấm-công-và-luật-điểm-danh)). Cần 002, 005, 006 trước |
| `supabase/011_accounts_private.sql` | Email và vai trò chỉ admin đọc được: nhân viên chỉ còn đọc phần danh bạ của `profiles` (id, tên, hiện / ẩn); danh sách tài khoản đầy đủ qua `list_accounts()`, máy chủ kiểm tra admin trước khi trả; `action_logs.actor_email` cũng thu lại ([mục 11](#trang-ops)). Cần 003, 005, 007 trước |
| `supabase/012_locations.sql` | **Nơi trực**: bảng `locations` (chỉ admin thêm / sửa / ẩn / xoá; không xoá được nơi đang có trong ca), cột `shift_assignments.location_ids` (mỗi lượt một hoặc nhiều nơi), luật nơi trực trong trigger điểm danh, nhật ký cho nơi trực ([mục 7](#quản-lý-nơi-trực)). Chạy lại an toàn. Cần 002, 003, 005, 008, 010, 011 trước |
| `supabase/013_merge_location_templates.sql` | **Chuyển dữ liệu một lần, riêng cho Thinkmay**: gộp 6 ca mẫu cũ *Sáng / Chiều / Tối – trực page / discord* thành 3 ca mẫu **Sáng**, **Chiều**, **Tối**; tạo nơi trực **Fanpage** và **Discord**; mỗi cặp ca page + discord cùng ngày cùng khung gộp thành một ca, người đứng cả hai thành **một lượt hai nơi trực**. Một transaction, **không ghi dòng nhật ký nào**; chạy lại khi không còn ca mẫu cũ thì không làm gì. Cần 012 trước |
| `supabase/014_location_short_name.sql` | **Tên tắt** cho nơi trực (cột `short_name`, tối đa 10 ký tự), dùng trên khối ca ngắn ở dòng thời gian. Đặt sẵn *Page* cho Fanpage và *Dis* cho Discord (không ghi nhật ký). Cần 012 trước |
| `supabase/015_claim_requires_location.sql` | **Nhận ca phải có nơi trực**: ghi đè trigger điểm danh — tự thêm chính mình vào ca sinh từ ca mẫu (nhận ca) phải kèm **ít nhất một nơi trực**, áp cho mọi người đăng nhập kể cả admin; nhân viên không được sửa lượt của mình trên ca mẫu thành không còn nơi trực nào (admin được). Chạy trong SQL Editor (không có phiên đăng nhập) thì không áp. Chạy lại an toàn. Cần 012 trước |
| `supabase/016_employment.sql` | **Ngày vào làm / ngày nghỉ việc** (có ngày nghỉ thì bắt buộc là `staff`): cột `profiles.joined_on` (tài khoản cũ lấy theo ngày tạo tài khoản, chỉ ở lần chạy đầu) (chỉ admin sửa) và `profiles.left_on` — **chỉ đặt được trong Supabase** (SQL Editor / Table Editor), web không ai đổi được, kể cả admin. Từ ngày nghỉ, người đó **không đọc / ghi được bảng nào** (policy restrictive trên mọi bảng; sự kiện xoá của Realtime không còn mang nội dung dòng — các bảng về `replica identity default`) và admin đã nghỉ không còn là admin — chỉ còn xem hồ sơ của mình ([Hồ sơ của tôi](#hồ-sơ-của-tôi)). Chạy lại an toàn. Cần 011 trước |
| `supabase/017_theme_presets.sql` | **Giao diện gradient đã lưu** ([mục 9f](#giao-diện-gradient-tuỳ-chỉnh)): bảng `theme_presets`, mỗi người chỉ đọc / ghi giao diện **của mình** (admin cũng không xem được của người khác), **tối đa 5** mỗi tài khoản — database chặn, kể cả khi gọi thẳng API hay hai lần lưu cùng lúc. Người đã nghỉ việc không đọc / ghi được (như 016). **Không ghi nhật ký** (thiết lập cá nhân, không phải dữ liệu chung). Chạy lại an toàn. Cần 016 trước |
| `supabase/018_theme_glass.sql` | **Liquid Glass** cho giao diện đã lưu ([mục 9f](#giao-diện-gradient-tuỳ-chỉnh)): thêm cột `theme_presets.glass` (mặc định tắt). Chạy lại an toàn. Cần 017 trước |
| `supabase/019_bank_accounts.sql` | **Tài khoản ngân hàng** ([Hồ sơ của tôi](#tài-khoản-ngân-hàng), [tab Ngân hàng](#tab-ngân-hàng)): bảng `bank_accounts` — mỗi người một tài khoản, **chỉ hai thông tin**: tên ngân hàng và số tài khoản (6–20 chữ số). **Xem**: chính chủ và admin; nhân viên không xem được của nhau. **Sửa / xoá**: **chỉ chính chủ — kể cả admin cũng không sửa được của người khác** (RLS + trigger, gọi thẳng API cũng bị từ chối). Mọi lần thêm / sửa / xoá ghi vào **nhật ký riêng** `bank_account_logs` (giá trị cũ và mới), **không** vào Nhật ký chung (ai cũng đọc được bảng đó); nhật ký riêng cùng luật xem, không ai sửa / xoá được. Người đã nghỉ việc không đọc / ghi được (như 016); admin vẫn xem được tài khoản của họ. Chạy lại an toàn. Cần 016 trước |
| `supabase/020_bank_list.sql` | **Danh sách ngân hàng** ([Tài khoản ngân hàng](#tài-khoản-ngân-hàng)): database chỉ nhận tên ngân hàng có trong danh sách 78 ngân hàng / ví của VietQR (NAPAS) — không gõ tự do, kể cả gọi thẳng API. Kiểm cả bảng ngay khi chạy: còn dòng nào có tên ngoài danh sách (gõ tay trước đó) thì file báo lỗi và không đổi gì — chọn lại ngân hàng cho dòng đó (hoặc xoá) rồi chạy lại. Chạy lại an toàn. Cần 019 trước |

Các file từ 002 trở đi là **tuỳ chọn** — chưa chạy thì ứng dụng **vẫn chạy bình thường**, chỉ thiếu tính năng tương ứng:

| Chưa chạy | Hệ quả |
| --- | --- |
| 002 | Thông báo vàng ở khu vực ca mẫu; lựa chọn *Nhận ca mẫu* mờ đi |
| 003 | Trang Nhật ký hiện thông báo vàng, không có dòng nào |
| 004 | Ca mẫu không có màu riêng (cột `color` đọc về là `null`) |
| 005 | Không có luật chấm công nào: ai cũng xác nhận được mọi ca như trước, vai trò không tồn tại |
| 007 | Tab Tài khoản của trang Ops hiện thông báo vàng và không sửa được gì; cột `displayed` chưa có nên không ai bị ẩn |
| 008 | Nhân viên vẫn tạo / sửa được ca mẫu như trước |
| 009 | Đồng hồ trên thanh trên dùng giờ máy, có chấm vàng cạnh giờ |
| 010 | Giao diện vẫn khoá như mô tả, nhưng nhân viên gọi thẳng API lách được: tự đặt `created_at` để rời ca lúc nào cũng được, sửa giờ lượt chưa điểm danh để điểm danh trễ, thêm mình hai lần vào một ca |
| 011 | Trang Ops hiện thông báo vàng, không hiện tài khoản nào. Nhân viên gọi thẳng API vẫn đọc được email và vai trò của mọi người trong `profiles`, và email người thao tác trong nhật ký |
| 012 | Không có nơi trực: hộp nhận ca không hỏi nơi trực, form ca không có ô chọn, *Quản lý nơi trực* báo chưa cài đặt |
| 013 | Ca mẫu và ca cũ giữ nguyên như trước (6 ca mẫu, mỗi khung hai ca song song) |
| 014 | Không có ô *Tên tắt*: chỗ chật dùng 3 chữ đầu của tên ("Fan", "Dis") |
| 015 | Luật "nhận ca phải có nơi trực" chỉ có ở giao diện (hộp nhận ca, form ca); gọi thẳng API vẫn nhận ca không nơi trực được |
| 016 | Hồ sơ ghi *Chưa cập nhật* ở ngày vào và ai cũng *Đang làm việc*; tab Tài khoản của trang Ops hiện thông báo vàng thay cho ô ngày vào / ngày nghỉ |
| 017 | Ngăn Giao diện hiện thông báo vàng thay cho phần *Đã lưu*, không có nút Áp dụng / Tạo mới; bốn chế độ có sẵn (Hệ thống / Sáng / Tối / Tối OLED) và xem thử mẫu vẫn dùng được |
| 018 | Form giao diện không có ô *Liquid Glass*; mọi giao diện đã lưu là mặt phẳng đặc như trước. Chạy 018 khi app đang mở thì tải lại trang để ô này hiện |
| 019 | Phần **Tài khoản ngân hàng** ở Hồ sơ của tôi và tab **Ngân hàng** ở trang Ops hiện thông báo vàng, không lưu được gì |
| 020 | Web vẫn chỉ cho chọn ngân hàng trong danh sách, nhưng database chưa chặn: gọi thẳng API vẫn lưu được tên tuỳ ý |

> **Thứ tự triển khai nơi trực**: chạy `012_locations.sql` → `013_merge_location_templates.sql` trong SQL Editor, **rồi** mới deploy bản web mới. Bản web mới chạy được cả khi chưa chạy 012 (ẩn mọi thứ về nơi trực). Bản web cũ vẫn đọc được sau 013, nhưng nhận ca theo ca mẫu cũ sẽ lỗi vì mẫu đó đã bị xoá.

> Chạy 005 xong **mọi người đều là nhân viên thường**. Phong admin ngay sau đó (mục 7 trong file, hoặc [mục 11](#11-dành-cho-quản-trị-viên)), nếu không sẽ không còn ai sửa được lượt đã điểm danh.

### Chế độ dữ liệu mẫu

Không có `.env` thì ứng dụng tự chuyển sang dữ liệu mẫu trong `localStorage`, hiện dải băng vàng *"Đang chạy dữ liệu mẫu"*. Đăng nhập bằng bất kỳ email mẫu nào với mật khẩu `password`. Hữu ích khi muốn xem giao diện mà chưa có Supabase.

### Thử luật database: tắt khoá giao diện

Mở DevTools → Console, gõ `localStorage.bypassuirestrict = 'true'` rồi tải lại trang. Giao diện bỏ mọi khoá theo vai trò như thể bạn là admin, kể cả khi đang là `staff`: ô bị xám mở ra, nút Xoá / Xác nhận / Thêm người khác hiện lại, ô chọn trạng thái dùng được, menu quản lý ca mẫu, dòng **Ops** trong nút lưới và mục *Dành cho admin* trong Hướng dẫn hiện ra. Riêng danh sách tài khoản do máy chủ quyết định có trả hay không, nên mở trang Ops vẫn bị báo *Trang này dành cho admin*. Header có dải băng hồng nhắc đang bật.

Chỉ giao diện bỏ khoá. Database vẫn xét vai trò thật, nên bấm thao tác không được phép thì máy chủ từ chối và câu từ chối hiện ở [thông báo](#9c-thông-báo) — đúng cách để thử RLS / trigger mà không phải gọi API tay. Ở chế độ dữ liệu mẫu, bản mock cũng chặn theo vai trò thật y như database. Tắt: `localStorage.removeItem('bypassuirestrict')` rồi tải lại.

---

## 2. Đăng nhập và đăng xuất

Mở ứng dụng, nếu chưa đăng nhập bạn luôn bị chuyển về `/login`. Không có trang đăng ký — tài khoản do quản trị viên tạo (xem [mục 11](#11-dành-cho-quản-trị-viên)).

**Cách đăng nhập**

1. Nhập **Email** và **Mật khẩu** công ty cấp.
2. Bấm **Đăng nhập**.

Vài điểm cần biết:

- Nút **Tiếng Việt / English** nằm ngay trên form, đổi được trước cả khi đăng nhập.
- Sai email hoặc mật khẩu sẽ hiện *"Email hoặc mật khẩu không đúng."* Các lỗi khác (bị khoá, giới hạn số lần thử) hiện nguyên văn để dễ báo cho quản trị viên.
- Nếu bạn mở một đường dẫn sâu khi chưa đăng nhập (ví dụ `/pending`, hay link đồng nghiệp gửi tới một ca `/?date=2026-09-08&shift=<id>`), hệ thống ghi nhớ **nguyên cả link** — trang, ngày, chế độ xem, bộ lọc, form đang mở — và **đưa bạn về đúng màn hình đó** sau khi đăng nhập xong, không phải mở lại link.
- Toàn bộ dữ liệu chỉ được tải sau khi có phiên đăng nhập hợp lệ. Người chưa đăng nhập không đọc được gì, kể cả ở tầng cơ sở dữ liệu.
- **Đã nghỉ việc** (ngày nghỉ đặt trong Supabase đã tới): vẫn đăng nhập được nhưng chỉ thấy trang **Hồ sơ của tôi** với nút **Đổi mật khẩu** và **Đăng xuất** — mọi đường dẫn khác đưa về `/me` ([Hồ sơ của tôi](#hồ-sơ-của-tôi)).

**Đăng xuất**: bấm nút lưới ở góc phải trên cùng rồi chọn **Đăng xuất** (điện thoại: bấm avatar). Phải **bấm hai lần**: lần đầu dòng chuyển đỏ, hiện *Bấm lần nữa để đăng xuất*; bấm tiếp trong 4 giây mới đăng xuất, để quá thì trở lại như cũ. Bạn sẽ được đưa về trang đăng nhập ngay.

### Quên mật khẩu

Link **Quên mật khẩu?** nằm bên phải nhãn *Mật khẩu* trên form đăng nhập. Bấm vào chỉ hiện một hộp thoại hướng dẫn — **không có chức năng tự đặt lại mật khẩu**, quản trị viên phải đặt lại thủ công (xem [mục 11](#11-dành-cho-quản-trị-viên)). Hộp thoại này nằm trên đường dẫn (`/login?forgot=1`): gửi link đó là người nhận thấy ngay hướng dẫn.

Cố ý làm vậy: bật tính năng gửi email đặt lại mật khẩu của Supabase sẽ cho phép bất kỳ ai biết email nhân viên cũng kích hoạt được luồng đó.

> Muốn ghi số điện thoại hay email của quản trị viên vào hộp thoại, sửa chuỗi `forgot.body` trong `src/i18n/translations.ts` (cả bản `vi` lẫn `en`).

### Đổi mật khẩu

Bấm nút lưới ở góc phải trên cùng rồi chọn **Đổi mật khẩu** (điện thoại: bấm avatar).

Form gồm ba ô: **Mật khẩu hiện tại**, **Mật khẩu mới**, **Nhập lại mật khẩu mới**. Có nút *Hiện mật khẩu* để soi lại nếu gõ nhầm.

Điều kiện để nút **Đổi mật khẩu** sáng lên:

- Mật khẩu mới dài **ít nhất 6 ký tự** (đúng mức tối thiểu mặc định của Supabase — nếu dự án bạn đặt chính sách chặt hơn, thông báo của máy chủ sẽ hiện nguyên văn).
- Hai ô mật khẩu mới **khớp nhau**.
- Mật khẩu mới **khác** mật khẩu hiện tại.

Lỗi hiện ngay dưới từng ô khi bạn gõ, không phải bấm nút mới biết.

> **Mật khẩu hiện tại được kiểm tra thật.** Supabase không tự đối chiếu mật khẩu cũ khi đổi, nên ứng dụng đăng nhập lại ngầm bằng mật khẩu bạn vừa nhập trước khi cho đổi. Nhờ vậy người tình cờ ngồi vào máy bạn đang mở sẵn cũng không đổi được mật khẩu.

Kết quả báo bằng [thông báo](#9c-thông-báo): thành công thì form tự đóng; sai mật khẩu hiện tại hay máy chủ từ chối thì form vẫn mở để nhập lại.

Sau khi đổi thành công, bạn **vẫn đăng nhập bình thường trên thiết bị này**. Các thiết bị khác giữ phiên cho tới khi hết hạn.

*Ở chế độ dữ liệu mẫu, mật khẩu mới được lưu trong `localStorage` của trình duyệt, đủ để thử luồng đổi mật khẩu mà không cần Supabase.*

---

## 3. Thanh điều hướng chung

Thanh trên cùng có mặt ở mọi trang:

| Thành phần | Công dụng |
| --- | --- |
| **Lịch** | Trang chính: timeline ngày/tuần/tháng |
| **Tất cả ca** | Danh sách mọi ca, có tìm kiếm |
| **Tổng kết** | Bảng công: ai đã trực xong những ca nào, tổng bao nhiêu giờ ([mục 8c](#8c-trang-tổng-kết)) |
| **Ca của tôi** | Chỉ những ca bạn được phân công |
| **Chờ xác nhận** | Các lượt phân công chưa xác nhận — có **số đếm** hiển thị ngay trên nhãn |
| **Nhật ký** | Nhật ký thao tác, chỉ đọc ([mục 9b](#9b-nhật-ký-thao-tác)) |
| Đồng hồ | Giờ phút giây và ngày tháng năm, chạy theo **giờ máy chủ** — đồng hồ mà luật điểm danh dùng. **Bấm** vào đồng hồ (rê chuột không bật gì) để mở bảng giống đồng hồ taskbar của Windows: giờ to, ngày đầy đủ kèm thứ, và **lịch tháng** — `‹ ›` đổi tháng, bấm tên tháng để chọn nhanh tháng rồi năm, bấm một ngày là mở trang Lịch của ngày đó. Ô **tô tím đặc** là ngày đang xem (ngày trên đường dẫn của trang Lịch / Tổng kết — mở lại bảng sau khi bấm là thấy ngay ngày vừa chọn, lịch mở đúng tháng đó); trang không có ngày thì tô hôm nay. Hôm nay, nếu khác ngày đang xem, có viền tím. Bấm đồng hồ lần nữa, bấm ra ngoài hoặc **Esc** để đóng. Có chấm vàng cạnh giờ nghĩa là chưa lấy được giờ máy chủ, đang hiện giờ máy |
| **Tạo ca** (nút xanh) | Xổ menu hai lựa chọn: **Nhận ca mẫu** (chọn một mẫu trong danh sách rồi chọn ngày) hoặc **Tạo ca thủ công** (form tạo ca, mặc định ngày đang xem ở Lịch / Tổng kết, các trang khác là **hôm nay**) |
| Avatar + tên | Tài khoản đang đăng nhập, kèm nhãn vai trò **Admin** / **Staff** (giống nhau ở cả hai ngôn ngữ) và email. Tên lấy từ danh sách nhân viên nên admin vừa đổi tên bạn ở trang Ops thì thanh trên đổi theo ngay. Dưới 768px chỉ còn avatar |
| ⋮⋮⋮ (nút lưới, ngoài cùng bên phải) | Mở menu dạng danh sách, chia nhóm bằng đường kẻ: **Hồ sơ của tôi** ([mục 3](#hồ-sơ-của-tôi)), **Ops** (chỉ admin thấy — tab Tài khoản: sửa tên hiển thị, hiện / ẩn người trên bảng; tab Ngân hàng: thông tin ngân hàng của team, [mục 11](#trang-ops)), **Trạng thái** ([mục 9e](#9e-trang-trạng-thái)), **Hướng dẫn** ([mục 9d](#9d-hướng-dẫn-và-bài-từng-bước)) · **Thông báo** ([mục 9c](#9c-thông-báo)), **Giao diện** (giá trị hiện tại ở cuối dòng — đang dùng giao diện gradient thì là tên của nó; bấm để đổi Hệ thống → Sáng → Tối → Tối OLED, [mục 9f](#9f-giao-diện-sáng--tối-và-chữ-bôi-đen)), **Giao diện tuỳ chỉnh…** (mở ngăn Giao diện, [mục 9f](#giao-diện-gradient-tuỳ-chỉnh)), **Ngôn ngữ** (bấm để đổi tiếng Việt ↔ tiếng Anh) · **Cài ứng dụng** (khi trình duyệt cài được), **Copy link** (cuối dòng ghi phím tắt), **Đổi mật khẩu** · **Đăng xuất** (xám như các dòng khác, đỏ khi rê chuột). Dòng cuối nhắc phím tắt *Quick Search* (Ctrl + K). Bấm Giao diện hay Ngôn ngữ thì menu giữ nguyên để bấm tiếp; các dòng còn lại đóng menu |

Cuối trang (chỉ PC) có một dòng chào theo buổi — sáng / trưa / chiều / tối — kèm tên bạn.

### Trên điện thoại (dưới 640px)

Thanh trên chỉ còn logo, nút chuông 🔔 và avatar; phần điều hướng chuyển xuống dưới:

| Thành phần | Công dụng |
| --- | --- |
| **Thanh dưới** | Bốn trang dùng nhiều nhất: **Lịch**, **Tất cả ca**, **Ca của tôi**, **Chờ xác nhận**. Trang đang mở có gạch trên màu indigo; số lượt chờ của bạn hiện trên icon (từ 10 trở lên ghi `9+`) |
| **Nút tròn** góc dưới phải | Mở bảng **Tạo ca**: *Nhận ca mẫu*, *Tạo ca thủ công* (ngày = ngày đang xem), và *Quản lý ca mẫu* với admin |
| **Chuông 🔔** | Mở ngăn thông báo |
| **Avatar** | Mở bảng tài khoản: tên, nhãn vai trò, email và lời chào ở đầu, rồi các mục chia nhóm bằng đường kẻ theo đúng thứ tự menu nút lưới trên PC — **Hồ sơ của tôi**, **Ops** (admin), **Tổng kết**, **Nhật ký**, **Trạng thái**, **Hướng dẫn** · **Giao diện** (bấm để đổi, giá trị đang dùng ghi bên phải), **Giao diện tuỳ chỉnh…**, **Ngôn ngữ** (như Giao diện) · **Cài ứng dụng** (khi trình duyệt cài được), **Copy link**, **Đổi mật khẩu** · **Đăng xuất** (bấm hai lần) · **Quick Search** ở đáy. Thông báo không nằm ở đây: điện thoại có nút chuông riêng trên header |

Nút bấm trên điện thoại cao tối thiểu 44px; hộp thoại mở dạng bảng trượt từ đáy lên (*bottom sheet*). Từ 640px trở lên giao diện PC không đổi.

### Hồ sơ của tôi

`/me` — mở từ nút lưới (điện thoại: bấm avatar) hoặc Quick Search. Chỉ của chính bạn. Phần thông tin tài khoản chỉ đọc; phần [Tài khoản ngân hàng](#tài-khoản-ngân-hàng) bên dưới thì bạn tự sửa:

| Dòng | Nội dung |
| --- | --- |
| Tên hiển thị, Email | Theo tài khoản; admin đổi tên ở trang Ops |
| Ngày vào | Ngày dạng `dd/MM/yyyy` kèm thời gian đã làm (*Đã làm 1 năm 3 tháng*; đã nghỉ thì *Làm tổng cộng …* tính tới ngày nghỉ). Vào chưa tới 30 ngày có nhãn **Mới**. Admin chưa đặt thì ghi *Chưa cập nhật* |
| Trạng thái | **Đang làm việc** (chấm xanh) · **Đang làm việc · nghỉ từ …** khi ngày nghỉ còn ở tương lai (chấm vàng) · **Đã nghỉ từ …** (chấm xám) |

Ngày vào do admin sửa ([Trang Ops](#trang-ops)); ngày nghỉ chỉ đặt trong Supabase ([mục 11](#đặt-ngày-nghỉ-việc)). Ứng dụng đọc lại hồ sơ mỗi lần mở trang, mỗi khi bạn quay lại tab và mỗi 2 phút, nên thay đổi hiện ra mà không phải đăng nhập lại.

#### Tài khoản ngân hàng

Thẻ **Tài khoản ngân hàng** dưới hồ sơ (cần `supabase/019_bank_accounts.sql`; chưa chạy thì thẻ hiện thông báo vàng). Chỉ lưu **hai thông tin**: **Ngân hàng** (chọn trong danh sách, xem dưới) và **Số tài khoản** (chỉ chữ số, 6–20 số — dấu cách, chấm, gạch khi dán vào được tự bỏ).

| Việc | Cách làm |
| --- | --- |
| Thêm | Chưa có thì thẻ ghi *Chưa có* kèm nút **Thêm tài khoản ngân hàng** → chọn ngân hàng, điền số → **Lưu** |
| Sửa | Nút **Sửa** ở đầu thẻ → sửa → **Lưu** (hoặc **Huỷ**) |
| Xoá | **Sửa** → nút **Xoá** ở góc trái chân form — bấm **hai lần** (lần đầu nút đổi thành *Bấm lần nữa để xoá*, như Đăng xuất) |
| Copy số tài khoản | Nút copy cạnh số; nút đổi thành dấu ✓ trong giây lát |
| Nhận chuyển khoản bằng QR | Mã **VietQR** hiện sẵn bên phải thông tin (điện thoại: dưới thông tin, to hơn) — người chuyển quét bằng app ngân hàng bất kỳ, tự nhập số tiền |
| Phóng to mã QR | Bấm vào mã → mã **bay từ chỗ mã nhỏ** ra giữa màn hình (đóng thì bay về) (khung VietQR có logo NAPAS 247 + logo ngân hàng, chân ảnh ghi *Số TK* đầy đủ và tên đầy đủ của ngân hàng), trang phía sau tối và mờ đi. Đóng: **Esc** hoặc bấm ra ngoài mã. Cũng bấm được ở tab Ngân hàng của Ops |

**Mã QR**: mã VietQR tĩnh (chỉ ngân hàng + số tài khoản, không số tiền, không nội dung), có ở thẻ này và ở [tab Ngân hàng](#tab-ngân-hàng) của Ops. Ảnh lấy từ [SePay](https://qr.sepay.vn/) (có logo VietQR ở giữa); SePay lỗi, chậm quá 8 giây, mất mạng, số dài hơn 19 chữ số, hay ngân hàng SePay không hỗ trợ (CAKE, Ubank, Timo, KBank, ZaloPay, ví điện tử…) thì app **tự dựng mã ngay trên máy** — cùng thông tin chuyển khoản, chỉ không có logo; mất mạng vẫn hiện được. Lấy ảnh từ SePay nghĩa là ngân hàng + số tài khoản được gửi tới máy chủ của SePay (không kèm tên, email hay đường dẫn trang). Ảnh mã **của chính bạn** (cả bản nhỏ lẫn bản phóng to) được lưu trên máy sau lần tải đầu: lần sau mở, nếu ngân hàng + số tài khoản vẫn khớp thì lấy ảnh đã lưu, không tải lại; đổi tài khoản thì tải ảnh mới và bỏ ảnh cũ. Ảnh lưu theo từng người, xoá khi đăng xuất hay đổi tài khoản. Mã của người khác ở tab Ngân hàng của Ops không bao giờ được lưu. Tên ngân hàng gõ tay cũ (không có trong danh sách) thì không có mã.

**Chọn ngân hàng**: ô **Ngân hàng** vừa là ô gõ vừa là danh sách — **không gõ tự do được**, chỉ chọn trong danh sách 78 ngân hàng / ví nhận chuyển khoản của VietQR (NAPAS; ngân hàng phổ biến đứng đầu). Mỗi dòng có tên ngắn, mã (VCB, TCB, MB…) và tên đầy đủ.

| Muốn | Làm |
| --- | --- |
| Tìm nhanh | Gõ vào ô — tìm không dấu, theo tên ngắn (`vietcom`), mã (`vcb`, `tcb`), tên đầy đủ (`ngoai thuong`, `quan doi`) hay tên cũ (`lienviet` → LPBank, `oceanbank` → MBV, `donga` → Vikki). Gõ liền hay cách đều được (`vp bank` = `vpbank`) |
| Xem cả danh sách | Bấm vào ô hoặc mũi tên bên phải |
| Chọn | Bấm vào dòng, hoặc ↑ ↓ rồi **Enter** |
| Bỏ chữ đang gõ | **Esc**, hoặc bấm ra ngoài — ô trở về ngân hàng đang chọn (chữ gõ dở không bao giờ được lưu) |

Tên ngân hàng **gõ tay trước khi có danh sách** (chỉ có được khi database chưa chạy `020_bank_list.sql`) vẫn hiện nguyên, kèm dòng *Không có trong danh sách ngân hàng*. Bấm **Sửa**: nếu tên cũ khớp hẳn một ngân hàng (`MB Bank` → MBBank) thì ô được điền sẵn, không thì để trống — kèm lời nhắc chọn lại; lần lưu đó ghi vào lịch sử như mọi lần sửa. Database chặn tên ngoài danh sách từ `020_bank_list.sql`, kể cả dòng đã có (020 không chạy được khi còn dòng như vậy).

Sai thì dòng đỏ dưới ô (*Chọn ngân hàng*, *Từ 6 đến 20 chữ số*) và không lưu. Kết quả lưu / xoá báo bằng [thông báo](#9c-thông-báo) — thông báo **không chứa số tài khoản** (thông báo được lưu lại trên máy).

**Ai xem, ai sửa**: chỉ **bạn** và **admin** xem được (admin xem ở [tab Ngân hàng](#tab-ngân-hàng) của trang Ops); đồng nghiệp không xem được của nhau. **Chỉ bạn sửa / xoá được** — admin cũng không có quyền sửa thông tin ngân hàng của người khác. Database chặn thật (019), gọi thẳng Supabase API cũng bị từ chối với *Chỉ chủ tài khoản mới sửa được thông tin ngân hàng của mình.*

**Lịch sử thay đổi** (dòng cuối thẻ, **gập sẵn** — bấm *Lịch sử thay đổi (n)* để mở / gập; đang mở thì link có `bankLog=1`; đang sửa thì dòng này ẩn): mỗi lần thêm / sửa / xoá là một dòng — nhãn *Thêm* / *Sửa* / *Xoá*, thời điểm `dd/MM/yyyy HH:mm`, giá trị cũ → mới. Đây là **nhật ký riêng** của phần ngân hàng, không nằm trong trang [Nhật ký](#9b-nhật-ký-thao-tác) (trang đó ai cũng đọc được). Chỉ bạn và admin xem được; không ai sửa hay xoá được dòng nào. Lưu lại đúng thông tin cũ thì không thêm dòng. Hiện tối đa 200 thay đổi gần nhất.

Người đã nghỉ việc không còn thẻ này (database không cho họ đọc / ghi); admin vẫn xem được thông tin ngân hàng của họ.

**Người đã nghỉ việc** (từ ngày nghỉ trở đi) vẫn đăng nhập được nhưng cả ứng dụng chỉ còn trang này: thanh trên chỉ có tên ứng dụng, **Đổi mật khẩu** (điện thoại: biểu tượng chìa khoá) và **Đăng xuất**, đầu trang có hộp *Tài khoản làm việc đã ngừng hoạt động* kèm lời cảm ơn, mọi đường dẫn khác đưa về `/me`. Tới ngày nghỉ thì tab đang mở cũng tự chuyển sang trang này (chậm nhất khoảng 2 phút sau khi ngày nghỉ được đặt), và lịch lưu offline cùng thông báo trên máy bị xoá. Database chặn thật: người đã nghỉ gọi thẳng API cũng đọc về rỗng và không ghi được gì (016). Riêng khi mở app lúc **mất mạng** bằng hồ sơ lưu từ trước khi bị đặt ngày nghỉ, máy chưa biết người đó đã nghỉ nên vẫn hiện lịch lưu trên máy (tối đa 2 ngày, chỉ xem) cho tới khi có mạng lại.

### Khi cửa sổ hẹp

Màn hình chưa đủ rộng để xếp cả hàng (dưới 1320px) thì thanh chia hai dòng: logo và các nút ở trên, các mục điều hướng xếp thành dải bên dưới. Không mục nào bị ẩn. Từ 640px nội dung trang cuộn trong khung riêng dưới thanh trên (thanh trên luôn đứng yên).

> Con số màu vàng cạnh chữ "Chờ xác nhận" chỉ đếm **các lượt phân công của riêng bạn** đang chờ xác nhận. Ca của người khác không tính vào đây — mở trang *Chờ xác nhận* rồi bỏ tích *Chỉ ca của tôi* để xem của cả nhóm.

---

## 4. Trang Lịch — ba chế độ xem

Đây là màn hình chính. Bên trái là bộ điều hướng thời gian, bên phải là bộ chuyển chế độ xem **Ngày | Tuần | Tháng**.

### Điều hướng thời gian

| Nút | Chế độ Ngày | Chế độ Tuần | Chế độ Tháng |
| --- | --- | --- | --- |
| `‹` | Ngày trước | Tuần trước | Tháng trước |
| Nút giữa | **Hôm nay** | **Tuần này** | **Tháng này** |
| `›` | Ngày sau | Tuần sau | Tháng sau |

Dòng dưới tiêu đề luôn cho biết phạm vi đang xem có bao nhiêu ca và bao nhiêu lượt phân công.

### Chế độ **Ngày**

Timeline chi tiết theo giờ ([mục 5](#5-đọc-timeline-ngày)). Chế độ này có:

- **Bộ chọn khung giờ**: *Vừa theo ngày* (tự co giãn theo dữ liệu thực tế), *06:00–22:00*, *08:00–20:00*, *Cả ngày*. Trên máy tính bộ chọn này cũng dùng cho chế độ **Tuần** (xem dưới).
- Tạo ca cho ngày đang xem: **Tạo ca → Tạo ca thủ công** ở thanh trên (nút tròn trên điện thoại) — form ca mới tự lấy ngày đang xem khi bạn ở trang Lịch / Tổng kết.
- Dải chip liệt kê các ca trong ngày ở cuối trang; bấm chip là mở ca đó ra sửa.

### Chế độ **Tuần**

Tuần bắt đầu từ Thứ Hai. Máy tính và điện thoại hiện khác nhau.

**Máy tính (màn hình từ 640px)** — dạng lịch giống Google Calendar:

```
      ┃ T2 8      ┃ T3 9      ┃ T4 (10)   ┃ …
08:00 ┃ ┌Huy────┐ ┃           ┃ ┌Huy┐┌An┐ ┃      ← hai người trùng giờ: đứng cạnh nhau
09:00 ┃ │       │ ┃ ┌Mai────┐ ┃ │   ││  │ ┃
10:00 ┃ └───────┘ ┃ │       │ ┃ ●━━━━━━━━ ┃      ← vạch đỏ: bây giờ (cột hôm nay)
11:00 ┃           ┃ └───────┘ ┃ └───┘└──┘ ┃
```

- **Mỗi ngày một cột** (Thứ Hai → Chủ Nhật), **trục giờ dọc** bên trái ghi `HH:00`. Chiều cao mỗi giờ **tự co cho cả tuần vừa cửa sổ** (màn 1080p chưa phóng to cửa sổ vẫn thấy hết khung giờ mà không cuộn); cửa sổ quá thấp thì giữ mức tối thiểu và lịch dài theo trang (cuộn cùng trang, không có thanh cuộn riêng); hàng tiêu đề ngày dính ở đầu khi cuộn.
- **Mỗi khối là một lượt phân công**, đặt theo **giờ riêng của người đó** (không phải giờ chung của ca). Trong khối, từ trên xuống: **tên người**, giờ `HH:mm–HH:mm`, nhãn **nơi trực**, và tên ca (chỉ khi khối đủ cao — lượt dài hơn 1 tiếng, khoảng từ 1 tiếng 15 phút trở lên). Khối quá ngắn thì tên và giờ chung một dòng. Rê chuột vào khối luôn thấy đủ: tên ca · người · giờ · nơi trực · chờ xác nhận.
- **Màu khối theo người**, trùng màu avatar của người đó — nhìn màu là biết ai. (Dòng thời gian của chế độ Ngày vẫn tô màu **theo ca**.)
- **Nhiều người trùng giờ** (ví dụ hai người cùng một ca) thì các khối **đứng cạnh nhau**, chia đôi / chia ba bề rộng cột; khối nào bên phải còn trống thì giãn ra chiếm chỗ.
- Viền nét đứt + icon đồng hồ = chờ xác nhận, viền liền = đã xác nhận, như dòng thời gian.
- Cột **hôm nay** nền indigo nhạt, số ngày nằm trong vòng tròn indigo; **vạch đỏ ngang** trên cột hôm nay là giờ hiện tại (tự chạy mỗi phút).
- **Bấm một khối** để mở ca đó ra sửa; **bấm tiêu đề cột ngày** để sang chế độ Ngày của ngày đó.
- **Bộ chọn khung giờ** áp dụng cho cả tuần: *Vừa theo tuần* (tên của mục *Vừa theo ngày* khi ở chế độ Tuần) co theo **mọi lượt trong tuần đang xem** (sớm nhất lùi 1 tiếng, muộn nhất thêm 1 tiếng, ít nhất 6 tiếng; tuần trống thì 08:00–20:00). Lượt nằm hẳn ngoài khung giờ đang chọn thì không vẽ, dải vàng báo số lượt bị khuất — chọn **Cả ngày** để thấy.
- Không có ô tích *Chỉ nhân viên có ca* (lịch không có hàng nhân viên nên không có hàng trống để ẩn) và không có cột **Tổng** giờ theo người — xem số giờ ở trang **Tổng kết**.

**Điện thoại (dưới 640px)** — giữ lưới cũ: **nhân viên theo hàng × 7 ngày theo cột**.

- Mỗi ô là các chip ca của người đó trong ngày đó; bấm chip để sửa.
- Cột **Tổng** ở ngoài cùng bên phải là tổng số giờ làm trong tuần của từng người — dùng để cân đối khối lượng.
- Bấm vào **tiêu đề cột ngày** để nhảy sang chế độ Ngày của ngày đó.

### Chế độ **Tháng**

Lịch tháng dạng lưới, tuần bắt đầu từ Thứ Hai, có hiển thị cả các ngày đầu/cuối tháng liền kề để đủ tuần.

- Mỗi ô hiện tối đa **3 ca**, phần còn lại gộp thành **"+N nữa"**.
- Ca **bạn có tham gia** được viền màu indigo.
- Bấm **số ngày** hoặc **"+N nữa"** để mở chế độ Ngày.
- Bấm một chip ca để sửa ca đó.

> Chế độ Ngày (và chế độ Tuần trên điện thoại) có ô tích **"Chỉ nhân viên có ca"** để ẩn những người không được phân công, giúp lưới gọn lại khi công ty đông người. Lịch tuần trên máy tính không có ô này vì không có hàng nhân viên. Trên điện thoại ô này và bộ chọn khung giờ gom vào nút **Bộ lọc** (icon thanh trượt, cạnh nút Ngày | Tuần | Tháng); chế độ Tháng không có bộ lọc nào.

Ngày đang xem, chế độ xem, khung giờ và ô tích đều nằm trên đường dẫn ([mục 10](#10-tra-cứu-nhanh)): gửi link là người nhận mở ra đúng màn hình bạn đang xem, F5 cũng không mất. Ngày **luôn** được ghi lên link, kể cả khi đang xem hôm nay (`/?date=2026-11-22`), nên link gửi hôm nay mà ngày mai mới mở vẫn ra đúng ngày người gửi đã xem. Bấm **Hôm nay / Tuần này / Tháng này** là ghi ngày hôm nay lên link.

---

## 5. Đọc timeline ngày

Đây là phần cần nắm rõ nhất.

```
          08    09    10    11    12    13    14    15    16    17    18
Huy  ┃ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ ┃                                       ← đã xác nhận
     ┃              ┌ ─ ─ ─ ─ ─ ─ ─ ┐                                   ← chờ xác nhận
Thiên┃              ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
An   ┃                                        ┌ ─ ─ ─ ─ ─ ─ ─ ┐
```

| Quy ước | Ý nghĩa |
| --- | --- |
| **Cột trái** | Danh sách nhân viên. **Bạn luôn ở hàng đầu tiên**, nền indigo nhạt, có nhãn *"Bạn"* |
| **Trục ngang** | Giờ trong ngày, theo khung giờ bạn đang chọn |
| **Khối màu** | Một lượt phân công. Bên trong ghi tên ca và khung giờ của riêng người đó |
| **Viền liền** | Trạng thái **đã xác nhận** |
| **Viền nét đứt + icon đồng hồ** | Trạng thái **chờ xác nhận** |
| **Màu khối** | Mỗi ca một màu cố định, không đổi giữa các lần tải trang |
| **Nhiều khối xếp chồng trong một hàng** | Người đó có các lượt phân công **trùng giờ nhau** — hệ thống tự tách tầng để không đè lên nhau |
| **Vạch đỏ dọc** | Thời điểm hiện tại. Chỉ xuất hiện khi bạn đang xem **hôm nay** |

**Bấm vào một khối** sẽ mở form sửa ca, đồng thời cuộn tới và tô sáng đúng dòng nhân viên bạn vừa bấm.

**Dải cảnh báo vàng ở đáy timeline** xuất hiện khi có lượt phân công nằm ngoài khung giờ đang xem (ví dụ ca đêm 22:00–02:00 trong khi bạn đang xem 08:00–20:00). Chuyển bộ chọn khung giờ sang **Cả ngày** để thấy chúng.

Timeline cuộn ngang được khi khung giờ rộng; cột tên nhân viên luôn dính lại bên trái.

---

## 6. Tạo, sửa và xoá ca

### Mở form

| Cách | Kết quả |
| --- | --- |
| Nút **Tạo ca** trên thanh điều hướng → **Tạo ca thủ công** (hay *tạo ca* trong Ctrl + K) | Ca mới, ngày = ngày đang xem ở trang Lịch / Tổng kết; ở các trang khác là hôm nay |
| Nút tròn (điện thoại) → **Tạo ca thủ công** | Như trên |
| Bấm một khối trên timeline / khối hoặc chip tuần / chip tháng | Sửa ca đã có |
| Nút **Sửa** trên thẻ ca ở các trang danh sách | Sửa ca đã có |
| Mở một link có `shift=…` | Đúng form đó, trên đúng trang người gửi đang xem |

### Form ca nằm trên đường dẫn

Mở form là đường dẫn đổi theo, nên **copy link lúc form đang mở rồi gửi đi, người nhận mở ra đúng màn hình đó**: cùng trang, cùng ngày / bộ lọc phía sau, cùng ca, cùng người đang được tô sáng, cùng chế độ Đơn giản / Nâng cao. F5 cũng không mất form (phần đang gõ dở chưa lưu thì mất).

| Tham số | Ý nghĩa |
| --- | --- |
| `shift=<id>` | Form sửa ca có id đó |
| `shift=new` + `shiftDate=yyyy-MM-dd` | Form tạo ca mới vào ngày đó (thiếu hoặc sai ngày thì là hôm nay) |
| `assignment=<id>` | Lượt phân công được tô sáng trong form (bấm khối của một người trên timeline / lịch tuần) |
| `shiftView=advanced` | Mở ở chế độ **Nâng cao**; không có = Đơn giản |

- Mở form tạo thêm một bước trong lịch sử trình duyệt: **bấm Back (hay vuốt lùi trên điện thoại) là đóng form**, không rời trang. Đóng bằng ✕ / Esc / bấm nền cũng bỏ bước đó, nên Back lần sau về đúng trang trước.
- Ca chưa có trong bộ đệm (ví dụ link tới một ca tháng khác) thì form hiện vòng quay trong lúc tải.
- Link tới ca **đã bị xoá**, hoặc id sai: hiện thông báo *Không mở được ca* — *Ca này đã bị xoá, hoặc đường dẫn không đúng.*, rồi tham số được gỡ khỏi link. Mất mạng mà chưa có bản lưu thì thông báo nói rõ là do mạng.
- Giá trị lạ (ví dụ `shiftView=abc`, `assignment` không thuộc ca đó, `shiftDate` đi kèm form sửa) được tự gỡ / sửa lại để link luôn khớp với thứ đang hiện.

### Hai chế độ: **Đơn giản** và **Nâng cao**

Khi mở một ca **đã có**, đầu form có công tắc **Đơn giản | Nâng cao**. Form nhớ chế độ bạn chọn lần trước (trên trình duyệt đó); lần đầu là **Đơn giản**. Chế độ cũng nằm trên link (`shiftView=advanced`). Bấm mở ca trong app thì form theo lựa chọn đã nhớ và ghi nó lên link; mở một link thì **theo link** (có `shiftView=advanced` là Nâng cao, không có là Đơn giản), không theo lựa chọn đã nhớ của người mở. Gạt công tắc thì đổi cả link lẫn lựa chọn đã nhớ. Tạo ca mới thì luôn là form đầy đủ.

**Đơn giản** chỉ xoay quanh *phần của bạn* trong ca. Thông tin ca và những người khác chỉ hiện để xem.

| Bạn đang… | Form hiện | Bấm là |
| --- | --- | --- |
| Chưa có trong ca | Ô **Từ / Đến** (sẵn giờ của ca), **Nơi trực**, ghi chú, nút **Nhận ca này**. Ca sinh từ ca mẫu (cần 012): phải chọn **ít nhất một nơi trực** trước, nút mới bấm được — chưa chọn thì có dòng đỏ *Chọn ít nhất một nơi trực.*; chưa có nơi trực nào đang bật thì dòng đó là *Chưa có nơi trực nào để chọn — nhờ admin thêm trong Quản lý nơi trực.* | Lưu ngay, đóng form |
| Có trong ca, chờ xác nhận | Giờ, **nơi trực** và ghi chú sửa được, nút **Cả ca** để về khung giờ của ca, nút **Điểm danh** khi tới giờ, nút **Rời ca**. Từ lúc mở điểm danh thì giờ bị khoá kèm 🔒 (cần 010) | **Điểm danh** và **Rời ca** lưu ngay. Sửa giờ / ghi chú thì bấm **Lưu thay đổi** ở chân form |
| Đã điểm danh | Giờ và nơi trực bị khoá kèm 🔒, chỉ còn sửa ghi chú | — |

- Nút **Điểm danh** theo đúng luật ở [mục 8b](#8b-chấm-công-và-luật-điểm-danh): chưa tới giờ thì hiện *Mở điểm danh lúc …*, quá giờ thì *Hết giờ điểm danh — bạn không có quyền điểm danh trễ*. Điểm danh trước giờ bắt đầu (trong 30 phút sớm) sẽ được hỏi lại một lần.
- Vừa đổi giờ mà chưa lưu thì không điểm danh được: lưu giờ mới trước.
- **Rời ca** hỏi lại một lần trước khi gỡ bạn khỏi ca. Nhân viên chỉ tự rời được trong **30 phút đầu** sau khi nhận ca — nút ghi rõ hạn (*Rời ca · tới 16:34*); quá hạn thì nút được thay bằng câu *Đã nhận ca quá 30 phút — bạn không còn quyền rời ca*.

**Nâng cao** là form đầy đủ mô tả ở các phần dưới: sửa thông tin ca, thêm/gỡ/sửa người khác, xoá ca. Hai chế độ dùng chung một bản nháp — sửa dở ở bên này rồi chuyển sang bên kia vẫn còn.

### Phần thông tin ca

**Tiêu đề**, **Ngày**, **Bắt đầu**, **Kết thúc**, **Ghi chú** (không bắt buộc).

Ô **Ngày** gõ được bằng phím như ô ngày thường: `dd/mm/yyyy`, dấu `/` tự chèn, **↑ ↓** tăng giảm phần ngày / tháng / năm ở chỗ con trỏ. Bấm icon lịch (hoặc **Alt + ↓**) để mở lịch; trên lịch bấm tên tháng để chọn nhanh tháng, bấm tiếp năm để chọn năm.

Khung giờ ở đây là khung giờ *tổng* của ca. Từng nhân viên vẫn có giờ riêng bên dưới.

### Phần nhân viên trong ca

Mỗi dòng gồm: **chọn người** · **Từ** · **Đến** · **Trạng thái** · nút xoá · **Nơi trực** · ô ghi chú riêng cho người đó.

- **Thêm nhân viên**: thêm một dòng mới, mặc định lấy khung giờ của ca và trạng thái *Chờ xác nhận*. Với nhân viên thường, nút này là **Thêm tôi vào ca** — chỉ admin thêm được người khác ([mục 8b](#8b-chấm-công-và-luật-điểm-danh)).
- Người đã có trong ca sẽ bị **làm mờ** trong danh sách chọn, tránh trùng.
- Nút thùng rác **gỡ người đó khỏi ca**. Thay đổi chỉ có hiệu lực sau khi bấm **Lưu thay đổi**.
- Dưới mỗi dòng hiện **thời lượng** đã tính sẵn (ví dụ `4h 30m`).
- **Nơi trực**: bấm từng chip để bật / tắt, chọn được nhiều nơi. Chỉ hiện nơi đang bật, cộng những nơi lượt đó đã có sẵn (kể cả nơi đã bị ẩn, để không lặng lẽ mất). Nhân viên chỉ đổi được nơi trực **của mình** khi **chưa điểm danh** — không phụ thuộc giờ; dòng của người khác hay dòng đã điểm danh thì chip bị khoá. Trên ca sinh từ ca mẫu: dòng **mới** của chính bạn (tự thêm mình vào ca = nhận ca, kể cả admin) phải chọn ít nhất một nơi, và nhân viên không bỏ được nơi cuối cùng của dòng mình đã lưu — dòng đó báo *Chọn ít nhất một nơi trực.* và nút Lưu bị khoá (dòng mới mà không còn nơi trực nào để chọn thì báo *Chưa có nơi trực nào để chọn — nhờ admin thêm trong Quản lý nơi trực.*). Dòng của người khác (admin thêm / sửa hộ) không bị luật này. Chưa chạy 012 thì không có ô này.

### Kiểm tra dữ liệu

| Loại | Thông báo | Hậu quả |
| --- | --- | --- |
| **Lỗi** (đỏ) | *Vui lòng nhập tiêu đề* | Không lưu được |
| **Lỗi** (đỏ) | *Giờ kết thúc phải sau giờ bắt đầu* | Không lưu được |
| **Cảnh báo** (vàng) | *Nằm ngoài khung giờ của ca* | **Vẫn lưu được** — chỉ nhắc bạn xem lại |

Cảnh báo vàng cố ý không chặn, vì có những ca thực tế cần người vào sớm hoặc ở lại muộn hơn khung chung.

### Xoá ca

Bấm **Xoá** (góc trái dưới), form chuyển sang bước xác nhận, bấm **Xoá ca** lần nữa. Thao tác này xoá luôn toàn bộ phân công thuộc ca đó.

Nhân viên chỉ xoá được ca **đang trống**, hoặc ca **chỉ có chính mình** khi bạn **còn rời được** (chưa điểm danh, chưa quá 30 phút kể từ lúc nhận). Không xoá được thì nút **Xoá** được thay bằng câu giải thích, chỉ admin xoá được ([mục 8b](#8b-chấm-công-và-luật-điểm-danh)).

### Đóng form

Bốn cách: nút **✕**, phím **Esc**, bấm ra vùng nền tối bên ngoài, hoặc nút **Back** của trình duyệt (vuốt lùi trên điện thoại). Khi nhiều hộp thoại chồng lên nhau, mỗi lần Esc chỉ đóng hộp trên cùng.

**Có thay đổi chưa lưu** (form ca, nhận ca mẫu, quản lý ca mẫu / nơi trực, đổi mật khẩu): bấm nền tối **không đóng** nữa, chỉ hiện dòng đỏ *Có thay đổi chưa lưu*; **✕** / **Esc** lần đầu cũng chỉ hiện dòng đó (nút ✕ chuyển đỏ), bấm lần nữa trong khoảng 4 giây mới đóng và bỏ thay đổi. Nút **Huỷ** ở chân form và nút **Back** vẫn đóng ngay. App không lưu nháp: đã đóng là mất.

---

## 7. Ca mẫu và nhận ca nhanh

Ca mẫu là **định nghĩa ca lặp lại** — ví dụ *Sáng 08:00–13:00, mọi ngày*. Nhân viên nhận ca chỉ bằng một cú bấm, không phải điền form. **Nơi trực** (Fanpage, Discord…) không nằm trong ca mẫu: mỗi người chọn lúc nhận, nên một khung giờ chỉ cần một ca mẫu.

Mọi thứ về ca mẫu nằm trong nút **Tạo ca** (máy tính: thanh trên; điện thoại: nút tròn ở góc dưới), dùng được ở bất cứ trang nào. Trang Lịch không còn thanh ca mẫu riêng.

### Nhận ca

Bấm **Tạo ca → Nhận ca mẫu**: menu liệt kê mọi ca mẫu đang dùng, mỗi dòng ghi giờ và các thứ mẫu lặp vào. Trong Ctrl + K, gõ *nhận ca mẫu* để vào thẳng danh sách này.

Bấm một mẫu sẽ mở hộp thoại **chọn ngày** — bạn không bị mặc định nhận vào ngày đang xem, và **chọn được nhiều ngày cùng lúc**.

Hộp thoại này nằm trên đường dẫn (`claim=<id ca mẫu>`): gửi link là người nhận mở thẳng hộp nhận đúng ca mẫu đó. Chỉ ca mẫu nằm trên link — các ngày và nơi trực đã chọn thì không (mỗi người tự chọn). Back đóng hộp thoại như form ca. Link tới ca mẫu đã bị xoá hoặc đang tắt thì hiện thông báo *Không mở được ca mẫu — Ca mẫu này không còn hoặc đã bị tắt.* và tham số bị gỡ.

**Nơi trực** (hàng chip đầu hộp thoại, cần 012): bấm để chọn **một hoặc nhiều** nơi bạn sẽ trực. **Bắt buộc chọn ít nhất một**, với mọi người kể cả admin — bấm Nhận khi chưa chọn sẽ bị nhắc chọn; database chặn cả khi gọi thẳng API (*Nhận ca phải chọn ít nhất một nơi trực.*, cần 015). Lựa chọn được nhớ trên trình duyệt (theo tài khoản) cho lần nhận sau. Chỉ hiện các nơi đang bật. **Chưa có nơi trực nào đang bật** (admin chưa tạo, hoặc đã ẩn hết) thì hộp thoại hiện thông báo vàng *Chưa có nơi trực nào để chọn — nhờ admin thêm trong Quản lý nơi trực.* và nút Nhận bị khoá: chưa ai nhận ca được cho tới khi admin thêm nơi trực. Nếu danh sách nơi trực chỉ là **chưa tải được** (vd mở app lúc mất mạng) thì thông báo là *Chưa tải được danh sách nơi trực — kiểm tra kết nối rồi thử lại.* kèm nút **Thử lại**. Chưa chạy 012 thì không có hàng này và nhận ca như cũ, không cần nơi trực.

**Giờ của bạn** (nút **Đổi giờ** trong khung tên ca, đầu hộp thoại): mặc định bạn nhận đúng khung giờ của ca mẫu. Bấm **Đổi giờ** để mở hai ô **Từ / Đến** và đặt khung giờ riêng — ví dụ ca *Tối* 18:00 – 23:00 nhưng bạn chỉ trực được 20:00 – 23:00. Khung tên ca khi đó gạch giờ của mẫu và ghi giờ mới bên cạnh. Chỉ **lượt của bạn** đổi giờ, ca vẫn giữ giờ của mẫu (người khác nhận cùng ca vẫn theo giờ mẫu). Giờ kết thúc phải sau giờ bắt đầu (ca qua nửa đêm chưa hỗ trợ), sai thì có dòng đỏ và nút Nhận bị khoá. Nút **Cả ca** về lại giờ của mẫu. Giờ riêng **không được nhớ**: lần nhận sau mở ra lại là giờ của mẫu. Giờ riêng chỉ áp cho **ngày nhận mới** — ngày đã nhận (kể cả ô viền nét đứt, chỉ để thêm nơi trực) giữ nguyên giờ cũ; muốn sửa thì mở ca đó trong form ca.

Đã nhận rồi thì trên ca sinh từ ca mẫu, nhân viên **không bỏ được nơi trực cuối cùng** của lượt mình (*Lượt của ca mẫu phải giữ ít nhất một nơi trực.*): muốn đổi nơi, chọn nơi mới trước rồi bỏ nơi cũ. Lượt cũ vốn chưa có nơi trực nào thì vẫn sửa giờ / ghi chú / điểm danh bình thường.

**Chọn nhanh** (hàng chip phía trên):

| Chip | Kết quả |
| --- | --- |
| **Hôm nay** | Chọn đúng hôm nay |
| **Ngày mai** | Chọn đúng ngày mai |
| **Ngày đang xem** | Chỉ hiện khi ngày đang xem khác hôm nay/ngày mai |
| **Các ngày lặp tuần này** | Thêm mọi ngày mà ca mẫu lặp trong tuần hiện tại |
| **Các ngày lặp tuần sau** | Tương tự cho tuần kế tiếp |
| **Bỏ chọn hết** | Xoá toàn bộ lựa chọn |

**Lịch chọn** bên dưới có nút chuyển **Tuần | Tháng** cùng mũi tên `‹ ›` để đi tới lui. Quy ước ô ngày:

| Hiển thị | Ý nghĩa |
| --- | --- |
| Ô nền indigo | Đang chọn |
| Ô nền xanh lá + dấu ✓ | Bạn **đã nhận** ngày đó rồi, và lượt đó đã có mọi nơi trực đang chọn hoặc **đã điểm danh** — không bấm được |
| Ô xanh lá **viền nét đứt** + dấu ✓ | Đã nhận, **chưa điểm danh**, nhưng lượt đó **thiếu** nơi trực đang chọn — bấm để **thêm nơi trực** vào lượt sẵn có |
| Chấm tròn nhỏ dưới số ngày | Ngày ca mẫu lặp lại |
| Số ngày màu nhạt | Ngoài các ngày lặp — **vẫn chọn được** nếu bạn muốn làm bù |
| Viền indigo mảnh | Hôm nay |

Bấm một ô để bật/tắt lựa chọn. Nút dưới cùng ghi rõ số ngày, ví dụ **Nhận 5 ngày**.

Với mỗi ngày được chọn, hệ thống làm đúng ba việc:

1. Nếu ngày đó **chưa ai** nhận ca mẫu này → tạo ca thật từ mẫu.
2. Nếu **đã có người** nhận → bạn được thêm vào **chính ca đó**.
3. Bạn được phân công với khung giờ của mẫu (hoặc **giờ riêng** nếu đã bấm *Đổi giờ*), trạng thái **Chờ xác nhận**, và các nơi trực đã chọn.
4. Nếu **bạn đã có trong ca đó** → không tạo lượt thứ hai: nơi trực mới được **cộng thêm** vào lượt sẵn có (giờ, trạng thái, ghi chú giữ nguyên). Ví dụ nhận *Sáng* với Fanpage, rồi nhận lại *Sáng* cùng ngày với Discord → một lượt hai nơi trực *Fanpage, Discord*. Không có nơi nào mới, hoặc lượt đó **đã điểm danh**, thì không làm gì (cần đổi nơi trực của lượt đã điểm danh thì nhờ admin sửa trong form ca).

> Một ca mẫu + một ngày = **đúng một ca**. Ràng buộc này nằm ở tầng cơ sở dữ liệu, nên hai người bấm cùng lúc cũng không tạo ra ca trùng.

Trên chip ca mẫu, nhãn **✓ Đã nhận** cho biết bạn đã nhận ca đó **trong ngày đang xem**. Nút *Nhận ca* vẫn bấm được để đặt thêm những ngày khác.

Muốn đổi giờ sau khi nhận? Bấm vào khối của bạn trên timeline rồi sửa như ca thường.

### Quản lý ca mẫu

Bấm **Tạo ca → Quản lý ca mẫu**. **Chỉ admin** thấy lựa chọn này (cần chạy `supabase/008_template_admin.sql`): nhân viên chỉ nhận ca mẫu, không tạo, sửa, bật/tắt hay xoá được — database cũng chặn, gọi thẳng API sẽ nhận *Bạn không có quyền sửa ca mẫu.* Khi chưa có ca mẫu nào, nhân viên thấy dòng *Chưa có ca mẫu nào — admin sẽ tạo.*

- **Tạo ca mẫu**: tiêu đề, giờ bắt đầu/kết thúc, ghi chú.
- **Lặp vào**: chọn các thứ trong tuần. **Không chọn thứ nào = lặp mọi ngày.**
- **Màu**: mọi ca nhận từ ca mẫu này hiện đúng màu đã chọn ở mọi chế độ xem. Ca tạo bằng nút **Tạo ca** thì có màu ngẫu nhiên (cố định theo từng ca).
- **Đang dùng**: bỏ tích để tạm ngừng — mẫu vẫn được lưu nhưng không ai nhận được nữa.
- **Xoá ca mẫu**: các ca đã tạo từ mẫu đó **vẫn được giữ nguyên**, chỉ mất liên kết với mẫu.

Hộp **Quản lý ca mẫu** và **Quản lý nơi trực** đều nằm trên đường dẫn: `manage=templates` / `manage=locations` là danh sách, thêm `item=<id>` là đang sửa mục đó, `item=new` là đang tạo mới. Chuyển giữa danh sách và form bên trong không thêm bước lịch sử, nên **Back đóng cả hộp thoại** chứ không lùi về danh sách. Người không phải admin mở link này thì không thấy gì và tham số bị gỡ; `item` trỏ tới mục không còn cũng bị gỡ (về danh sách).

### Quản lý nơi trực

Bấm **Tạo ca → Quản lý nơi trực**. **Chỉ admin** thấy lựa chọn này và chỉ admin sửa được — database chặn cả khi gọi thẳng API (*Bạn không có quyền sửa nơi trực.*). Nhân viên chỉ chọn nơi trực khi nhận / sửa ca. Cần `supabase/012_locations.sql`; chưa chạy thì hộp thoại báo nơi trực chưa được cài đặt.

- **Thêm nơi trực**: tên (bắt buộc, tối đa 50 ký tự, không trùng tên nơi khác — không phân biệt hoa thường), **màu** (màu chip cạnh tên người trong ca; *Không màu* là chip xám), **thứ tự** (số nhỏ đứng trước — thứ tự chip ở mọi nơi), **tên tắt** (tuỳ chọn, tối đa 10 ký tự, cần `014_location_short_name.sql`; để trống thì lấy 3 chữ đầu của tên).
- **Trên dòng thời gian** (chế độ Ngày), nhãn nơi trực tự co theo độ rộng khối ca: **tên đầy đủ** → **tên tắt** → **chấm màu**, đặt ở dòng giờ, không đủ chỗ thì lên dòng tên ca. Chỉ khi đến chấm màu cũng không vừa thì mới ẩn; rê chuột vào khối luôn thấy đủ tên.
- **Chế độ Tuần**: cùng cách co như dòng thời gian (tên đầy đủ → tên tắt → chấm màu), tính theo bề rộng **khối** lúc đó. Trên máy tính (lịch tuần của trang Lịch và trang Tổng kết) nhãn đặt ở dòng giờ, không đủ chỗ thì lên dòng tên người; khối càng hẹp khi nhiều người trùng giờ đứng cạnh nhau. Trên điện thoại (lưới nhân viên × ngày) theo bề rộng cột ngày. Màn hình rộng thì khối rộng, hiện được nhiều hơn. **Chế độ Tháng** không hiện nơi trực.
- **Đổi tên / màu**: đổi một lần là **mọi ca đổi theo** — lượt phân công chỉ giữ id của nơi trực, không giữ tên.
- **Hiện khi nhận ca**: bấm nút **con mắt** trên dòng để **ẩn** (mắt gạch chéo, dòng mờ đi kèm chữ *Đang ẩn*); bấm lần nữa để hiện lại. Trong form sửa vẫn là ô tích *Hiện khi nhận ca*. Ca cũ vẫn giữ chip, nhưng không ai chọn thêm được nơi đó nữa (lượt đang có nó vẫn lưu được bình thường).
- **Xoá**: chỉ được khi **chưa lượt nào dùng** nơi đó, kể cả admin. Đang dùng thì máy chủ từ chối với *Nơi trực đang được dùng — hãy ẩn thay vì xoá.*

Mỗi lần lưu một nơi trực là một dòng nhật ký ([mục 9b](#9b-nhật-ký-thao-tác)).

### Nếu lựa chọn "Nhận ca mẫu" mờ đi

Dòng giải thích bên dưới nói rõ lý do: *Chưa có ca mẫu nào* (admin cần tạo ở **Quản lý ca mẫu**), hoặc *Chưa cài đặt ca mẫu* — file `supabase/002_shift_templates.sql` chưa được chạy. Mọi phần khác của ứng dụng vẫn hoạt động bình thường.

---

## 8. Ba trang lọc

### Tất cả ca

Danh sách đầy đủ, **nhóm theo ngày**, tiêu đề nhóm ghi rõ *Hôm nay / Ngày mai / Hôm qua* khi phù hợp.

- **Sắp tới / Đã qua / Tất cả**: lọc theo mốc hôm nay.
- **Ô tìm kiếm**: lọc theo tiêu đề ca, ghi chú, **tên nhân viên và tên nơi trực** (gõ *discord* ra mọi ca có người trực Discord). Bộ lọc nằm **ngay trong ô này**, kiểu thanh lọc của Supabase:
  - Bấm **Lọc** ở cuối ô → chọn loại → chọn giá trị. Mỗi bộ lọc đang bật thành một **chip** trong ô, ô dài ra theo số chip (hết chỗ thì chip xuống dòng).
  - Bấm chip để sửa, bấm **×** trên chip để bỏ. Ô chữ đang trống mà bấm **Backspace** thì bỏ chip cuối.
  - Nút **×** lớn ở cuối ô xoá cả chữ lẫn mọi chip. Tab giữ nguyên.

  | Bộ lọc | Ghi chú |
  | --- | --- |
  | **Từ ngày / Đến ngày** | Thu hẹp **bên trong** tab: tab *Sắp tới* không chọn được ngày đã qua, và ngược lại. Gõ `dd/mm/yyyy` rồi Enter, hoặc bấm một ngày trên lịch ngay bên dưới (bấm tên tháng để chọn nhanh tháng, năm) |
  | **Nhân viên** | Chọn được nhiều người, mỗi người một chip. **AND**: ca phải có **tất cả** người đã chọn. Lọc ở database; thẻ ca vẫn hiện đủ mọi người trong ca |
  | **Sắp xếp** | Mặc định Cũ → mới; chỉ hiện chip khi chọn Mới → cũ |
- **Cuộn vô hạn**: danh sách tải từng tháng một **theo chiều sắp xếp** — Cũ → mới thì tiến dần từ đầu khoảng, Mới → cũ thì lùi dần từ cuối khoảng. Tháng mới luôn nối vào cuối. Tới hết thì hiện *"Đã hết ca trong khoảng này."*
- **Tìm kiếm** lọc trên phần đã tải. Nếu chưa khớp ca nào mà vẫn còn tháng chưa tải, danh sách tự tải tiếp cho tới hết — thu hẹp ngày trong bộ lọc để tìm nhanh hơn.
- Mỗi thẻ ca liệt kê toàn bộ nhân viên kèm giờ, thời lượng, trạng thái và chip nơi trực.
- Dòng của bạn có nền indigo nhạt và nhãn *"Bạn"*.
- Dòng đang **chờ xác nhận** có nút **✓ Xác nhận** để duyệt ngay tại chỗ, không cần mở form.

### Ca của tôi

Chỉ các ca bạn có tham gia, và trong mỗi ca **chỉ hiện dòng của bạn**.

Bốn ô số ở đầu trang:

| Ô | Ý nghĩa |
| --- | --- |
| **Lượt phân công** | Tổng số lượt của bạn, cả quá khứ lẫn tương lai |
| **Sắp tới** | Số lượt từ hôm nay trở đi |
| **Chờ xác nhận** | Số lượt của bạn chưa được xác nhận |
| **Số giờ sắp tới** | Tổng giờ từ hôm nay trở đi |

### Chờ xác nhận

Chỉ hiện các lượt phân công đang chờ.

- Ô tích **"Chỉ ca của tôi"** **được tích sẵn** khi mở trang, nên mặc định bạn thấy đúng phần của mình — khớp với con số vàng trên thanh điều hướng. Bỏ tích để xem của cả nhóm.
- Bấm **✓ Xác nhận** trên từng dòng để duyệt.
- Khi mọi thứ đã duyệt xong, trang hiện *"Không có gì chờ xác nhận."*

---

## 8b. Chấm công và luật điểm danh

**Chấm công = xác nhận.** Bấm **✓ Xác nhận** trên lượt phân công của mình là điểm danh cho lượt đó (trạng thái đổi từ *Chờ xác nhận* sang *Đã xác nhận*; trong form sửa ca ở chế độ Đơn giản thì nút này tên **Điểm danh**). Số công được tính ở trang [Tổng kết](#8c-trang-tổng-kết).

Sau khi chạy `supabase/005_attendance.sql`, nhân viên thường phải theo các luật sau. Admin được miễn toàn bộ.

| Luật | Chi tiết |
| --- | --- |
| Chỉ điểm danh lượt của mình | Lượt của người khác không có nút **Xác nhận** |
| Chỉ trong giờ | Từ **30 phút trước giờ bắt đầu** đến **giờ kết thúc** của *riêng bạn* (không phải của cả ca). Làm 08:00–12:00 trong ca 08:00–18:00 thì cửa sổ là 07:30–12:00 |
| Không điểm danh trễ | Qua giờ kết thúc là hết cửa. Trực thật mà quên bấm thì nhắn admin xác nhận hộ |
| Đã điểm danh là khoá | Không bỏ điểm danh, không sửa giờ, không đổi người, không gỡ khỏi ca. Ghi chú vẫn sửa được |
| Ca đã có người điểm danh | Không xoá, không dời sang ngày khác |

Sau khi chạy thêm `supabase/006_shift_rules.sql` — **nhân viên chỉ thao tác phần của mình**:

| Luật | Chi tiết |
| --- | --- |
| Tự rời ca | Chỉ trong **30 phút đầu** kể từ lúc nhận ca. Quá hạn thì nhắn admin |
| Xoá ca | Ca **đang trống**: lúc nào cũng được. Ca **chỉ có bạn**: được khi bạn còn rời được (chưa điểm danh, chưa quá 30 phút). Có **người khác** trong ca: chỉ admin |
| Thêm người khác vào ca | Chỉ admin — kể cả khi tạo ca mới. Bạn chỉ thêm được chính mình (nhận ca) |
| Lượt của người khác | Chỉ admin sửa (giờ, ghi chú, trạng thái) hay gỡ được — kể cả khi họ chưa điểm danh |
| Tên, ngày, giờ của ca | Ca có người khác thì chỉ admin sửa được. Bạn vẫn nhận ca đó được và sửa phần của mình |
| Ghi chú của ca | Ai cũng sửa được, kể cả khi ca có người khác |

006 bỏ luật "ca tạo quá 30 phút thì không xoá được" của 005.

Sau khi chạy thêm `supabase/010_harden_rules.sql`:

| Luật | Chi tiết |
| --- | --- |
| Tới giờ điểm danh thì giờ đứng yên | Từ lúc mở điểm danh (30 phút trước giờ vào của bạn) không sửa được giờ vào / ra của lượt đó, không dời ngày ca chứa nó — kể cả khi chưa điểm danh hay đã quá giờ. Cần sửa thì nhắn admin. Ghi chú vẫn sửa được, vẫn điểm danh / rời ca như thường |
| Ca sinh từ ca mẫu | Giờ của ca theo ca mẫu, nhân viên không sửa (trước đây chỉ giao diện khoá) |
| Một người một lượt | Không có mặt hai lần trong cùng một ca, kể cả admin |

Sau khi chạy thêm `supabase/012_locations.sql` — **nơi trực**:

| Luật | Chi tiết |
| --- | --- |
| Nơi trực của mình | Đổi tự do khi **chưa điểm danh**, không phụ thuộc giờ (khác giờ vào / ra, khoá từ lúc mở điểm danh) |
| Đã điểm danh | Không đổi nơi trực nữa (*Bạn không có quyền sửa nơi trực của lượt đã điểm danh.*) |
| Lượt của người khác | Không đổi nơi trực của họ, như mọi phần khác của lượt người khác |
| Chỉ chọn nơi đang bật | Thêm một nơi đã ẩn hoặc không tồn tại bị từ chối (*Nơi trực không tồn tại hoặc đã bị ẩn.*). Nơi đã có sẵn trong lượt thì vẫn giữ được dù sau đó bị ẩn |
| Điểm danh là lệnh riêng | Không vừa điểm danh vừa đổi nơi trực trong một lần lưu |
| Nhận ca phải có nơi trực (015) | Tự thêm mình vào ca sinh từ ca mẫu mà không kèm nơi trực nào bị từ chối (*Nhận ca phải chọn ít nhất một nơi trực.*) — **áp cả admin** |
| Giữ ít nhất một nơi trực (015) | Trên ca sinh từ ca mẫu, không sửa lượt của mình thành không còn nơi trực nào (*Lượt của ca mẫu phải giữ ít nhất một nơi trực.*). Lượt vốn đã trống thì không sao |

Admin được miễn các luật này, trừ *Nhận ca phải có nơi trực*. Danh sách nơi trực chỉ admin quản lý ([mục 7](#quản-lý-nơi-trực)).

Phần còn lại của 010 không đổi gì trên giao diện, chỉ chặn việc gọi thẳng API: giờ nhận ca và người tạo ca do máy chủ ghi; điểm danh phải là một lệnh riêng (không thêm lượt ở trạng thái đã xác nhận, không vừa điểm danh vừa sửa giờ / ghi chú); không chuyển lượt sang ca khác; không gắn ca thường vào ca mẫu.

Trên giao diện, thay cho nút **Xác nhận** bạn sẽ thấy:

| Hiển thị | Ý nghĩa |
| --- | --- |
| *Mở điểm danh lúc 07:30 8/9* | Chưa tới giờ. Nút tự hiện khi tới giờ, không cần tải lại |
| *Hết giờ điểm danh — bạn không có quyền điểm danh trễ* | Đã qua giờ kết thúc của bạn |
| *lúc 07:42 8/9* cạnh nhãn **Đã xác nhận** | Thời điểm điểm danh, do máy chủ ghi |

Trong form sửa ca, ô bị khoá chuyển xám. Khoá **theo luật** thì kèm một dòng 🔒 nói rõ lý do: dòng đã điểm danh (không sửa giờ, không gỡ), dòng của bạn đã nhận quá 30 phút (không rời được), dòng của bạn đã tới giờ điểm danh (không sửa giờ), ca đã có người điểm danh hoặc đã tới giờ điểm danh (không dời ngày), ca đã có người điểm danh (không xoá), ca bạn nhận quá 30 phút (không xoá). Khoá chỉ vì **ca có người khác** (tên, ngày, giờ của ca; dòng của người khác; nút Xoá) hay vì không phải admin (ô chọn người, thêm người khác) thì chỉ khoá / ẩn, không kèm câu giải thích. Ô ghi chú của ca vẫn mở.

Giờ tính theo **đồng hồ máy chủ, múi giờ Việt Nam** — chỉnh đồng hồ máy mình không có tác dụng. Mọi luật nằm trong trigger của database nên gọi thẳng Supabase API cũng không lách được; giao diện chỉ ẩn sẵn những gì database sẽ từ chối. Mọi can thiệp của admin đều vào [Nhật ký](#9b-nhật-ký-thao-tác).

Ca mẫu chỉ admin quản lý (sau khi chạy `008_template_admin.sql`, xem [mục 7](#quản-lý-ca-mẫu)). Phần còn chưa chặn: xem [roadmap.md](shift-management/roadmap.md).

---

## 8c. Trang Tổng kết

Trang **Tổng kết** (`/summary`; điện thoại: avatar → **Tổng kết**) là bảng công: ai đã trực xong những ca nào, tổng bao nhiêu giờ. Không cần migration riêng — số liệu được suy ra từ chính `shifts` và `shift_assignments`, nên luôn khớp dữ liệu hiện tại.

### Một lượt phân công vào bảng khi nào

Đúng hai điều kiện, thiếu một là chưa tính:

1. Nhân viên **đã xác nhận** (điểm danh) lượt đó.
2. **Đã qua giờ kết thúc của riêng người đó** — làm 08:00–12:00 trong ca 08:00–18:00 thì 12:00 là tính được, không phải đợi 18:00.

Lượt chưa xác nhận thì **không bao giờ** vào bảng, dù ca đã qua từ lâu. Bảng tự cập nhật mỗi phút nên ca vừa kết thúc tự hiện ra, không cần F5.

### Cách xem

Giống trang Lịch: nút `‹ Tuần này / Tháng này ›` và bộ chuyển **Tuần | Tháng** — không có chế độ Ngày (số liệu một ngày đã nằm ở cột ngày đó của lịch tuần; link cũ `?view=day` mở tuần chứa ngày đó và tham số `view=day` được gỡ khỏi link). Khác Lịch ở hai điểm: mở ra mặc định là **Tuần**, và chế độ Tháng lấy đúng các ngày của tháng đó (không đệm thêm ngày tháng liền kề cho tròn tuần — bảng tháng 9 không cộng ngày 31/8).

Bốn ô số ở đầu trang:

| Ô | Ý nghĩa |
| --- | --- |
| **Nhân viên được tính** | Số người có ít nhất một lượt đã ghi nhận trong khoảng đang xem |
| **Lượt đã trực** | Số lượt đã ghi nhận |
| **Tổng giờ** | Tổng giờ của các lượt đó |
| **Chưa ghi nhận** | Số lượt nằm trong khoảng nhưng chưa vào bảng (chưa xác nhận, hoặc đã xác nhận mà chưa tới giờ kết thúc). Ô này có để con số không trông như dữ liệu bị mất |

Dưới các ô là một dòng nhắc luật ghi nhận ở trên.

### Đọc bảng

**Chế độ Tuần trên máy tính (từ 640px)** là lịch giống chế độ Tuần của trang Lịch ([mục 4](#chế-độ-tuần)), chỉ khác:

- Chỉ vẽ các lượt **đã ghi nhận** (cùng luật ở trên). Khối màu **theo người** (trùng màu avatar), người trùng giờ đứng cạnh nhau, nơi trực co như mọi nơi khác; rê chuột để xem đủ.
- **Bấm một khối** để mở ca đó (form sửa ca như trang Lịch, tô sáng đúng người); sửa xong tổng kết tự tính lại. Tiêu đề ngày không bấm được (Tổng kết không có chế độ Ngày).
- Dưới mỗi ngày ở hàng tiêu đề là **tổng giờ ngày đó** (`—` nếu chưa có).
- Khung giờ tự vừa theo các lượt trong tuần (không có bộ chọn khung giờ).
- Dưới lịch là bảng **Số giờ trong tuần**: mỗi người một dòng gồm avatar, tên, số lượt và số giờ cả tuần (`—` nếu 0), dòng cuối **Tổng** của cả tuần. Bạn ở dòng đầu với nhãn *Bạn*, còn lại theo tên. Ô tích **Hiện cả nhân viên không có ca** quyết định có liệt kê người 0 giờ hay không.

**Các chế độ còn lại** (Tháng, và Tuần trên điện thoại) là bảng nhân viên × ngày:

- **Hàng** là nhân viên — bạn luôn ở hàng đầu (nền indigo nhạt, nhãn *Bạn*), còn lại xếp theo tên. **Cột** là ngày, cuối cùng là cột **Tổng** của từng người; hàng cuối **Theo ngày** là tổng giờ từng ngày.
- Chế độ Tuần (điện thoại): mỗi ô là các khối ca của người đó trong ngày, cùng màu với trên Lịch, ghi tên ca và khung giờ **riêng của người đó**.
- Chế độ Tháng có tới 31 cột nên mỗi ô chỉ ghi **số giờ** (`·` nếu không có); rê chuột vào để xem tên ca và giờ.

Chung cho mọi chế độ:

- Ô tích **Hiện cả nhân viên không có ca** (điện thoại: *Hiện tất cả*) hiện thêm những người không có lượt nào trong khoảng; mặc định ẩn để bảng không đầy dòng rỗng. Người đang bị **ẩn** (tài khoản quản lý, xem [Trang Ops](#trang-ops)) chỉ hiện khi họ có công thật.
- Bấm một ca (khối trên lịch tuần, hay khối trong bảng tuần trên điện thoại) mở form sửa ca như trang Lịch. Ô của chế độ Tháng chỉ là tổng giờ nhiều ca nên không bấm được — sang Tuần để mở từng ca.
- Chưa có tài khoản nhân viên nào thì bảng báo *Chưa có tài khoản nhân viên*; có tài khoản mà khoảng này chưa ghi nhận được ca nào thì báo *Chưa ghi nhận được ca nào trong khoảng này.*

> Tổng kết **không phải ảnh chụp bất biến**: nó tính lại từ dữ liệu hiện có mỗi lần mở. Nếu một ca đã qua bị sửa (admin sửa giờ, gỡ người…) thì con số cũ đổi theo. Chứng cứ bất biến về việc ai đã làm gì nằm ở [Nhật ký](#9b-nhật-ký-thao-tác).

Đường dẫn: `/summary`, tham số `date` (**luôn có**, kể cả tuần này — như trang Lịch), `view` (`month`; tuần là mặc định nên không ghi), `all=1` — xem [mục 10](#10-tra-cứu-nhanh). Bấm một khối mở form ca có địa chỉ riêng như ở trang Lịch ([mục 6](#form-ca-nằm-trên-đường-dẫn)), kể cả khi ca đó nằm ngoài khoảng đang tải.

---

## 9. Đa ngôn ngữ và cập nhật thời gian thực

**Ngôn ngữ.** Mặc định tiếng Việt. Dòng **Ngôn ngữ** trong nút lưới (điện thoại: bảng avatar) đổi toàn bộ giao diện, kể cả định dạng ngày tháng (*Thứ Hai, 8 tháng 9 2026* ↔ *Monday, 8 September 2026*). Lựa chọn được ghi nhớ cho lần sau.

**Thời gian thực.** Ứng dụng lắng nghe thay đổi trên `shifts`, `shift_assignments`, `shift_templates` và `locations` qua Supabase Realtime. Khi đồng nghiệp tạo ca, nhận ca hay xác nhận, màn hình của bạn **tự cập nhật** — không cần F5.

---

## 9b. Nhật ký thao tác

Trang **Nhật ký** ghi lại mọi thay đổi dữ liệu: tạo/sửa/xoá ca, thêm/gỡ nhân viên, nhận ca, đổi trạng thái, tạo/sửa/xoá/bật-tắt ca mẫu, và thêm/sửa/ẩn-hiện/xoá nơi trực.

Mỗi dòng gồm thời điểm, người thực hiện, hành động, loại đối tượng và câu mô tả. Bấm **Chi tiết** để xem bản ghi trước / sau và ngữ cảnh, có hai kiểu xem (gạt ở đầu phần Chi tiết; mặc định **Đơn giản**). Các dòng đang mở Chi tiết và kiểu xem đều nằm trên đường dẫn — `log=<id dòng>` (một tham số cho mỗi dòng đang mở) và `detail=advanced` — nên gửi link là người nhận thấy đúng các dòng đó đang mở, đúng kiểu xem. Mở link có `detail` thì link thắng; không có thì lần mở Chi tiết đầu tiên lấy kiểu bạn chọn lần trước trên máy này; gạt kiểu xem thì đổi cả link lẫn lựa chọn đã nhớ. Đóng hết các dòng thì `detail` cũng rời link. Id không thuộc trang đang xem (hay dòng không có chi tiết) bị gỡ khỏi link.

- **Đơn giản** — viết thành chữ: tên nhân viên thay cho id, ngày kèm thứ, giờ gộp một dòng (`18:00 – 23:00`), trạng thái đã dịch, ghi chú, ca mẫu theo tên, nơi trực thành chip theo tên (nơi đã bị xoá hiện *Nơi trực đã xoá*). Thao tác sửa có mục **Thay đổi** chỉ liệt kê những trường bị đổi dạng `cũ → mới`; phần còn lại nằm ở mục **Thông tin** (kèm ca mà dòng nói tới). Người tự thao tác trên phần của chính mình được gắn nhãn *tự làm*. Xoá ca thì có thêm danh sách **Nhân viên bị gỡ**. Các cột kỹ thuật (`id`, `shift_id`, `created_at`, `updated_at`) không hiện ở đây.
- **Nâng cao** — JSON gốc `old_data` / `new_data` / `metadata`. Với thao tác sửa (có cả trước lẫn sau), những trường bị đổi được tô màu: đỏ kèm dấu `-` ở bản trước, xanh kèm dấu `+` ở bản sau.

Dòng nói về một ca (loại đối tượng **Ca** hoặc **Phân công**, trừ dòng *Xoá ca*) có thêm nút **Thông tin ca**: mở form sửa của chính ca đó, giống bấm **Sửa** ở trang Tất cả ca. Dòng về một người trong ca thì người đó được tô sáng trong form. Form có địa chỉ riêng như mọi nơi khác (`shift=…&assignment=…`, [mục 6](#form-ca-nằm-trên-đường-dẫn)), Back là đóng. Form hiện ca **như bây giờ**, không phải như lúc ghi dòng nhật ký — muốn xem bản lúc đó thì dùng **Chi tiết**. Ca đã bị xoá sau đó — kể cả ca bị `013_merge_location_templates.sql` gộp vào ca khác cùng ngày cùng khung — thì nút đổi thành *Ca đã bị xoá*; người trong ca bị gộp vẫn còn ở ca được giữ lại, mở từ Lịch.

Giao diện gradient đã lưu (017) là **ngoại lệ có chủ ý**: không vào nhật ký. Đó là thiết lập riêng của từng người, không ai khác đọc được, và kéo thanh trượt rồi lưu vài lần sẽ làm đầy nhật ký mà không giúp gì cho việc kiểm tra ca.

Tài khoản ngân hàng (019) cũng **không** vào Nhật ký chung, vì ai đăng nhập cũng đọc được Nhật ký. Mỗi lần thêm / sửa / xoá được ghi vào một nhật ký riêng: chủ tài khoản xem phần của mình ở **Hồ sơ của tôi**, admin xem của mọi người ở **Ops → Ngân hàng** (xem [Tài khoản ngân hàng](#tài-khoản-ngân-hàng)).

### Một thao tác = một dòng

Nguyên tắc: một cú bấm của người dùng cho ra đúng một dòng nhật ký, kể cả khi dưới database nó là nhiều lệnh.

**Xoá ca** — chỉ một dòng *Xoá ca*, không sinh thêm dòng *Gỡ nhân viên* nào. Danh sách người đang trong ca được chụp lại ngay trong dòng đó:

| Nơi ghi | Nội dung |
| --- | --- |
| Câu mô tả | `Xoá ca Trực trang (2026-09-12 08:00-18:00) — gỡ 3 nhân viên: Huy, Thiên, An` |
| `metadata.staff_count` | Số người đang trong ca |
| `metadata.staff_removed` | Mảng đầy đủ: tên, giờ riêng, trạng thái, ghi chú của từng người |

Ngược lại, gỡ một người **trong form sửa ca** vẫn sinh dòng *Gỡ nhân viên* riêng — vì đó mới là thao tác người dùng chủ động làm.

Cách phân biệt: trigger kiểm tra ca cha còn tồn tại không. Không còn nghĩa là dòng đó bị cascade xoá theo khi xoá cả ca, và bỏ qua.

> Riêng trigger xoá ca phải chạy ở `BEFORE DELETE` chứ không phải `AFTER`: chỉ lúc đó các phân công mới còn tồn tại để liệt kê. Vẫn an toàn vì log nằm chung transaction — xoá thất bại thì log cũng rollback theo.



Bấm **Nhận ca** dưới database là hai lệnh: tạo ca rồi thêm phân công. Nhật ký **gộp lại thành một dòng duy nhất là "Nhận ca"** — tách đôi sẽ khiến một cú bấm trông như hai sự kiện rời rạc.

Câu mô tả chỉ ghi gọn `Nhận ca <tên ca> ngày <ngày> (giờ)`. Không cần nói ca đến từ ca mẫu, vì đã là *Nhận ca* thì chắc chắn từ ca mẫu. Phần còn lại nằm trong chi tiết:

| Trường | Nội dung |
| --- | --- |
| `metadata.shift_created` | `true` nếu ca được tạo bởi chính lần nhận này, `false` nếu vào ca người khác đã mở |
| `metadata.shift_snapshot` | Toàn bộ dòng `shifts` tương ứng |
| `metadata.template_id` | Ca mẫu đã dùng |

Cách làm: trigger trên bảng `shifts` **cố ý bỏ qua** những ca có `template_id`, vì dòng "Nhận ca" ngay sau đó đã ghi việc tạo ca. Trigger xác định ca có phải vừa tạo hay không bằng cách kiểm tra người nhận có phải người đầu tiên trong ca.

> Kèm theo đó, nếu bước thêm phân công thất bại sau khi ca đã được tạo, ứng dụng **xoá luôn ca vừa tạo**. Nếu để lại thì sẽ có một ca không nằm trong bất kỳ dòng nhật ký nào.

**Nơi trực.** Mỗi lần lưu một nơi trực trong *Quản lý nơi trực* là một dòng, loại đối tượng **Nơi trực**:

| Hành động | Khi nào | Câu mô tả |
| --- | --- | --- |
| *Tạo nơi trực* | Thêm mới | `Tạo nơi trực Fanpage` |
| *Ẩn/hiện nơi trực* | Chỉ đổi ô **Hiện khi nhận ca** | `Ẩn nơi trực Discord` / `Hiện nơi trực Discord` |
| *Sửa nơi trực* | Đổi tên, màu, thứ tự (kể cả khi đổi kèm ẩn / hiện) | `Sửa nơi trực Fanpage` |
| *Xoá nơi trực* | Xoá | `Xoá nơi trực Fanpage` |

Lưu mà không đổi gì thì không ghi dòng nào. `metadata.location_name` là tên lúc ghi. Đổi thứ tự là sửa từng nơi, nên mỗi nơi đổi số là một dòng *Sửa nơi trực*.

Dòng về lượt phân công mang thêm `metadata.location_names` — tên các nơi trực của lượt lúc ghi, theo thứ tự hiển thị. Câu mô tả của *Nhận ca* và *Thêm nhân viên* nối tên nơi trực vào cuối (`Nhận ca Sáng ngày 2026-11-22 (08:00-13:00) — Fanpage, Discord`), nên ô tìm của Nhật ký tìm được theo tên nơi trực. Đổi nơi trực của một lượt là *Sửa phân công* (không phải *Đổi trạng thái*), kể cả khi nhận lại để thêm nơi trực. Xoá ca thì `staff_removed` chụp cả `location_ids` của từng người.

Chuyển dữ liệu bằng `013_merge_location_templates.sql` **không ghi dòng nhật ký nào** (trigger tắt trong lúc chạy): nhật ký cũ giữ nguyên tên ca cũ và id ca cũ, kể cả của những ca đã bị gộp.

**Bộ lọc**: từ ngày, đến ngày (gõ `dd/mm/yyyy` hoặc bấm icon lịch, có nút ✕ để bỏ; *Từ* không chọn được sau *Đến* và ngược lại), nhân viên liên quan, hành động, loại đối tượng, và tìm kiếm trong phần mô tả. Phân trang 50 dòng mỗi trang, không tải toàn bộ. Ô **Hành động** có thêm **Điểm danh** và **Gỡ điểm danh**, tách hai chiều của *Đổi trạng thái* (lọc *Đổi trạng thái* vẫn ra cả hai). Hai mục này lọc ngay trên từng trang tải về, nên một trang có thể ít hơn 50 dòng hoặc trống, và không hiện tổng số dòng.

**Nhân viên liên quan** chọn được nhiều người, theo **AND**: dòng phải dính tới **tất cả** người đã chọn. Một người được coi là liên quan tới một dòng khi họ là:

| Vai trò | Trường |
| --- | --- |
| Người thực hiện | `actor_id` |
| Người bị tác động (thêm, gỡ, nhận ca, đổi trạng thái) | `metadata.target_user_id` |
| Người bị gỡ khi xoá cả ca | `metadata.staff_removed[].user_id` |

Ví dụ chọn Huy + An là ra những lần Huy thêm / gỡ / đổi trạng thái của An, hoặc một ca có cả hai bị xoá.

### Vì sao nhật ký đáng tin

Dự án cho **mọi nhân viên đăng nhập sửa được toàn bộ ca**, nên nhật ký chỉ có giá trị nếu nhân viên không thể can thiệp vào nó. Tính bất biến được đặt ở **database**, không phải ở giao diện:

| Lớp | Cơ chế |
| --- | --- |
| Sinh log | Trigger `record_action_log` trên `shifts`, `shift_assignments`, `shift_templates` và `locations`. Thao tác thành công là log được ghi, không phụ thuộc frontend gọi đúng hay không |
| Quyền SQL | `revoke all`, chỉ `grant select` cho `authenticated` |
| RLS | Chỉ có policy cho `SELECT`. **Không có** policy `INSERT`/`UPDATE`/`DELETE` |
| Ghi được nhờ đâu | Hàm trigger là `SECURITY DEFINER`, chạy dưới quyền chủ sở hữu bảng |

Hệ quả:

- Nhân viên **không** sửa/xoá được log, kể cả khi gọi thẳng Supabase API và bỏ qua frontend.
- Nhân viên **không** tạo được log giả — không có quyền `INSERT`.
- Trên web **không tồn tại** chức năng sửa/xoá nhật ký. Đây là chủ ý, không phải thiếu sót.
- Chỉ `service_role` hoặc người quản trị database trực tiếp mới can thiệp được.

Muốn tự kiểm chứng, mục 5 trong `supabase/003_action_logs.sql` có sẵn bốn câu lệnh: một câu `select` phải chạy được, ba câu `insert`/`update`/`delete` phải báo *permission denied*.

> Trang Nhật ký **không** dùng Realtime — log sinh ra ở mọi thao tác nên sẽ khiến màn hình nhảy liên tục và phá phân trang. Bấm **Tải lại** khi cần xem dòng mới.

## 9c. Thông báo

Mọi thao tác ghi dữ liệu — tạo / lưu / xoá ca, nhận ca, rời ca, điểm danh, xác nhận hộ, nhận ca mẫu, quản lý ca mẫu, quản lý nơi trực, đổi mật khẩu — đều báo kết quả bằng **thông báo** thay vì dòng chữ trong form.

**Popup ở góc.** Khi máy chủ trả kết quả, một popup hiện ở góc trên bên phải, ngay dưới thanh trên cùng (mobile: trên cùng màn hình). Popup mới nhất nằm trên. Popup nổi trên cả form đang mở, nên lỗi lưu ca vẫn thấy được trong khi form còn mở để sửa.

| Loại | Biểu tượng | Tự ẩn sau | Nội dung |
| --- | --- | --- | --- |
| Thành công | ✓ xanh | 5 giây | Việc vừa làm, kèm ngày và giờ của ca |
| Lỗi | ✕ đỏ | 10 giây | Câu từ chối **nguyên văn** của máy chủ (ví dụ *Bạn không có quyền điểm danh ngoài giờ…*) |

Rê chuột vào popup thì nó dừng đếm giờ. Bấm **✕** chỉ ẩn popup — thông báo vẫn nằm trong ngăn. Bấm vào nội dung popup thì mở ngăn thông báo.

**Ngăn thông báo** (nút lưới → **Thông báo**; trên điện thoại là nút 🔔). Không có đã đọc / chưa đọc, nút lưới và chuông cũng không đếm số — thông báo nào cũng là kết quả việc bạn vừa tự bấm. Giống Action Center của Windows: trượt ra từ mép phải, thông báo nhóm theo ngày, mới nhất ở trên.

| Thao tác | Cách làm |
| --- | --- |
| Xoá một thông báo | Nút **✕** bên phải nó |
| Xoá tất cả | Nút ở đầu ngăn |

Trên máy tính, nút ✕ của từng thông báo chỉ hiện khi rê chuột vào; trên điện thoại nó luôn hiện.

**Lưu ở đâu.** Thông báo nằm trong `localStorage` của trình duyệt, riêng cho từng tài khoản (`scheduler.notifications.<id>`), giữ tối đa 200 cái gần nhất. **Không đồng bộ** giữa các máy và không gửi lên máy chủ: xoá dữ liệu trình duyệt là mất. Các tab cùng trình duyệt thì thấy chung. Muốn biết chắc ai đã làm gì, xem [Nhật ký](#9b-nhật-ký-thao-tác) — đó mới là bản ghi của máy chủ.

Lỗi nhập liệu (thiếu tiêu đề, giờ kết thúc trước giờ bắt đầu, mật khẩu quá ngắn…) vẫn hiện ngay dưới ô nhập như cũ — đó không phải phản hồi từ máy chủ. Form đăng nhập cũng giữ dòng báo lỗi riêng, vì lúc đó chưa có tài khoản để gắn thông báo.

---

## 9d. Hướng dẫn và bài từng bước

Mở trang **Hướng dẫn** (`/help`) từ nút lưới → **Hướng dẫn**, từ bảng avatar trên điện thoại, hoặc gõ *hướng dẫn* trong Ctrl + K. Trang viết cho nhân viên. Trên cùng là mục **Luật điểm danh** (mốc giờ, việc được và không được làm), bấm vào đầu mục để thu gọn (trình duyệt nhớ lựa chọn); dưới là các bài từng bước, rồi mục lục, ô tìm (gõ không dấu được) và một mục **Dành cho admin** chỉ admin thấy. Có đủ tiếng Việt và tiếng Anh theo ngôn ngữ đang chọn.

**Bài từng bước (wizard)**: bấm một bài ngay dưới Luật điểm danh, hoặc **Xem từng bước** cạnh từng mục. Bài hướng dẫn tự chuyển tới đúng trang, làm tối màn hình trừ đúng phần cần bấm, và hiện thẻ giải thích ngay cạnh đó. Khi cần, nó tự mở menu, mở một ca, hay chuyển form sang chế độ Đơn giản.

| Bài | Chỉ vào |
| --- | --- |
| Làm quen giao diện | Thanh điều hướng, chọn ngày, Ngày / Tuần / Tháng, cách đọc lịch, Tạo ca, menu, Ctrl + K |
| Nhận ca mẫu | Nút Tạo ca, lựa chọn Nhận ca mẫu, danh sách mẫu, chọn ngày, nút xác nhận |
| Mở và sửa ca của mình | Mở một ca, Đơn giản / Nâng cao, phần của bạn, điểm danh / rời ca, người khác |
| Điểm danh | Trang Chờ xác nhận, ô Chỉ ca của tôi, thẻ ca, nút Xác nhận và các luật |
| Menu và thông báo | Các dòng trong nút lưới (điện thoại: chuông và avatar) |

Phím: **→** hoặc **Enter** tiếp, **←** lùi, **Esc** dừng. Trong lúc hướng dẫn, trang phía dưới không bấm được — bài tự bấm hộ những gì cần mở. Phần nào chưa có trên màn hình (ví dụ hôm nay chưa có ca, hay chưa tới giờ điểm danh) thì thẻ nói rõ vì sao.

Lần đăng nhập đầu tiên, góc dưới trái hiện lời mời **Mới dùng Thinkmay Team Board?** — bấm **Bắt đầu** để xem bài Làm quen giao diện, hoặc **Để sau**. Mỗi tài khoản chỉ được hỏi một lần (nhớ trên trình duyệt đó).

Các bài cũng gọi được từ **Quick Search** (Ctrl + K): gõ *hướng dẫn* hoặc tên bài, mục nằm trong nhóm **Hướng dẫn** ở cuối danh sách — gõ *điểm danh* là ra chỗ điểm danh trước, bài hướng dẫn về nó đứng sau. Chữ gõ vào ô tìm của trang Hướng dẫn nằm trên đường dẫn (`/help?q=…`) như bộ lọc các trang khác: F5 hay gửi link vẫn ra đúng các mục đang lọc. Bấm một mục trong mục lục (kể cả mục lục đã lọc bằng ô tìm) thì mục đó cũng lên link (`/help?section=<id mục>`): mở link là trang tự cuộn tới đúng mục, gửi cho đồng nghiệp để chỉ thẳng vào một đoạn hướng dẫn. Mục không có (id sai, mục *Dành cho admin* với người thường, hay mục đang bị ô tìm lọc mất) thì tham số bị gỡ.

Với người sửa mã: mỗi bước của bài trỏ vào phần tử có thuộc tính `data-tour="…"`. Đổi tên, xoá hay chuyển chỗ một phần tử như vậy thì sửa kịch bản `src/help/tours.ts` cùng lúc rồi chạy lại bài đó; đổi hành vi mà hướng dẫn mô tả thì sửa cả `src/help/content.ts` và README này.

---

## 9e. Trang Trạng thái

Trang **Trạng thái** (`/status`) cho biết ứng dụng có đang nói chuyện được với máy chủ không, phiên đăng nhập còn bao lâu, service worker và cache offline đang thế nào — nơi đầu tiên cần mở khi *"ứng dụng chậm"* hay *"bấm mà không lưu được"*. Mở từ nút lưới → **Trạng thái** (điện thoại: avatar → **Trạng thái**), hoặc gõ *trạng thái* trong Ctrl + K.

**Ngôn ngữ.** Tiêu đề, dòng mô tả và nút **Kiểm tra lại** theo ngôn ngữ của web; **mọi thứ trong các thẻ luôn tiếng Anh** (nhãn, trạng thái, tooltip, "5 seconds ago", số kiểu `1.6 Mbps`), dù web đang ở tiếng Việt — đây là trang kỹ thuật, thuật ngữ gốc đọc chuẩn nhất. Bảng dưới dùng đúng nhãn hiện trên trang.

Thẻ Supabase tự kiểm tra lại **mỗi 30 giây** (chạy ngầm; tab đang ẩn thì tạm dừng, quay lại tab là kiểm tra ngay). Cloudflare và Netlify chỉ kiểm tra lúc mở trang và khi bấm **Kiểm tra lại** — trạng thái chung của họ hiếm khi đổi trong vài chục giây. Bấm **Kiểm tra lại** là kiểm tra ngay tất cả (nút quay trong lúc chờ). Có sáu thẻ, mỗi thẻ một nhãn màu ở góc: xanh (tốt), vàng (chậm / không ổn định), đỏ (lỗi), xám (đang kiểm tra / không áp dụng).

| Thẻ | Có gì |
| --- | --- |
| **Supabase** | **Project host**; **Authentication** (hỏi thẳng máy chủ Auth, xác thực luôn token hiện tại) và **Database (REST API)** (một truy vấn nhỏ nhất qua RLS), mỗi dòng ghi thời gian khứ hồi bằng ms; **Realtime** (*Connected · n of m channels joined* / *Disconnected*); **Last checked**. Nhãn thẻ: *Operational*, *Degraded*, *Down* |
| **Session** | **Account** (tên, email); **Access token expires** — lúc nào và còn bao lâu (tự refresh trước khi hết hạn); **Last signed in**; **User identifier** — các dòng này chọn và chép được để gửi cho admin |
| **Application** | **Display mode**: *PWA App* (mở như app đã cài, kể cả khi bấm F11) hay *Browser* (mở trên tab trình duyệt); **Service worker**: *Activated* / *Waiting, new version ready*; **Precached files**: số tệp và dung lượng app shell được lưu sẵn để mở khi offline; **Installation** — nút **Install app** (Chrome, Edge, Android) hoặc **How to install** (iPhone / iPad), đã cài thì *Installed*; Chrome / Edge chưa mời cài (thường vì app đã cài trên máy, đang mở bằng tab thường) thì *Not offered*, trình duyệt không hỗ trợ cài thì *Not supported*. Chân thẻ: **Build time** và nút **Check for updates** (không có bản mới thì báo *Up to date*; có thì thành **Update now**). Nhãn thẻ *Ready*, *Update available* (vàng); chạy `npm run dev` thì *Disabled in development* và thẻ chỉ ghi cách thử bản build ([mục 9g](#9g-cài-ứng-dụng-và-dùng-khi-mất-mạng)) |
| **Offline cache** | **Network** online / offline, kèm độ trễ và tốc độ khi trình duyệt cho biết (Chrome, Edge, Android); bốn ô số **Since this tab was opened**: *Reads from server*, *Reads from cache* (bao nhiêu lần do máy chủ chậm quá hạn — *server timeouts*), *Times offline* (tổng bao lâu), *Writes blocked offline*; **IndexedDB cache**: số mục, dung lượng, gồm những gì (shifts, date ranges, action logs, staff profiles, shift templates, locations, accounts), *last saved* — chỉ tính mục còn trong hạn 48 giờ. Chân thẻ: **Browser storage** đã dùng / trần, và **Clear cache** (bấm hai lần). Nhãn thẻ: *Online* (xanh), *Serving cached data* (vàng), *Offline* (đỏ) |
| **Cloudflare** | Chỉ có số liệu khi trang **thực sự đi qua Cloudflare**: **Edge location** (ví dụ `HKG · VN`), **Edge response time**, **Connection protocol** HTTP / TLS. Kèm trạng thái chung (**Cloudflare global status**) và **Open incidents** lấy từ cloudflarestatus.com |
| **Netlify** | Tương tự, cho Netlify: edge, độ trễ, **Edge cache status**; trạng thái chung từ netlifystatus.com |

**Màu của từng dòng.** Thời gian phản hồi dưới **500 ms** là xanh, tới **1500 ms** là vàng, hơn nữa hoặc gặp lỗi là đỏ. Realtime mất kết nối thì thẻ Supabase vàng. Phiên còn dưới **5 phút** thì vàng (*Expiring*), hết hạn là đỏ (*Expired*), không có phiên là đỏ (*No session*).

**Cloudflare / Netlify khi chạy local.** Mở app ở `localhost` thì trang không đi qua nhà cung cấp nào, dòng Edge location ghi *Not served through Cloudflare / Netlify* và nhãn thẻ là *Inactive* (xám) — luôn vậy, bất kể trạng thái chung của họ đang thế nào, vì nhà cung cấp đó không dính tới bản đang mở; trạng thái chung vẫn hiện ở dòng dưới. Khi app đang được chính nhà cung cấp đó phục vụ thì nhãn theo **thời gian phản hồi thật** của app — trạng thái chung của họ gần như lúc nào cũng có sự cố nhỏ ở đâu đó trên thế giới nên để nó quyết định thì thẻ luôn vàng. Sự cố đang mở hiện tối đa 3 dòng (bấm để mở trang sự cố), còn lại gộp thành *+N more*.

Những kiểm tra này chạy **từ trình duyệt của bạn**: trạng thái chung lấy bằng cách gọi trang Statuspage công khai của nhà cung cấp, không gửi dữ liệu ca hay tài khoản đi đâu. Mỗi lần gọi chờ tối đa 10 giây; hỏng thì thử lại một lần. Một lượt hỏng trong khi lượt ngay trước (trong vòng 90 giây) còn lấy được thì thẻ vẫn giữ kết quả trước (mạng chập chờn một nhịp không làm thẻ nhảy đỏ); hỏng liền hai lượt thì dòng đó mới ghi *… unreachable* — rê chuột vào để xem lỗi gốc — các thẻ khác vẫn chạy.

**Chế độ dữ liệu mẫu.** Không có Supabase để kiểm tra: thẻ Supabase ghi *Mock data* và thẻ Session ghi *Mock session stored in this browser (localStorage)*; các thẻ còn lại vẫn chạy.

Với người sửa mã: phần thẻ nằm trong `StatusCards`, bọc bởi `FixedLang lang="en"` (`src/i18n/I18nContext.tsx`) — `useI18n()` bên trong trả `t()` tiếng Anh và `dateLocale` enUS. Khoá `status.*` của phần thẻ chỉ có ở từ điển `en` (kiểu `EnglishOnlyKey` trong `translations.ts`; thêm bản `vi` là lỗi biên dịch).

---

## 9f. Giao diện sáng / tối và chữ bôi đen

### Sáng / Tối / Tối OLED / Theo hệ thống

Bốn lựa chọn: **Hệ thống** (theo cài đặt của thiết bị, đổi theo ngay khi thiết bị đổi), **Sáng**, **Tối**, **Tối OLED** (như Tối nhưng nền trang, thẻ, header và hộp thoại **đen tuyền** — trên màn OLED điểm ảnh đen tắt hẳn, đỡ chói ban đêm). Đổi bằng dòng **Giao diện** trong nút lưới — mỗi lần bấm chuyển một bước **Hệ thống → Sáng → Tối → Tối OLED** — hoặc trong avatar trên điện thoại, hoặc gõ *giao diện tối* / *sáng* / *hệ thống* / *oled* trong Ctrl + K. Đang dùng giao diện gradient thì dòng này ghi tên giao diện đó, bấm là về **Hệ thống**.

### Giao diện gradient tuỳ chỉnh

Nền trang là một dải màu (gradient) tự chọn, giống trình chỉnh theme của Discord: chọn nền sáng hay tối, vài màu, hướng của dải màu và độ đậm. Mở bằng **nút lưới → Giao diện tuỳ chỉnh…** (điện thoại: avatar → Giao diện tuỳ chỉnh…, hoặc gõ *gradient* / *giao diện tuỳ chỉnh* trong Ctrl + K). Trên máy tính ngăn nằm cạnh phải và **đẩy trang sang bên** (trang thu hẹp lại, vẫn cuộn và bấm được, không bị đè); điện thoại là tấm trượt từ đáy, phần trên của app vẫn lộ ra. Không có lớp phủ tối: **mọi thứ bấm trong ngăn được xem thử ngay trên cả app phía sau**. Đóng ngăn (✕, Esc; điện thoại thêm bấm ra ngoài) là bỏ bản xem thử, về giao diện đang dùng. Ngăn này thoáng qua nên **không nằm trên link**.

| Phần | Làm gì |
| --- | --- |
| **Chế độ** | Hệ thống / Sáng / Tối / Tối OLED — như dòng Giao diện, không chiếm chỗ lưu |
| **Mẫu có sẵn** | 5 mẫu (*Bình minh*, *Bạc hà* trên nền sáng; *Biển đêm*, *Rừng*, *Hoàng hôn* trên nền tối). Bấm một mẫu để xem thử, bấm lại hoặc **Dừng xem thử** để bỏ — xem thử **không chiếm chỗ lưu**. **Áp dụng** lưu một bản của mẫu vào tài khoản (**chiếm 1 chỗ**, dù chưa sửa gì) và dùng luôn; áp dụng cùng một mẫu hai lần thì bản sau tên *Bình minh 2* |
| **Đã lưu (n/5)** | Giao diện đã lưu. **Dùng** (đổi ngay trên máy này), **Sửa** (bút chì), **Xoá** (thùng rác, **bấm hai lần**: lần đầu nút đỏ và dòng ghi *Bấm lần nữa để xoá*). Cái đang dùng trên máy này ghi *Đang dùng*. Xoá đúng cái đang dùng thì máy về chế độ Sáng / Tối của nó |
| **Tạo mới** | Mở form, bắt đầu từ mẫu đang xem thử (nếu có), không thì từ giao diện gradient đang dùng, không nữa thì từ mẫu đầu tiên cùng nền sáng / tối với màn hình lúc đó |

**Tối đa 5 giao diện mỗi tài khoản.** Bốn chế độ có sẵn (Hệ thống / Sáng / Tối / Tối OLED) và năm mẫu không tính. Đủ 5 thì nút **Áp dụng** và **Tạo mới** mờ đi kèm lời nhắc *Đã đạt giới hạn 5 giao diện. Xoá một giao diện đã lưu để tiếp tục* — không bao giờ tự ghi đè cái cũ. Database chặn thật (017): gọi thẳng API hay lưu ở hai máy cùng lúc cũng không vượt được 5.

**Form tạo / sửa**: **Tên** (tối đa 40 ký tự), **Nền** Sáng / Tối, **Màu** 1–5 màu theo thứ tự dải (bấm ô màu để mở bảng chọn màu, hoặc gõ mã `#rrggbb` / `#rgb`; gõ sai rồi rời ô thì trả về mã đúng gần nhất; nút **Surprise Me!** cạnh **Thêm màu** thay cả bộ màu và góc bằng 2–3 màu cùng họ ngẫu nhiên, giữ nguyên nền, độ đậm và các ô tích), **Góc** 0–359° (mũi tên nhỏ chỉ hướng dải màu chạy tới, 0° là lên trên), **Độ đậm** 0–100% (0 gần như xám, 100 màu rõ nhất), ô **Gradient trên nút chính**, ô **Liquid Glass** (xem dưới). Kéo, gõ tới đâu cả app đổi tới đó. **Lưu** là lưu vào tài khoản **và dùng luôn trên máy này**; **Huỷ** về danh sách, bỏ thay đổi. Có thay đổi chưa lưu thì ✕ / Esc phải bấm hai lần (trên điện thoại, bấm ra ngoài cũng không đóng ngăn) — như form ca.

**Lưu theo tài khoản, dùng theo máy.** Giao diện đã lưu nằm trong tài khoản (máy nào đăng nhập cũng thấy danh sách). Còn **đang dùng cái nào thì mỗi máy tự nhớ** (khoá `scheduler.theme` = `custom` và `scheduler.themeCustom` trong `localStorage`): điện thoại để Tối OLED, máy tính dùng gradient được. Sửa một giao diện ở máy này thì máy khác đang dùng nó tự cập nhật ở lần tải danh sách sau; bị xoá ở máy khác thì máy này về chế độ Sáng / Tối của nó. **Đăng xuất** (hay đăng nhập tài khoản khác) thì máy về chế độ Sáng / Tối của giao diện đang dùng: máy dùng chung không giữ gradient của người trước. Danh sách *Đã lưu* tải hỏng (offline mà máy chưa lưu, lỗi máy chủ) thì ngăn hiện lý do kèm nút **Thử lại**, nút **Áp dụng** mờ kèm một dòng giải thích.

**Đọc được với mọi màu.** Màu bạn chọn chỉ quyết định **sắc** (hue) và độ rực; độ sáng của nền, thẻ, chữ vẫn theo bậc của chế độ Sáng / Tối, nên chọn cả `#000000` trên nền sáng chữ vẫn rõ. Gradient chỉ nằm ở **nền trang** (và nút chính nếu bật); thẻ, header, hộp thoại vẫn là mặt phẳng đặc, chỉ ngả nhẹ theo màu — trừ khi bật *Liquid Glass* (xem dưới). Màu nhấn (link, ô tích, ngày đang chọn, viền khi chọn ô) luôn theo giao diện, kể cả khi tắt ô *Gradient trên nút chính*.

**Liquid Glass** (tuỳ chọn của từng giao diện đã lưu, mặc định tắt; năm mẫu đều tắt): giao diện kính trong theo phong cách của Apple. Header, thẻ / khung lịch, hộp thoại, ngăn Thông báo và Giao diện, menu, ô chọn, Ctrl + K, thông báo nổi và tooltip thành **tấm kính trong** — thấy rõ gradient phía sau, mép bắt sáng ở trên trái (nhạt hơn ở dưới phải), một vệt ánh nhẹ, bóng đổ mềm và góc bo lớn hơn. Nút chính và nút phụ (Huỷ / Đóng, Hôm nay ‹ ›, Ngày / Tuần / Tháng, Làm mới…) thành **viên thuốc**, mục đang chọn của menu trên cùng và của Ngày / Tuần / Tháng nằm trong một viên thuốc mờ; khi bật *Gradient trên nút chính* thì nút chính là kính màu. Ô nhập và ô chọn có nền trong mờ (viền giữ nguyên, nên ô báo lỗi vẫn đỏ). Trên điện thoại thanh dưới thành **thanh viên thuốc nổi**, cách hai mép và đáy màn hình; mục đang mở nằm trong một viên thuốc mờ, chữ đậm hơn. Nút **+** và phần cuối trang tự đẩy lên trên thanh nên không bị che. Chữ luôn đủ tương phản: tấm kính nào nằm trên màu làm chữ khó đọc thì tự đục thêm (lớp nổi đục hơn thẻ, giao diện sáng đục hơn giao diện tối). Không có hiệu ứng chuyển động. Trên iPhone / iPad header đục hơn (≥ 78%) để iOS vẫn lấy màu thanh trạng thái từ nó. Làm mờ tốn GPU: **máy yếu có thể chậm hơn**, thấy giật thì tắt ô này. Trình duyệt không hỗ trợ làm mờ, hay máy đã bật *Giảm độ trong suốt* (Reduce transparency), thì về đúng giao diện gradient không kính. Dòng giao diện có kính ghi thêm *Kính* sau số màu. Ô này chỉ hiện khi đã chạy `018_theme_glass.sql`.

Lựa chọn nhớ trên trình duyệt đó (khoá `scheduler.theme`; chọn **Hệ thống** thì không lưu gì, để thiết bị quyết định). Một đoạn script nhỏ trong `index.html` áp giao diện trước khi trang vẽ nên mở ứng dụng ở chế độ tối không bị nháy trắng.

Với người sửa mã: chế độ tối làm bằng cách **định nghĩa lại biến màu Tailwind** dưới `[data-theme='dark']` trong `src/index.css`, không rải `dark:` trong từng component — viết class sáng như bình thường là đủ. Tối OLED đặt `data-theme='dark'` **kèm** `data-oled` — mọi luật của chế độ tối vẫn áp dụng, khối `[data-theme='dark'][data-oled]` chỉ đè nền và các bậc slate-50…300 thành đen / gần đen. Dùng họ màu mới ngoài những họ đã có bản tối (slate, indigo, rose, amber, emerald, sky, violet, teal, orange, lime, fuchsia, cyan) thì phải thêm khối biến tương ứng. Ở giao diện sáng, `slate` cũng được định nghĩa lại (khối `@theme` cùng file) thành xám trung tính hơi ấm, cùng độ sáng từng bậc với slate gốc — viết `slate-*` như thường. Font là font hệ thống (`--font-sans` trong `@theme`) cho mọi chỗ, kể cả đồng hồ — không tải font nào.

Giao diện gradient: `ThemePref` có thêm `'custom'`. `lib/themeGradient.ts` (`paintTheme`) tính từ màu người dùng ra các biến CSS — thang `--color-indigo-*` (màu nhấn), `--color-white` / `--color-slate-50…300` (bề mặt, ngả nhẹ), `--app-bg`, `--app-gradient`, `--accent-gradient` — và ThemeContext đặt chúng lên `<html>` kèm `data-theme` (nền sáng / tối), `data-gradient`, và `data-gradient-buttons` khi bật tô nút. `index.css` vẽ gradient bằng lớp `body::before` cố định (không dùng `background-attachment: fixed` vì iOS không hỗ trợ) và tô `.btn-gradient` bằng `--accent-gradient` khi có `data-gradient-buttons` — nút chính phải gắn thêm class `btn-gradient` cạnh `bg-indigo-600 text-white` mới ăn gradient; logo, chấm hôm nay, ngày đang chọn không gắn, giữ màu nhấn đặc. Script chống nháy trong `index.html` đọc `scheduler.themeCustom` (đã tính sẵn `paint`) để mở app không nháy về giao diện thường. Trang / khung bao toàn màn hình không được tô nền đặc, nếu không sẽ che lớp gradient.

Liquid Glass: `ThemePaint.glass`; khi bật, ThemeContext (và script chống nháy) đặt `data-glass` lên `<html>` cùng các biến `--glass-*` do `paintTheme` tính (danh sách đủ trong `THEME_PAINT_VARS`): nền từng tầng `--glass-bg` (thẻ), `--glass-bg-bar` (header), `--glass-bg-bar-ios` (header trên iOS / iPadOS, không dưới 0,78), `--glass-bg-float` (lớp nổi, kể cả thanh dưới nổi trên điện thoại), `--glass-bg-control` (+ `-hover`, nút phụ / ô nhập); mép `--glass-edge` / `--glass-edge-lo` / `--glass-glow` / `--glass-border`; vệt ánh `--glass-sheen` / `--glass-sheen-accent`; viên thuốc của mục đang chọn (thanh dưới, menu header, nhóm Ngày / Tuần / Tháng…) `--glass-pill` / `--glass-tab-text`; nút chính kính màu `--glass-accent-gradient`; chữ phụ có kính `--glass-muted` (CSS đặt thành `--color-slate-500` của `<body>`, `<html>` giữ bản không kính). Độ đục khởi điểm thấp (sáng: thẻ 0,40 / thanh 0,55 / lớp nổi 0,62; tối: 0,30 / 0,55 / 0,52) và chỉ được nâng lên tới khi chữ chính ≥ 7:1 trên thẻ, ≥ 4,6:1 trên thanh / lớp nổi / nút, chữ phụ và chữ trắng trên nút kính màu ≥ 4,6:1 (cả lúc rê chuột) — trên nền xấu nhất có thể nằm sau, kể cả vệt ánh và quầng sáng trong mép. Bề mặt **tự đăng ký** bằng class: `glass` cho bề mặt nằm trong trang (header, thanh dưới, thẻ, khung lịch), `glass-float` cho lớp nổi (hộp thoại, ngăn, menu, ô chọn, Ctrl + K, thông báo nổi, tooltip) — không bao giờ khớp theo `bg-white`; `glass-btn` cho nút phụ (hoặc khung nhóm nút có viền), `glass-field` cho ô nhập / nút mở ô chọn; `glass-seg` / `glass-seg-active` cho mục của nhóm chọn một (mục đang chọn thành viên thuốc mờ), `glass-btn-solid` cho nút màu đặc khác (Xác nhận, Xoá — chỉ bo viên thuốc); `glass-tabbar` / `glass-tab-active` / `glass-tab-line` cho thanh dưới. Không có `data-glass` thì các class này không làm gì. Phần đặc nằm **bên trong** một bề mặt kính gắn class móc `glass-band` (dải trong suốt), `glass-footer` (chân hộp thoại, slate-50 40%), `glass-inset` (khối lồng trong hộp thoại / ngăn, cùng slate-50 40%), `glass-sticky` / `glass-sticky-me` (ô dính khi cuộn — đặc vì nội dung trượt bên dưới, nhưng vẽ lại đúng dải màu phía sau thẻ bằng `background-attachment: fixed` nên liền với phần thẻ bên cạnh; iOS dùng màu đặc `--glass-solid`). Thẻ `glass` trong trang chỉ trong mờ, không làm mờ và không pseudo-element (mép sáng là bóng `inset`); `glass` kèm `sticky` / `fixed` (header, thanh dưới) làm mờ ở `::before`; `glass-float` làm mờ ngay trên phần tử. Thanh dưới nổi đổi hai biến `--bottom-nav-h` / `--safe-b`; thứ gì đặt trên thanh dưới thì tính từ hai biến đó. `backdrop-filter` biến phần tử thành khung chứa của mọi phần tử `fixed` bên trong: **không render `Modal` hay lớp phủ `fixed` bên trong phần tử kính** — đặt nó ra ngoài (xem `AppCard` ở trang Trạng thái) hoặc dùng portal như `Select`.

### Chữ không bôi đen được

Cho ra cảm giác app chứ không phải trang web, **mặc định không bôi đen được chữ** (nút, nhãn, tiêu đề). Ô nhập liệu thì luôn gõ và bôi được. Những thông tin đáng chép vẫn chọn được: ghi chú, email, câu báo lỗi của máy chủ, JSON trong Nhật ký, nội dung trang Hướng dẫn, các dòng trên trang Trạng thái. Chữ nằm **trong một nút** thì trình duyệt không cho bôi đen dù có bật.

### Tooltip tự vẽ

Mọi chữ hiện ra khi rê chuột (tên nút chỉ có icon, giờ đầy đủ của một dòng nhật ký, chi tiết một ca trên lịch…) là tooltip **tự vẽ**, không phải tooltip của trình duyệt: cùng kiểu ở mọi máy, theo chế độ tối, không bao giờ tràn ra ngoài màn hình (sát đáy thì hiện lên trên).

- Hiện sau khi dừng chuột khoảng nửa giây; lướt từ nút này sang nút bên cạnh thì hiện ngay, không phải chờ lại.
- Bấm vào là tắt, và không hiện lại cho tới khi chuột rời phần tử đó. Cuộn trang, đổi cỡ cửa sổ hay **Esc** cũng tắt.
- Tab tới bằng bàn phím thì hiện ngay. Trên điện thoại (chạm) không có tooltip.

Với người sửa mã: gắn `data-tooltip="…"` lên phần tử, **không dùng `title`** (sẽ ra tooltip của trình duyệt). `TooltipLayer` (`src/components/Tooltip.tsx`, gắn một lần trong `App.tsx`) nghe sự kiện ở cấp trang nên phần tử thêm sau cũng tự có tooltip. Chữ có `\n` thì xuống dòng.

### Ô chọn tự vẽ

Ô chọn một giá trị, ô tích, ô chọn ngày và chọn nhiều nhân viên đều là thành phần tự vẽ chứ không phải ô gốc của trình duyệt, nên giống nhau ở mọi máy và theo được chế độ tối. Ô ngày gõ được bằng phím (xem [mục 6](#phần-thông-tin-ca)).

---

## 9g. Cài ứng dụng và dùng khi mất mạng

Ứng dụng là một **PWA**: cài được ra màn hình chính / menu Start như app thật, mở trong cửa sổ riêng không có thanh địa chỉ (lấy link màn hình bằng nút lưới / avatar → **Copy link**, hay `Ctrl + Shift + L`), và **mất mạng vẫn mở được để xem** lịch đã xem lần cuối.

### Cài ứng dụng

| Thiết bị | Cách cài |
| --- | --- |
| Chrome / Edge trên máy tính, Android | Nút lưới → **Cài ứng dụng** (điện thoại: avatar → **Cài ứng dụng**), hoặc biểu tượng cài trên thanh địa chỉ của trình duyệt |
| iPhone / iPad | Mục **Cài ứng dụng** mở hướng dẫn: mở trang bằng Safari → nút **Chia sẻ** → **Thêm vào MH chính** → **Thêm** |

Đã cài, hoặc trình duyệt không cài được (Firefox trên máy tính), thì không có mục này. Giữ lâu biểu tượng app (điện thoại) hay chuột phải ở taskbar (Windows) có lối tắt vào **Lịch**, **Ca của tôi**, **Chờ xác nhận**.

### Khi mất mạng

- **Mở được app.** Toàn bộ giao diện được lưu sẵn trên máy sau lần mở đầu tiên. Phiên đăng nhập vẫn giữ, kể cả khi token đã quá một giờ (có mạng lại thì tự làm mới).
- **Xem được những gì đã xem.** Mỗi lần tải được từ máy chủ — một ngày / tuần / tháng trên Lịch, Ca của tôi, Chờ xác nhận, danh sách nhân viên, ca mẫu, trang Nhật ký đã mở — đều được lưu trên máy. Offline thì app đọc bản lưu đó; phần **chưa mở lúc có mạng trong 2 ngày qua** thì báo *phần này chưa được lưu trên máy*.
- **Băng vàng dưới header** báo *Bạn đang offline, vui lòng kiểm tra kết nối mạng*. Có wifi mà không tới được máy chủ (mạng chập chờn) thì sau 5 giây app cũng dùng bản lưu và báo *Không kết nối được máy chủ*.
- **Chỉ xem, không ghi.** Tạo / sửa / xoá ca, nhận ca, điểm danh, đổi mật khẩu khi offline đều bị chặn ngay, báo *Bạn đang offline nên chưa gửi gì đi* và form giữ nguyên để bấm lại khi có mạng. App cố ý **không xếp hàng gửi sau**: luật điểm danh tính theo giờ máy chủ, một lượt điểm danh gửi bù lúc có mạng sẽ sai giờ hoặc bị từ chối. Mất mạng giữa lúc đang gửi thì báo *Mất kết nối giữa chừng* — có mạng lại hãy kiểm tra xem thay đổi đã vào chưa.
- **Có mạng lại** thì mọi thứ đang hiện được tải lại ngay (Realtime không báo những gì đổi trong lúc mất mạng), băng vàng tự tắt.
- **Đăng nhập** cần có mạng. **Đăng xuất** lúc offline vẫn được và xoá sạch bản lưu trên máy.

### Bản lưu trên máy

Nằm trong IndexedDB của trình duyệt (`thinkmay-offline`), riêng từng tài khoản: **đăng xuất là xoá hết**, đăng nhập tài khoản khác thì phần của người trước bị xoá. Mỗi phần chỉ giữ **2 ngày** kể từ lần tải gần nhất — lịch cũ hơn dễ sai so với thực tế, nên offline thà báo chưa có còn hơn hiện lịch đã đổi; quá hạn là bị xoá. Tối đa 400 phần mới nhất. Trình duyệt không cho dùng IndexedDB (một số chế độ ẩn danh) thì app chạy bình thường, chỉ là không xem được khi offline. Hồ sơ của người đang đăng nhập (tên, vai trò) lưu thêm ở `localStorage` (`scheduler.offlineProfile`) để mở app offline — cũng bị xoá khi đăng xuất. Muốn xoá bản lưu mà không đăng xuất: trang Trạng thái → thẻ **Offline cache** → **Clear cache**. Ở đó cũng xem được bản lưu gồm những gì.

### Phiên bản mới

Deploy bản mới thì app đang mở **không tự tải lại** (đang điền dở form là mất). App tự hỏi bản mới mỗi giờ và mỗi lần quay lại tab; có bản mới thì hiện hộp **Đã có phiên bản mới** (điện thoại: phía trên nút nổi; máy tính: góc phải dưới) với **Tải lại** / **Để sau**. Để sau thì lần mở app sau sẽ chạy bản mới, hoặc vào trang Trạng thái → **Cập nhật ngay**.

Với người sửa mã:

- Service worker do `vite-plugin-pwa` sinh lúc `build` (cấu hình `VitePWA` trong `vite.config.ts`), chỉ giữ **vỏ ứng dụng** (JS, CSS, icon, `index.html` cho mọi đường dẫn). `npm run dev` không đăng ký service worker — thử offline thì `npm run build && npm run preview` rồi DevTools → Network → Offline.
- Dữ liệu offline không đi qua service worker mà ở tầng backend: `src/data/offlineBackend.ts` bọc backend đang chạy (cả bản mock) — đọc qua mạng trước, hỏng mạng thì lấy bản lưu (`offlineCache.ts`), ghi thì chặn khi offline. Thêm phương thức đọc vào `SchedulerBackend` thì quyết định luôn nó có lưu offline không (bộ bọc là object kiểu `SchedulerBackend`, thiếu là lỗi biên dịch).
- Phần phiên offline nằm trong `src/auth/supabaseAuth.ts` (hồ sơ lưu trên máy, bỏ qua sự kiện `INITIAL_SESSION`, đăng xuất `scope: 'local'` khi offline).
- Icon app: `public/favicon.svg` (bo góc) và `public/app-icon-maskable.svg` (tràn viền, cho Android / iOS); các PNG `pwa-*.png`, `maskable-icon-512x512.png`, `apple-touch-icon-180x180.png` dựng từ hai file này — đổi logo thì dựng lại cả bộ.
- Màu thanh tiêu đề / thanh trạng thái khi chạy như app theo giao diện sáng / tối **của máy** ngay từ HTML: `index.html` có hai thẻ `<meta name="theme-color">` với `media` sáng / tối, manifest có thêm bản tối (`user_preferences.color_scheme_dark`, trong `vite.config.ts`). Chỉ trên máy tính, khi chọn hẳn Sáng / Tối / Tối OLED trong app (OLED là `#000000`, khớp header đen), script chống nháy và `ThemeContext.tsx` mới ghi đè cả hai thẻ cho thanh tiêu đề cửa sổ khớp header; trên điện thoại / máy tính bảng (Android, iOS, iPadOS) thanh trạng thái **luôn theo máy**. Lý do: trên Android, app đã cài có thể bỏ qua màu do JS đổi sau khi tải, còn icon thanh trạng thái luôn theo giao diện máy — máy tối mà thanh trắng là mất icon; iOS cũ hơn 26 có thể tô thanh bằng `theme-color` trong khi chữ theo máy, cùng một kiểu lỗi. Từ iOS 26, Safari bỏ qua `theme-color` và lấy màu thanh từ phần tử `sticky` / `fixed` trên cùng rộng ≥ 90% màn hình — tức header (`sticky top-0`, nền `bg-white/90`): đổi header thì giữ nó dính trên cùng, rộng hết màn hình, nền đủ đặc (độ trong ≥ 0,75), không thì thanh trạng thái trên iPhone lệch màu. Các chỗ này và `THEME_COLOR` phải khớp nhau. Đổi màu trong manifest thì app đã cài chỉ nhận sau khi Chrome cập nhật app (có thể mất tới một ngày; gỡ và cài lại để thấy ngay).

---

## 10. Tra cứu nhanh

### Đường dẫn

| URL | Màn hình |
| --- | --- |
| `/` | Lịch, chế độ Ngày, hôm nay (mở ra là tự thêm `?date=<hôm nay>`) |
| `/?view=week&date=2026-09-08` | Lịch, chế độ Tuần, tuần chứa 08/09/2026 |
| `/?view=month&date=2026-09-08` | Lịch tháng 9/2026 |
| `/?date=2026-09-08` | Timeline ngày 08/09/2026 |
| `/?date=2026-09-08&shift=<id>` | Timeline ngày đó, form sửa ca `<id>` đang mở |
| `/shifts` | Tất cả ca |
| `/summary` | Tổng kết, chế độ Tuần, tuần này (tự thêm `?date=<hôm nay>`) |
| `/summary?view=month&date=2026-09-08` | Tổng kết tháng 9/2026 |
| `/my-shifts` | Ca của tôi |
| `/pending` | Chờ xác nhận |
| `/logs` | Nhật ký thao tác |
| `/status` | Trạng thái hệ thống |
| `/help` | Hướng dẫn và các bài từng bước |
| `/me` | Hồ sơ của tôi (người đã nghỉ việc mở link nào cũng về đây) |
| `/ops` | Ops, tab Tài khoản (chỉ admin; người khác thấy *Trang này dành cho admin*) |
| `/ops?tab=bank` | Ops, tab Ngân hàng (chỉ admin) |
| `/ops?tab=bank-log` | Ops, tab Lịch sử ngân hàng (chỉ admin) |
| `/accounts` | Link cũ — tự chuyển sang `/ops` |
| `/login` | Đăng nhập |
| `/login?forgot=1` | Đăng nhập, hộp *Quên mật khẩu* đang mở |

Ngày, chế độ xem, **mọi bộ lọc và hộp thoại đang mở** (form ca, nhận ca mẫu, quản lý ca mẫu / nơi trực) nằm trong URL nên **gửi link cho đồng nghiệp là họ mở đúng màn hình bạn đang thấy**. Đổi bộ lọc không tạo thêm bước trong lịch sử trình duyệt — bấm Back là về trang trước, không lùi qua từng lần tích. Riêng **mở hộp thoại thì có thêm một bước**, nên Back (hay vuốt lùi trên điện thoại) đóng hộp thoại đang mở thay vì rời trang.

Chưa đăng nhập mà mở link thì sau khi đăng nhập được đưa về **nguyên link đó** — trang, tham số và hộp thoại ([mục 2](#2-đăng-nhập-và-đăng-xuất)).

**Tham số theo trang**

| Trang | Tham số |
| --- | --- |
| Lịch | `date` (**luôn có**, xem dưới), `view` (`week` / `month`; Ngày là mặc định), `scale` (thang giờ của chế độ Ngày và lịch Tuần trên máy tính: `work` / `business` / `full`; *Vừa* là mặc định), `working=1` (Chỉ nhân viên có ca — chế độ Ngày, và Tuần trên điện thoại) |
| Tổng kết | `date` (**luôn có**), `view` (`month`; Tuần là mặc định), `all=1` (hiện cả người không có ca) |
| Tất cả ca | `q` (chữ tìm), `tab` (`past` / `all`; Sắp tới là mặc định), `from`, `to`, `staff` (lặp lại được), `order=desc` |
| Chờ xác nhận | `all=1` (bỏ tích Chỉ ca của tôi) |
| Nhật ký | `from`, `to`, `staff` (lặp lại được), `action`, `entity`, `q`, `page` (từ 2), `log` (id dòng đang mở Chi tiết, lặp lại được), `detail=advanced` (kiểu xem Nâng cao của Chi tiết; chỉ có khi đang mở ít nhất một dòng) |
| Hướng dẫn | `q` (chữ tìm), `section` (id mục vừa nhảy tới qua mục lục — mở link là cuộn tới đó) |
| Đăng nhập | `forgot=1` (hộp Quên mật khẩu) |
| Ops | `tab` (`bank` = tab Ngân hàng, `bank-log` = tab Lịch sử ngân hàng; Tài khoản là mặc định) |
| Hồ sơ của tôi | `bankLog=1` (đang mở Lịch sử thay đổi của tài khoản ngân hàng) |
| Ca của tôi, Trạng thái | Không có tham số riêng |

**Tham số hộp thoại** — dùng được ở mọi trang (trừ Đăng nhập), nằm cạnh tham số của trang:

| Tham số | Hộp thoại |
| --- | --- |
| `shift=<id>` | Form sửa ca ([mục 6](#form-ca-nằm-trên-đường-dẫn)) |
| `shift=new` | Form tạo ca, kèm `shiftDate=yyyy-MM-dd` (ngày của ca mới; thiếu / sai thì hôm nay). `shiftDate` chỉ đi với `shift=new` |
| `assignment=<id>` | Chỉ đi với `shift=<id>`: lượt phân công được tô sáng trong form |
| `shiftView=advanced` | Chỉ đi với `shift=<id>`: form ở chế độ Nâng cao (Đơn giản là mặc định) |
| `claim=<id ca mẫu>` | Hộp nhận ca mẫu ([mục 7](#nhận-ca)); ngày và nơi trực đang chọn không nằm trên link |
| `manage=templates` / `manage=locations` | Hộp Quản lý ca mẫu / Quản lý nơi trực, đang ở danh sách — **chỉ admin** |
| `item=<id>` / `item=new` | Chỉ đi với `manage`: đang sửa mục đó / đang tạo mục mới trong hộp quản lý |

- **Mỗi lúc chỉ một hộp thoại** nằm trên link: mở hộp này là gỡ tham số của hộp kia. Link (cũ, gõ tay) mang nhiều hộp cùng lúc thì chỉ mở một theo thứ ưu tiên form ca (`shift`) > nhận ca mẫu (`claim`) > hộp quản lý (`manage` / `item`); tham số của hộp còn lại bị gỡ.
- Đóng hộp thoại (✕, Esc, bấm nền, Back) là gỡ tham số của nó; tham số của trang phía sau giữ nguyên.
- Link tới ca / ca mẫu không còn thì hiện thông báo lỗi rồi gỡ tham số. Người không phải admin mở link `manage=…` thì không thấy gì, tham số bị gỡ.
- Hộp chọn của nút tròn (điện thoại), Quick Search (Ctrl + K), ngăn thông báo, ngăn Giao diện, bảng avatar / menu nút lưới, đổi mật khẩu và hướng dẫn cài ứng dụng **không** nằm trên link.

**Ngày luôn có trên Lịch và Tổng kết.** Mở `/` hay `/summary` không kèm ngày thì app tự ghi ngày hôm nay lên link (thay chứ không thêm bước lịch sử), nút **Hôm nay / Tuần này / Tháng này** cũng ghi ngày cụ thể. Nhờ vậy link copy hôm nay mà mai mới mở vẫn ra đúng ngày người gửi đã xem — đây là ngoại lệ duy nhất của quy tắc "giá trị mặc định không ghi" bên dưới.

**Link luôn khớp màn hình.** Giá trị sai trên link (gõ tay, link cũ, id đã bị xoá) được tự sửa lại — thay chứ không thêm bước lịch sử — đúng theo thứ đang hiện, để copy lại link lúc nào cũng ra đúng màn hình:

| Giá trị | Được sửa thành |
| --- | --- |
| Ngày không hợp lệ (`date`, `from`, `to`; kể cả ngày không có thật như `2026-02-30`) | `date` thành hôm nay; `from` / `to` bị bỏ |
| `from` sau `to` | **Đảo lại** cho đúng chiều (giữ cả hai ngày người gửi đã chọn) |
| `view`, `scale`, `tab`, `order`, `action`, `entity` lạ; `working` / `all` / `forgot` khác `1`; `view=day` cũ của Tổng kết | Bỏ (về mặc định) |
| `staff` lặp, hoặc là người không có trong danh sách chọn | Bỏ người đó (chỉ xét sau khi danh sách nhân viên đã tải xong) |
| `page` không phải số nguyên ≥ 1, hoặc là `1` | Bỏ |
| `page` quá số trang | Chế độ dữ liệu mẫu: về trang cuối; Supabase: về trang 1 |
| `log` lặp, không thuộc trang đang xem, hay dòng không có chi tiết | Bỏ id đó |
| `section` không có / bị ẩn | Bỏ |
| Tham số hộp thoại sai (xem bảng trên) | Bỏ |

Giá trị mặc định không ghi lên URL (trừ `date` ở Lịch / Tổng kết), nên link khi chưa lọc gì vẫn gọn. Ô tìm kiếm (`q` ở Tất cả ca, Nhật ký, Hướng dẫn) lọc ngay theo từng phím nhưng chỉ ghi lên URL khi đã ngừng gõ khoảng 0,3 giây — để bộ gõ tiếng Việt như EVKey / Unikey không bị lộn chữ. Ví dụ `/shifts?tab=past&staff=<id>&order=desc` mở Tất cả ca, tab Đã qua, chỉ ca có người đó, mới nhất lên đầu.

### Quy ước hiển thị

| Dấu hiệu | Ý nghĩa |
| --- | --- |
| Viền nét đứt + 🕐 | Chờ xác nhận |
| Viền liền | Đã xác nhận |
| Nền indigo nhạt + nhãn "Bạn" | Hàng / dòng của chính bạn |
| Viền indigo (chế độ Tháng) | Ca bạn có tham gia |
| Vạch đỏ dọc (Ngày) / ngang trên cột hôm nay (lịch Tuần) | Thời điểm hiện tại |
| Màu khối ở lịch Tuần (máy tính) | Người làm — trùng màu avatar. Ở chế độ Ngày màu khối là màu của ca |
| Dải vàng dưới timeline | Có phân công ngoài khung giờ đang xem |
| Số vàng cạnh "Chờ xác nhận" | Số lượt chờ xác nhận của riêng bạn |

### Phím và thao tác

| Thao tác | Kết quả |
| --- | --- |
| `Esc` | Đóng form, ngăn thông báo, Quick Search hay bài hướng dẫn đang mở (nhiều hộp chồng nhau thì chỉ hộp trên cùng). Form có thay đổi chưa lưu thì phải bấm hai lần |
| Bấm nền tối ngoài form | Đóng form — trừ khi có thay đổi chưa lưu ([Đóng form](#đóng-form)) |
| Back của trình duyệt / vuốt lùi | Đóng form ca, hộp nhận ca mẫu, hộp quản lý ca mẫu / nơi trực đang mở; không có thì về trang trước |
| Bấm khối / chip ca | Mở form sửa ca đó |
| Bấm tiêu đề cột ngày (Tuần) | Sang chế độ Ngày |
| `Ctrl + K` (Mac: `⌘K`) | Mở / đóng **Quick Search** (xem bên dưới) |
| `Ctrl + Shift + L` (Mac: `⌘⇧L`) | Copy link màn hình đang xem — cũng có ở nút lưới → **Copy link** (điện thoại: avatar → **Copy link**). Dành cho app đã cài, không có thanh địa chỉ. Thông báo *Đã copy link* ghi kèm link vừa copy |
| Bấm số ngày (Tháng) | Sang chế độ Ngày |

### Quick Search (Ctrl + K)

Bấm **Ctrl + K** ở bất cứ trang nào (trên điện thoại: bấm avatar → **Quick Search**). Gõ để lọc, **↑ ↓** để chọn, **Enter** để chạy, **Esc** để đóng. Gõ không dấu cũng được, tiếng Việt hay tiếng Anh đều tìm ra. Gõ tiếng Anh mà bộ gõ tiếng Việt (EVKey, Unikey) tự thêm dấu — *dark* thành *dảk*, *theme* thành *thêm* — thì bảng tự hiểu lại và ghi *Kết quả cho “dark”*. Chữ nào đoán sai thì thêm vào bảng `TYPO_FIXES` trong `src/lib/autocorrect.ts`.

| Gõ | Được |
| --- | --- |
| Tên trang: *lịch tuần*, *tổng kết*, *nhật ký*… | Đi tới trang đó (Lịch ngày / tuần / tháng, Tất cả ca, Tổng kết, Ca của tôi, Chờ xác nhận, Nhật ký, Trạng thái, Hướng dẫn, Ops với admin) |
| *tạo ca*, *nhận ca mẫu*, *thông báo*, *giao diện tối*, *en* / *vi* (đặt ngôn ngữ), *đổi mật khẩu*, *đăng xuất* | Chạy thao tác đó rồi đóng bảng. Đăng xuất phải Enter hai lần |
| *hướng dẫn*, hay tên một bài (*điểm danh*, *nhận ca mẫu*…) | Mở trang Hướng dẫn, hoặc chạy thẳng bài từng bước đó. Nhóm này luôn nằm cuối danh sách |
| Tên một người: *mai* | **Ca của Mai Le** — mở Tất cả ca, lọc sẵn theo người đó. Chỉ gợi ý khi đã gõ, tối đa 6 người |
| Phép tính: `12*3+4`, `(1+2)^3` | Kết quả — Enter để chép |
| Giờ ± thời lượng: `08:00 + 4h30m`, `22:00 + 3h` | `12:30`, `01:00 (+1 ngày)` |
| Giờ − giờ: `17:30 - 08:15` | `9h 15m` (kèm số phút). Giờ sau nhỏ hơn thì hiểu là qua đêm |
| Thời lượng: `90m`, `1h30 + 45m`, `2 giờ 15 phút` | Đổi ra giờ + phút |
| Ngày ± ngày / tuần: `hôm nay + 10 ngày`, `15/10 - 2w`, `ngày mai` | Ngày đó — Enter để mở lịch ngày đó |
| Ngày − ngày: `20/12 - 15/10` | Số ngày giữa hai ngày |
| `now + 90m` / `bây giờ + 2h` | Giờ và ngày lúc đó |

Ngày viết `dd/mm`, `dd/mm/yyyy` hoặc `yyyy-mm-dd`; thiếu năm thì là năm nay. Đơn vị: `h` / `giờ`, `m` / `phút`, `d` / `ngày`, `w` / `tuần` (viết tiếng Anh cũng được).

---

## 11. Dành cho quản trị viên

### Tạo tài khoản nhân viên

Không có đăng ký công khai, nên tài khoản phải tạo thủ công:

1. Supabase Dashboard → **Authentication → Users → Add user**.
2. Nhập email và mật khẩu, **tích `Auto Confirm User`**.
3. (Nên làm) Thêm user metadata: `{"display_name": "Nguyễn Văn Huy"}`.

Trigger `handle_new_user` tự tạo dòng tương ứng trong bảng `profiles`. Nếu không đặt `display_name`, hệ thống lấy phần trước dấu `@` của email làm tên hiển thị.

### Đặt lại mật khẩu cho nhân viên

Ứng dụng không có luồng tự đặt lại — khi nhân viên báo quên mật khẩu, bạn làm thủ công:

1. Supabase Dashboard → **Authentication → Users**.
2. Tìm tài khoản → menu `···` → **Reset password** (hoặc sửa trực tiếp mật khẩu).
3. Gửi mật khẩu tạm cho nhân viên qua kênh nội bộ.
4. Nhắc họ tự đổi lại bằng mục **Đổi mật khẩu** (nút lưới) sau khi đăng nhập.

### Phong admin

Vai trò nằm ở cột `profiles.role` (`staff` | `admin`), có từ migration 005. Chỉ đổi được trong **SQL Editor** — không có đường nào trong ứng dụng, và nhân viên tự sửa dòng của mình cũng bị database từ chối:

```sql
update public.profiles set role = 'admin' where email = 'ban@congty.vn';
```

Người được phong cần tải lại trang để giao diện nhận vai trò mới.

Việc của admin khi nhân viên quên điểm danh: mở trang **Chờ xác nhận**, bỏ tích *Chỉ ca của tôi*, bấm **✓ Xác nhận** trên lượt của người đó.

> Nếu timeline báo *"Chưa có tài khoản nhân viên"* thì bảng `profiles` đang rỗng — hãy tạo tài khoản trước khi phân ca.

### Trang Ops

Trang **Ops** (`/ops`) gộp những việc quản trị team, chia hai tab: **Tài khoản** (mặc định — nội dung của trang *Tài khoản* trước đây) và **Ngân hàng** ([dưới](#tab-ngân-hàng)); tab đang mở nằm trên đường dẫn (`?tab=bank`). Link cũ `/accounts` tự chuyển sang `/ops`. Chỉ admin thấy dòng **Ops** trong nút lưới ở góc phải trên cùng (mobile: trong sheet mở ra khi bấm avatar). Danh sách tài khoản (email, vai trò) chỉ đến từ hàm `list_accounts()` của `supabase/011_accounts_private.sql`: máy chủ kiểm tra người gọi là admin rồi mới trả, không phải thì từ chối. Người khác mở thẳng `/ops` (hay đang tắt khoá giao diện) nhận về lời từ chối, trang báo *Trang này dành cho admin*. Chưa chạy 011 thì trang hiện thông báo vàng, không hiện tài khoản nào. Cần chạy `supabase/007_accounts.sql`; chưa chạy thì trang hiện thông báo vàng và không sửa được gì.

Mỗi dòng là một tài khoản, kèm email và vai trò:

| Thao tác | Cách làm |
| --- | --- |
| Đổi tên hiển thị | Sửa ô tên — **tự lưu** khi rời ô hoặc bấm Enter. **Esc** trả lại tên đang lưu. Để trống thì tên cũ được giữ nguyên |
| Hiện / ẩn trên bảng | Bấm công tắc **Đang hiện / Đang ẩn** — **tự lưu** ngay |
| Ngày vào | Chọn hoặc gõ ngày trong ô **Ngày vào** (cần 016) — **tự lưu** khi đủ một ngày hợp lệ. Không sau ngày nghỉ |
| Ngày nghỉ | **Chỉ xem** (cần 016): ghi ngày hoặc *Đang làm việc*. Không sửa được ở đây — đặt trong Supabase ([dưới](#đặt-ngày-nghỉ-việc)) |

Không có nút Lưu. Mỗi lần lưu báo bằng [thông báo](#9c-thông-báo); lỗi thì ô quay về giá trị cũ.

**Ngày nghỉ** (đặt trong Supabase): từ ngày đó người này là *đã nghỉ* — dòng có nhãn **Đã nghỉ** (ngày ở tương lai thì nhãn vàng **Nghỉ từ …**, họ vẫn làm bình thường tới hôm đó), dòng đếm đầu trang thêm *n đã nghỉ*. Họ vẫn đăng nhập được nhưng chỉ xem được [hồ sơ của mình](#hồ-sơ-của-tôi). Người đã nghỉ luôn là `staff` ([quy tắc vận hành](#đặt-ngày-nghỉ-việc)); database cũng coi admin lỡ còn ngày nghỉ là người thường. Có ngày nghỉ **không tự ẩn** người đó khỏi bảng xếp ca — muốn bỏ khỏi ô chọn nhân viên thì gạt công tắc sang **Đang ẩn**; ca cũ của họ vẫn giữ nguyên.

#### Đặt ngày nghỉ việc

Chỉ làm trong Supabase SQL Editor — web không có chỗ nào đổi được, admin gọi thẳng API cũng bị từ chối (*Ngày nghỉ việc chỉ quản trị database mới đổi được.*).

> **Quy tắc vận hành: đặt ngày nghỉ thì luôn hạ vai trò về `staff` trong cùng câu lệnh.** Không để tồn tại tài khoản vừa là admin vừa có ngày nghỉ (bỏ ngày nghỉ là có lại quyền admin ngay). Database ép quy tắc này bằng check `profiles_left_is_staff`: đặt ngày nghỉ cho admin mà quên hạ vai trò, hay phong admin cho người có ngày nghỉ, đều bị từ chối. Nếu một admin cần giữ quyền tới hết ngày làm cuối thì đừng đặt ngày nghỉ trước — đặt (kèm hạ vai trò) đúng hôm nghỉ.

```sql
-- Nghỉ từ 01/12/2026
update public.profiles set left_on = '2026-12-01', role = 'staff' where email = 'ten@congty.com';

-- Trở lại làm việc (vai trò vẫn là staff; phong lại admin là một quyết định riêng, mục Phong admin)
update public.profiles set left_on = null where email = 'ten@congty.com';
```

Không dùng Table Editor để đặt ngày nghỉ: sửa từng ô thì dễ quên cột `role`. Ngày nghỉ không được trước ngày vào. Người đang mở web sẽ chuyển sang trang Hồ sơ khi quay lại tab.

**Ẩn** dành cho tài khoản chỉ vào để xem, ví dụ quản lý xem tổng: người đang ẩn không hiện trên Lịch ngày / tuần, Tổng kết, ô chọn nhân viên trong form ca và bộ lọc ở trang Tất cả ca. Họ vẫn đăng nhập và dùng web bình thường. Nếu người đang ẩn **có ca** trong khoảng đang xem thì dòng của họ vẫn hiện — ẩn người không làm mất ca. Nhật ký vẫn liệt kê họ khi lọc theo người.

Đổi email hay vai trò không làm ở đây: email theo tài khoản đăng nhập, vai trò đổi trong SQL Editor (mục trên).

Database chặn thật: chỉ admin sửa được tên hiển thị, hiện / ẩn và ngày vào, của bất kỳ ai; ngày nghỉ thì không ai sửa được qua web. Người khác — kể cả sửa dòng của chính mình, kể cả gọi thẳng Supabase API — bị từ chối với *Bạn không có quyền sửa tài khoản.* Thay đổi ở tab này không ghi vào Nhật ký.

#### Tab Ngân hàng

`/ops?tab=bank` (cần `supabase/019_bank_accounts.sql`; chưa chạy thì tab hiện thông báo vàng). **Chỉ xem**:

- Mỗi tài khoản một dòng, cùng thứ tự với tab Tài khoản (kể cả người đang ẩn và người đã nghỉ — có nhãn **Đã nghỉ**): tên, email, **ngân hàng** (tên ngắn + tên đầy đủ; tên gõ tay cũ có nhãn *Không có trong danh sách ngân hàng*), **số tài khoản** (nút copy bên cạnh), lần cập nhật cuối, và **mã VietQR** nhỏ ở bên phải (quét được từ màn hình bằng điện thoại — xem [Tài khoản ngân hàng](#tài-khoản-ngân-hàng)). Chưa thêm thì ghi *Chưa có*. Đầu tab đếm *n/m người đã thêm*.

Lịch sử thay đổi của mọi người nằm ở tab riêng [Lịch sử ngân hàng](#tab-lịch-sử-ngân-hàng).

**Admin không sửa / xoá / thêm được thông tin ngân hàng của ai** — kể cả của người khác lẫn qua API: mỗi người tự làm ở [Hồ sơ của tôi](#tài-khoản-ngân-hàng). Tab này không có nút sửa nào. Admin sửa của chính mình cũng ở Hồ sơ của tôi như mọi người.

Dữ liệu tab này chỉ máy chủ quyết định: nhân viên mở thẳng link chỉ nhận về thông tin của chính mình (RLS), và trang Ops vẫn báo không có quyền như tab Tài khoản.

#### Tab Lịch sử ngân hàng

`/ops?tab=bank-log` (cần 019): nhật ký riêng của phần ngân hàng, **của mọi người**, mới nhất trước, tối đa 200 dòng — nhãn *Thêm* / *Sửa* / *Xoá*, tên người, thời điểm, giá trị cũ → mới. Dòng do quản trị database sửa thẳng (SQL Editor) ghi thêm *bởi quản trị database*. Không ai sửa / xoá được dòng nào. Tab Ngân hàng và tab này dùng chung một lần tải: chuyển qua lại không tải lại.

Hai tab Ngân hàng và Lịch sử ngân hàng **không lưu xuống máy** để xem offline (khác mọi trang khác): mất mạng thì báo lỗi tải. Như vậy người vừa bị thu quyền admin không mở lại được số tài khoản của cả team từ bản lưu cũ. Phần ngân hàng của chính mình ở Hồ sơ của tôi thì vẫn lưu như thường.

### Thiết lập Auth cần thiết

| Mục | Giá trị |
| --- | --- |
| Email provider | **Bật** |
| Confirm email | **Tắt** (tài khoản do admin tạo sẵn) |
| Allow new users to sign up | **Tắt** — đây là thứ chặn đăng ký công khai |
| Allow anonymous sign-ins | **Tắt** |
| Secure password change | **Bật** — ô *mật khẩu cũ* trong mục Đổi mật khẩu chỉ kiểm ở trình duyệt |
| Leaked password protection (Auth → Passwords) | **Bật** |
| Site URL | `http://localhost:5173` (đổi khi deploy) |
| Redirect URLs | `http://localhost:5173/**` |

### Phân quyền

**Anon không có quyền gì.** Mọi nhân viên đã đăng nhập đều **xem** được tất cả ca, tên và hiện / ẩn của mọi người, Tổng kết và Nhật ký. Email và vai trò của người khác thì chỉ admin xem được (011). Tài khoản ngân hàng thì chỉ chính chủ và admin xem được, và chỉ chính chủ sửa được (019). Luật nào cần chặn thật thì đặt ở database (RLS, trigger, `check`, `now()` của máy chủ); giao diện chỉ phản ánh lại những gì database sẽ từ chối.

| Việc | Ai làm được | Cần chạy |
| --- | --- | --- |
| Tạo ca, nhận ca (thêm **chính mình** vào ca), nhận ca mẫu | Mọi nhân viên | `schema.sql`, 002 |
| Điểm danh, sửa giờ / ghi chú phần của mình, rời ca, xoá ca trống / ca chỉ có mình | Nhân viên, **trong các giới hạn** ở [mục 8b](#8b-chấm-công-và-luật-điểm-danh) | 005, 006, 010 |
| Thêm / sửa / gỡ lượt của **người khác**, bỏ điểm danh, điểm danh hộ, sửa tên – ngày – giờ của ca có người khác, xoá ca có người khác | Chỉ **admin** | 005, 006 |
| Tạo / sửa / bật-tắt / xoá ca mẫu | Chỉ **admin** (nhân viên chỉ nhận) | 008 |
| Thêm / sửa / ẩn-hiện / xoá nơi trực | Chỉ **admin** (nhân viên chỉ chọn nơi đang bật). Xoá nơi đang được dùng: **không ai**, kể cả admin — ẩn thay vì xoá | 012 |
| Đổi nơi trực của lượt | Nhân viên: lượt của mình, chưa điểm danh; trên ca mẫu phải còn ít nhất một nơi. Admin: mọi lượt | 012, 015 |
| Nhận ca mẫu không kèm nơi trực | **Không ai**, kể cả admin (thêm hộ người khác thì không bị) | 015 |
| Đổi tên hiển thị, hiện / ẩn người trên bảng | Chỉ **admin**, của bất kỳ ai | 007 |
| Xem email, vai trò của người khác (trang Ops) | Chỉ **admin** — máy chủ kiểm tra trước khi trả | 011 |
| Đặt ngày vào | Chỉ **admin**. Ngày vào / nghỉ của người khác chỉ admin xem được | 016 |
| Đặt ngày nghỉ việc | **Không ai** qua web / API, kể cả admin — chỉ trong Supabase Dashboard ([Đặt ngày nghỉ việc](#đặt-ngày-nghỉ-việc)) | 016 |
| Xem / làm bất cứ gì ngoài hồ sơ của mình khi **đã nghỉ việc** | **Không ai** (đặt nghỉ thì hạ về `staff`; admin lỡ còn ngày nghỉ cũng bị chặn) | 016 |
| Xem tài khoản ngân hàng + lịch sử thay đổi của nó | **Chính chủ**, và **admin** (của mọi người, tab Ngân hàng) | 019 |
| Thêm / sửa / xoá tài khoản ngân hàng | **Chỉ chính chủ** — **admin cũng không** sửa được của người khác | 019 |
| Sửa / xoá / tạo dòng lịch sử thay đổi ngân hàng | **Không ai** — chỉ database tự ghi | 019 |
| Phong admin | Chỉ làm tay trong SQL Editor ([mục 11](#phong-admin)) | 005 |
| Sửa / xoá / tạo dòng Nhật ký | **Không ai** qua ứng dụng ([mục 9b](#9b-nhật-ký-thao-tác)) | 003 |

Chưa chạy 005 thì cột `profiles.role` chưa có và **không áp luật nào**: mọi người sửa được mọi ca như bản đầu tiên. Danh sách còn chưa chặn: xem [roadmap.md](shift-management/roadmap.md).

---

## 12. Cấu trúc mã nguồn

```
src/
├── auth/           # Xác thực: interface + bản mock + bản Supabase
├── data/           # Truy cập dữ liệu: interface, hai backend, bộ bọc offline + bản lưu IndexedDB, bộ đệm ca (shiftStore), ScheduleContext (hook đọc / ghi)
├── components/     # Timeline, WeekCalendar (lịch tuần máy tính), WeekGrid, MonthGrid, SummaryGrid, form ca, Modal, Select, Checkbox, DateInput, header, menu…
├── pages/          # Login, Lịch, Tất cả ca, Tổng kết, Ca của tôi, Chờ xác nhận, Nhật ký, Trạng thái, Ops, Hồ sơ của tôi, Hướng dẫn
├── help/           # Nội dung trang Hướng dẫn (content.ts), kịch bản wizard (tours.ts), TourProvider
├── notifications/  # Thông báo: popup + ngăn thông báo, lưu ở localStorage
├── pwa/            # Service worker (đăng ký, bản mới) và cài ứng dụng
├── theme/          # Chế độ Sáng / Tối / Tối OLED / Hệ thống, giao diện tự tạo (gradient, hiệu ứng kính)
├── i18n/           # Từ điển vi/en và provider
├── lib/            # Hàm thuần: thời gian, màu, tổng kết, luật điểm danh phía client, lọc, URL, giao diện (themeGradient, themeTemplates), các probe của trang Trạng thái…
└── types.ts        # Kiểu dữ liệu, khớp 1:1 với cột trong Supabase
supabase/           # schema.sql rồi 002…020, chạy tay theo thứ tự trong SQL Editor
```

Thứ tự bọc của ứng dụng: `ThemeProvider → I18nProvider → AuthProvider → BrowserRouter`; các trang cần đăng nhập nằm trong `ProtectedRoute`, bên trong là `NotificationProvider → ScheduleProvider → ShiftEditorProvider → TourProvider → AppLayout`.

Hai file quyết định backend nào đang chạy:

- `src/data/index.ts` — chọn `supabaseBackend` hoặc `mockBackend`, rồi bọc trong `withOfflineCache` ([mục 9g](#9g-cài-ứng-dụng-và-dùng-khi-mất-mạng))
- `src/auth/index.ts` — chọn `supabaseAuth` hoặc `mockAuth`

Cả hai tự động dựa vào việc `.env` có được cấu hình hay không. Giao diện không import trực tiếp bất kỳ backend nào (đọc qua hook, ghi qua `useSchedule()` — các hàm ghi tự làm tươi màn hình sau khi lưu), nên đổi backend không phải sửa component. Thêm gì vào `SchedulerBackend` hay `AuthBackend` thì viết ở **cả hai** bản, và bản mock phải hành xử giống bản thật, kể cả nhật ký.

### Luật chấm công nằm ở ba nơi

Luật điểm danh ([mục 8b](#8b-chấm-công-và-luật-điểm-danh)) tồn tại ở **ba chỗ phải giữ khớp nhau**: trigger trong SQL (`005_attendance.sql`, bản mới nhất của `enforce_attendance_rules` ở `015_claim_requires_location.sql`, của `record_action_log` ở `012_locations.sql` — sửa luật thì viết migration mới ghi đè hàm, không sửa file đã chạy), `src/lib/attendance.ts` (bản sao phía client để khoá nút và giải thích vì sao), và `mockBackend.ts` (để chế độ dữ liệu mẫu cư xử giống). Ca mẫu chỉ admin: trigger trong `008_template_admin.sql` và `canManageTemplates` phía client. Nơi trực chỉ admin: trigger `enforce_location_admin` (bản mới nhất trong `014_location_short_name.sql`); luật nơi trực của từng lượt (`locationsLocked`, `mustKeepLocation`) cũng nằm trong `attendance.ts`.

### Thêm ngôn ngữ, chuỗi, màu

- Mọi chuỗi người dùng thấy đi qua `t()` — trừ tên sản phẩm (`src/lib/brand.ts`) và nội dung trang Hướng dẫn (`src/help/`, viết thẳng dạng `Record<Lang, …>`). Thêm khoá vào bản `en` trước (nguồn của kiểu `TranslationKey`) rồi `vi`; thiếu ở `vi` là lỗi biên dịch. Số nhiều: `foo_one` / `foo_other` + `t('foo', { count })`; chèn giá trị: `{{name}}`.
- Class Tailwind phải viết nguyên chuỗi, không ghép từ mảnh lúc chạy (`bg-${x}-50` sẽ không được sinh) — xem `PALETTE` trong `src/lib/colors.ts`.
- Bộ lọc của trang nằm trên URL qua `useUrlParams()` (`src/lib/urlParams.ts`); trang ghi lại giá trị đã chuẩn hoá bằng `useCanonicalParams()` (`src/lib/canonicalParams.ts`). Hộp thoại có địa chỉ mở / đóng qua `useOverlayParams()` và tên tham số nằm trong `OVERLAY_PARAMS`. Thêm tham số mới thì thêm vào bảng ở [mục 10](#đường-dẫn).
- Giờ là chuỗi `HH:mm`, ngày là chuỗi `yyyy-MM-dd` theo **giờ máy** — dùng `toDateKey` / `fromDateKey` trong `src/lib/time.ts`, không dùng `toISOString()` (lệch ngày vì UTC). Giờ Postgres trả về (`HH:mm:ss`) qua `normalizeTime`.
- Quy ước chi tiết cho người (và công cụ) sửa mã nằm ở [CLAUDE.md](CLAUDE.md) ở gốc repo.

### Tải ca theo lát cắt

Ứng dụng **không bao giờ tải toàn bộ ca**. Mỗi màn hình xin đúng phần nó hiển thị qua `useShifts(query)` trong `src/data/ScheduleContext.tsx`:

| Màn hình | Lát cắt |
| --- | --- |
| Lịch, Tổng kết | Đúng ngày / tuần / tháng đang xem (tháng của Lịch đệm cho tròn tuần) |
| Hộp thoại nhận ca | Các ngày đang hiện trên lịch chọn |
| Tất cả ca | Từng tháng trong khoảng của tab (thu hẹp thêm bởi bộ lọc), theo chiều sắp xếp, tải khi cuộn tới đáy |
| Ca của tôi | Ca có mình (lọc ở database) |
| Chờ xác nhận + số đếm trên nav | Ca còn lượt chờ (lọc ở database), dùng chung một lát |

Bộ đệm nằm ở `src/data/shiftStore.ts`: lát cắt đang xem được làm tươi khi có thay đổi (giữ dữ liệu cũ trên màn hình trong lúc chờ), lát không ai xem thì bị bỏ. Lịch và Tổng kết tải trước khoảng liền trước/sau để bấm `‹ ›` không phải chờ.

### Giới hạn đã biết

- Khi đã cuộn sâu nhiều tháng ở trang Tất cả ca, mỗi thay đổi qua Realtime làm tươi lại **từng tháng đang hiển thị** (mỗi tháng một truy vấn nhỏ có index). Đổi tab hoặc bộ lọc thì quay về một tháng.
- **Ca của tôi** tải toàn bộ lịch sử của *một* người (cần cho ô tổng số lượt). Nhẹ hơn nhiều so với cả nhóm, nhưng vẫn tăng dần theo thời gian.
- Bundle khoảng 880 KB (gzip khoảng 245 KB), chưa tách code; `build` có cảnh báo chunk lớn hơn 500 KB. Service worker tải sẵn cả bundle ở lần mở đầu (~970 KB chưa nén).
- Offline chỉ xem được, không ghi; chỉ xem được những phần đã mở lúc có mạng ([mục 9g](#9g-cài-ứng-dụng-và-dùng-khi-mất-mạng)).
- Ca qua nửa đêm (22:00 → 02:00) chưa được hỗ trợ: ràng buộc `end_time > start_time` yêu cầu ca nằm gọn trong một ngày.
- Tổng kết tính lại từ dữ liệu hiện có mỗi lần mở, không phải ảnh chụp bất biến ([mục 8c](#8c-trang-tổng-kết)).
- Ca đã qua mà trống, hoặc chỉ có mình chưa điểm danh: nhân viên vẫn sửa được giờ / tên. Xem phần "Chưa làm" trong [roadmap.md](shift-management/roadmap.md).
