# Theme: chế độ, gradient, Liquid Glass

Phần tách ra từ [agent.md](agent.md).

## Chế độ và `theme-color`

- Khoá `scheduler.theme` và màu `THEME_COLOR` (`ThemeContext.tsx`, kể cả `THEME_COLOR.oled` = `#000000`) lặp lại trong script chống nháy ở `index.html` — đổi một chỗ phải đổi cả hai. Màu đó còn ở hai thẻ `<meta name="theme-color" media=…>` của `index.html` và `theme_color` / `DARK_MANIFEST` trong `vite.config.ts`.
- Tối OLED (`oled`) đặt `data-theme='dark'` kèm `data-oled`; `index.css` đè nền thành đen trong `[data-theme='dark'][data-oled]`.
- Thêm giá trị `ThemePref` → sửa `readStored` (và `readCustom` nếu đụng `scheduler.themeCustom`) trong `ThemeContext.tsx`, script `index.html`, vòng đổi ở `HeaderMenu` / `AppLayout`, danh sách trong `CommandPalette`.
- Theo máy (mặc định), và trên Android / iOS / iPadOS dù chọn gì: **không đổi `theme-color` bằng JS** — app đã cài có thể bỏ qua màu đổi sau khi tải, mà icon thanh trạng thái theo giao diện máy → thanh trắng, icon trắng.
- iOS 26+ lấy màu thanh trạng thái từ header: sửa header thì giữ `sticky top-0`, rộng hết màn hình, nền đặc ≥ 0,75. Header kính trên iOS / iPadOS (`--glass-bg-bar-ios`, chọn bằng `@supports (-webkit-touch-callout: none)` trong `index.css`) không được trong hơn `GLASS_BAR_MIN_ALPHA` = 0,78 (`themeGradient.ts`); máy khác dùng `--glass-bg-bar`, trong hơn.

## Gradient (`ThemePref = 'custom'`)

- `'custom'` không nằm trong vòng đổi (từ `custom` bấm là về `system`). Đang dùng thì `scheduler.theme = 'custom'` và `scheduler.themeCustom` giữ JSON `{ v, presetId, userId, name, updatedAt, look, paint }`. Script chống nháy đọc `paint` (tính sẵn bằng `paintTheme`) để đặt biến trước lần vẽ đầu → đổi định dạng / tên khoá thì sửa cả `ThemeContext.tsx` lẫn script.
- ThemeContext đặt lên `<html>`: `data-theme` theo nền của giao diện, `data-gradient`, `data-gradient-buttons` (khi bật tô nút), và các biến trong `THEME_PAINT_VARS` (danh sách đủ): `--color-indigo-*`, `--color-white`, `--color-slate-50…300`, `--app-bg`, `--app-gradient`, `--accent-gradient`, `--color-slate-500` (khi nền sáng đậm tới mức chữ phụ gốc không đủ 4,5:1; luôn là bản không kính — bản có kính là `--glass-muted`), và các biến kính. Về chế độ thường thì gỡ hết.
- Nền gradient vẽ bằng `body::before` cố định (`index.css`) — trang / khung bao toàn màn hình **không** tô nền đặc (che mất gradient).
- Nút chính muốn ăn gradient: gắn `btn-gradient` cạnh `bg-indigo-600 text-white` (CSS `[data-gradient-buttons] .btn-gradient`). Logo ô vuông, chấm hôm nay, ngày đang chọn cũng là `bg-indigo-600 text-white` nhưng **không** gắn — giữ màu accent đặc.
- Độ sáng nền / chữ luôn theo bậc của Sáng / Tối (nền trang chỉ lùi một đoạn ngắn theo độ đậm, `pageLightness`); màu người dùng chỉ đổi sắc, không quyết định độ sáng chữ hay nền. Mẫu có sẵn cố ý chọn màu rực (engine tự hạ độ sáng); chọn màu nhạt là nền nhạt thếch. Mọi điểm dừng gradient của nút (kể cả điểm nội suy) đều qua `darkenForWhiteText`.
- Xem trước trong ngăn dùng `setPreview` (không lưu); đóng ngăn theo cách nào cũng phải `setPreview(null)`.
- Đồng bộ với tài khoản:
  - `syncPresets` (ScheduleContext gọi sau mỗi lần tải danh sách thành công): giao diện đang dùng bị xoá / không phải của người đang đăng nhập / 017 chưa chạy → máy về nền sáng / tối của nó.
  - Không chờ tải: `syncUser` (AuthProvider gọi khi phiên khôi phục xong) bỏ ngay giao diện của người khác khi đăng xuất / đổi tài khoản; `FormerStaffLayout` về chế độ nền. Máy dùng chung không giữ gradient và tên giao diện của người trước.

## Liquid Glass (018)

`ThemeLook.glass`, mặc định tắt (năm mẫu đều tắt). Theo kiểu Liquid Glass của Apple: tấm kính trong (thấy rõ gradient), mép bắt sáng trên trái mạnh / dưới phải yếu, vệt ánh 135°, bóng đổ mềm, góc bo lớn hơn, nút viên thuốc, thanh dưới nổi. **Không** chuyển động, ánh sáng màu, viền cầu vồng, nhiễu hạt, khúc xạ (`backdrop-filter: url(#svg)` chỉ Chromium hiểu, Safari bỏ cả khai báo).

**Biến và độ tương phản** (`paintTheme`, `lib/themeGradient.ts`)

- `paintTheme` trả `glass` và các biến (đều trong `THEME_PAINT_VARS`):

  | Biến | Dùng cho |
  | --- | --- |
  | `--glass-bg` | thẻ |
  | `--glass-bg-bar` / `--glass-bg-bar-ios` | header / header trên iOS (≥ 0,78) |
  | `--glass-bg-float` | lớp nổi, cả thanh dưới nổi trên mobile |
  | `--glass-bg-control` / `-control-hover` | nút phụ, ô nhập |
  | `--glass-solid` | bản đặc của thẻ, cho ô dính |
  | `--glass-edge` / `-edge-lo` | mép trên trái / dưới phải |
  | `--glass-glow`, `--glass-sheen` / `-sheen-accent` | quầng, vệt ánh |
  | `--glass-border` | đường sáng, không bao giờ xám |
  | `--glass-pill` + `--glass-tab-text` | mục đang chọn của thanh dưới và `glass-seg-active`; chữ được kiểm trên viên thuốc phủ lên thanh, lớp nổi và nút phụ |
  | `--glass-accent-gradient` | nút chính kính màu, điểm dừng `rgb(… / a)` |
  | `--glass-muted` | chữ phụ có kính, luôn ghi khi bật kính |

- ThemeContext và script `index.html` đặt `data-glass` lên `<html>` chỉ khi `paint.glass === true`, và áp chung `paint.vars` (không liệt kê từng biến). Bản vẽ cũ trong `scheduler.themeCustom` có thể thiếu biến mới → mọi `var(--glass-…)` mới trong CSS phải có giá trị dự phòng.
- Độ đục mỗi tầng bắt đầu từ mức đích `GLASS_ALPHA` và chỉ được **tăng** khi cần cho sàn tương phản trên nền xấu nhất có thể nằm sau (mảng màu đặc bị làm mờ, lớp phủ tối của hộp thoại, vệt ánh):
  - chữ chính ≥ 7:1 trên thẻ, ≥ 4,6:1 trên thanh / lớp nổi / nút;
  - chữ phụ ≥ 4,6:1 mọi chỗ, bằng `--glass-muted` (sáng thì đậm hơn, tối thì sáng hơn, tới giới hạn `GLASS_MUTED_LIMIT`). `index.css` đặt nó thành `--color-slate-500` của `<body>`, còn `<html>` giữ bản không kính → khối gỡ chỉ cần `--color-slate-500: inherit` trên `<body>`;
  - `text-slate-700` trên nút phụ ≥ 4,6:1;
  - chữ trắng trên nút chính kính màu ≥ 4,6:1, cả lúc rê chuột (`GLASS_ACCENT_HOVER` = `brightness(1.08)` của `.btn-gradient:hover`).
- Ánh / quầng (`GLASS_SHEEN` / `GLASS_GLOW`) tính vào màu ghép; quầng chỉ tính phần còn tới chỗ có chữ (`GLASS_GLOW_AT_TEXT`) — đổi bề rộng quầng trong `--glass-rim` thì sửa hằng này.
- `STOCK_FILLS` / `DIM` / `GLASS_SATURATE` / `GLASS_FILL_SHARE` chép lại các nền `bg-*-500/600`, lớp phủ tối của hộp thoại và bộ lọc làm mờ (`saturate(1.7)` cùng `blur(28px)` trong CSS) — đổi những thứ đó thì sửa hằng. Mảng màu đặc cao hơn 48px thì tăng `GLASS_FILL_SHARE`.
- `text-indigo-600` trên kính được CSS đổi sang bậc 700 (bậc 600 ở nền tối là màu nền nút, ~2,7:1 trên thẻ trong mờ), trừ lúc rê chuột / `group-hover`.

**Class gắn cho bề mặt và điều khiển**

Bề mặt tự đăng ký bằng class, **không** khớp theo `bg-white`. Không gắn `glass` / `glass-float` cho ô nhập, nút nhỏ, chip, khối ca hay từng hàng / ô (blur tốn GPU). Thẻ / lớp nổi mới thì gắn class tương ứng.

| Class | Gắn cho | Hiệu ứng / lưu ý |
| --- | --- | --- |
| `glass` | Bề mặt trong trang: header, `BottomNav`, thẻ `rounded-xl bg-white shadow-sm`, khung lịch / lưới | |
| `glass-float` | Lớp nổi (đục hơn): `Modal`, ngăn Thông báo / Giao diện, menu, `Select` / `DateInput`, Ctrl + K, toast, tooltip, thẻ hướng dẫn | |
| `glass-btn` | Nút phụ trên kính (Huỷ / Đóng của chân hộp thoại, Hôm nay / ‹ ›, Làm mới…); chip bấm được nằm thẳng trên trang (chú thích ca dưới lưới Ngày); hoặc **khung** nhóm nút có viền như Ngày / Tuần / Tháng | Khung: CSS bo viên thuốc cả nút con, bỏ vạch `border-x`. Không gắn cho dòng menu, chip trạng thái, nút bật / tắt có trạng thái chọn |
| `glass-seg` / `glass-seg-active` | Mục của nhóm chọn một: menu header, Ngày / Tuần / Tháng, Đơn giản / Nâng cao, ngôn ngữ ở trang đăng nhập | Gắn **cạnh** class thường, không thay. Bo viên thuốc; mục đang chọn là viên thuốc `--glass-pill` + chữ `--glass-tab-text` thay cho khối `bg-indigo-50` |
| `glass-btn-solid` | Nút hành động màu đặc khác màu nhấn (Xác nhận emerald, Xoá rose) | Chỉ bo viên thuốc + mép sáng, giữ màu |
| `glass-field` | Ô nhập / textarea, nút mở `Select` / `DateInput` / `StaffMultiSelect` | Chỉ đổi nền; viền giữ nguyên vì mang trạng thái lỗi / focus. Ô bị khoá không gắn |
| `btn-gradient` | (đã có sẵn trên nút chính) | Thành viên thuốc có mép: bật tô gradient → kính màu `--glass-accent-gradient`, tắt → giữ màu nhấn đặc |
| `glass-tabbar` | `<nav>` của `BottomNav` | Dưới 640px thành viên thuốc nổi, cách hai mép `max(.75rem, safe-area)` và đáy |
| `glass-tab-active` | Mục đang mở của thanh dưới | Viên thuốc `--glass-pill`, chữ `--glass-tab-text`, vẫn giữ độ đậm (không chỉ dựa vào màu) |
| `glass-tab-line` | Gạch trên của bản thường | Bị ẩn |

**Phần đặc bên trong tấm kính**

Gắn class móc; CSS viết trong khối `@supports` của `index.css` và gỡ cùng ở khối `prefers-reduced-transparency`. Đừng dùng `[[data-glass]_&]:…` (khi kính về mặt đặc nó vẫn ăn). Lưới / thẻ mới có dải `bg-slate-50` hay ô dính thì gắn class tương ứng, không thì thành mảng trắng trên kính.

| Class | Gắn cho | Thành |
| --- | --- | --- |
| `glass-band` | Dải không dính: hàng tiêu đề / tổng của lưới, đầu / chân ngăn Thông báo | Trong suốt |
| `glass-footer` | Chân hộp thoại / Ctrl + K / ngăn Giao diện | slate-50 40% |
| `glass-inset` | Khối lồng trong lớp nổi: tóm tắt ca, "Phần của bạn", hàng nâng cao, thẻ trong hộp xác nhận | slate-50 40%; viền / vòng `slate-200` thành `--glass-border`, viền đánh dấu indigo / rose giữ nguyên. Khối có trạng thái lỗi tô nền riêng thì đừng gắn ở nhánh lỗi |
| `glass-sticky` / `glass-sticky-me` | Ô dính khi cuộn: cột tên, hàng thứ của lịch tuần | Đặc nhưng vẽ lại đúng phần thẻ bên cạnh: `--app-gradient` với `background-attachment: fixed`, phủ `--glass-bg` + 60% vệt ánh. iOS / iPadOS không có `fixed` → màu đặc `--glass-solid` (= thẻ kính trên `--app-bg`). `-me` thêm lớp indigo-50/40 của hàng "tôi". Ô dính `left-0` / ô góc hàng tiêu đề `border-b` / hàng `top-0` vẽ lại đoạn mép sáng mà chúng che |

**Thanh dưới**

- Mọi thứ nằm trên thanh dưới (`.pb-mobile-nav`, nút nổi, `UpdatePrompt`, thẻ hướng dẫn) tính từ `--bottom-nav-h` + `--safe-b`, đừng cộng số cứng. Kính dưới 640px đổi hai biến thành `4rem` / `max(.75rem, env(safe-area-inset-bottom))`; dưới 360px thanh cách mép `.5rem`, đệm `.125rem` → `3.75rem`.
- Mục của thanh bớt đệm ngang để nhãn "Chờ xác nhận" không xuống dòng (xuống dòng là thanh cao hơn biến).
- Đệm vùng an toàn của `BottomNav` là class `pb-[env(safe-area-inset-bottom)]`, không phải `style` inline (inline thì CSS kính không đè được).

**Cách vẽ trong `index.css`**

- Thẻ `.glass` trong trang chỉ trong mờ: **không** `backdrop-filter`, **không** pseudo-element (tránh biến thẻ thành containing block / stacking context), không `border-image` (mất bo góc). Mép bắt sáng là bóng `inset` ghép với `--tw-*-shadow`.
- `.glass` có `.sticky` / `.fixed` (header, `BottomNav` — nhận theo class, `sm:sticky` không khớp) là thanh: nền trên chính phần tử, làm mờ ở `::before` (đừng tự dùng `::before` trên thanh).
  - Header: `--glass-bg-bar` (iOS `-bar-ios`), không vệt ánh (thanh rộng hết màn hình thành mảng sáng nửa trái).
  - Thanh dưới nổi trên mobile (`glass-tabbar`): theo tầng lớp nổi `--glass-bg-float` + vệt ánh (chỉnh `GLASS_ALPHA.bar` không đổi nó).
- `.glass-float` làm mờ thẳng trên phần tử. `backdrop-filter` biến nó thành khung chứa của con `fixed` → **không render `Modal` / lớp phủ `fixed` bên trong phần tử `glass-float`**, cũng đừng đặt trong thẻ `glass` (dùng portal như `Select`, hoặc đặt ra ngoài như `AppCard` ở `StatusPage`).
- Ở chế độ kính, CSS quyết định nền / viền / góc bo của chính phần tử kính (`hover:bg-*` trên nó không hiện).
- Không hỗ trợ `backdrop-filter` hoặc `prefers-reduced-transparency: reduce` → về đúng giao diện gradient không kính. Khối gỡ liệt kê **mọi** thuộc tính khối kính đặt (kể cả góc bo, `background-image`, vị trí / đệm của thanh nổi, nền ô nhập, `--bottom-nav-h` / `--safe-b`): thêm thuộc tính vào khối kính thì thêm cả vào khối gỡ. Vị trí / đệm / độ dày viền chỉ gỡ cho `.glass-tabbar` — `revert-layer` trên mọi `.glass` sẽ bỏ luôn luật không lớp `.app-header { padding-right: 12px }`.
