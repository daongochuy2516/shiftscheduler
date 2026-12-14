import type { SchedulerBackend, ThemePresetList } from './backend'
import type { ShiftWithAssignments, ThemePreset } from '../types'
import {
  forgetCached,
  offlineKey,
  readCached,
  writeCached,
} from './offlineCache'
import {
  countBlockedWrite,
  countCacheRead,
  countNetworkRead,
  markFresh,
  markStale,
} from './networkStatus'
import { shiftQueryKey } from './shiftStore'
import { OfflineError, isNetworkError, isOnline } from '../lib/network'

/**
 * Chờ máy chủ tới ngần này rồi thôi, nếu máy đã có bản lưu: wifi bắt được
 * mà không ra internet thì yêu cầu treo rất lâu (supabase-js còn tự thử lại
 * phần làm mới phiên tới ~30 giây), người dùng không nên nhìn khung xương
 * suốt thời gian đó.
 */
const SLOW_MS = 5000

/** Màn hình nào đang hiện bản lưu cũ mà máy chủ vừa trả bản mới về muộn. */
const lateListeners = new Set<() => void>()

/**
 * Đọc qua mạng trước, hỏng mạng thì lấy bản lưu (network-first).
 *
 * - Offline chắc chắn: không gọi mạng, trả bản lưu luôn; chưa có thì
 *   `OfflineError` (trang hiện câu "chưa có bản lưu").
 * - Có mạng: đọc được thì lưu lại. Lỗi mạng, hoặc quá `SLOW_MS` mà đã có
 *   bản lưu, thì trả bản lưu và đánh dấu dữ liệu cũ (băng offline).
 * - Lỗi của máy chủ (quyền, ràng buộc…) đi thẳng ra ngoài, không che bằng
 *   bản lưu: dữ liệu cũ không được trông như câu trả lời hợp lệ.
 */
async function cachedRead<T>(name: string, run: () => Promise<T>): Promise<T> {
  const key = offlineKey(name)
  if (!key) return run()

  if (!isOnline()) {
    const hit = await readCached<T>(key)
    if (!hit) throw new OfflineError()
    markStale(hit.savedAt)
    countCacheRead(false)
    return hit.data
  }

  const cached = readCached<T>(key)
  const network = run().then((data) => {
    void writeCached(key, data)
    markFresh()
    countNetworkRead()
    return data
  })

  let timer = 0
  const slow = new Promise<'slow'>((resolve) => {
    timer = window.setTimeout(() => resolve('slow'), SLOW_MS)
  })

  try {
    const first = await Promise.race([network, slow])
    if (first !== 'slow') return first
    const hit = await cached
    if (!hit) return await network
    markStale(hit.savedAt)
    countCacheRead(true)
    // Máy chủ trả về muộn mà khác bản đang hiện: báo các màn hình tải lại
    // (lần tải đó đọc bản vừa lưu nếu mạng vẫn chậm, nên không lặp mãi).
    network.then(
      (fresh) => {
        if (JSON.stringify(fresh) !== JSON.stringify(hit.data)) {
          lateListeners.forEach((fn) => fn())
        }
      },
      () => undefined,
    )
    return hit.data
  } catch (err) {
    if (!isNetworkError(err)) throw err
    const hit = await cached
    if (!hit) throw err
    markStale(hit.savedAt)
    countCacheRead(false)
    return hit.data
  } finally {
    window.clearTimeout(timer)
  }
}

/**
 * Bản lưu do phiên bản app trước ghi (còn tới 2 ngày) không có
 * `location_ids`; giao diện coi trường này luôn là mảng, thiếu là vỡ trang
 * khi offline. Điền `[]` tại chỗ — dữ liệu mới từ máy chủ đã có sẵn nên
 * vòng lặp chỉ đọc qua.
 */
function fillLocationIds(
  shifts: ShiftWithAssignments[],
): ShiftWithAssignments[] {
  for (const shift of shifts) {
    for (const a of shift.assignments) {
      if (!Array.isArray(a.location_ids)) a.location_ids = []
    }
  }
  return shifts
}

/**
 * Bản lưu danh sách giao diện do phiên bản app trước 018 ghi là một mảng
 * `ThemePreset` không có `glass`. Đổi về dạng `ThemePresetList`: mỗi giao
 * diện `glass: false`, và coi như chưa biết có cột đó (`glass: false` — ẩn ô
 * kính tới khi đọc được từ máy chủ; offline cũng không lưu được).
 */
function normalizeThemePresets(
  result: ThemePresetList | ThemePreset[] | null,
): ThemePresetList | null {
  if (result === null) return null
  const list = Array.isArray(result) ? { presets: result, glass: false } : result
  return {
    presets: list.presets.map((p) =>
      p.glass === true || p.glass === false ? p : { ...p, glass: false },
    ),
    glass: list.glass === true,
  }
}

/** Thao tác ghi khi offline: chặn ngay, không xếp hàng gửi sau. */
function online<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  return (...args) => {
    if (!isOnline()) {
      countBlockedWrite()
      return Promise.reject(new OfflineError())
    }
    return fn(...args)
  }
}

/**
 * Ghi giao diện thành công thì bỏ bản lưu danh sách giao diện. ScheduleContext
 * đọc lại danh sách ngay sau mỗi lần ghi; còn bản lưu thì mạng chậm (quá
 * `SLOW_MS`) hay hỏng là cachedRead trả danh sách TRƯỚC lần ghi mà không báo
 * lỗi — bản vừa sửa bị đổi về bản cũ, giao diện vừa tạo / vừa xoá lệch với
 * máy chủ. Không còn bản lưu thì lần đọc đó chờ mạng hoặc ném lỗi, và
 * ScheduleContext tự vá danh sách tại chỗ. Lần đọc thành công sau lưu lại.
 */
async function dropThemePresetCache<R>(result: R): Promise<R> {
  const key = offlineKey('themePresets')
  if (key) await forgetCached(key)
  return result
}

/** Tên bản lưu tài khoản ngân hàng / nhật ký riêng (019) của chính một người. */
function bankCacheName(part: 'accounts' | 'logs', userId: string): string {
  return `bank|${part}|${userId}`
}

/**
 * Ghi tài khoản ngân hàng thành công thì bỏ bản lưu của mình (cả nhật ký
 * riêng) — cùng lý do như giao diện: mạng chậm là cachedRead trả bản TRƯỚC
 * lần ghi mà không báo gì.
 */
async function dropBankCache(userId: string): Promise<void> {
  for (const part of ['accounts', 'logs'] as const) {
    const key = offlineKey(bankCacheName(part, userId))
    if (key) await forgetCached(key)
  }
}

/**
 * Đọc chỉ qua mạng, không bao giờ lưu xuống máy: dành cho dữ liệu nhạy cảm
 * mà quyền xem có thể bị thu lại (danh sách ngân hàng của mọi người — chỉ
 * admin HIỆN TẠI được xem). Bản lưu thì người vừa bị hạ quyền vẫn đọc được
 * tới 2 ngày, và mạng chậm thì lỗi từ chối của máy chủ tới sau bị bỏ qua.
 * Mất mạng → `OfflineError` như mọi trang chưa có bản lưu.
 */
async function networkOnly<T>(run: () => Promise<T>): Promise<T> {
  if (!isOnline()) throw new OfflineError()
  try {
    return await run()
  } catch (err) {
    if (isNetworkError(err)) throw new OfflineError()
    throw err
  }
}

/**
 * Bọc một backend để đọc được khi mất mạng.
 *
 * Ghi thì không xếp hàng gửi sau: luật điểm danh dùng `now()` của máy chủ,
 * một lượt điểm danh "gửi bù" khi có mạng lại sẽ sai giờ hoặc bị từ chối.
 * Offline là chỉ xem.
 *
 * Bọc cả bản mock, để thử trong DevTools (Network → Offline) thấy đúng như
 * bản thật.
 */
export function withOfflineCache(inner: SchedulerBackend): SchedulerBackend {
  return {
    listProfiles: () => cachedRead('profiles', () => inner.listProfiles()),

    listShifts: (query) =>
      cachedRead(`shifts|${shiftQueryKey(query)}`, () =>
        inner.listShifts(query),
      ).then(fillLocationIds),

    shiftDateBounds: (userIds) =>
      cachedRead(`bounds|${[...userIds].sort().join('+')}`, () =>
        inner.shiftDateBounds(userIds),
      ),

    listTemplates: () => cachedRead('templates', () => inner.listTemplates()),

    listLocations: () => cachedRead('locations', () => inner.listLocations()),

    listActionLogs: (query) =>
      cachedRead(`logs|${JSON.stringify(query)}`, () =>
        inner.listActionLogs(query),
      ),

    // Không lưu giờ máy chủ: offline thì useServerClock giữ độ lệch lần
    // trước. Không phải thao tác ghi nên không đếm vào "bị chặn".
    serverTime: () =>
      isOnline() ? inner.serverTime() : Promise.reject(new OfflineError()),

    // Bản lưu riêng từng tài khoản, chỉ có khi máy chủ đã trả (tức là admin):
    // admin offline vẫn xem được. Bị từ chối thì không có gì để lưu.
    listAccounts: () => cachedRead('accounts', () => inner.listAccounts()),

    // Bản lưu theo tài khoản như mọi thứ khác (offlineKey): offline vẫn liệt
    // kê được giao diện đã lưu, dù không sửa / xoá được.
    listThemePresets: () =>
      cachedRead<ThemePresetList | ThemePreset[] | null>('themePresets', () =>
        inner.listThemePresets(),
      ).then(normalizeThemePresets),

    updateProfile: online((id, input) => inner.updateProfile(id, input)),
    createShift: online((input, assignments) =>
      inner.createShift(input, assignments),
    ),
    updateShift: online((id, input, assignments) =>
      inner.updateShift(id, input, assignments),
    ),
    deleteShift: online((id) => inner.deleteShift(id)),
    setAssignmentStatus: online((id, status) =>
      inner.setAssignmentStatus(id, status),
    ),
    createTemplate: online((input) => inner.createTemplate(input)),
    updateTemplate: online((id, input) => inner.updateTemplate(id, input)),
    deleteTemplate: online((id) => inner.deleteTemplate(id)),
    claimTemplate: online((templateId, date, userId, locationIds, times) =>
      inner.claimTemplate(templateId, date, userId, locationIds, times),
    ),
    createLocation: online((input) => inner.createLocation(input)),
    updateLocation: online((id, input) => inner.updateLocation(id, input)),
    deleteLocation: online((id) => inner.deleteLocation(id)),
    createThemePreset: online((input) =>
      inner.createThemePreset(input).then(dropThemePresetCache),
    ),
    updateThemePreset: online((id, input) =>
      inner.updateThemePreset(id, input).then(dropThemePresetCache),
    ),
    deleteThemePreset: online((id) =>
      inner.deleteThemePreset(id).then(dropThemePresetCache),
    ),

    // Phần của chính mình: lưu theo tài khoản như mọi thứ khác (offlineKey,
    // xoá khi đăng xuất, giữ tối đa 2 ngày). Phạm vi "mọi người" (`null`, tab
    // Ngân hàng của Ops) thì KHÔNG lưu xuống máy — xem networkOnly.
    listBankAccounts: (userId) =>
      userId === null
        ? networkOnly(() => inner.listBankAccounts(null))
        : cachedRead(bankCacheName('accounts', userId), () =>
            inner.listBankAccounts(userId),
          ),
    listBankAccountLogs: (userId) =>
      userId === null
        ? networkOnly(() => inner.listBankAccountLogs(null))
        : cachedRead(bankCacheName('logs', userId), () =>
            inner.listBankAccountLogs(userId),
          ),
    saveBankAccount: online(async (userId, input) => {
      await inner.saveBankAccount(userId, input)
      await dropBankCache(userId)
    }),
    deleteBankAccount: online(async (userId) => {
      await inner.deleteBankAccount(userId)
      await dropBankCache(userId)
    }),

    subscribe(onChange) {
      const unsubscribe = inner.subscribe(onChange)
      // Realtime không báo những gì đổi trong lúc mất mạng: có mạng lại thì
      // tải lại mọi thứ đang hiển thị.
      const onOnline = () => onChange()
      window.addEventListener('online', onOnline)
      lateListeners.add(onChange)
      return () => {
        unsubscribe()
        window.removeEventListener('online', onOnline)
        lateListeners.delete(onChange)
      }
    },
  }
}
