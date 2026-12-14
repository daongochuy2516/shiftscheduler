/**
 * Mã VietQR để chuyển khoản tới một tài khoản ngân hàng (thẻ Ngân hàng ở
 * Hồ sơ và tab Ngân hàng của Ops).
 *
 * Hai nguồn, theo thứ tự: ảnh của SePay (`qr.sepay.vn`, có logo VietQR ở
 * giữa), và khi SePay lỗi / không nhận ngân hàng đó / quá lâu / offline thì
 * tự dựng chuỗi VietQR (chuẩn EMVCo của NAPAS) ngay trên máy. Đã giải mã ảnh
 * của SePay để đối chiếu: hai chuỗi giống hệt nhau trừ trường 01 — SePay ghi
 * "12" (mã động), bản này ghi "11" (mã tĩnh: dùng lại nhiều lần, không số
 * tiền — đúng loại app ngân hàng tự tạo cho "QR nhận tiền").
 *
 * Mã là loại tĩnh (không số tiền, không nội dung): người quét tự nhập.
 */

/** SePay chỉ nhận số tài khoản tối đa 19 ký tự; dài hơn thì đi thẳng bản tự dựng. */
const SEPAY_ACC_MAX = 19

/**
 * Ảnh QR của SePay. Gửi BIN chứ không gửi tên ngắn: BIN là thứ được mã hoá
 * vào QR và không đổi khi ngân hàng đổi tên (GPBank, Sacombank…). Ngân hàng
 * SePay không hỗ trợ thì nó trả trang HTML kèm HTTP 200 — `<img>` không giải
 * mã được nên vẫn rơi vào `onError`.
 */
export function sepayQrUrl(
  bin: string,
  accountNumber: string,
  /**
   * Không truyền: chỉ mã + logo V ở giữa, 360×360 (ảnh nhỏ cạnh thông tin).
   * `compact`: khung VietQR có logo NAPAS 247 + logo ngân hàng, kèm
   * `showinfo=true` + `fullacc=true` — chân ảnh ghi "Số TK: <số đầy đủ>" (thiếu
   * `fullacc` thì SePay che giữa số) và tên đầy đủ của ngân hàng. Ảnh thành
   * 540×633 (`SEPAY_COMPACT_SIZE`), không còn vuông.
   */
  template?: 'compact',
): string | null {
  if (accountNumber.length > SEPAY_ACC_MAX) return null
  const url = `https://qr.sepay.vn/img?acc=${encodeURIComponent(accountNumber)}&bank=${encodeURIComponent(bin)}`
  return template === 'compact' ? `${url}&template=compact&showinfo=true&fullacc=true` : url
}

/** Kích thước ảnh `compact` + `showinfo` của SePay — khung giữ đúng tỉ lệ trước khi ảnh về. */
export const SEPAY_COMPACT_SIZE = { width: 540, height: 633 } as const

/** Một trường EMVCo: id 2 số + độ dài 2 số + giá trị. */
function field(id: string, value: string): string {
  return id + String(value.length).padStart(2, '0') + value
}

/** CRC-16/CCITT-FALSE (đa thức 0x1021, khởi tạo 0xFFFF) — trường 63 của EMVCo. */
function crc16(text: string): string {
  let crc = 0xffff
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1
    }
    crc &= 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/**
 * Chuỗi VietQR tĩnh chuyển tới tài khoản (dịch vụ `QRIBFTTA`), đúng như
 * NAPAS quy định:
 *   00 phiên bản "01" · 01 "11" = mã tĩnh ·
 *   38 thông tin người nhận { 00 GUID NAPAS "A000000727" ·
 *                             01 { 00 BIN ngân hàng · 01 số tài khoản } ·
 *                             02 "QRIBFTTA" } ·
 *   53 tiền tệ "704" (VND) · 58 quốc gia "VN" · 63 CRC (tính trên cả "6304").
 * Số tài khoản chỉ là chữ số (database chặn), nên độ dài theo ký tự = theo byte.
 */
export function vietQrPayload(bin: string, accountNumber: string): string {
  const beneficiary = field('00', bin) + field('01', accountNumber)
  const merchant = field('00', 'A000000727') + field('01', beneficiary) + field('02', 'QRIBFTTA')
  const body =
    field('00', '01') + field('01', '11') + field('38', merchant) + field('53', '704') + field('58', 'VN') + '6304'
  return body + crc16(body)
}
