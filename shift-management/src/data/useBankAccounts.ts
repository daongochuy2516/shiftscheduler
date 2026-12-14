import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  BankAccount,
  BankAccountInput,
  BankAccountLog,
  UUID,
} from '../types'
import { backend } from './index'

interface UseBankAccountsResult {
  /** Chưa có câu trả lời đầu tiên của máy chủ cho phạm vi này. */
  loading: boolean
  /** `false` khi migration 019 chưa chạy. */
  installed: boolean
  /** Tài khoản ngân hàng được xem, `[]` khi chưa có / chưa tải. */
  accounts: BankAccount[]
  /** Nhật ký riêng, mới trước. */
  logs: BankAccountLog[]
  error: string | null
  /** Tải lại — dữ liệu cũ vẫn hiện trong lúc chờ. */
  reload: () => void
  /** Lưu tài khoản ngân hàng CỦA CHÍNH người đang đăng nhập; trả về khi đã tải lại xong. */
  save: (input: BankAccountInput) => Promise<void>
  /** Xoá tài khoản ngân hàng của chính mình; trả về khi đã tải lại xong. */
  remove: () => Promise<void>
}

/**
 * Tài khoản ngân hàng + nhật ký riêng (019) cho trang Hồ sơ (`scope` = id của
 * mình) và trang Ops (`scope` = `null`: mọi dòng máy chủ cho xem — admin là
 * tất cả). Máy chủ quyết định ai thấy gì; giao diện không tự xét vai trò.
 *
 * Phần ngân hàng không nằm trong ScheduleContext (không liên quan lịch, và
 * trang Hồ sơ cũng mở được khi không có ScheduleProvider), nên thao tác ghi
 * nằm luôn ở đây và tự tải lại — không gọi thẳng `backend.*` từ component.
 * Ghi luôn là của chính `viewerId`: không có đường nào ghi cho người khác,
 * và database cũng từ chối (kể cả admin).
 *
 * `viewerId` = `null` thì không tải gì (người đã nghỉ: database trả rỗng).
 * Kết quả gắn với (người xem, phạm vi) đã hỏi: đổi một trong hai thì coi như
 * đang tải lại, khỏi đặt lại state ngay trong effect.
 */
export function useBankAccounts(
  viewerId: UUID | null,
  scope: UUID | null,
): UseBankAccountsResult {
  const key = viewerId ? `${viewerId}|${scope ?? '*'}` : null
  const [result, setResult] = useState<{
    key: string
    accounts: BankAccount[] | null
    logs: BankAccountLog[] | null
    error: string | null
  } | null>(null)
  // Số thứ tự lần tải: chỉ câu trả lời của lần tải mới nhất được ghi vào
  // state, khỏi để một lần tải chậm (đổi phạm vi, bấm lưu liên tiếp) đè lên
  // dữ liệu mới hơn.
  const seq = useRef(0)

  const load = useCallback(async (k: string, sc: UUID | null) => {
    const mine = ++seq.current
    const next = await fetchBank(k, sc)
    if (seq.current === mine) setResult(next)
  }, [])

  useEffect(() => {
    if (!key) return
    let active = true
    const mine = ++seq.current
    void fetchBank(key, scope).then((next) => {
      if (active && seq.current === mine) setResult(next)
    })
    return () => {
      active = false
    }
  }, [key, scope])

  const reload = useCallback(() => {
    if (key) void load(key, scope)
  }, [key, scope, load])

  // Ghi xong thì CHỜ tải lại rồi mới trả về: nơi gọi đóng form ngay sau đó,
  // mà còn hiện số cũ thì bấm Sửa lần nữa sẽ mở form với dữ liệu cũ và lưu
  // ngược lại.
  const save = useCallback(
    async (input: BankAccountInput) => {
      if (!viewerId || !key) return
      await backend.saveBankAccount(viewerId, input)
      await load(key, scope)
    },
    [viewerId, key, scope, load],
  )

  const remove = useCallback(async () => {
    if (!viewerId || !key) return
    await backend.deleteBankAccount(viewerId)
    await load(key, scope)
  }, [viewerId, key, scope, load])

  const current = result && result.key === key ? result : null
  return {
    loading: key !== null && current === null,
    installed: current ? current.accounts !== null : true,
    accounts: current?.accounts ?? [],
    logs: current?.logs ?? [],
    error: current?.error ?? null,
    reload,
    save,
    remove,
  }
}

/** Một lần đọc cả hai bảng; lỗi thành `error` thay vì ném. */
async function fetchBank(key: string, scope: UUID | null) {
  try {
    const [accounts, logs] = await Promise.all([
      backend.listBankAccounts(scope),
      backend.listBankAccountLogs(scope),
    ])
    return { key, accounts, logs, error: null }
  } catch (err) {
    return {
      key,
      accounts: [],
      logs: [],
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
