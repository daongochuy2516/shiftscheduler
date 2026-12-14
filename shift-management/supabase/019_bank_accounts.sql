-- =====================================================================
-- Shift Scheduler — migration 019: tài khoản ngân hàng của từng người
-- Chạy trong: Supabase Dashboard -> SQL Editor -> New query
-- Cần chạy 016_employment.sql trước. Chạy lại nhiều lần vẫn an toàn.
--
--   1. Bảng bank_accounts: mỗi người tối đa MỘT tài khoản ngân hàng, chỉ hai
--      thông tin: tên ngân hàng và số tài khoản. Ràng buộc check trùng với
--      validateBankInput (src/lib/bank.ts).
--   2. Xem: chính chủ, và admin (xem của mọi người — trang Ops). Nhân viên
--      không đọc được của nhau.
--   3. Sửa / thêm / xoá: CHỈ CHÍNH CHỦ, kể cả admin cũng không sửa được của
--      người khác. Chặn hai lớp: RLS (policy ghi không có ngoại lệ admin) và
--      trigger (từ chối có câu báo rõ, thay vì "0 dòng"). Không có phiên đăng
--      nhập (SQL Editor) thì không áp — quản trị database vốn làm được mọi thứ.
--   4. Nhật ký RIÊNG bank_account_logs: ghi mọi lần thêm / sửa / xoá, kèm giá
--      trị cũ và mới. Không ghi vào action_logs (Nhật ký chung): ai đăng nhập
--      cũng đọc được bảng đó, ghi vào là lộ số tài khoản. Nhật ký riêng theo
--      cùng luật xem với bảng chính: chính chủ xem của mình, admin xem tất
--      cả; không ai sửa / xoá / thêm dòng qua API — chỉ trigger ghi.
--   5. Người đã nghỉ (016): không đọc / ghi gì, như mọi bảng khác. Admin vẫn
--      xem được tài khoản của người đã nghỉ (ví dụ để trả lương lần cuối).
--
-- Không vào Realtime: trang Hồ sơ / Ops tự tải lại sau khi lưu.
-- =====================================================================

do $$
begin
  if to_regprocedure('public.is_active_member()') is null
     or to_regprocedure('public.reject_former_members()') is null
     or to_regprocedure('public.is_admin()') is null then
    raise exception 'Chạy 016_employment.sql trước migration này.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. BẢNG TÀI KHOẢN NGÂN HÀNG
-- ---------------------------------------------------------------------
-- Khoá chính là user_id: mỗi người một dòng, lưu lại là upsert.

create table if not exists public.bank_accounts (
  -- Trigger ở mục 3 từ chối khi khác auth.uid(); default để insert không
  -- cần gửi cột này.
  user_id        uuid primary key default auth.uid()
                 references public.profiles (id) on delete cascade,
  bank_name      text not null,
  account_number text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Ràng buộc viết riêng (drop rồi add) để chạy lại file là cập nhật được.
-- Tên ngân hàng: trigger cắt khoảng trắng hai đầu trước khi xét (như tên
-- giao diện của 017 — [[:space:]] chứ không btrim, xem ghi chú ở đó); điều
-- kiện cắt ở đây là lớp dự phòng khi trigger bị tắt.
alter table public.bank_accounts drop constraint if exists bank_accounts_bank_name_valid;
alter table public.bank_accounts add constraint bank_accounts_bank_name_valid
  check (
    bank_name = regexp_replace(bank_name, '^[[:space:]]+|[[:space:]]+$', '', 'g')
    and bank_name ~ '[^[:space:]]'
    and char_length(bank_name) between 1 and 60
  );

-- Số tài khoản: chỉ chữ số, 6–20 số. Trigger bỏ dấu cách / chấm / gạch mà
-- người dùng hay gõ khi chép ("0123 456 789", "0123-456-789") trước khi xét.
alter table public.bank_accounts drop constraint if exists bank_accounts_account_number_valid;
alter table public.bank_accounts add constraint bank_accounts_account_number_valid
  check (account_number ~ '^[0-9]{6,20}$');

-- ---------------------------------------------------------------------
-- 2. BẢNG NHẬT KÝ RIÊNG
-- ---------------------------------------------------------------------
-- user_id: tài khoản ngân hàng của ai (người xem được dòng này cùng admin).
-- actor_id: ai bấm lưu — luôn là chính chủ khi qua web / API; null là thao
-- tác không có phiên đăng nhập (SQL Editor).

create table if not exists public.bank_account_logs (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles (id) on delete cascade,
  actor_id           uuid references public.profiles (id) on delete set null,
  action             text not null,
  old_bank_name      text,
  old_account_number text,
  new_bank_name      text,
  new_account_number text,
  created_at         timestamptz not null default now()
);

alter table public.bank_account_logs drop constraint if exists bank_account_logs_action_valid;
alter table public.bank_account_logs add constraint bank_account_logs_action_valid
  check (action in ('created', 'updated', 'deleted'));

-- Đọc nhật ký của một người (trang Hồ sơ) và của mọi người (Ops), mới trước.
create index if not exists bank_account_logs_user_idx
  on public.bank_account_logs (user_id, created_at desc);
create index if not exists bank_account_logs_created_idx
  on public.bank_account_logs (created_at desc);

-- ---------------------------------------------------------------------
-- 3. LUẬT GHI (chỉ chính chủ)
-- ---------------------------------------------------------------------
-- RLS đã chỉ cho ghi dòng của mình; trigger thêm câu báo rõ ràng và khoá các
-- cột client không được đặt. Cột có default vẫn nhận giá trị client gửi, nên
-- mốc thời gian phải ghi đè ở đây.
--
-- Sửa dòng của người khác thì RLS (USING) lọc mất dòng đó trước khi trigger
-- chạy — Supabase trả 0 dòng, không lỗi. Riêng INSERT … ON CONFLICT (upsert)
-- với user_id của người khác thì trigger BEFORE INSERT chạy trước và từ chối
-- bằng câu dưới.

create or replace function public.enforce_bank_account_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  -- Xoá dây chuyền theo hồ sơ (người thao tác là quản trị database) — không
  -- xét; dòng hồ sơ đã mất.
  if v_me is not null then
    -- Chỉ chính chủ — KHÔNG có ngoại lệ cho admin.
    if (TG_OP = 'DELETE' and OLD.user_id is distinct from v_me)
       or (TG_OP <> 'DELETE' and NEW.user_id is distinct from v_me)
       or (TG_OP = 'UPDATE' and OLD.user_id is distinct from v_me) then
      raise exception 'Chỉ chủ tài khoản mới sửa được thông tin ngân hàng của mình.'
        using errcode = '42501';
    end if;
  end if;

  if TG_OP = 'DELETE' then
    return OLD;
  end if;

  if TG_OP = 'INSERT' then
    NEW.created_at := now();
  else
    NEW.created_at := OLD.created_at;
  end if;
  NEW.updated_at := now();

  -- [[:space:]] chứ không btrim(): btrim chỉ bỏ dấu cách (xem 017).
  NEW.bank_name      := regexp_replace(NEW.bank_name, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  NEW.account_number := regexp_replace(NEW.account_number, '[[:space:].-]', '', 'g');
  return NEW;
end;
$$;

-- Postgres chạy trigger theo thứ tự tên: active_members_guard (mục 5) đứng
-- trước bank_accounts_rules, nên người đã nghỉ bị từ chối trước tiên.
drop trigger if exists bank_accounts_rules on public.bank_accounts;
create trigger bank_accounts_rules
  before insert or update or delete on public.bank_accounts
  for each row execute function public.enforce_bank_account_rules();

-- ---------------------------------------------------------------------
-- 4. GHI NHẬT KÝ RIÊNG
-- ---------------------------------------------------------------------
-- security definer: nhân viên không có quyền INSERT vào bank_account_logs.
-- Một thao tác = một dòng; lưu lại đúng giá trị cũ (upsert không đổi gì) thì
-- không ghi.

create or replace function public.record_bank_account_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_OP = 'INSERT' then
    insert into public.bank_account_logs
      (user_id, actor_id, action, new_bank_name, new_account_number)
    values
      (NEW.user_id, auth.uid(), 'created', NEW.bank_name, NEW.account_number);
    return NEW;
  elsif TG_OP = 'UPDATE' then
    if NEW.bank_name is not distinct from OLD.bank_name
       and NEW.account_number is not distinct from OLD.account_number then
      return NEW;
    end if;
    insert into public.bank_account_logs
      (user_id, actor_id, action,
       old_bank_name, old_account_number, new_bank_name, new_account_number)
    values
      (NEW.user_id, auth.uid(), 'updated',
       OLD.bank_name, OLD.account_number, NEW.bank_name, NEW.account_number);
    return NEW;
  else
    -- Xoá dây chuyền khi xoá cả hồ sơ (xoá người dùng trong Supabase): hồ sơ
    -- đã mất, nhật ký của người đó cũng bị xoá theo — ghi thêm một dòng trỏ
    -- tới hồ sơ không còn thì vi phạm khoá ngoại, làm hỏng cả lệnh xoá.
    if not exists (select 1 from public.profiles p where p.id = OLD.user_id) then
      return OLD;
    end if;
    insert into public.bank_account_logs
      (user_id, actor_id, action, old_bank_name, old_account_number)
    values
      (OLD.user_id, auth.uid(), 'deleted', OLD.bank_name, OLD.account_number);
    return OLD;
  end if;
end;
$$;

drop trigger if exists bank_accounts_log on public.bank_accounts;
create trigger bank_accounts_log
  after insert or update or delete on public.bank_accounts
  for each row execute function public.record_bank_account_log();

-- ---------------------------------------------------------------------
-- 5. NGƯỜI ĐÃ NGHỈ (như 016, 017)
-- ---------------------------------------------------------------------

drop policy if exists "bank_accounts: active members only" on public.bank_accounts;
create policy "bank_accounts: active members only"
  on public.bank_accounts
  as restrictive for all to authenticated
  using ((select public.is_active_member()))
  with check ((select public.is_active_member()));

drop trigger if exists active_members_guard on public.bank_accounts;
create trigger active_members_guard
  before insert or update or delete on public.bank_accounts
  for each row execute function public.reject_former_members();

drop policy if exists "bank_account_logs: active members only" on public.bank_account_logs;
create policy "bank_account_logs: active members only"
  on public.bank_account_logs
  as restrictive for all to authenticated
  using ((select public.is_active_member()))
  with check ((select public.is_active_member()));

drop trigger if exists active_members_guard on public.bank_account_logs;
create trigger active_members_guard
  before insert or update or delete on public.bank_account_logs
  for each row execute function public.reject_former_members();

-- ---------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
-- Đọc: chính chủ hoặc admin. Ghi: CHỈ chính chủ (không có is_admin()).
-- `(select …)` để Postgres tính một lần mỗi truy vấn.

alter table public.bank_accounts enable row level security;

revoke all on public.bank_accounts from anon;
-- API không dùng tới các quyền này; TRUNCATE còn bỏ qua cả RLS lẫn trigger.
revoke truncate, references, trigger on public.bank_accounts from authenticated;
grant select, insert, update, delete on public.bank_accounts to authenticated;

drop policy if exists "bank_accounts: read own or admin" on public.bank_accounts;
create policy "bank_accounts: read own or admin"
  on public.bank_accounts for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "bank_accounts: insert own" on public.bank_accounts;
create policy "bank_accounts: insert own"
  on public.bank_accounts for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "bank_accounts: update own" on public.bank_accounts;
create policy "bank_accounts: update own"
  on public.bank_accounts for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "bank_accounts: delete own" on public.bank_accounts;
create policy "bank_accounts: delete own"
  on public.bank_accounts for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Nhật ký riêng: chỉ đọc, như action_logs (003). KHÔNG tạo policy
-- insert / update / delete — đây là chủ ý, đừng thêm vào.
alter table public.bank_account_logs enable row level security;

revoke all on public.bank_account_logs from anon;
revoke all on public.bank_account_logs from authenticated;
grant select on public.bank_account_logs to authenticated;

drop policy if exists "bank_account_logs: read own or admin" on public.bank_account_logs;
create policy "bank_account_logs: read own or admin"
  on public.bank_account_logs for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- ---------------------------------------------------------------------
-- 7. QUYỀN GỌI HÀM
-- ---------------------------------------------------------------------
-- Như 010: Supabase mặc định cho mọi người gọi hàm trong public qua
-- /rest/v1/rpc. Hàm trigger không cần ai gọi được.

revoke execute on function public.enforce_bank_account_rules() from public, anon, authenticated;
revoke execute on function public.record_bank_account_log() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. TỰ KIỂM TRA
-- ---------------------------------------------------------------------

do $$
begin
  assert (
    select c.relrowsecurity from pg_class c
    where c.oid = 'public.bank_accounts'::regclass
  ), 'bank_accounts chưa bật row level security';

  assert (
    select c.relrowsecurity from pg_class c
    where c.oid = 'public.bank_account_logs'::regclass
  ), 'bank_account_logs chưa bật row level security';

  assert not has_table_privilege('anon', 'public.bank_accounts', 'select'),
    'anon vẫn đọc được bank_accounts';
  assert not has_table_privilege('anon', 'public.bank_account_logs', 'select'),
    'anon vẫn đọc được bank_account_logs';

  assert not has_table_privilege('authenticated', 'public.bank_account_logs', 'insert'),
    'authenticated vẫn ghi được bank_account_logs';
  assert not has_table_privilege('authenticated', 'public.bank_account_logs', 'update'),
    'authenticated vẫn sửa được bank_account_logs';
  assert not has_table_privilege('authenticated', 'public.bank_account_logs', 'delete'),
    'authenticated vẫn xoá được bank_account_logs';

  assert not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'bank_account_logs'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and permissive = 'PERMISSIVE'
  ), 'bank_account_logs có policy ghi — không được có';

  -- Không policy ghi nào của bank_accounts được nhắc tới is_admin().
  assert not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'bank_accounts'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and permissive = 'PERMISSIVE'
      and (coalesce(qual, '') ilike '%is_admin%' or coalesce(with_check, '') ilike '%is_admin%')
  ), 'Có policy cho admin ghi bank_accounts — không được có';

  assert not has_function_privilege(
    'authenticated', 'public.enforce_bank_account_rules()', 'execute'
  ), 'authenticated vẫn gọi được enforce_bank_account_rules()';
  assert not has_function_privilege(
    'authenticated', 'public.record_bank_account_log()', 'execute'
  ), 'authenticated vẫn gọi được record_bank_account_log()';
end;
$$;

-- Kiểm tra (tuỳ chọn), đăng nhập bằng một admin rồi gọi qua API:
--   GET   /rest/v1/bank_accounts?select=*                -> của mọi người
--   POST  /rest/v1/bank_accounts {"user_id":"<người khác>", ...}
--         -> 403 "Chỉ chủ tài khoản mới sửa được thông tin ngân hàng của mình."
--   PATCH /rest/v1/bank_accounts?user_id=eq.<người khác>  -> 0 dòng (RLS lọc)
--   POST  /rest/v1/bank_account_logs {...}                -> 401/403 (không có quyền)
