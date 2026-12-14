import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, History, Landmark, Lock, ShieldAlert, UserCog, Users } from 'lucide-react'
import type { Account, ProfileInput } from '../types'
import type { TranslationKey } from '../i18n/translations'
import { useAuth } from '../auth/AuthContext'
import { useSchedule } from '../data/ScheduleContext'
import { useAccounts } from '../data/useAccounts'
import { useBankAccounts } from '../data/useBankAccounts'
import { useI18n } from '../i18n/I18nContext'
import { useNotify } from '../notifications/NotificationContext'
import { isListed } from '../lib/profiles'
import { hasLeft, todayKey } from '../lib/employment'
import { formatDateText } from '../lib/dateText'
import { formatBankTime } from '../lib/bank'
import { useUrlParams } from '../lib/urlParams'
import { useCanonicalParams } from '../lib/canonicalParams'
import { Avatar } from '../components/Avatar'
import { DateInput } from '../components/DateInput'
import { GridSkeleton, PageSkeleton } from '../components/PageSkeleton'
import { RoleBadge } from '../components/RoleBadge'
import { LoadError } from '../components/LoadError'
import {
  BankLogList,
  BankName,
  BankNotInstalled,
  CopyNumberButton,
} from '../components/BankParts'
import { BankQr } from '../components/BankQr'

const inputClass =
  'glass-field w-full min-h-11 sm:min-h-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base sm:text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500'

type OpsTab = 'accounts' | 'bank' | 'bank-log'

/** Thứ tự tab; tab đầu là mặc định (không ghi lên URL). */
const TABS: {
  id: OpsTab
  icon: typeof Users
  label: TranslationKey
  /** Nhãn dưới 640px nếu nhãn đầy đủ quá dài cho một phần ba bề ngang. */
  short?: TranslationKey
}[] = [
  { id: 'accounts', icon: Users, label: 'ops.tab.accounts' },
  { id: 'bank', icon: Landmark, label: 'ops.tab.bank' },
  { id: 'bank-log', icon: History, label: 'ops.tab.bankLog', short: 'ops.tab.bankLogShort' },
]

function parseTab(value: string | null): OpsTab {
  return TABS.find((tab) => tab.id === value)?.id ?? 'accounts'
}

/**
 * Trang Ops (`/ops`, trước là `/accounts`) — chỉ admin. Ba tab, nằm trên URL
 * (`tab=bank` / `tab=bank-log`; Tài khoản là mặc định):
 *
 * - Tài khoản: sửa tên hiển thị, hiện / ẩn một người trên các bảng xếp ca, và
 *   ngày vào / ngày nghỉ (016) — cho toàn hệ thống.
 * - Ngân hàng: tài khoản ngân hàng của mọi người (019). CHỈ XEM — mỗi người
 *   tự sửa của mình ở trang Hồ sơ; database từ chối admin sửa của người khác.
 * - Lịch sử ngân hàng: nhật ký riêng của phần ngân hàng, của mọi người.
 *
 * Người không phải admin không thấy link. Dữ liệu trang này (email, vai trò)
 * chỉ đến từ list_accounts() (011): máy chủ kiểm tra admin rồi mới trả, không
 * phải thì từ chối và trang báo không có quyền — vào thẳng URL hay bật
 * `bypassuirestrict` cũng vậy. Danh bạ chung không có email / vai trò. Chặn
 * sửa thật nằm ở database (007_accounts.sql); tài khoản ngân hàng của người
 * khác thì RLS của 019 chỉ trả cho admin.
 */
export function OpsPage() {
  const { user } = useAuth()
  const { t } = useI18n()
  const [params, updateParams] = useUrlParams()
  const tab = parseTab(params.get('tab'))
  // Giá trị lạ trên URL (`tab=xyz`) → ghi lại đúng tab đang hiện.
  useCanonicalParams({ tab: tab === 'accounts' ? null : tab })

  const { loading, accounts, forbidden, error, reload } = useAccounts(
    user?.id ?? null,
  )
  // Chỉ tải khi mở một tab ngân hàng, và không tải khi máy chủ đã từ chối.
  // Hai tab dùng chung một lần tải (cùng khoá) — chuyển qua lại không tải lại.
  const bank = useBankAccounts(
    tab !== 'accounts' && !forbidden ? (user?.id ?? null) : null,
    null,
  )

  if (!user) return <Navigate to="/" replace />
  if (loading) return <PageSkeleton />
  if (forbidden) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl glass bg-white px-4 py-10 text-center shadow-sm ring-1 ring-slate-900/5">
        <ShieldAlert className="mx-auto h-8 w-8 text-slate-400" />
        <p className="mt-3 font-medium text-slate-900">
          {t('accounts.forbidden')}
        </p>
        <p className="mt-1 text-sm text-slate-500">
          {t('accounts.forbiddenHint')}
        </p>
      </div>
    )
  }

  const header = (
    <div className="space-y-3">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-medium text-slate-900">
          <UserCog className="h-5 w-5 shrink-0 text-slate-400" />
          {t('ops.title')}
        </h1>
        <p className="text-sm text-slate-500">{t('ops.subtitle')}</p>
      </div>
      {/* Dưới 640px ba tab chia đều bề ngang, không icon, nhãn ngắn; từ 640px
          là nhóm nút gọn như cũ. */}
      <div className="glass-btn flex w-full rounded-md bg-white p-0.5 shadow-xs ring-1 ring-slate-200 sm:inline-flex sm:w-auto">
        {TABS.map(({ id, icon: Icon, label, short }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            aria-label={short ? t(label) : undefined}
            onClick={() => updateParams({ tab: id === 'accounts' ? null : id })}
            className={`glass-seg inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded px-2 text-center text-sm leading-tight font-medium transition sm:min-h-0 sm:flex-none sm:px-3 sm:py-1 ${
              tab === id
                ? 'glass-seg-active bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="hidden h-4 w-4 shrink-0 sm:block" />
            {short ? (
              <>
                <span className="sm:hidden">{t(short)}</span>
                <span className="hidden sm:inline">{t(label)}</span>
              </>
            ) : (
              t(label)
            )}
          </button>
        ))}
      </div>
    </div>
  )

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {header}
        <LoadError message={error} />
      </div>
    )
  }

  // Chưa chạy 011: chưa có list_accounts() để máy chủ kiểm tra quyền, nên
  // không hiện gì thay vì đọc thẳng bảng như trước.
  if (!accounts) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {header}
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm ring-1 ring-amber-200">
          <p className="font-medium text-amber-900">
            {t('accounts.privateNotInstalled')}
          </p>
          <p className="mt-0.5 text-amber-800">
            {t('accounts.privateNotInstalledHint')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {header}
      {tab === 'bank' ? (
        <BankTab accounts={accounts} bank={bank} />
      ) : tab === 'bank-log' ? (
        <BankLogTab accounts={accounts} bank={bank} />
      ) : (
        <AccountsTab accounts={accounts} userId={user.id} onSaved={reload} />
      )}
    </div>
  )
}

/** Tab Tài khoản — nội dung của trang Tài khoản cũ. */
function AccountsTab({
  accounts,
  userId,
  onSaved,
}: {
  accounts: Account[]
  userId: string
  onSaved: () => void
}) {
  const { accountsAvailable } = useSchedule()
  const { t } = useI18n()
  const hiddenCount = accounts.filter((p) => !isListed(p)).length
  const today = todayKey()
  const leftCount = accounts.filter((p) => hasLeft(p, today)).length
  // 016 chưa chạy thì list_accounts() không có hai cột này: không hiện ô,
  // không gửi lên (PGRST204).
  const employmentAvailable =
    accounts.length === 0 || accounts[0].joined_on !== undefined

  return (
    <>
      <p className="text-sm text-slate-500">{t('accounts.subtitle')}</p>

      {!accountsAvailable && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm ring-1 ring-amber-200">
          <p className="font-medium text-amber-900">
            {t('accounts.notInstalled')}
          </p>
          <p className="mt-0.5 text-amber-800">
            {t('accounts.notInstalledHint')}
          </p>
        </div>
      )}

      {accountsAvailable && !employmentAvailable && (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm ring-1 ring-amber-200">
          <p className="font-medium text-amber-900">
            {t('accounts.employmentNotInstalled')}
          </p>
          <p className="mt-0.5 text-amber-800">
            {t('accounts.employmentNotInstalledHint')}
          </p>
        </div>
      )}

      <p className="text-sm text-slate-500">
        {t('accounts.count', { count: accounts.length })}
        {hiddenCount > 0 &&
          ` · ${t('accounts.hiddenCount', { count: hiddenCount })}`}
        {leftCount > 0 &&
          ` · ${t('accounts.leftCount', { count: leftCount })}`}
      </p>

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl glass bg-white shadow-sm ring-1 ring-slate-900/5">
        {accounts.map((profile) => (
          <AccountRow
            // key theo cả tên: lưu xong thì bản nháp lấy lại giá trị mới.
            key={`${profile.id}:${profile.display_name}`}
            profile={profile}
            isMe={profile.id === userId}
            disabled={!accountsAvailable}
            employment={employmentAvailable}
            onSaved={onSaved}
          />
        ))}
      </ul>
    </>
  )
}

/**
 * Tab Ngân hàng: mỗi tài khoản một dòng (theo thứ tự của tab Tài khoản, kể cả
 * người đang ẩn / đã nghỉ — admin vẫn cần số tài khoản để trả lương lần cuối),
 * rồi nhật ký riêng của mọi người. Chỉ xem: không có nút sửa / xoá nào, vì
 * database từ chối admin ghi tài khoản ngân hàng của người khác.
 */
function BankTab({
  accounts,
  bank,
}: {
  accounts: Account[]
  bank: ReturnType<typeof useBankAccounts>
}) {
  const { t } = useI18n()
  const byUser = useMemo(
    () => new Map(bank.accounts.map((b) => [b.user_id, b])),
    [bank.accounts],
  )
  // Header + tab đã vẽ ở trên: chỉ vùng nội dung chờ tải.
  if (bank.loading) return <GridSkeleton />
  if (bank.error) return <LoadError message={bank.error} />
  if (!bank.installed) return <BankNotInstalled />

  const today = todayKey()
  const withBank = accounts.filter((a) => byUser.has(a.id)).length

  return (
    <>
      <p className="flex items-start gap-1.5 text-sm text-slate-500">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        {t('ops.bank.readonly')}
      </p>
      <p className="text-sm text-slate-500">
        {t('ops.bank.count', { count: withBank, total: accounts.length })}
      </p>

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl glass bg-white shadow-sm ring-1 ring-slate-900/5">
        {accounts.map((person) => {
          const info = byUser.get(person.id)
          const left = hasLeft(person, today)
          return (
            <li
              key={person.id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="flex min-w-0 items-center gap-3 sm:w-64 sm:shrink-0">
                <span className={left || !isListed(person) ? 'opacity-50' : ''}>
                  <Avatar name={person.display_name} seed={person.id} size="sm" />
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    <span className="truncate select-text">{person.display_name}</span>
                    {left && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] leading-none font-medium text-slate-600 ring-1 ring-slate-200 ring-inset">
                        {t('accounts.leftBadge')}
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-slate-500 select-text">
                    {person.email}
                  </p>
                </div>
              </div>
              {info ? (
                <BankCell>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <BankName value={info.bank_name} />
                      <p className="flex items-center gap-1">
                        <span className="text-sm break-all text-slate-900 tabular-nums select-text">
                          {info.account_number}
                        </span>
                        <CopyNumberButton text={info.account_number} />
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {t('bank.updatedAt', { date: formatBankTime(info.updated_at) })}
                      </p>
                    </div>
                    {/* Nhỏ nhưng vẫn quét được từ màn hình máy tính bằng điện thoại. */}
                    <BankQr
                      bankName={info.bank_name}
                      accountNumber={info.account_number}
                      className="w-20 sm:w-24"
                    />
                  </div>
                </BankCell>
              ) : (
                <BankCell>
                  <p className="text-sm text-slate-400">{t('bank.none')}</p>
                </BankCell>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** Tab Lịch sử ngân hàng: nhật ký riêng của phần ngân hàng, của mọi người. */
function BankLogTab({
  accounts,
  bank,
}: {
  accounts: Account[]
  bank: ReturnType<typeof useBankAccounts>
}) {
  const names = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.display_name])),
    [accounts],
  )

  if (bank.loading) return <GridSkeleton />
  if (bank.error) return <LoadError message={bank.error} />
  if (!bank.installed) return <BankNotInstalled />

  return (
    <section className="overflow-hidden rounded-xl glass bg-white shadow-sm ring-1 ring-slate-900/5">
      <BankLogList logs={bank.logs} nameOf={(id) => names.get(id) ?? '?'} />
    </section>
  )
}

function BankCell({ children }: { children: ReactNode }) {
  // Dưới 640px thẳng hàng với tên: avatar `sm` (24px) + gap-3 (12px).
  return <div className="min-w-0 flex-1 pl-9 sm:pl-0">{children}</div>
}

function AccountRow({
  profile,
  isMe,
  disabled,
  employment,
  onSaved,
}: {
  profile: Account
  isMe: boolean
  disabled: boolean
  /** 016 đã chạy: có ô ngày vào / ngày nghỉ và gửi hai cột đó lên. */
  employment: boolean
  /** Danh sách này không nằm trong ScheduleContext: lưu xong phải tự tải lại. */
  onSaved: () => void
}) {
  const { updateProfile } = useSchedule()
  const { t } = useI18n()
  const notify = useNotify()
  const [name, setName] = useState(profile.display_name)
  const [joined, setJoined] = useState(profile.joined_on ?? '')
  // Ngày nghỉ chỉ đặt ở Supabase (016): trang này chỉ hiện.
  const left = profile.left_on ?? ''
  const [pending, setPending] = useState(0)
  const listed = isListed(profile)
  const nameError = name.trim() === ''
  const hasLeftNow = hasLeft({ left_on: left || null })

  /**
   * Không có nút Lưu: tên lưu khi rời ô (hoặc Enter), công tắc lưu ngay.
   *
   * Các lần lưu chạy lần lượt, và mỗi lần gửi đủ cả hai giá trị mới nhất.
   * Gõ tên rồi bấm ngay công tắc sẽ sinh hai lần lưu gần như cùng lúc — chạy
   * song song thì lần đến sau có thể ghi đè tên mới bằng tên cũ, hay ngược lại.
   */
  const queue = useRef<Promise<void>>(Promise.resolve())
  const latest = useRef<ProfileInput>({
    display_name: profile.display_name,
    displayed: listed,
    // Chỉ có khoá khi 016 đã chạy — vắng khoá là không gửi cột.
    ...(employment ? { joined_on: profile.joined_on ?? null } : {}),
  })

  function save(patch: Partial<ProfileInput>, title: TranslationKey) {
    const before = latest.current
    const input = { ...before, ...patch }
    latest.current = input
    setPending((n) => n + 1)
    const params = { name: input.display_name }
    queue.current = queue.current.then(async () => {
      try {
        await updateProfile(profile.id, input)
        notify.success(title, params, profile.email)
        onSaved()
      } catch (err) {
        notify.error('notif.account.saveFailed', err, params)
        latest.current = before
        setName(before.display_name)
        setJoined(before.joined_on ?? '')
      } finally {
        setPending((n) => n - 1)
      }
    })
  }

  function commitName() {
    const trimmed = name.trim()
    // Để trống thì trả lại tên cũ thay vì lưu: tên không được rỗng.
    if (trimmed === '') {
      setName(latest.current.display_name)
      return
    }
    if (trimmed !== name) setName(trimmed)
    if (trimmed === latest.current.display_name) return
    save({ display_name: trimmed }, 'notif.account.renamed')
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    commitName()
  }

  return (
    <li
      className={`flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center ${
        listed ? '' : 'bg-slate-50'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={listed ? '' : 'opacity-50'}>
          <Avatar name={profile.display_name} seed={profile.id} size="sm" />
        </span>
        <form onSubmit={handleSubmit} className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <input
              aria-label={t('accounts.displayName')}
              className={inputClass}
              value={name}
              disabled={disabled}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                // Esc: bỏ phần đang gõ, trả lại tên đã lưu.
                if (e.key === 'Escape') setName(latest.current.display_name)
              }}
            />
          </div>
          {nameError && (
            <p className="mt-1 text-xs text-rose-600">
              {t('accounts.errNameRequired')}
            </p>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span className="truncate select-text">{profile.email}</span>
            <RoleBadge role={profile.role} />
            {hasLeftNow ? (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] leading-none font-medium text-slate-600 ring-1 ring-slate-200 ring-inset">
                {t('accounts.leftBadge')}
              </span>
            ) : (
              left && (
                <span className="shrink-0 rounded px-1.5 py-0.5 text-[11px] leading-none font-medium text-amber-700 ring-1 ring-amber-200 ring-inset">
                  {t('accounts.leavingBadge', { date: formatDateText(left) })}
                </span>
              )
            )}
            {isMe && (
              <span className="font-medium text-indigo-600">
                {t('common.you')}
              </span>
            )}
            {pending > 0 && (
              <span className="text-slate-400">{t('common.saving')}</span>
            )}
          </p>
          {employment && (
            // Ngày vào lưu ngay khi chọn xong một ngày, như công tắc hiện / ẩn.
            <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
              <div>
                <label
                  htmlFor={`joined-${profile.id}`}
                  className="mb-1 block text-xs text-slate-500"
                >
                  {t('accounts.joinedOn')}
                </label>
                <DateInput
                  id={`joined-${profile.id}`}
                  className={inputClass}
                  value={joined}
                  max={left || null}
                  disabled={disabled}
                  onChange={(date) => {
                    if (!date || date === latest.current.joined_on) return
                    setJoined(date)
                    save({ joined_on: date }, 'notif.account.joinedSet')
                  }}
                />
              </div>
              {/* Chỉ hiện: ngày nghỉ đặt trong Supabase, database từ chối mọi
                  thay đổi từ web (016), kể cả của admin. */}
              <div data-tooltip={t('accounts.leftOnReadonly')}>
                <span className="mb-1 block text-xs text-slate-500">
                  {t('accounts.leftOn')}
                </span>
                <span
                  className={`flex min-h-11 items-center rounded-md bg-slate-50 px-2.5 py-1.5 text-base ring-1 ring-slate-200 ring-inset sm:min-h-0 sm:text-sm ${
                    left ? 'text-slate-700 select-text' : 'text-slate-400'
                  }`}
                >
                  {left ? formatDateText(left) : t('accounts.leftOnNone')}
                </span>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Hiện / ẩn lưu ngay: một nút, một thay đổi, không cần bấm Lưu. */}
      <button
        type="button"
        role="switch"
        aria-checked={listed}
        onClick={() => {
          const next = !latest.current.displayed
          save(
            { displayed: next },
            next ? 'notif.account.shown' : 'notif.account.hidden',
          )
        }}
        disabled={disabled}
        // Bề rộng cố định: "Đang hiện" / "Đang ẩn" dài khác nhau, không cố định
        // thì ô tên các dòng lệch nhau.
        className="inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-md px-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:w-40 sm:self-center sm:py-1.5 whitespace-nowrap"
      >
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
            listed ? 'bg-indigo-600' : 'bg-slate-300'
          }`}
        >
          <span
            className={`absolute h-4 w-4 rounded-full bg-white shadow-sm ring-1 ring-slate-900/10 transition-transform ${
              listed ? 'translate-x-4.5' : 'translate-x-0.5'
            }`}
          />
        </span>
        {listed ? (
          <Eye className="h-4 w-4 text-slate-400" />
        ) : (
          <EyeOff className="h-4 w-4 text-slate-400" />
        )}
        {listed ? t('accounts.shown') : t('accounts.hidden')}
      </button>
    </li>
  )
}
