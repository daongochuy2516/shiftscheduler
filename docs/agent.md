# Thinkmay Team Board

App xếp ca nội bộ: **một ca chứa nhiều lượt phân công**, mỗi người trong ca có khung giờ và trạng thái (`pending` / `confirmed`) riêng. SPA React + Supabase (Postgres, Auth, Realtime), không có server riêng.

Đọc thêm: [README.md](../README.md) (hướng dẫn sử dụng, trạng thái hiện tại, bảng Đường dẫn ở mục 10) · [roadmap.md](../shift-management/roadmap.md) (phân quyền, luật điểm danh, việc còn lại).

## Lệnh

Mọi lệnh npm chạy trong `shift-management/` (`package.json` ở gốc repo không phải app).

```bash
cd shift-management
npm ci
npm run dev      # http://localhost:5173
npm run build    # tsc -b && vite build — bước kiểm tra kiểu
npm run lint     # oxlint
```

- Không có test tự động: `build` + `lint` là toàn bộ kiểm tra bằng máy, còn lại phải chạy app (skill `verify`).
- `lint` có sẵn 2 cảnh báo `set-state-in-effect` (`useActionLogs.ts`, `ScheduleContext.tsx`). Không thêm cảnh báo mới.
- Node 22 (`.nvmrc`). Deploy tĩnh Netlify, `public/_redirects` lo phần SPA.
- Service worker (`vite-plugin-pwa`, cấu hình trong `vite.config.ts`) chỉ có ở bản build, `dev` không đăng ký. Thử offline / bản mới: `npm run build && npm run preview` → DevTools → Network → Offline.
- Stack: React 19, Vite 8, TypeScript 6 (`erasableSyntaxOnly` + `verbatimModuleSyntax` → `import type`, không `enum`), Tailwind 4 (cấu hình trong `src/index.css`, không có `tailwind.config`), react-router 7, date-fns 4, lucide-react.

## Kiến trúc

```
ThemeProvider → I18nProvider → AuthProvider → BrowserRouter
  /login
  ProtectedRoute            chỉ mount phần dưới khi đã đăng nhập; người đã nghỉ việc → FormerStaffLayout (chỉ /me)
   NotificationProvider     thông báo (localStorage theo user) + popup + ngăn thông báo
    ScheduleProvider        nhân viên + ca mẫu + bộ đệm ca + mọi thao tác ghi
      ShiftEditorProvider   form tạo/sửa ca dùng chung (openCreate / openEdit)
        AppLayout           header, BottomNav (mobile), nút nổi, sheet tài khoản
          / · /shifts · /summary · /my-shifts · /pending · /logs · /status · /help · /me · /ops (admin; /accounts chuyển về đây)
        TourProvider        (bọc AppLayout) wizard hướng dẫn + lời mời lần đầu
```

| Thư mục | Vai trò |
| --- | --- |
| `src/types.ts` | Kiểu dữ liệu, khớp 1:1 với cột trong Supabase |
| `src/data/` | `backend.ts` (interface) · `supabaseBackend.ts` · `mockBackend.ts` · `shiftStore.ts` (bộ đệm) · `ScheduleContext.tsx` (hook) |
| `src/auth/` | Cùng kiểu: interface + bản Supabase + bản mock |
| `src/lib/` | Hàm thuần: `time.ts`, `colors.ts`, `summary.ts`, `shiftChunks.ts`, `themeGradient.ts` + `themeTemplates.ts` (giao diện gradient), các probe của trang Trạng thái |
| `src/i18n/` | Từ điển `en` / `vi` và `t()` |
| `src/pwa/` | Đăng ký service worker + hộp nhắc bản mới (`serviceWorker.ts`), cài ứng dụng (`install.ts`, import sớm ở `main.tsx`) |
| `supabase/` | `schema.sql` rồi `002`…`020`, chạy tay theo thứ tự trong SQL Editor (`013` là chuyển dữ liệu một lần, riêng cho dữ liệu Thinkmay) |

- **Hai backend:** có `VITE_SUPABASE_URL` + key trong `shift-management/.env` thì dùng Supabase, không thì mock lưu `localStorage` (băng vàng "Đang chạy dữ liệu mẫu"). Chọn ở `src/data/index.ts` và `src/auth/index.ts`.
- **Offline:** mọi backend được bọc trong `withOfflineCache` (`data/offlineBackend.ts`).
  - Đọc: mạng trước; lỗi mạng / quá 5 giây thì lấy bản IndexedDB (`offlineCache.ts`: khoá theo người đăng nhập, giữ tối đa 2 ngày `MAX_AGE_MS`, xoá khi đăng xuất).
  - Ghi khi offline ném `OfflineError` — cố ý không xếp hàng gửi sau.
  - `networkStatus.ts` lo băng offline. Service worker chỉ giữ vỏ app, không đụng request Supabase.
- **Tải ca theo lát:** không có "tải tất cả ca". Mỗi màn hình xin đúng phần nó hiện qua `useShifts(query)` (`ShiftQuery`: `range` / `user` / `pending`); `useShiftChunks` ghép nhiều tháng cho cuộn vô hạn; `usePrefetchShifts` tải trước khoảng kề bên. Bộ đệm khoá theo chuỗi `shiftQueryKey`: lát đang xem được làm tươi khi dữ liệu đổi, lát không ai xem bị bỏ.

## Dữ liệu

- Component không import `supabaseBackend` / `mockBackend` / `getSupabase`. Đọc qua hook, ghi qua `useSchedule()` — hàm ghi ở đó tự `refresh()` sau khi lưu; gọi thẳng `backend.*` là màn hình giữ số cũ.
- Thêm gì vào `SchedulerBackend` / `AuthBackend` thì viết ở **cả hai** bản; mock hành xử giống bản thật, kể cả nhật ký (`pushLog`).
- Phương thức đọc mới → thêm vào `withOfflineCache` bằng `cachedRead` (khoá gồm mọi tham số). Phương thức ghi → bọc `online()`.
- `kind` mới cho `ShiftQuery` → sửa `shiftQueryKey`, `parseShiftQueryKey` và `listShifts` ở hai backend.
- Snapshot cho `useSyncExternalStore` giữ nguyên tham chiếu khi dữ liệu không đổi (object mới mỗi lần gọi = render vô hạn).
- Lọc ca theo người là **AND** và không cắt danh sách người trong ca: bản Supabase nhúng `shift_assignments!inner` thêm lần nữa dưới tên `match_N` để lọc, `assignments` vẫn trả đủ.
- Offline mà chưa có bản lưu → phép đọc ném lỗi có message `OFFLINE_ERROR_MESSAGE` (`lib/network.ts`). Lỗi tải trang hiện bằng `components/LoadError.tsx`, đừng in thẳng `error`; `useNotify().error` tự đổi lỗi offline / lỗi mạng thành câu đã dịch (`bodyKey`).
- Phiên offline (`auth/supabaseAuth.ts`): hồ sơ lưu ở `scheduler.offlineProfile`; bỏ qua sự kiện `INITIAL_SESSION` (offline với token hết hạn nó đến kèm session null). Sửa luồng đăng nhập phải giữ cả hai.
- `profiles` gồm cả người ẩn (`displayed = false`, ví dụ tài khoản quản lý). Chọn / lọc nhân viên dùng `rosterProfiles`; bảng xếp ca lọc hàng bằng `showRow` (`lib/profiles.ts`, người ẩn vẫn hiện nếu có ca); tra tên theo id dùng `profilesById`.
- Quyền theo cột (từ 011): nhân viên chỉ đọc được id / tên / hiện-ẩn / ngày tạo của `profiles` (`Profile`, `listProfiles`).
  - Truy vấn `profiles` liệt kê cột, không `select('*')`, không thêm `email` / `role`.
  - Email + vai trò là `Account`: của mình qua `my_profile()` (lúc đăng nhập), của mọi người qua `list_accounts()` (máy chủ kiểm admin, không phải thì ném `ForbiddenError`).
  - Cột mới của `profiles` mặc định không ai đọc được qua API → phải grant. `joined_on` / `left_on` (016) cố ý không grant, chỉ có trong `Account`.
  - `action_logs.actor_email` cũng không đọc được → liệt kê cột khi select.

### Khi migration chưa chạy

002–020 đều tuỳ chọn: thiếu gì thì giao diện ẩn phần đó hoặc hiện thông báo vàng, **không được vỡ**.

| Thiếu | Hành vi |
| --- | --- |
| Bảng (002 ca mẫu, 003 nhật ký) | `listTemplates` / `listActionLogs` trả `null` (`isMissingTable`) |
| Hàm (009) | `serverTime` trả `null` (`isMissingFunction`) |
| Cột `role`, `confirmed_at`, `color`, `displayed` | Đọc về `null`. `profiles.role` là `null` = 005 chưa chạy → không áp luật chấm công nào |
| 012 | `listLocations` trả `null` (ẩn mọi thứ về nơi trực); `location_ids` đọc về `[]` và không được gửi lên |
| 014 | `short_name` đọc về `null` (vì thế `listLocations` dùng `select('*')`); ghi nơi trực tự bỏ cột đó khi PostgREST báo PGRST204 |
| 016 | `Account.joined_on` / `left_on` **vắng mặt** (`undefined`; còn `null` = admin chưa đặt / đang làm). Tab Tài khoản của `OpsPage.tsx` dựa vào đó để ẩn ô ngày và không gửi hai cột (`ProfileInput` bỏ trống khoá = không gửi) |
| 017 | `listThemePresets` trả `null`: ngăn Giao diện hiện thông báo vàng, ẩn *Đã lưu* / Áp dụng / Tạo mới; bốn chế độ có sẵn và xem thử mẫu vẫn chạy |
| 018 | `glass` đọc về `false` (kể cả bản offline / `scheduler.themeCustom` cũ thiếu khoá). PGRST204 khi ghi / 42703 khi đọc → thử lại không có `glass`, nhớ trong `themeGlassInstalled` (tới khi tải lại trang không hỏi lại — khỏi một HTTP 400 mỗi lần tải). Ô *Liquid Glass* bị ẩn (`useSchedule().themeGlassAvailable`). Vì vậy `listThemePresets` trả `ThemePresetList` = `{ presets, glass }` (`glass` = cột đã có), không phải mảng; bản offline cũ (mảng trần) đọc về `glass: false` |
| 019 | Hai phép đọc ngân hàng trả `null` → hộp vàng `BankNotInstalled` |
| 020 | Database nhận mọi tên ngân hàng — xem mục Ngân hàng |

## Ngày giờ

- Giờ là chuỗi `HH:mm`, ngày là `yyyy-MM-dd` theo **giờ máy**. Dùng `toDateKey` / `fromDateKey` (`lib/time.ts`), không `toISOString()` (lệch ngày vì UTC).
- Postgres trả `time` dạng `HH:mm:ss` → qua `normalizeTime` trước khi đưa cho UI.
- Ca nằm gọn trong một ngày (`end_time > start_time` là ràng buộc DB). Chưa hỗ trợ ca qua nửa đêm.

## Bảo mật và nhật ký

- Mọi biến `VITE_` đều xuống trình duyệt: chỉ publishable/anon key, không bao giờ `service_role`.
- Quyền hiện tại là chủ ý: anon không có gì, mọi nhân viên đã đăng nhập tạo / sửa được mọi ca. Luật cần chặn thật đặt ở database (RLS, trigger, `check`, `now()` của máy chủ); giao diện chỉ phản ánh lại.
- Hàm mới trong schema `public` mặc định anon gọi được qua `/rest/v1/rpc` → viết kèm `revoke execute … from public, anon` (hàm trigger thu luôn của `authenticated`), như 009 / 010.
- Cột client tự gửi được mà luật dựa vào (mốc thời gian, người tạo) thì trigger phải ghi đè — cột có `default` vẫn nhận giá trị client gửi.
- Sửa luật = viết migration mới ghi đè hàm, chép từ bản **mới nhất** (chép bản cũ hơn là mất luật nơi trực / luật nhận ca). Không sửa file đã chạy.

  | Hàm | Bản mới nhất |
  | --- | --- |
  | `enforce_attendance_rules()` | `015_claim_requires_location.sql` (nhận ca phải có nơi trực) |
  | `record_action_log()` | `012_locations.sql` (nhật ký nơi trực) |
  | `enforce_shift_rules()` | `010_harden_rules.sql` |
  | `enforce_location_admin` | `014_location_short_name.sql` |
  | `is_admin()`, `protect_profile_fields()` | `016_employment.sql` |

- `action_logs` chỉ do trigger `record_action_log` ghi: không thêm đường ghi từ client, không thêm policy insert / update / delete.
- Một thao tác của người dùng = đúng một dòng nhật ký (nhận ca, xoá ca đều đã gộp). Giữ nguyên tắc này khi thêm thao tác mới.
- Ngoại lệ có chủ ý, **không** vào `action_logs`: giao diện đã lưu (017) và tài khoản ngân hàng (019) — xem các mục dưới.

## Luật nghiệp vụ

### Chấm công, ca mẫu, nơi trực

- Chấm công = xác nhận (`pending` → `confirmed`). Luật cho `staff` là trigger từ `005_attendance.sql` (bản mới nhất xem bảng trên). Bản client `lib/attendance.ts` để khoá nút và để mock hành xử giống (gồm `locationsLocked`, `mustKeepLocation` cho nơi trực). **Sửa luật thì sửa cả ba:** SQL, `attendance.ts`, `mockBackend.ts`.
- Ca mẫu chỉ admin tạo / sửa / xoá (trigger trong `008_template_admin.sql`, bản client `canManageTemplates`); nhân viên chỉ nhận.
- Nơi trực (`locations`) chỉ admin quản lý (trigger `enforce_location_admin`, bản client dùng chung `canManageTemplates`). Xoá bị chặn khi còn lượt dùng, vì `location_ids` là mảng, không có FK.

### Nghỉ việc (016)

- `left_on` đã tới (giờ Việt Nam) → `is_active_member()` false → policy **restrictive** `"<bảng>: active members only"` trên mọi bảng: đọc về rỗng, ghi bị từ chối. `my_profile()` (security definer) vẫn trả hồ sơ.
- Bảng mới: thêm policy restrictive đó và trigger `active_members_guard` (chặn trước trigger nghiệp vụ, khỏi dò id qua câu lỗi).
- Bảng có Realtime giữ `replica identity default`, đừng đặt lại `full`: sự kiện DELETE của Realtime không qua RLS, `full` là gửi nguyên dòng cũ cho người đã nghỉ.
- Không tồn tại admin đã nghỉ: check `profiles_left_is_staff` bắt buộc có `left_on` thì `role = 'staff'`; `is_admin()` còn loại người đã nghỉ làm lớp dự phòng.
- `left_on`, như `role`, chỉ đổi được khi không có phiên (SQL Editor / Table Editor). Web chỉ đọc, `ProfileInput` không có cột này.
- Bản client: `hasLeft` / `isActiveAdmin` (`lib/employment.ts`); mock chặn bằng `guardLeft` (`mockBackend.ts`). Tài khoản mẫu (kể cả phần admin sửa) ở `data/mockAccounts.ts`, dùng chung cho mock auth và mock backend.
- `left_on` không đi qua Realtime, nên: `refreshUser` (`AuthContext`) đọc lại hồ sơ khi quay lại tab và mỗi 2 phút; `useHasLeft` trong `ProtectedRoute` so ngày mỗi phút để tab mở qua nửa đêm vẫn khoá đúng ngày.
- `FormerStaffLayout` (Hồ sơ + Đổi mật khẩu + Đăng xuất): xoá lịch lưu offline và thông báo trên máy, dùng `NotificationProvider ephemeral` (không đọc / ghi localStorage) để không dựng lại thông báo cũ, và đưa giao diện về chế độ nền.
- Giới hạn đã biết: mở app lúc offline bằng hồ sơ lưu trước khi bị đặt ngày nghỉ thì vẫn thấy lịch lưu trên máy (tối đa 2 ngày) tới khi có mạng.

### Tài khoản ngân hàng (019 `bank_accounts`, 020)

**Quyền và nhật ký**

- Đọc: chủ và admin. Ghi: **chỉ chủ**, kể cả admin cũng không — RLS ghi không có `is_admin()`, trigger `enforce_bank_account_rules()` ném lỗi khi `auth.uid()` khác chủ; trang Ops chỉ xem. Đừng thêm ngoại lệ admin.
- Thay đổi vào `bank_account_logs`, không vào `action_logs` (bảng đó ai đăng nhập cũng đọc được). Chỉ trigger `record_bank_account_log()` ghi; đọc theo cùng luật "chủ hoặc admin"; không thêm policy ghi.
- Bản client: `lib/bank.ts` (`validateBankInput` / `normalizeBankInput` khớp `check` + trigger). Thao tác ghi nằm trong hook `useBankAccounts` (không qua `ScheduleContext`). Mock: `bankReader` / `bankOwner` / `pushBankLog` (không `pushLog`).
- Số tài khoản không bao giờ vào thông báo (`useNotify` lưu localStorage): `body` để trống.

**Tên ngân hàng**

- **Chỉ chọn trong** `BANKS` (`lib/bankList.ts`, 78 mục VietQR / NAPAS, lưu `shortName`; là dữ liệu, không qua `t()`). Ô chọn `components/BankSelect.tsx`: gõ để lọc bằng `searchBanks`, chữ gõ không bao giờ thành giá trị.
- Database chặn bằng check `bank_accounts_bank_name_known` (020), kiểm cả bảng (không `not valid`: còn dòng ngoài danh sách thì 020 lỗi và không đổi gì).
- Chưa chạy 020: database nhận mọi tên (bản web cũ còn ghi tên tự do được), web mới vẫn chỉ cho chọn. Dòng như vậy `BankName` hiện kèm nhãn, form đoán sẵn bằng `guessBank` — giữ lớp dự phòng này.
- Đổi danh sách = sửa `bankList.ts` **và** viết migration mới thay check đó với đúng danh sách (đừng sửa 020). Mock dùng chung `findBank` nên tự theo.

**Mã VietQR** (`components/BankQr.tsx`, ở /me và tab Ngân hàng của Ops)

- Ảnh `qr.sepay.vn` theo **BIN** (`referrerPolicy="no-referrer"`). Lỗi / quá 8 giây / số > 19 chữ số / SePay không nhận ngân hàng (nó trả HTML kèm 200 → `onError`) → tự dựng bằng `vietQrPayload` (`lib/vietqr.ts`, EMVCo, đã đối chiếu với ảnh SePay — chỉ khác trường 01: SePay `12`, mình `11` mã tĩnh) + `uqr`.
- Nền QR là `#fff` thật, không `bg-white` (chế độ tối đổi `white`).
- Ảnh SePay của **chính mình** (`cache` ở `BankAccountCard`, cả ảnh nhỏ lẫn `compact`) lưu qua `data/qrImageCache.ts`:
  - Cache Storage `thinkmay-bank-qr:<id>`, khoá đúng URL (BIN + số + kiểu ảnh). Khớp URL là dùng bản lưu, không hết hạn (cùng URL SePay vẽ cùng ảnh).
  - Tải bằng `fetch` CORS (SePay trả `access-control-allow-origin: *`). Không phải ảnh (HTML) thì không lưu, về bản tự dựng. Lưu xong xoá mục của tài khoản cũ.
  - Vòng đời theo `setOfflineOwner` / `clearOfflineData` / `resetOfflineData` (`offlineCache.ts`).
- Mã ở Ops không bao giờ `cache` (cùng lý do với dưới).
- Offline: chỉ phần **của chính mình** được lưu (`bank|accounts|<id>` / `bank|logs|<id>`, ghi xong thì xoá). Phạm vi mọi người (`null`, tab Ngân hàng của Ops) đi `networkOnly`, không bao giờ xuống IndexedDB — người bị hạ quyền admin không được đọc lại bản lưu.

### Giao diện gradient đã lưu (017, `theme_presets`)

- Mỗi người tối đa `MAX_THEME_PRESETS` = 5 (`lib/themeGradient.ts`). Chặn thật ở trigger `enforce_theme_preset_rules()` (đếm dưới `pg_advisory_xact_lock` theo người — hai lần lưu song song không lọt). RLS chỉ cho chủ (admin cũng không đọc được của người khác), cộng policy restrictive + `active_members_guard` của 016.
- Bản client: `validateThemeInput` (khớp các `check` của bảng); `ThemeDrawer` khoá Áp dụng / Tạo mới khi đủ 5 — không bao giờ tự ghi đè. Mock chặn giống, kể cả câu lỗi.
- Không vào nhật ký (thiết lập cá nhân, chỉ chủ đọc được, ghi vào sẽ làm đầy nhật ký): không `record_action_log` cho bảng này, mock không `pushLog`.
- Danh sách lưu theo tài khoản (DB); **cái đang dùng theo máy** (localStorage).
- Ghi thành công thì `withOfflineCache` xoá bản lưu offline `themePresets` (đọc lại ngay sau đó không được trả danh sách trước lần ghi).

## Giao diện chung

### Chữ và ngôn ngữ

- Mọi chuỗi người dùng thấy đều qua `t()`. Thêm khoá vào `en` trước (nguồn của `TranslationKey`), rồi `vi` — thiếu ở `vi` là lỗi biên dịch. Số nhiều: `foo_one` / `foo_other` + `t('foo', { count })`. Chèn giá trị: `{{name}}`.
- Ngoại lệ của `t()`:
  - `APP_NAME` (`lib/brand.ts`, giống nhau mọi ngôn ngữ; `<title>` trong `index.html` lặp lại nó).
  - Trang Hướng dẫn: `src/help/content.ts` + kịch bản wizard `src/help/tours.ts` viết thẳng `Record<Lang, …>` (thiếu một ngôn ngữ vẫn là lỗi biên dịch).
  - Tên ngân hàng (dữ liệu).
  - Manifest PWA (`vite.config.ts`, file tĩnh): `name` lấy `APP_NAME`, tên lối tắt (`shortcuts`) viết thẳng tiếng Việt.
- Phần thẻ của trang Trạng thái luôn tiếng Anh (trừ tiêu đề, dòng mô tả, nút Kiểm tra lại): `StatusCards` bọc trong `FixedLang lang="en"`. Khoá `status.*` của phần đó chỉ viết ở `en` — kiểu `EnglishOnlyKey` khiến thêm bản `vi` là lỗi biên dịch.

### Phong cách

- Chế độ tối = định nghĩa lại biến màu Tailwind dưới `[data-theme='dark']` (`index.css`), **không** rải `dark:` trong component; viết class sáng như bình thường. Họ màu đã có bản tối: slate, indigo, rose, amber, emerald, sky, violet, teal, orange, lime, fuchsia, cyan — họ khác thì thêm khối biến.
- Nền sáng cũng định nghĩa lại `slate` (khối `@theme`) thành xám trung tính hơi ấm; đổi `--color-slate-100` thì đổi `background_color` trong `vite.config.ts`.
- Class Tailwind viết nguyên chuỗi, không ghép lúc chạy (`bg-${x}-50` không được sinh). Xem `PALETTE` (`lib/colors.ts`).
- Chuyển động dùng một đường cong `--ease-app`; không đường cong vượt đích, không vòng lặp trang trí.
- Nhãn viết hoa chữ đầu (không `uppercase tracking-*`), độ đậm 400 / 500, chữ không dưới 11px. Icon trong menu cùng một tông trung tính, kể cả Đăng xuất (chỉ đỏ khi rê / chạm và khi chờ bấm lần hai — đỏ sẵn là hút mắt vào nút không nên bấm).
- Cả app không bôi đen được chữ (`user-select: none` trên `body`), ô nhập luôn được. Thông tin đáng copy (ghi chú, email, lỗi, JSON nhật ký, nội dung Hướng dẫn) gắn `select-text`. Chữ trong `<button>` không bôi đen được dù có gắn.
- Tooltip: gắn `data-tooltip="…"`, **không** dùng `title` (ra tooltip của trình duyệt). `TooltipLayer` (`components/Tooltip.tsx`, gắn một lần ở `App.tsx`) vẽ cho mọi phần tử có thuộc tính này. Prop `title` của `Modal` và component khác là chuyện khác.

### Mobile

- Mốc mobile / desktop là `sm` (640px). Dưới mốc: `BottomNav`, nút nổi, `Modal` thành bottom sheet, vùng chạm tối thiểu 44px. Sửa mobile không được làm đổi giao diện từ 640px trở lên.
- Từ 640px nội dung cuộn trong `#app-scroll`, không phải `window`. Cần gốc cuộn (IntersectionObserver, `scrollTo`) thì dùng `scrollRoot()`.

### Component dùng chung

- Hộp thoại: `components/Modal.tsx`. Form ca: `useShiftEditor()`. Màu ca: `useShiftColor()`.
- Không dùng điều khiển gốc (`<select>`, checkbox, `<input type="date">`): chọn một giá trị → `components/Select.tsx` (chọn nhiều người: `StaffMultiSelect`); ô tích → `components/Checkbox.tsx`; chọn ngày → `components/DateInput.tsx` (lịch nằm thẳng trong bảng: `Calendar.tsx`).
- Kết quả thao tác ghi (thành công, hay lỗi máy chủ trả về) báo qua `useNotify()` — `success(key, params, body)` / `error(key, err, params)` — không thêm dòng xanh / đỏ trong form. Lỗi giữ form mở, thành công thì đóng. Tiêu đề lưu dạng khoá `t()` (`notif.*`); `body` là chuỗi thô, đừng đưa chữ phụ thuộc ngôn ngữ vào. Lỗi nhập liệu từng ô vẫn hiện tại chỗ.
- Wizard hướng dẫn chỉ vào phần tử qua `data-tour="…"` (danh sách trong `help/tours.ts`). Đổi tên / xoá / chuyển chỗ phần tử có `data-tour` thì sửa kịch bản cùng lúc và chạy lại bài đó. Đổi hành vi mà hướng dẫn mô tả thì sửa `help/content.ts` cùng README.

### Lớp phủ

- Hiệu ứng mở / đóng của `Modal` và ngăn thông báo nằm trong `index.css` (`modal-backdrop`, `modal-panel`, `drawer-panel`, `.is-leaving`).
- Chỗ gọi đóng ngay, không cần chờ: `useExitAnimation` để lại một bản sao tĩnh chạy hiệu ứng rồi xoá. Hiệu ứng đóng phải tính bằng JS (đích chỉ biết lúc đóng, như mã QR bay về mã nhỏ trong `BankQr.tsx`) thì dùng tuỳ chọn `onClone`. Bản sao không chép nội dung canvas / animation đang chạy. Lớp phủ tự làm thì dùng lại hook này, không tự giữ state "đang đóng".
- Lớp phủ chặn cả trang (khoá cuộn + Esc) vào chồng chung `useOverlayStack(onEscape, lock = true)` (`components/overlayStack.ts`; Modal và ngăn Giao diện dùng). Esc chỉ đóng lớp trên cùng, khoá cuộn trả khi lớp cuối đóng — tự khoá / tự trả riêng thì đóng lệch thứ tự là trang kẹt `overflow: hidden`.
- Ngăn Giao diện từ 640px **đẩy trang sang bên** thay vì đè (bản xem thử là cả app):
  - Đặt `data-side-panel` lên `<html>`; `index.css` chừa `padding-right: var(--side-panel-w)` cho `.app-root` (AppLayout) và dời `.modal-root` (Modal) cùng khoảng đó.
  - Trang vẫn cuộn / bấm được nên gọi `useOverlayStack(…, false)`, không có lớp bắt bấm ra ngoài.
  - Dưới 640px vẫn là tấm trượt từ đáy, khoá như thường. Kiểu được chốt lúc mở.
  - Layout mới có phần tử `fixed` neo phải thì tính tới `--side-panel-w`.

## URL

URL luôn trỏ đúng màn hình đang xem: copy link là người khác ra đúng thứ mình thấy. Thêm tham số mới thì thêm vào bảng "Đường dẫn" (README mục 10).

- Bộ lọc của trang (ngày, chế độ xem, ô tích, chữ tìm, số trang, dòng đang mở…) nằm trên URL qua `useUrlParams()` (`lib/urlParams.ts`), không giữ trong `useState`. Giá trị mặc định truyền `null` để không ghi — **trừ `date` của Lịch (`/`) và Tổng kết (`/summary`)**: luôn ghi, kể cả hôm nay, để link không trôi theo ngày mở.
- `update(patch, { push?, state? })` mặc định replace (giữ nguyên `history.state`); `push: true` thêm mục lịch sử. Nó gộp vào URL thật (`window.location.search`), không vào `params` của lần vẽ trước, nên hai lần ghi cùng lượt đều giữ được.
- Giá trị lạ trên URL (ngày sai / không có thật, `view` lạ, id không còn, trang quá số trang…) phải được ghi lại (replace) đúng thứ đang hiện: `useCanonicalParams()` + `validDateParam` / `orderedRange` (`lib/canonicalParams.ts`). Lọc theo danh sách (nhân viên, id) chỉ khi danh sách đã tải xong.
- Hộp thoại "có địa chỉ" lấy URL làm nguồn sự thật: form ca `shift` / `assignment` / `shiftDate` / `shiftView`, nhận ca mẫu `claim`, quản lý `manage` + `item` (tên tham số trong `OVERLAY_PARAMS`). Mở / đóng qua `useOverlayParams()`:
  - `open` push kèm dấu trong `history.state` (Back đóng hộp). `close` lùi lịch sử nếu có dấu, không thì replace gỡ tham số. `set` đổi tham số trong lúc mở (replace, giữ dấu).
  - Hộp thoại loại trừ nhau (`overlayPatch`). Form ca mở bằng `useShiftEditor()` (`openEdit` / `openEditById` / `openCreate`), không tự ghi tham số. Id lạ / không còn → báo lỗi rồi gỡ.
  - Hộp thoại thoáng qua **không** lên URL: chọn của nút nổi, Ctrl+K, ngăn thông báo, ngăn Giao diện (`ThemeDrawer`), sheet tài khoản, menu, đổi mật khẩu, hướng dẫn cài.
- `ProtectedRoute` chuyển nguyên `pathname + search + hash` sang `/login` và đăng nhập xong quay về đó — đừng cắt bớt.

## Theme

Chi tiết ở [theme.md](theme.md): `theme-color`, gradient, Liquid Glass. Luật tối thiểu khi làm giao diện mới:

- Thẻ mới gắn `glass`, lớp nổi mới gắn `glass-float`; dải `bg-slate-50` / ô dính bên trong gắn class móc (`glass-band`, `glass-footer`, `glass-inset`, `glass-sticky`). Nút chính gắn `btn-gradient` cạnh `bg-indigo-600 text-white`.
- Trang / khung bao toàn màn hình không tô nền đặc (che gradient). Không render `Modal` / lớp phủ `fixed` bên trong `glass-float` hay `glass`.
- Phần tử mới đặt trên thanh dưới tính từ `--bottom-nav-h` + `--safe-b`, không cộng số cứng.

## Quy ước

- Chú thích giải thích **vì sao**, tiếng Việt hoặc tiếng Anh theo file đang sửa.
- Thay đổi hành vi người dùng thấy thì cập nhật `README.md` cùng lúc (nó là hướng dẫn sử dụng). README hiện chưa có trang Tổng kết, Trạng thái và chế độ tối.
- Đổi logo thì dựng lại bộ icon trong `public/` (README mục 9g).
- Migration SQL chỉ người dùng chạy được (Supabase Dashboard → SQL Editor). Viết file xong phải nói rõ cần chạy file nào.

## Skill của dự án

| Skill | Dùng khi |
| --- | --- |
| `data-feature` | Thêm/sửa cột, bảng, truy vấn, hay thao tác ghi — đi đủ từ SQL tới UI |
| `ui-change` | Thêm/sửa màn hình, component, chuỗi hiển thị, màu, bố cục mobile |
| `verify` | Trước khi báo xong: build, lint, chạy app ở chế độ dữ liệu mẫu |
