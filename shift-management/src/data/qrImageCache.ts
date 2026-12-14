/**
 * Ảnh mã VietQR (của SePay) của CHÍNH người đang đăng nhập, lưu trên máy
 * (Cache Storage) để mở lại thẻ Ngân hàng ở Hồ sơ không phải tải lại ảnh —
 * SePay không gửi header cache nào, trình duyệt tự nó tải lại mỗi lần.
 *
 * - "Khớp" = cùng địa chỉ ảnh: địa chỉ ghép từ BIN ngân hàng + số tài khoản
 *   (+ kiểu ảnh), lấy từ dữ liệu đọc online. Cùng tài khoản → dùng bản lưu;
 *   đổi ngân hàng / số → địa chỉ khác → tải mới, bản của tài khoản cũ bị bỏ.
 *   Cùng địa chỉ thì SePay luôn vẽ cùng một ảnh, nên không cần hết hạn.
 * - Chỉ phần của mình. Mã của người khác (tab Ngân hàng của Ops) không bao
 *   giờ lưu: địa chỉ ảnh chứa số tài khoản, người bị thu quyền admin không được
 *   đọc lại từ máy (như luật bản lưu offline trong offlineBackend.ts).
 * - Mỗi người một cache (`thinkmay-bank-qr:<id>`). Vòng đời đi cùng bản lưu
 *   offline: đổi người → bỏ cache của người khác, đăng xuất / xoá bản lưu →
 *   xoá hết (offlineCache.ts gọi các hàm dưới).
 * - Không có Cache Storage (trang không an toàn, vài chế độ ẩn danh) → không
 *   lưu, tải thẳng như thường.
 */

const PREFIX = 'thinkmay-bank-qr:'

let owner: string | null = null

function supported(): boolean {
  return typeof caches !== 'undefined'
}

async function dropCaches(keep: string | null): Promise<void> {
  if (!supported()) return
  try {
    const names = await caches.keys()
    await Promise.all(
      names
        .filter((name) => name.startsWith(PREFIX) && name !== keep)
        .map((name) => caches.delete(name)),
    )
  } catch {
    // Không xoá được thì thôi: lần đổi người / đăng xuất sau lại thử.
  }
}

/** Người đang đăng nhập (gọi từ setOfflineOwner). Đổi người → bỏ cache của người khác. */
export function setQrCacheOwner(id: string | null) {
  if (id === owner) return
  owner = id
  if (id) void dropCaches(PREFIX + id)
}

/** Đăng xuất: xoá hết. */
export function clearQrCache(): Promise<void> {
  owner = null
  return dropCaches(null)
}

/** Xoá bản lưu nhưng vẫn đăng nhập (trang Trạng thái). */
export function resetQrCache(): Promise<void> {
  return dropCaches(null)
}

/**
 * Ảnh QR ở `url`: có bản lưu khớp thì lấy ra, không thì tải (CORS — SePay
 * trả `access-control-allow-origin: *`) rồi lưu. `keep`: các địa chỉ của tài
 * khoản hiện tại; mục khác trong cache (tài khoản cũ) bị xoá.
 *
 * `null`: SePay không có ảnh cho tài khoản này (nó trả trang HTML kèm 200 với
 * ngân hàng không hỗ trợ) — nơi gọi về bản tự dựng. Lỗi mạng thì ném.
 */
export function loadOwnQr(url: string, keep: readonly string[]): Promise<Blob | null> {
  // Rê chuột tải trước ảnh to rồi bấm mở ngay: dùng chung một lần tải.
  const key = `${owner ?? ''}|${url}`
  const running = inflight.get(key)
  if (running) return running
  const job = load(url, keep).finally(() => inflight.delete(key))
  inflight.set(key, job)
  return job
}

const inflight = new Map<string, Promise<Blob | null>>()

async function load(url: string, keep: readonly string[]): Promise<Blob | null> {
  const me = owner
  const cache = supported() && me ? await caches.open(PREFIX + me).catch(() => null) : null
  const hit = await cache?.match(url).catch(() => undefined)
  if (hit) return hit.blob()

  const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok || !type.startsWith('image/')) return null
  const blob = await res.blob()
  // Đã đăng xuất / đổi người trong lúc tải: ảnh thuộc phiên cũ, không lưu.
  if (cache && owner === me) {
    try {
      await cache.put(url, new Response(blob, { headers: { 'content-type': type } }))
      for (const req of await cache.keys()) {
        if (!keep.includes(req.url)) await cache.delete(req)
      }
    } catch {
      // Hết chỗ / bị chặn: vẫn trả ảnh vừa tải, chỉ là lần sau tải lại.
    }
  }
  return blob
}
