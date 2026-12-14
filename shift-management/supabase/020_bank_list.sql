-- =====================================================================
-- Shift Scheduler — migration 020: tên ngân hàng phải nằm trong danh sách
-- Chạy trong: Supabase Dashboard -> SQL Editor -> New query
-- Cần chạy 019_bank_accounts.sql trước. Chạy lại nhiều lần vẫn an toàn.
--
-- Từ đây tên ngân hàng không gõ tự do nữa: web chỉ cho chọn trong danh sách
-- ngân hàng / ví của VietQR (NAPAS), và database chỉ nhận đúng các tên đó.
-- Giá trị lưu là tên ngắn (`shortName`: "Vietcombank", "MBBank"…) — danh
-- sách trùng từng chữ với BANKS trong src/lib/bankList.ts.
--
-- Đổi danh sách (ngân hàng mới, đổi tên): viết migration mới drop / add lại
-- check bank_accounts_bank_name_known với danh sách mới, và sửa bankList.ts
-- cùng lúc. Đừng sửa file này sau khi đã chạy.
--
-- Ràng buộc được kiểm cho CẢ BẢNG ngay khi chạy: còn dòng nào có tên
-- ngoài danh sách (gõ tay trước khi có 020) thì file dừng ở lệnh add
-- constraint với "check constraint ... is violated by some row" và không đổi
-- gì — chính chủ chọn lại ngân hàng trên web (web chỉ cho chọn trong danh
-- sách), hoặc xoá dòng đó, rồi chạy lại.
-- =====================================================================

do $$
begin
  if to_regclass('public.bank_accounts') is null then
    raise exception 'Chạy 019_bank_accounts.sql trước migration này.';
  end if;
end;
$$;

alter table public.bank_accounts drop constraint if exists bank_accounts_bank_name_known;
alter table public.bank_accounts add constraint bank_accounts_bank_name_known
  check (bank_name in (
    'VietinBank',
    'Vietcombank',
    'BIDV',
    'Agribank',
    'OCB',
    'MBBank',
    'Techcombank',
    'ACB',
    'VPBank',
    'TPBank',
    'Sacombank',
    'HDBank',
    'VietCapitalBank',
    'SCB',
    'VIB',
    'SHB',
    'Eximbank',
    'MSB',
    'CAKE',
    'Ubank',
    'ViettelMoney',
    'Timo',
    'VNPTMoney',
    'SaigonBank',
    'BacABank',
    'PVcomBank',
    'PVcomBank Pay',
    'MoMo',
    'MBV',
    'NCB',
    'ShinhanBank',
    'ABBANK',
    'VietABank',
    'NamABank',
    'PGBank',
    'VietBank',
    'BaoVietBank',
    'SeABank',
    'COOPBANK',
    'LPBank',
    'KienLongBank',
    'KBank',
    'KEBHANAHN',
    'CUBHCM',
    'MAFC',
    'TNEX',
    'ZaloPay',
    'BaoKim',
    'KEBHanaHCM',
    'VBSP',
    'MVAS',
    'ICBC',
    'ESUN',
    'BSP',
    'BOCHK',
    'BNP HN',
    'BIDC',
    'BNP HCM',
    'ViCasso',
    'IndovinaBank',
    'CBBank',
    'CIMB',
    'DBSBank',
    'Vikki',
    'GPBank',
    'HongLeong',
    'HSBC',
    'IBKHN',
    'IBKHCM',
    'Citibank',
    'Nonghyup',
    'PublicBank',
    'StandardChartered',
    'UnitedOverseas',
    'VRB',
    'Woori',
    'KookminHN',
    'KookminHCM'
  ));

-- ---------------------------------------------------------------------
-- Tự kiểm tra
-- ---------------------------------------------------------------------
do $$
begin
  assert exists (
    select 1 from pg_constraint
    where conname = 'bank_accounts_bank_name_known'
      and conrelid = 'public.bank_accounts'::regclass
      and convalidated
  ), 'Thiếu check bank_accounts_bank_name_known (hoặc chưa được kiểm cho cả bảng)';
end;
$$;
