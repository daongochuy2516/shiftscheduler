-- =====================================================================
-- Shift Scheduler — migration 018: hiệu ứng kính cho giao diện đã lưu
-- Chạy trong: Supabase Dashboard -> SQL Editor -> New query
-- Cần chạy 017_theme_presets.sql trước. Chạy lại nhiều lần vẫn an toàn.
--
-- Mỗi giao diện gradient đã lưu có thêm một lựa chọn bật / tắt "Hiệu ứng
-- kính" (liquid glass): header, thẻ, hộp thoại, menu trong mờ và làm mờ phần
-- phía sau. Mặc định tắt — làm mờ tốn GPU, người dùng tự bật.
--
--   1. Cột theme_presets.glass (boolean, not null, mặc định false). Giao diện
--      đã lưu trước đó thành "không kính".
--
-- Không cần gì thêm:
--   - Quyền: 017 grant theo bảng (không theo cột), cột mới tự đọc / ghi được
--     qua API như các cột khác, RLS vẫn chỉ cho chủ sở hữu.
--   - Trigger enforce_theme_preset_rules (017) không xét cột này; sửa riêng
--     glass vẫn qua trigger nên updated_at đổi — máy khác biết bản lưu đã cũ.
--   - Không vào nhật ký, không vào Realtime, như cả bảng.
--
-- Chưa chạy file này: app đọc glass là false, không gửi cột lên, và ẩn ô
-- "Hiệu ứng kính" trong trình chỉnh giao diện.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('public.theme_presets') is null then
    raise exception 'Chạy 017_theme_presets.sql trước migration này.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. CỘT
-- ---------------------------------------------------------------------

alter table public.theme_presets
  add column if not exists glass boolean not null default false;

comment on column public.theme_presets.glass is
  'Hiệu ứng kính (liquid glass): bề mặt trong mờ, làm mờ phía sau. Mặc định tắt.';

-- ---------------------------------------------------------------------
-- 2. TỰ KIỂM TRA
-- ---------------------------------------------------------------------

do $$
begin
  assert exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'theme_presets'
      and column_name = 'glass'
      and data_type = 'boolean'
      and is_nullable = 'NO'
  ), 'theme_presets.glass chưa có hoặc sai kiểu';

  assert has_column_privilege('authenticated', 'public.theme_presets', 'glass', 'select')
     and has_column_privilege('authenticated', 'public.theme_presets', 'glass', 'insert')
     and has_column_privilege('authenticated', 'public.theme_presets', 'glass', 'update'),
    'authenticated không đọc / ghi được theme_presets.glass';

  assert not has_column_privilege('anon', 'public.theme_presets', 'glass', 'select'),
    'anon đọc được theme_presets.glass';
end;
$$;

commit;
