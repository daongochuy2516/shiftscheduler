/**
 * Danh sách ngân hàng / ví nhận chuyển khoản ở Việt Nam, lấy từ danh sách
 * VietQR / NAPAS (https://api.vietqr.io/v2/banks, 78 mục, tháng 12/2026),
 * giữ nguyên thứ tự của nguồn (ngân hàng phổ biến trước). Khác nguồn một chỗ
 * có chủ ý: tên đầy đủ của GPB là tên mới NHNN đã duyệt (VietQR còn ghi tên
 * cũ "Dầu Khí Toàn Cầu") — sinh lại từ VietQR thì giữ lại chỗ này. Tên cũ
 * của các ngân hàng đã đổi tên nằm trong `aliases` để vẫn tìm được.
 *
 * `shortName` là giá trị được LƯU (cột `bank_accounts.bank_name`) và là
 * danh sách mà `supabase/020_bank_list.sql` cho phép — sửa danh sách thì
 * viết migration mới thay check `bank_accounts_bank_name_known` với cùng
 * danh sách, đừng sửa 020. Đổi `shortName` của một ngân hàng là dữ liệu cũ
 * mang tên cũ thành "không có trong danh sách".
 *
 * Tên ngân hàng là dữ liệu (tên riêng), không đi qua `t()`.
 */
export interface Bank {
  /** Mã VietQR (VCB, TCB, MB…). */
  code: string
  /** BIN của NAPAS — dùng cho VietQR. */
  bin: string
  /** Tên ngắn — giá trị được lưu. */
  shortName: string
  /** Tên đầy đủ. */
  name: string
  /** Tên cũ / tên gọi khác, chỉ để tìm. */
  aliases?: string
}

export const BANKS: readonly Bank[] = [
  { code: 'ICB', bin: '970415', shortName: 'VietinBank', name: 'Ngân hàng TMCP Công thương Việt Nam', aliases: 'ctg' },
  { code: 'VCB', bin: '970436', shortName: 'Vietcombank', name: 'Ngân hàng TMCP Ngoại Thương Việt Nam' },
  { code: 'BIDV', bin: '970418', shortName: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
  { code: 'VBA', bin: '970405', shortName: 'Agribank', name: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam' },
  { code: 'OCB', bin: '970448', shortName: 'OCB', name: 'Ngân hàng TMCP Phương Đông' },
  { code: 'MB', bin: '970422', shortName: 'MBBank', name: 'Ngân hàng TMCP Quân đội' },
  { code: 'TCB', bin: '970407', shortName: 'Techcombank', name: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
  { code: 'ACB', bin: '970416', shortName: 'ACB', name: 'Ngân hàng TMCP Á Châu' },
  { code: 'VPB', bin: '970432', shortName: 'VPBank', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
  { code: 'TPB', bin: '970423', shortName: 'TPBank', name: 'Ngân hàng TMCP Tiên Phong' },
  { code: 'STB', bin: '970403', shortName: 'Sacombank', name: 'Ngân hàng TMCP Sài Gòn Tài Lộc', aliases: 'sai gon thuong tin' },
  { code: 'HDB', bin: '970437', shortName: 'HDBank', name: 'Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh' },
  { code: 'VCCB', bin: '970454', shortName: 'VietCapitalBank', name: 'Ngân hàng TMCP Bản Việt', aliases: 'bvbank' },
  { code: 'SCB', bin: '970429', shortName: 'SCB', name: 'Ngân hàng TMCP Sài Gòn' },
  { code: 'VIB', bin: '970441', shortName: 'VIB', name: 'Ngân hàng TMCP Quốc tế Việt Nam' },
  { code: 'SHB', bin: '970443', shortName: 'SHB', name: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
  { code: 'EIB', bin: '970431', shortName: 'Eximbank', name: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam' },
  { code: 'MSB', bin: '970426', shortName: 'MSB', name: 'Ngân hàng TMCP Hàng Hải' },
  { code: 'CAKE', bin: '546034', shortName: 'CAKE', name: 'TMCP Việt Nam Thịnh Vượng - Ngân hàng số CAKE by VPBank' },
  { code: 'Ubank', bin: '546035', shortName: 'Ubank', name: 'TMCP Việt Nam Thịnh Vượng - Ngân hàng số Ubank by VPBank' },
  { code: 'VTLMONEY', bin: '971005', shortName: 'ViettelMoney', name: 'Tổng Công ty Dịch vụ số Viettel - Chi nhánh tập đoàn công nghiệp viễn thông Quân Đội', aliases: 'vi dien tu viettel pay' },
  { code: 'TIMO', bin: '963388', shortName: 'Timo', name: 'Ngân hàng số Timo by Ban Viet Bank (Timo by Ban Viet Bank)' },
  { code: 'VNPTMONEY', bin: '971011', shortName: 'VNPTMoney', name: 'Trung tâm dịch vụ tài chính số VNPT- Chi nhánh Tổng công ty truyền thông (VNPT Fintech)', aliases: 'vi dien tu vnpt pay' },
  { code: 'SGICB', bin: '970400', shortName: 'SaigonBank', name: 'Ngân hàng TMCP Sài Gòn Công Thương' },
  { code: 'BAB', bin: '970409', shortName: 'BacABank', name: 'Ngân hàng TMCP Bắc Á' },
  { code: 'PVCB', bin: '970412', shortName: 'PVcomBank', name: 'Ngân hàng TMCP Đại Chúng Việt Nam' },
  { code: 'PVDB', bin: '971133', shortName: 'PVcomBank Pay', name: 'Ngân hàng số PVcomBank' },
  { code: 'momo', bin: '971025', shortName: 'MoMo', name: 'CTCP Dịch Vụ Di Động Trực Tuyến', aliases: 'vi dien tu' },
  { code: 'MBV', bin: '970414', shortName: 'MBV', name: 'Ngân hàng TNHH MTV Việt Nam Hiện Đại', aliases: 'oceanbank' },
  { code: 'NCB', bin: '970419', shortName: 'NCB', name: 'Ngân hàng TMCP Quốc Dân' },
  { code: 'SHBVN', bin: '970424', shortName: 'ShinhanBank', name: 'Ngân hàng TNHH MTV Shinhan Việt Nam', aliases: 'shinhan' },
  { code: 'ABB', bin: '970425', shortName: 'ABBANK', name: 'Ngân hàng TMCP An Bình' },
  { code: 'VAB', bin: '970427', shortName: 'VietABank', name: 'Ngân hàng TMCP Việt Á' },
  { code: 'NAB', bin: '970428', shortName: 'NamABank', name: 'Ngân hàng TMCP Nam Á' },
  { code: 'PGB', bin: '970430', shortName: 'PGBank', name: 'Ngân hàng TMCP Thịnh vượng và Phát triển' },
  { code: 'VIETBANK', bin: '970433', shortName: 'VietBank', name: 'Ngân hàng TMCP Việt Nam Thương Tín' },
  { code: 'BVB', bin: '970438', shortName: 'BaoVietBank', name: 'Ngân hàng TMCP Bảo Việt' },
  { code: 'SEAB', bin: '970440', shortName: 'SeABank', name: 'Ngân hàng TMCP Đông Nam Á' },
  { code: 'COOPBANK', bin: '970446', shortName: 'COOPBANK', name: 'Ngân hàng Hợp tác xã Việt Nam' },
  { code: 'LPB', bin: '970449', shortName: 'LPBank', name: 'Ngân hàng TMCP Lộc Phát Việt Nam', aliases: 'lienvietpostbank lienviet lpbank' },
  { code: 'KLB', bin: '970452', shortName: 'KienLongBank', name: 'Ngân hàng TMCP Kiên Long' },
  { code: 'KBank', bin: '668888', shortName: 'KBank', name: 'Ngân hàng Đại chúng TNHH Kasikornbank', aliases: 'kasikorn' },
  { code: 'KEBHANAHN', bin: '970467', shortName: 'KEBHANAHN', name: 'Ngân hàng KEB Hana – Chi nhánh Hà Nội' },
  { code: 'CUBHCM', bin: '168999', shortName: 'CUBHCM', name: 'Ngân hàng Cathay United Bank – Chi nhánh Hồ Chí Minh' },
  { code: 'MAFC', bin: '977777', shortName: 'MAFC', name: 'Công ty Tài chính TNHH MTV Mirae Asset (Việt Nam)' },
  { code: 'TNEX', bin: '963326', shortName: 'TNEX', name: 'TNEX by MSB' },
  { code: 'ZALOPAY', bin: '971101', shortName: 'ZaloPay', name: 'Ví điện tử ZaloPay', aliases: 'vi dien tu' },
  { code: 'BAOKIM', bin: '971022', shortName: 'BaoKim', name: 'Công ty Cổ phần Thương mại Điện tử Bảo Kim' },
  { code: 'KEBHANAHCM', bin: '970466', shortName: 'KEBHanaHCM', name: 'Ngân hàng KEB Hana – Chi nhánh Thành phố Hồ Chí Minh' },
  { code: 'VBSP', bin: '999888', shortName: 'VBSP', name: 'Ngân hàng Chính sách Xã hội' },
  { code: 'MVAS', bin: '971032', shortName: 'MVAS', name: 'Trung tâm Dịch vụ số Mobifone – Chi nhánh Tổng Công ty viễn thông Mobifone' },
  { code: 'ICBC', bin: '963669', shortName: 'ICBC', name: 'Ngân hàng Công thương Trung Quốc – Chi nhánh thành phố Hà Nội' },
  { code: 'ESUN', bin: '963686', shortName: 'ESUN', name: 'Ngân hàng Thương mại TNHH E.SUN – Chi nhánh Đồng Nai (ESUNBANK)' },
  { code: 'BSP', bin: '970465', shortName: 'BSP', name: 'Ngân hàng SinoPac - Chi nhánh Thành phố Hồ Chí Minh' },
  { code: 'BOCHK', bin: '963688', shortName: 'BOCHK', name: 'Ngân hàng Bank of China (Hong Kong) Limited – Chi nhánh Hồ Chí Minh' },
  { code: 'BNP HN', bin: '963668', shortName: 'BNP HN', name: 'Ngân hàng BNP Paribas – Chi nhánh Hà Nội' },
  { code: 'BIDC', bin: '555666', shortName: 'BIDC', name: 'Ngân hàng Đầu Tư Và Phát Triển Campuchia - Chi nhánh Hà Nội' },
  { code: 'BNP HCM', bin: '963666', shortName: 'BNP HCM', name: 'Ngân hàng BNP Paribas – Chi nhánh Thành phố Hồ Chí Minh' },
  { code: 'VICASSO', bin: '971022', shortName: 'ViCasso', name: 'Ví Casso by Bảo Kim', aliases: 'vi dien tu' },
  { code: 'IVB', bin: '970434', shortName: 'IndovinaBank', name: 'Ngân hàng TNHH Indovina' },
  { code: 'CBB', bin: '970444', shortName: 'CBBank', name: 'Ngân hàng Thương mại trách nhiệm hữu hạn một thành viên Ngoại thương Công nghệ số (Vietcombank Neo Limited)', aliases: 'vcbneo vietcombank neo xay dung construction' },
  { code: 'CIMB', bin: '422589', shortName: 'CIMB', name: 'Ngân hàng TNHH MTV CIMB Việt Nam' },
  { code: 'DBS', bin: '796500', shortName: 'DBSBank', name: 'DBS Bank Ltd - Chi nhánh Thành phố Hồ Chí Minh' },
  { code: 'Vikki', bin: '970406', shortName: 'Vikki', name: 'Ngân hàng TNHH Một thành viên số Vikki', aliases: 'donga dong a' },
  { code: 'GPB', bin: '970408', shortName: 'GPBank', name: 'Ngân hàng TM TNHH MTV Kỷ Nguyên Thịnh Vượng', aliases: 'dau khi toan cau' },
  { code: 'HLBVN', bin: '970442', shortName: 'HongLeong', name: 'Ngân hàng TNHH MTV Hong Leong Việt Nam' },
  { code: 'HSBC', bin: '458761', shortName: 'HSBC', name: 'Ngân hàng TNHH MTV HSBC (Việt Nam)' },
  { code: 'IBK - HN', bin: '970455', shortName: 'IBKHN', name: 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh Hà Nội' },
  { code: 'IBK - HCM', bin: '970456', shortName: 'IBKHCM', name: 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh TP. Hồ Chí Minh' },
  { code: 'CITIBANK', bin: '533948', shortName: 'Citibank', name: 'Ngân hàng Citibank, N.A. - Chi nhánh Hà Nội' },
  { code: 'NHB HN', bin: '801011', shortName: 'Nonghyup', name: 'Ngân hàng Nonghyup - Chi nhánh Hà Nội' },
  { code: 'PBVN', bin: '970439', shortName: 'PublicBank', name: 'Ngân hàng TNHH MTV Public Việt Nam' },
  { code: 'SCVN', bin: '970410', shortName: 'StandardChartered', name: 'Ngân hàng TNHH MTV Standard Chartered Bank Việt Nam' },
  { code: 'UOB', bin: '970458', shortName: 'UnitedOverseas', name: 'Ngân hàng United Overseas - Chi nhánh TP. Hồ Chí Minh' },
  { code: 'VRB', bin: '970421', shortName: 'VRB', name: 'Ngân hàng Liên doanh Việt - Nga' },
  { code: 'WVN', bin: '970457', shortName: 'Woori', name: 'Ngân hàng TNHH MTV Woori Việt Nam', aliases: 'woori' },
  { code: 'KBHN', bin: '970462', shortName: 'KookminHN', name: 'Ngân hàng Kookmin - Chi nhánh Hà Nội' },
  { code: 'KBHCM', bin: '970463', shortName: 'KookminHCM', name: 'Ngân hàng Kookmin - Chi nhánh Thành phố Hồ Chí Minh' },
]
