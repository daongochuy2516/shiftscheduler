import { useEffect, useRef } from 'react'
import { scrollRoot } from '../lib/scrollRoot'

/**
 * Chồng lớp phủ chặn cả trang (Modal, ngăn Giao diện), theo thứ tự mở. Esc
 * chỉ đóng cái trên cùng: hộp xác nhận mở đè lên form ca thì Esc đóng hộp xác
 * nhận, form vẫn còn; ngăn Giao diện mở từ Ctrl + K đè lên form ca cũng vậy.
 */
const stack: { token: object; lock: boolean }[] = []
/** Giá trị `overflow` trước khi lớp đầu tiên khoá cuộn, trả lại khi lớp cuối đóng. */
let unlocked: { el: HTMLElement; overflow: string }[] = []

/**
 * Vào chồng lớp phủ khi mount, ra khi unmount: khoá cuộn trang phía sau (trừ
 * khi `lock` = false) và gọi `onEscape` khi bấm Esc mà lớp này đang ở trên cùng.
 * Ngăn Giao diện trên desktop không khoá: nó đẩy trang sang bên chứ không đè
 * lên, người dùng vẫn cuộn / bấm trang để xem bản xem thử.
 *
 * Khoá một lần cho cả chồng, không mỗi lớp tự nhớ / tự trả: đóng không theo
 * thứ tự (lớp dưới đóng trước) mà mỗi lớp trả giá trị nó thấy lúc mở thì lớp
 * đóng sau cùng trả lại `hidden` — trang kẹt không cuộn được tới khi tải lại.
 */
export function useOverlayStack(onEscape: () => void, lock = true) {
  // `onEscape` thường đổi mỗi lần vẽ. Giữ bản mới nhất ở ref để phần đăng ký
  // dưới đây chạy đúng một lần khi mount — đăng ký lại mỗi lần vẽ sẽ đẩy lớp
  // nằm dưới lên đầu chồng.
  const onEscapeRef = useRef(onEscape)
  useEffect(() => {
    onEscapeRef.current = onEscape
  })

  useEffect(() => {
    const token = {}
    // Khoá cả trang (mobile) lẫn khung cuộn nội dung (desktop). Khung đó có
    // `scrollbar-gutter: stable` nên khoá lại không làm nội dung giật.
    if (lock && !stack.some((entry) => entry.lock)) {
      unlocked = [document.documentElement, scrollRoot()]
        .filter((el): el is HTMLElement => el !== null)
        .map((el) => ({ el, overflow: el.style.overflow }))
      unlocked.forEach(({ el }) => (el.style.overflow = 'hidden'))
    }
    stack.push({ token, lock })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || stack[stack.length - 1]?.token !== token) return
      onEscapeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      const index = stack.findIndex((entry) => entry.token === token)
      if (index >= 0) stack.splice(index, 1)
      document.removeEventListener('keydown', onKey)
      if (unlocked.length > 0 && !stack.some((entry) => entry.lock)) {
        unlocked.forEach(({ el, overflow }) => (el.style.overflow = overflow))
        unlocked = []
      }
    }
  }, [lock])
}
