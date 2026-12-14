import { format } from 'date-fns'
import type { BankAccountInput } from '../types'
import { BANKS, type Bank } from './bankList'

/**
 * Luật của tài khoản ngân hàng (019, 020) — bản sao phía client của các
 * `check` và trigger trong `supabase/019_bank_accounts.sql` và
 * `020_bank_list.sql`. Sửa luật thì sửa cả SQL, file này và bản mock
 * (`mockBackend.ts` dùng chung file này).
 */

export const BANK_NAME_MAX = 60
export const ACCOUNT_NUMBER_MIN = 6
export const ACCOUNT_NUMBER_MAX = 20

/** Nhật ký riêng: tải tối đa ngần này dòng, mới trước. */
export const BANK_LOG_LIMIT = 200

/**
 * Câu báo khi ghi tài khoản ngân hàng của người khác — trùng từng chữ với
 * trigger `enforce_bank_account_rules()` và bản mock.
 */
export const BANK_OWNER_ONLY_MESSAGE =
  'Chỉ chủ tài khoản mới sửa được thông tin ngân hàng của mình.'

/**
 * Như trigger: cắt khoảng trắng hai đầu tên ngân hàng, bỏ dấu cách / chấm /
 * gạch trong số tài khoản ("0123 456-789" → "0123456789").
 */
export function normalizeBankInput(input: BankAccountInput): BankAccountInput {
  return {
    bank_name: input.bank_name.trim(),
    account_number: input.account_number.replace(/[\s.-]/g, ''),
  }
}

/** `dd/MM/yyyy HH:mm` theo giờ máy — giống nhau ở cả hai ngôn ngữ. */
export function formatBankTime(iso: string): string {
  return format(new Date(iso), 'dd/MM/yyyy HH:mm')
}

// ---- danh sách ngân hàng (020) ----

const BY_SHORT_NAME = new Map(BANKS.map((b) => [b.shortName, b]))

/** Ngân hàng có đúng tên đã lưu (`shortName`), hoặc `null` nếu không có trong danh sách. */
export function findBank(bankName: string): Bank | null {
  return BY_SHORT_NAME.get(bankName) ?? null
}

/** So chữ không dấu, không phân biệt hoa thường: gõ "ngoai thuong" ra Vietcombank. */
function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
}

/** Bỏ mọi thứ không phải chữ / số: "MB Bank", "mb-bank" và "MBBank" là một. */
function compact(s: string): string {
  return fold(s).replace(/[^a-z0-9]/g, '')
}

const SEARCH_INDEX = BANKS.map((bank) => {
  const fields = [bank.shortName, bank.code, bank.name, bank.aliases ?? '']
  return {
    bank,
    // Từng từ (không dấu) của mọi phần, cộng bản liền chữ của tên ngắn / mã:
    // "vp" khớp đầu "vpbank", "ibkhn" khớp mã "IBK - HN".
    words: [
      ...fold(fields.join(' ')).split(/[^a-z0-9]+/).filter(Boolean),
      compact(bank.shortName),
      compact(bank.code),
    ],
    short: compact(bank.shortName),
    code: compact(bank.code),
  }
})

/**
 * Lọc danh sách theo chữ gõ (không dấu): mỗi từ gõ phải là ĐẦU một từ trong
 * tên ngắn, mã, tên đầy đủ hoặc tên cũ — hoặc, từ 3 ký tự, nằm đâu đó trong
 * tên ngắn ("combank" → Vietcombank). Khớp giữa chữ của tên đầy đủ thì
 * không: "vp" không được ra "…MTV Public…". Gõ liền hay cách ("vp bank",
 * "vpbank") như nhau. Xếp trước những ngân hàng có tên ngắn / mã bắt đầu bằng
 * chữ gõ, còn lại giữ thứ tự gốc (phổ biến trước). Ô trống → cả danh sách.
 */
export function searchBanks(query: string): readonly Bank[] {
  const tokens = fold(query).split(/[^a-z0-9]+/).filter(Boolean)
  if (tokens.length === 0) return BANKS
  const joined = tokens.join('')
  const matches = (e: (typeof SEARCH_INDEX)[number]) =>
    tokens.every(
      (t) =>
        e.words.some((w) => w.startsWith(t)) ||
        (t.length >= 3 && e.short.includes(t)),
    ) ||
    (tokens.length > 1 && e.words.some((w) => w.startsWith(joined)))
  const rank = (e: (typeof SEARCH_INDEX)[number]) =>
    e.code === joined || e.short === joined
      ? 0
      : e.short.startsWith(joined) || e.code.startsWith(joined)
        ? 1
        : 2
  return SEARCH_INDEX.filter(matches)
    .map((e, i) => ({ e, i, r: rank(e) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ e }) => e.bank)
}

/**
 * Đoán ngân hàng từ tên gõ tay trước khi có danh sách ("MB Bank",
 * "vietcombank "): khớp nguyên tên ngắn / mã / tên đầy đủ sau khi bỏ dấu và
 * ký tự lạ. Chỉ để điền sẵn ô chọn — người dùng vẫn phải bấm Lưu.
 */
export function guessBank(text: string): Bank | null {
  const key = compact(text)
  if (!key) return null
  return (
    SEARCH_INDEX.find(
      (e) => e.short === key || e.code === key || compact(e.bank.name) === key,
    )?.bank ?? null
  )
}

export type BankFieldError = 'required' | 'tooLong' | 'unknown' | 'format'

export interface BankInputErrors {
  bank_name?: BankFieldError
  account_number?: BankFieldError
}

/**
 * Lỗi từng ô của dữ liệu ĐÃ chuẩn hoá (`normalizeBankInput`). Rỗng = hợp lệ,
 * khớp các `check` của 019 và 020.
 */
export function validateBankInput(input: BankAccountInput): BankInputErrors {
  const errors: BankInputErrors = {}
  // char_length của Postgres đếm theo ký tự (code point), không theo UTF-16.
  const nameLength = [...input.bank_name].length
  if (nameLength === 0) errors.bank_name = 'required'
  else if (nameLength > BANK_NAME_MAX) errors.bank_name = 'tooLong'
  // 020: chỉ nhận ngân hàng trong danh sách.
  else if (!findBank(input.bank_name)) errors.bank_name = 'unknown'

  if (input.account_number === '') errors.account_number = 'required'
  else if (
    !new RegExp(`^[0-9]{${ACCOUNT_NUMBER_MIN},${ACCOUNT_NUMBER_MAX}}$`).test(
      input.account_number,
    )
  ) {
    errors.account_number = 'format'
  }
  return errors
}
