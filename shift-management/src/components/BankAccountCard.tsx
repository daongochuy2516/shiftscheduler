import { useId, useState, type FormEvent } from 'react'
import { ChevronDown, History, Landmark } from 'lucide-react'
import type { BankAccount, BankAccountInput, UUID } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { useNotify } from '../notifications/NotificationContext'
import { useBankAccounts } from '../data/useBankAccounts'
import {
  ACCOUNT_NUMBER_MAX,
  ACCOUNT_NUMBER_MIN,
  findBank,
  formatBankTime,
  guessBank,
  normalizeBankInput,
  validateBankInput,
  type BankInputErrors,
} from '../lib/bank'
import { BankLogList, BankName, BankNotInstalled, CopyNumberButton } from './BankParts'
import { BankSelect } from './BankSelect'
import { BankQr } from './BankQr'
import { LoadError } from './LoadError'
import { useUrlParams } from '../lib/urlParams'
import { useCanonicalParams } from '../lib/canonicalParams'
import { useTwoStep } from './useTwoStep'

const inputClass =
  'glass-field w-full min-h-11 sm:min-h-0 rounded-md border bg-white px-2.5 py-1.5 text-base sm:text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:ring-2'
const okBorder = 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20'
const errBorder = 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'

/**
 * Tài khoản ngân hàng của CHÍNH người đang đăng nhập (019), trên trang Hồ sơ:
 * xem, thêm / sửa, xoá, và nhật ký riêng của các lần thay đổi. Chỉ hai thông
 * tin: ngân hàng và số tài khoản. Chỉ chính chủ sửa được — database chặn cả
 * admin — nên ở đây không bao giờ nhận id của người khác.
 *
 * Kết quả lưu báo qua thông báo nhưng KHÔNG kèm số tài khoản: thông báo được
 * lưu lại trên máy (localStorage).
 */
export function BankAccountCard({ userId }: { userId: UUID }) {
  const { t } = useI18n()
  const notify = useNotify()
  const bank = useBankAccounts(userId, userId)
  const account = bank.accounts.find((a) => a.user_id === userId) ?? null
  const [editing, setEditing] = useState(false)
  const historyId = useId()

  // Lịch sử gập sẵn; mở thì nằm trên URL (`bankLog=1`) như mọi "dòng đang
  // mở" khác — copy link là mở đúng như đang thấy (lịch sử của người mở).
  const [params, updateParams] = useUrlParams()
  const ready = bank.installed && !bank.loading && !bank.error
  const hasHistory = ready && bank.logs.length > 0
  const historyOpen = hasHistory && params.get('bankLog') === '1'
  // Giá trị lạ, hay chưa có lịch sử nào để mở → gỡ khỏi URL. Chờ tải xong
  // mới quyết, khỏi gỡ mất khi đang tải.
  useCanonicalParams(ready ? { bankLog: historyOpen ? '1' : null } : null)

  return (
    <section
      aria-labelledby="bank-title"
      className="overflow-hidden rounded-xl glass bg-white shadow-sm ring-1 ring-slate-900/5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-3">
        <h2
          id="bank-title"
          className="flex min-w-0 flex-1 items-center gap-2 font-medium text-slate-900"
        >
          <Landmark className="h-4.5 w-4.5 shrink-0 text-slate-400" />
          {t('bank.title')}
        </h2>
        {/* Xoá nằm trong form Sửa: một nút ở đầu thẻ, khỏi bấm nhầm. */}
        {account && !editing && bank.installed && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="glass-btn min-h-11 shrink-0 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 sm:min-h-0 sm:py-1"
          >
            {t('bank.edit')}
          </button>
        )}
      </div>

      <div className="px-4 py-3">
        {bank.loading ? (
          <div aria-busy="true" className="space-y-2">
            <div className="h-4 w-40 rounded bg-slate-100" />
            <div className="h-4 w-56 rounded bg-slate-100" />
          </div>
        ) : bank.error ? (
          <LoadError message={bank.error} />
        ) : !bank.installed ? (
          <BankNotInstalled />
        ) : editing ? (
          <BankForm
            initial={account}
            onCancel={() => setEditing(false)}
            onSave={async (input) => {
              try {
                await bank.save(input)
                notify.success('notif.bank.saved')
                setEditing(false)
              } catch (err) {
                // Lỗi giữ form mở để sửa lại.
                notify.error('notif.bank.saveFailed', err)
              }
            }}
            onDelete={
              account
                ? async () => {
                    try {
                      await bank.remove()
                      notify.success('notif.bank.deleted')
                      setEditing(false)
                    } catch (err) {
                      notify.error('notif.bank.deleteFailed', err)
                    }
                  }
                : undefined
            }
          />
        ) : account ? (
          <BankDetails account={account} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-slate-500">{t('bank.none')}</span>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="min-h-11 rounded-md btn-gradient bg-indigo-600 px-3 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 sm:min-h-0 sm:py-1.5"
            >
              {t('bank.add')}
            </button>
          </div>
        )}
      </div>

      {/* Lịch sử: một dòng gập ở cuối thẻ — hiếm khi cần xem, không chiếm
          chỗ của thông tin chính. Đang sửa thì ẩn để form gọn. */}
      {hasHistory && !editing && (
        <div className="border-t border-slate-100">
          <button
            type="button"
            aria-expanded={historyOpen}
            aria-controls={historyId}
            onClick={() => updateParams({ bankLog: historyOpen ? null : '1' })}
            className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-left text-sm text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 sm:min-h-10"
          >
            <span className="flex items-center gap-2">
              <History className="h-4 w-4 shrink-0 text-slate-400" />
              {t('bank.historyToggle', { count: bank.logs.length })}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-180 ease-(--ease-app) motion-reduce:transition-none ${
                historyOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {/* Xổ xuống / thu lại bằng grid-rows 0fr ↔ 1fr (như mục của trang
              Hướng dẫn): chiều cao chạy theo đúng nội dung, không đo bằng JS.
              Luôn vẽ sẵn; lúc thu thì `inert` để Tab / trình đọc màn hình
              không lọt vào phần ẩn. */}
          <div
            className={`grid transition-[grid-template-rows] duration-180 ease-(--ease-app) motion-reduce:transition-none ${
              historyOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
            }`}
          >
            <div className="min-h-0 overflow-hidden">
              <div
                id={historyId}
                inert={!historyOpen}
                className={`border-t border-slate-100 transition duration-150 ease-(--ease-app) motion-reduce:transition-none ${
                  historyOpen ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
                }`}
              >
                <div className="max-h-80 overflow-y-auto">
                  <BankLogList logs={bank.logs} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function BankDetails({ account }: { account: BankAccount }) {
  // QR bên phải từ 640px; dưới mốc thì xuống dưới và to hơn — trên điện thoại
  // thường là đưa màn hình cho người khác quét, cạnh thông tin thì quá nhỏ.
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1">
        <BankInfo account={account} />
      </div>
      <BankQr
        bankName={account.bank_name}
        accountNumber={account.account_number}
        caption
        // Thẻ ở Hồ sơ luôn là tài khoản của chính mình: ảnh được lưu trên máy.
        cache
        className="w-44 self-center sm:w-36 sm:self-start"
      />
    </div>
  )
}

function BankInfo({ account }: { account: BankAccount }) {
  const { t } = useI18n()
  return (
    <div>
      <dl className="space-y-2 text-sm">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-4">
          <dt className="text-slate-500 sm:w-40 sm:shrink-0">{t('bank.bankName')}</dt>
          <dd className="min-w-0">
            <BankName value={account.bank_name} />
          </dd>
        </div>
        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-4">
          <dt className="text-slate-500 sm:w-40 sm:shrink-0">{t('bank.accountNumber')}</dt>
          <dd className="flex min-w-0 items-center gap-1">
            <span className="break-all text-slate-900 tabular-nums select-text">
              {account.account_number}
            </span>
            <CopyNumberButton text={account.account_number} />
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-slate-500 tabular-nums">
        {t('bank.updatedAt', { date: formatBankTime(account.updated_at) })}
      </p>
    </div>
  )
}

function BankForm({
  initial,
  onCancel,
  onSave,
  onDelete,
}: {
  initial: BankAccount | null
  onCancel: () => void
  onSave: (input: BankAccountInput) => Promise<void>
  /** Có khi đang sửa tài khoản đã lưu: nút Xoá nằm ở chân form. */
  onDelete?: () => Promise<void>
}) {
  const { t } = useI18n()
  const [deleting, setDeleting] = useState(false)
  // Hai lần bấm, như Đăng xuất: lỡ tay một lần là mất thông tin.
  const removeStep = useTwoStep(() => {
    if (!onDelete) return
    setDeleting(true)
    void onDelete().finally(() => setDeleting(false))
  })
  // Tên gõ tay trước khi có danh sách (020): đoán sẵn nếu khớp hẳn một
  // ngân hàng ("MB Bank" → MBBank), không thì để trống và nhắc chọn lại.
  const legacy =
    initial && !findBank(initial.bank_name) ? initial.bank_name : null
  const [guessed] = useState(() =>
    legacy === null ? null : (guessBank(legacy)?.shortName ?? null),
  )
  const [bankName, setBankName] = useState(
    initial ? (legacy === null ? initial.bank_name : (guessed ?? '')) : '',
  )
  const [number, setNumber] = useState(initial?.account_number ?? '')
  const [errors, setErrors] = useState<BankInputErrors>({})
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const input = normalizeBankInput({ bank_name: bankName, account_number: number })
    const found = validateBankInput(input)
    setErrors(found)
    if (found.bank_name || found.account_number) return
    setSaving(true)
    try {
      await onSave(input)
    } finally {
      setSaving(false)
    }
  }

  // Nhắc về tên gõ tay cũ chỉ khi ô còn trống, hoặc còn đúng ngân hàng
  // đoán sẵn (để người dùng kiểm lại); đã chọn ngân hàng khác thì thôi.
  const legacyHint =
    legacy === null || errors.bank_name
      ? null
      : bankName === ''
        ? t('bank.legacyName', { name: legacy })
        : bankName === guessed
          ? t('bank.legacyGuessed', { name: legacy, bank: bankName })
          : null
  const bankError =
    errors.bank_name === 'required'
      ? t('bank.errBankRequired')
      : errors.bank_name
        ? t('bank.errBankUnknown')
        : null
  const numberError =
    errors.account_number === 'required'
      ? t('bank.errNumberRequired')
      : errors.account_number
        ? t('bank.errNumberFormat', {
            min: ACCOUNT_NUMBER_MIN,
            max: ACCOUNT_NUMBER_MAX,
          })
        : null

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="bank-name" className="mb-1 block text-xs font-medium text-slate-600">
            {t('bank.bankName')}
          </label>
          <BankSelect
            id="bank-name"
            className={`${inputClass} ${bankError ? errBorder : okBorder}`}
            value={bankName}
            invalid={bankError !== null}
            describedBy={bankError ? 'bank-name-error' : legacyHint ? 'bank-name-legacy' : undefined}
            disabled={saving || deleting}
            onChange={(next) => {
              setBankName(next)
              setErrors((prev) => ({ ...prev, bank_name: undefined }))
            }}
          />
          {legacyHint && (
            <p id="bank-name-legacy" className="mt-1 text-xs text-amber-700 select-text">
              {legacyHint}
            </p>
          )}
          {bankError && (
            <p id="bank-name-error" className="mt-1 text-xs text-rose-600">
              {bankError}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="bank-number" className="mb-1 block text-xs font-medium text-slate-600">
            {t('bank.accountNumber')}
          </label>
          <input
            id="bank-number"
            className={`${inputClass} tabular-nums ${numberError ? errBorder : okBorder}`}
            value={number}
            inputMode="numeric"
            autoComplete="off"
            maxLength={ACCOUNT_NUMBER_MAX + 20}
            placeholder={t('bank.accountNumberPlaceholder')}
            aria-invalid={numberError ? true : undefined}
            onChange={(e) => {
              setNumber(e.target.value)
              setErrors((prev) => ({ ...prev, account_number: undefined }))
            }}
          />
          {numberError && <p className="mt-1 text-xs text-rose-600">{numberError}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {onDelete && (
          <button
            type="button"
            onClick={removeStep.press}
            disabled={saving || deleting}
            className={`min-h-11 rounded-md px-3 text-sm font-medium transition disabled:opacity-60 sm:min-h-0 sm:py-1.5 ${
              removeStep.armed
                ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
                : 'text-slate-600 hover:bg-rose-50 hover:text-rose-600'
            }`}
          >
            {removeStep.armed ? t('bank.deleteAgain') : t('bank.delete')}
          </button>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={onCancel}
          disabled={saving || deleting}
          className="glass-btn min-h-11 rounded-md px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:opacity-60 sm:min-h-0 sm:py-1.5"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          disabled={saving || deleting}
          className="min-h-11 rounded-md btn-gradient bg-indigo-600 px-3 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:py-1.5"
        >
          {saving ? t('common.saving') : t('bank.save')}
        </button>
      </div>
    </form>
  )
}
