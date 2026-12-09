-- =====================================================================
-- Shift Scheduler — migration 017: giao diện gradient lưu theo tài khoản
-- Chạy trong: Supabase Dashboard -> SQL Editor -> New query
-- Cần chạy 016_employment.sql trước. Chạy lại nhiều lần vẫn an toàn.
--
-- Người dùng tự làm giao diện gradient (nền sáng / tối, 1–5 màu, hướng, độ
-- đậm, có tô nút chính hay không — như trình chỉnh theme của Discord) và lưu
-- vào tài khoản để dùng trên máy khác. Chọn giao diện nào đang dùng là chuyện
-- của TỪNG MÁY (localStorage), không lưu ở đây.
--
--   1. Bảng theme_presets: mỗi dòng là một giao diện đã lưu của một người.
--      Ràng buộc check trùng với validateThemeInput (src/lib/themeGradient.ts).
--   2. Mỗi người tối đa 5 giao diện (MAX_THEME_PRESETS ở client). Chặn bằng
--      trigger dưới khoá advisory theo người: hai lần lưu cùng lúc không thể
--      cùng lọt khi đang có 4.
--   3. Chủ sở hữu và ngày tạo do máy chủ đặt, không nhận từ client; sửa
--      không đổi được chủ. updated_at luôn là now() của máy chủ.
--   4. Chỉ chủ sở hữu đọc / ghi (RLS) — admin cũng không xem được của người
--      khác. Người đã nghỉ (016) không đọc / ghi gì, như mọi bảng khác.
--
-- Cố ý KHÔNG ghi nhật ký (action_logs): đây là tuỳ chỉnh cá nhân, không ảnh
-- hưởng ai, ghi vào nhật ký chỉ làm loãng trang Nhật ký. Cũng không vào
-- Realtime: máy khác lấy bản mới khi tải lại danh sách.
-- =====================================================================

do $$
begin
  if to_regprocedure('public.is_active_member()') is null
     or to_regprocedure('public.reject_former_members()') is null then
    raise exception 'Chạy 016_employment.sql trước migration này.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. BẢNG
-- ---------------------------------------------------------------------

create table if not exists public.theme_presets (
  id         uuid primary key default gen_random_uuid(),
  -- Trigger ở mục 2 ghi đè bằng auth.uid() khi có phiên đăng nhập; default
  -- chỉ để insert không cần gửi cột này.
  user_id    uuid not null default auth.uid()
             references public.profiles (id) on delete cascade,
  name       text not null,
  -- Nền: mọi luật màu của chế độ sáng / tối vẫn áp, gradient chỉ phủ màu.
  base       text not null,
  -- Theo thứ tự dải màu, mỗi phần tử '#rrggbb' chữ thường.
  colors     text[] not null,
  -- Hướng dải màu theo độ, như linear-gradient của CSS.
  angle      smallint not null,
  -- 0–100: màu thấm vào nền và bề mặt nhiều hay ít.
  intensity  smallint not null,
  -- Nút chính (nền màu nhấn, chữ trắng) cũng tô gradient.
  buttons    boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ràng buộc viết riêng (drop rồi add) để chạy lại file là cập nhật được.
-- Tên do trigger cắt khoảng trắng hai đầu trước khi xét; điều kiện cắt ở đây
-- là lớp dự phòng khi trigger bị tắt (SQL Editor). Cắt bằng regexp_replace
-- với [[:space:]], không dùng btrim(name): btrim một tham số chỉ bỏ dấu cách
-- (U+0020), tên chỉ có tab / xuống dòng gọi thẳng API sẽ lọt qua thành tên
-- trống khi nhìn, trong khi trim() phía client (validateThemeInput, mock) bỏ mọi khoảng
-- trắng. `name ~ '[^[:space:]]'` chặn tên chỉ toàn khoảng trắng. Còn lệch nhỏ:
-- trim() của JS bỏ cả NBSP / U+3000, [[:space:]] có bỏ hay không tuỳ locale
-- của database — client luôn trim trước khi gửi nên dùng app bình thường
-- không gặp.
alter table public.theme_presets drop constraint if exists theme_presets_name_valid;
alter table public.theme_presets add constraint theme_presets_name_valid
  check (
    name = regexp_replace(name, '^[[:space:]]+|[[:space:]]+$', '', 'g')
    and name ~ '[^[:space:]]'
    and char_length(name) between 1 and 40
  );

alter table public.theme_presets drop constraint if exists theme_presets_base_valid;
alter table public.theme_presets add constraint theme_presets_base_valid
  check (base in ('light', 'dark'));

-- Check không dùng được truy vấn con nên không unnest được: nối mảng thành
-- chuỗi rồi so cả chuỗi bằng một biểu thức (1–5 màu). array_to_string bỏ qua
-- null, nên chặn null riêng; mảng nhiều chiều cũng chặn để cardinality đếm
-- đúng số màu. Riêng regex trên chuỗi nối không phân biệt được dấu phẩy do
-- phép nối với dấu phẩy nằm TRONG một phần tử: ['#aaaaaa,#bbbbbb'] (1 phần
-- tử) nối ra đúng chuỗi của hai màu và lọt qua. Nên ép thêm độ dài: chuỗi
-- regex nhận có k mã thì dài 8k - 1, bằng 8n - 1 (n = số phần tử) thì k = n,
-- tức không phần tử nào chứa dấu phẩy — mỗi phần tử đúng ^#[0-9a-f]{6}$ như
-- validateThemeInput.
alter table public.theme_presets drop constraint if exists theme_presets_colors_valid;
alter table public.theme_presets add constraint theme_presets_colors_valid
  check (
    array_ndims(colors) = 1
    and cardinality(colors) between 1 and 5
    and array_position(colors, null) is null
    and array_to_string(colors, ',') ~ '^#[0-9a-f]{6}(,#[0-9a-f]{6}){0,4}$'
    and char_length(array_to_string(colors, ',')) = cardinality(colors) * 8 - 1
  );

alter table public.theme_presets drop constraint if exists theme_presets_angle_valid;
alter table public.theme_presets add constraint theme_presets_angle_valid
  check (angle between 0 and 359);

alter table public.theme_presets drop constraint if exists theme_presets_intensity_valid;
alter table public.theme_presets add constraint theme_presets_intensity_valid
  check (intensity between 0 and 100);

-- Đọc danh sách của một người theo thứ tự tạo; trigger cũng đếm theo cột này.
create index if not exists theme_presets_user_id_idx
  on public.theme_presets (user_id, created_at);

-- ---------------------------------------------------------------------
-- 2. LUẬT GHI
-- ---------------------------------------------------------------------
-- Trigger chứ không chỉ RLS: RLS không đếm được "đã có bao nhiêu dòng", và
-- các cột mốc thời gian / chủ sở hữu client gửi gì cũng nhận (cột có default
-- vẫn lấy giá trị client gửi), nên phải ghi đè ở đây.
--
-- security definer: đếm số giao diện của người đó không phụ thuộc RLS của
-- người gọi (SQL Editor gán cho ai đó cũng đếm đúng).

create or replace function public.enforce_theme_preset_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if TG_OP = 'INSERT' then
      NEW.user_id    := auth.uid();
      NEW.created_at := now();
    elsif NEW.id         is distinct from OLD.id
       or NEW.user_id    is distinct from OLD.user_id
       or NEW.created_at is distinct from OLD.created_at then
      raise exception 'Không đổi được mã, chủ sở hữu hay ngày tạo của giao diện.'
        using errcode = '42501';
    end if;
  end if;

  -- [[:space:]] chứ không btrim(): btrim chỉ bỏ dấu cách (xem check tên).
  NEW.name       := regexp_replace(NEW.name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  NEW.updated_at := now();

  -- Giới hạn 5 mỗi người. Khoá advisory theo người, giữ tới hết giao dịch:
  -- hai lần lưu song song của cùng một người xếp hàng ở đây. Lần đếm chạy
  -- SAU khi có khoá nên (READ COMMITTED, mỗi câu lệnh một snapshot mới) thấy
  -- được dòng lần trước vừa commit. UPDATE đổi chủ (chỉ SQL Editor làm được)
  -- cũng tính như thêm mới cho người nhận.
  if TG_OP = 'INSERT' or NEW.user_id is distinct from OLD.user_id then
    perform pg_advisory_xact_lock(
      hashtextextended('public.theme_presets:' || NEW.user_id::text, 0)
    );
    if (
      select count(*)
      from public.theme_presets t
      where t.user_id = NEW.user_id
    ) >= 5 then
      raise exception 'Mỗi người lưu tối đa 5 giao diện.'
        using errcode = '23514',
              hint = 'Xoá bớt một giao diện đã lưu rồi thử lại.';
    end if;
  end if;

  return NEW;
end;
$$;

-- Postgres chạy trigger theo thứ tự tên: active_members_guard (mục 3) đứng
-- trước theme_presets_rules, nên người đã nghỉ bị từ chối trước khi câu báo
-- "tối đa 5" kịp lộ ra họ có bao nhiêu giao diện.
drop trigger if exists theme_presets_rules on public.theme_presets;
create trigger theme_presets_rules
  before insert or update on public.theme_presets
  for each row execute function public.enforce_theme_preset_rules();

-- ---------------------------------------------------------------------
-- 3. NGƯỜI ĐÃ NGHỈ (như 016)
-- ---------------------------------------------------------------------
-- 016 chỉ gắn cho các bảng có lúc đó; bảng mới phải tự gắn cả hai lớp.

drop policy if exists "theme_presets: active members only" on public.theme_presets;
create policy "theme_presets: active members only"
  on public.theme_presets
  as restrictive for all to authenticated
  using ((select public.is_active_member()))
  with check ((select public.is_active_member()));

drop trigger if exists active_members_guard on public.theme_presets;
create trigger active_members_guard
  before insert or update or delete on public.theme_presets
  for each row execute function public.reject_former_members();

-- ---------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
-- Chỉ dòng của chính mình, với mọi thao tác — không có ngoại lệ cho admin:
-- giao diện là chuyện riêng, không ai cần xem của người khác.
-- `(select auth.uid())` để Postgres tính một lần mỗi truy vấn.
-- Sửa / xoá dòng của người khác thì RLS lọc mất dòng đó: Supabase không báo
-- lỗi mà trả 0 dòng — client tự kiểm tra (supabaseBackend.updateThemePreset).

alter table public.theme_presets enable row level security;

revoke all on public.theme_presets from anon;
-- API không dùng tới các quyền này; TRUNCATE còn bỏ qua cả RLS lẫn trigger.
revoke truncate, references, trigger on public.theme_presets from authenticated;
grant select, insert, update, delete on public.theme_presets to authenticated;

drop policy if exists "theme_presets: read own" on public.theme_presets;
create policy "theme_presets: read own"
  on public.theme_presets for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "theme_presets: insert own" on public.theme_presets;
create policy "theme_presets: insert own"
  on public.theme_presets for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "theme_presets: update own" on public.theme_presets;
create policy "theme_presets: update own"
  on public.theme_presets for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "theme_presets: delete own" on public.theme_presets;
create policy "theme_presets: delete own"
  on public.theme_presets for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 5. QUYỀN GỌI HÀM
-- ---------------------------------------------------------------------
-- Như 010: Supabase mặc định cho mọi người gọi hàm trong public qua
-- /rest/v1/rpc. Trigger chạy không cần quyền EXECUTE của người gọi.

revoke execute on function public.enforce_theme_preset_rules() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. TỰ KIỂM TRA
-- ---------------------------------------------------------------------

do $$
begin
  assert (
    select c.relrowsecurity
    from pg_class c
    where c.oid = 'public.theme_presets'::regclass
  ), 'theme_presets chưa bật row level security';

  assert not has_table_privilege('anon', 'public.theme_presets', 'select'),
    'anon vẫn đọc được theme_presets';

  assert not has_function_privilege(
    'authenticated', 'public.enforce_theme_preset_rules()', 'execute'
  ), 'authenticated vẫn gọi được enforce_theme_preset_rules()';
end;
$$;
