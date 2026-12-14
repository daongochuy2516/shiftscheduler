import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { BankAccountLog, BankLogAction, UUID } from '../types'
import type { TranslationKey } from '../i18n/translations'
import { useI18n } from '../i18n/I18nContext'
import { copyText } from '../lib/clipboard'
import { BANK_LOG_LIMIT, findBank, formatBankTime } from '../lib/bank'

/**
 * Mảnh dùng chung của phần tài khoản ngân hàng (019): trang Hồ sơ (của mình)
 * và tab Ngân hàng của trang Ops (của mọi người, chỉ admin).
 */

/** Hộp vàng khi migration 019 chưa chạy. */
export function BankNotInstalled() {
  const { t } = useI18n()
  return (
    <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm ring-1 ring-amber-200">
      <p className="font-medium text-amber-900">{t('bank.notInstalled')}</p>
      <p className="mt-0.5 text-amber-800">{t('bank.notInstalledHint')}</p>
    </div>
  )
}

/**
 * Nút copy số tài khoản. Báo "Đã copy" ngay trên nút, không qua thông báo:
 * thông báo được lưu lại trên máy (localStorage), không được chứa số tài
 * khoản.
 */
/**
 * Tên ngân hàng đã lưu: tên ngắn kèm tên đầy đủ (dòng nhỏ). Tên gõ tay
 * trước khi có danh sách (020) thì hiện nguyên chữ, kèm lời nhắc.
 */
export function BankName({ value }: { value: string }) {
  const { t } = useI18n()
  const bank = findBank(value)
  if (!bank) {
    return (
      <div className="min-w-0">
        <p className="text-sm break-words text-slate-900 select-text">{value}</p>
        <p className="text-xs text-amber-700">{t('bank.notInList')}</p>
      </div>
    )
  }
  return (
    <div className="min-w-0">
      <p className="text-sm text-slate-900 select-text">{bank.shortName}</p>
      <p className="text-xs break-words text-slate-500 select-text">{bank.name}</p>
    </div>
  )
}

export function CopyNumberButton({ text }: { text: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(id)
  }, [copied])

  return (
    <button
      type="button"
      onClick={() => {
        void copyText(text).then((ok) => {
          if (ok) setCopied(true)
        })
      }}
      aria-label={t('bank.copy')}
      data-tooltip={copied ? t('bank.copied') : t('bank.copy')}
      className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 sm:min-h-0 sm:min-w-0 sm:p-1"
    >
      {copied ? (
        <Check className="h-4 w-4 text-emerald-600" />
      ) : (
        <Copy className="h-4 w-4" />
      )}
    </button>
  )
}

const ACTION_LABEL: Record<BankLogAction, TranslationKey> = {
  created: 'bank.log.created',
  updated: 'bank.log.updated',
  deleted: 'bank.log.deleted',
}

const ACTION_TONE: Record<BankLogAction, string> = {
  created: 'text-emerald-700 ring-emerald-200',
  updated: 'text-indigo-700 ring-indigo-200',
  deleted: 'text-rose-700 ring-rose-200',
}

function bankText(name: string | null, number: string | null): string {
  return [name, number].filter(Boolean).join(' · ')
}

/**
 * Nhật ký riêng của tài khoản ngân hàng, mới trước. `nameOf` có thì mỗi dòng
 * ghi thêm tài khoản của ai (trang Ops).
 */
export function BankLogList({
  logs,
  nameOf,
}: {
  logs: BankAccountLog[]
  nameOf?: (userId: UUID) => string
}) {
  const { t } = useI18n()
  if (logs.length === 0) {
    return <p className="px-4 py-3 text-sm text-slate-500">{t('bank.historyEmpty')}</p>
  }
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {logs.map((log) => {
          const before = bankText(log.old_bank_name, log.old_account_number)
          const after = bankText(log.new_bank_name, log.new_account_number)
          return (
            <li key={log.id} className="px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] leading-none font-medium ring-1 ring-inset ${ACTION_TONE[log.action]}`}
                >
                  {t(ACTION_LABEL[log.action])}
                </span>
                {nameOf && (
                  <span className="font-medium text-slate-900 select-text">
                    {nameOf(log.user_id)}
                  </span>
                )}
                <span className="text-xs text-slate-500 tabular-nums">
                  {formatBankTime(log.created_at)}
                </span>
                {log.actor_id === null && (
                  <span className="text-xs text-slate-500">
                    {t('bank.log.byDatabase')}
                  </span>
                )}
              </div>
              <p className="mt-1 break-words text-slate-700 tabular-nums select-text">
                {log.action === 'updated' ? (
                  <>
                    <span className="text-slate-500">{before}</span>
                    <span aria-hidden="true" className="px-1.5 text-slate-400">
                      →
                    </span>
                    <span>{after}</span>
                  </>
                ) : log.action === 'created' ? (
                  after
                ) : (
                  <span className="text-slate-500 line-through">{before}</span>
                )}
              </p>
            </li>
          )
        })}
      </ul>
      {logs.length >= BANK_LOG_LIMIT && (
        <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
          {t('bank.historyLimit', { count: BANK_LOG_LIMIT })}
        </p>
      )}
    </>
  )
}
