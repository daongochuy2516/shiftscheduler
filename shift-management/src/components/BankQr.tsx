import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { encode } from 'uqr'
import { loadOwnQr } from '../data/qrImageCache'
import { useI18n } from '../i18n/I18nContext'
import { findBank } from '../lib/bank'
import { SEPAY_COMPACT_SIZE, sepayQrUrl, vietQrPayload } from '../lib/vietqr'
import { useExitAnimation } from './useExitAnimation'
import { useOverlayStack } from './overlayStack'

/** Ảnh SePay chưa về sau chừng này thì thôi chờ, dựng QR trên máy. */
const SEPAY_TIMEOUT_MS = 8000

/*
 * Vùng ô QR trong ảnh SePay, theo tỉ lệ ảnh — đo trên ảnh thật (hộp bao các ô
 * đen), để hiệu ứng phóng ghép khít phần mã của ảnh to lên mã nhỏ. Không đổi
 * theo độ dài số tài khoản (mã v3 hay v4 vẫn được co vào cùng một ô; lệch tối
 * đa 2px / 360px). SePay đổi bố cục ảnh thì đo lại.
 */
/** Ảnh nhỏ 360×360: mã cách mỗi mép ~21px. */
const SMALL_QR_INSET = 21 / 360
/** Ảnh `compact` + `showinfo` 540×633: mã ở (92, 92), cạnh 360px. */
const COMPACT_QR = { left: 92 / 540, top: 92 / 633, size: 360 / 540 }

/**
 * Ảnh nhỏ đặt trong khung ảnh to sao cho phần mã của nó trùng vùng mã của
 * ảnh to (đơn vị: px của ảnh to 540×633, rồi đổi ra % khung).
 */
const PLACEHOLDER_STYLE = (() => {
  const qr = COMPACT_QR.size * 540 // cạnh vùng mã, px
  const full = qr / (1 - 2 * SMALL_QR_INSET) // cả ảnh nhỏ, px
  const left = COMPACT_QR.left * 540 - SMALL_QR_INSET * full
  const top = COMPACT_QR.top * 633 - SMALL_QR_INSET * full
  return {
    left: `${(left / 540) * 100}%`,
    top: `${(top / 633) * 100}%`,
    width: `${(full / 540) * 100}%`,
  }
})()

/** Mở: bay từ mã nhỏ ra; đóng: bay về (phải < 260ms của useExitAnimation). */
const ZOOM_IN_MS = 320
const ZOOM_OUT_MS = 240

/**
 * Ảnh SePay của chính mình qua bộ đệm trên máy (`data/qrImageCache.ts`): có
 * bản lưu cùng địa chỉ (= cùng ngân hàng + số tài khoản đọc online) thì lấy
 * ra, không thì tải rồi lưu. Trả object URL; `failed` khi SePay không có ảnh
 * hay lỗi mạng. `url` null → không làm gì (không lưu: mã của người khác).
 * `sibling`: địa chỉ còn lại của cùng tài khoản (ảnh nhỏ ↔ ảnh to), giữ lại
 * khi dọn bản lưu của tài khoản cũ.
 */
function useOwnQr(url: string | null, sibling: string | null) {
  const [result, setResult] = useState<{ url: string; src: string | null } | null>(null)
  useEffect(() => {
    if (!url) return
    let alive = true
    let objectUrl: string | null = null
    loadOwnQr(url, sibling ? [url, sibling] : [url])
      .then((blob) => {
        if (!alive) return
        objectUrl = blob ? URL.createObjectURL(blob) : null
        setResult({ url, src: objectUrl })
      })
      .catch(() => {
        if (alive) setResult({ url, src: null })
      })
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url, sibling])
  // Kết quả của địa chỉ cũ (vừa đổi tài khoản) không tính.
  const current = url !== null && result?.url === url ? result : null
  return { src: current?.src ?? null, failed: current !== null && current.src === null }
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Đường cong chung của app; Web Animations API không đọc được `var()`. */
function appEasing(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--ease-app').trim() || 'ease-out'
}

/** Vùng ô QR của mã nhỏ trên màn hình (bản tự dựng: cả SVG — cùng tỉ lệ viền với bản to). */
function thumbQrRect(button: HTMLElement): DOMRect {
  const svg = button.querySelector('svg')
  if (svg) return svg.getBoundingClientRect()
  const img = button.querySelector('img')
  if (!img) return button.getBoundingClientRect()
  const r = img.getBoundingClientRect()
  const d = r.width * SMALL_QR_INSET
  return new DOMRect(r.left + d, r.top + d, r.width - 2 * d, r.height - 2 * d)
}

/**
 * Vẽ ảnh mã nhỏ (đã tải, đang hiện trên trang) lên canvas lót của bản to.
 * Ảnh khác nguồn làm canvas "bẩn" (không đọc lại được điểm ảnh) — không sao,
 * chỉ cần hiển thị.
 */
function paintThumb(canvas: HTMLCanvasElement, button: HTMLElement | null) {
  const img = button?.querySelector('img')
  if (!img?.complete || img.naturalWidth === 0) return
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
}

/**
 * Biến đổi (gốc ở góc trên trái của tấm ảnh to) đưa vùng mã `region` của tấm
 * ảnh `panel` về trùng `target` — kỹ thuật FLIP: tấm ảnh nằm sẵn ở chỗ cuối,
 * chỉ có transform chạy, không đụng bố cục.
 */
function flipTransform(panel: DOMRect, region: DOMRect, target: DOMRect): string {
  const s = target.width / region.width
  const tx = target.left - (panel.left + (region.left - panel.left) * s)
  const ty = target.top - (panel.top + (region.top - panel.top) * s)
  return `translate(${tx}px, ${ty}px) scale(${s})`
}

/**
 * Mã VietQR chuyển khoản tới một tài khoản: thử ảnh của SePay trước, lỗi
 * (mạng, offline, ngân hàng SePay không hỗ trợ như CAKE / Timo / KBank…, số
 * quá dài) hay chậm quá `SEPAY_TIMEOUT_MS` thì vẽ bản tự dựng — cùng nội dung
 * chuyển khoản, chỉ không có logo ở giữa. Xem `lib/vietqr.ts`.
 *
 * Bấm vào mã → phóng to giữa màn hình (kiểu xem ảnh của Discord), bản to là
 * khung `compact` của SePay. Esc / bấm ra ngoài để đóng.
 *
 * `cache`: mã của chính mình (Hồ sơ) — ảnh lưu trên máy, mở lại cùng tài
 * khoản thì không tải lại. Mã của người khác (Ops) không bao giờ lưu.
 *
 * Tên ngân hàng ngoài danh sách (dòng cũ trước 020) không có BIN → không vẽ gì.
 *
 * Nền luôn trắng thật (`#fff`, không phải `bg-white` — chế độ tối / giao diện
 * gradient định nghĩa lại `white`): QR sáng trên nền tối nhiều app không quét
 * được, và ảnh SePay có nền trong suốt.
 */
export function BankQr({
  bankName,
  accountNumber,
  className = '',
  caption = false,
  cache = false,
}: {
  bankName: string
  accountNumber: string
  /** Bề rộng (vd `w-28 sm:w-36`) — khung luôn vuông. */
  className?: string
  /** Dòng "Quét để chuyển khoản" dưới mã. */
  caption?: boolean
  /** Mã của chính người đang đăng nhập: lưu ảnh trên máy. */
  cache?: boolean
}) {
  const { t } = useI18n()
  const bank = findBank(bankName)
  const bin = bank?.bin ?? null
  const sepay = bin ? sepayQrUrl(bin, accountNumber) : null
  const compact = bin ? sepayQrUrl(bin, accountNumber, 'compact') : null
  const own = useOwnQr(cache ? sepay : null, compact)
  // Ghi theo chính URL đã thử: đổi tài khoản là URL khác → tự thử SePay lại,
  // không cần effect đặt lại state.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const local = sepay === null || failedUrl === sepay || own.failed
  const loaded = !local && loadedUrl === sepay
  const [zoomed, setZoomed] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (local || loaded || !sepay) return
    const timer = window.setTimeout(() => setFailedUrl(sepay), SEPAY_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [sepay, local, loaded])

  if (!bank || !bin) return null
  const label = t('bank.qrAlt', { bank: bank.shortName })
  const payload = vietQrPayload(bin, accountNumber)
  // Ảnh nhỏ đã phải về bản tự dựng thì bản to cũng vậy, khỏi chờ SePay lần nữa.
  const zoomUrl = local ? null : compact

  /** Rê chuột / chạm vào là tải trước bản to: bấm ra là có ngay. */
  function prefetch() {
    if (!zoomUrl) return
    if (cache) {
      // Vào bộ đệm; lỗi thì lúc mở tự thử lại.
      loadOwnQr(zoomUrl, [zoomUrl, sepay ?? zoomUrl]).catch(() => {})
      return
    }
    const img = new Image()
    img.referrerPolicy = 'no-referrer'
    img.src = zoomUrl
  }

  return (
    <figure className={`m-0 shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setZoomed(true)}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        aria-label={t('bank.qrZoom')}
        aria-haspopup="dialog"
        data-tooltip={t('bank.qrZoom')}
        data-qr-source={local ? 'local' : 'sepay'}
        className="relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-lg bg-[#fff] p-1 ring-1 ring-slate-200 transition hover:ring-slate-300 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none"
      >
        {local ? (
          <LocalQr payload={payload} label={label} />
        ) : (
          <>
            {/* Đang tải: ô xám nhạt thay cho biểu tượng ảnh vỡ của trình duyệt. */}
            {!loaded && <span aria-hidden="true" className="absolute inset-1 rounded bg-[#f1f1f0]" />}
            <img
              // Bản lưu: chưa đọc xong thì chưa có `src` (ô xám).
              src={cache ? (own.src ?? undefined) : sepay}
              alt={label}
              width={360}
              height={360}
              decoding="async"
              // Không `loading="lazy"`: ảnh nằm ngoài màn hình (cuối danh sách
              // Ops) sẽ không tải, hết giờ chờ là đổi sang bản tự dựng vô cớ.
              draggable={false}
              // Không gửi kèm địa chỉ trang (vd `/ops?tab=bank`) cho bên thứ ba.
              referrerPolicy="no-referrer"
              onLoad={() => setLoadedUrl(sepay)}
              onError={() => setFailedUrl(sepay)}
              className={`relative h-full w-full transition-opacity duration-150 ease-(--ease-app) ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        )}
      </button>
      {caption && (
        <figcaption className="mt-1 text-center text-[11px] leading-tight text-slate-500">
          {t('bank.qrCaption')}
        </figcaption>
      )}
      {zoomed && (
        <QrLightbox
          // Mỗi lần mở là một lần thử mới (state lỗi / đã tải nằm trong nó).
          url={zoomUrl}
          sibling={cache ? sepay : null}
          cache={cache}
          payload={payload}
          label={label}
          bankShortName={bank.shortName}
          bankFullName={bank.name}
          accountNumber={accountNumber}
          placeholder={loaded}
          originRef={buttonRef}
          onClose={() => {
            setZoomed(false)
            // Trả focus về mã vừa bấm, như đóng hộp thoại.
            buttonRef.current?.focus({ preventScroll: true })
          }}
        />
      )}
    </figure>
  )
}

/**
 * Bản phóng to: ảnh giữa màn hình trên nền tối làm mờ trang phía sau, không
 * khung hộp thoại / nút đóng — như xem ảnh trên Discord. Đóng bằng Esc hoặc
 * bấm ra ngoài ảnh. Ảnh là khung `compact` của SePay; lỗi / chậm thì thẻ trắng
 * tự dựng cùng nội dung chuyển khoản.
 *
 * Gắn thẳng vào `body` (portal): thẻ chứa mã là thẻ `glass`, lớp phủ `fixed`
 * nằm trong đó có thể bị giới hạn theo thẻ (xem docs/agent.md, Liquid Glass).
 * Thoáng qua như menu → không lên URL.
 *
 * Hiệu ứng "phóng": mở thì tấm ảnh bắt đầu ở đúng chỗ + cỡ của mã nhỏ (phần
 * mã của ảnh to đè khít lên mã nhỏ, mờ → rõ thật nhanh) rồi bay ra giữa màn
 * hình; đóng (Esc / bấm ra ngoài) thì bay ngược về và tan vào mã nhỏ. Mỗi
 * tấm ảnh đánh dấu vùng mã của nó bằng `data-qr-region`.
 */
function QrLightbox({
  url,
  sibling,
  cache,
  payload,
  label,
  bankShortName,
  bankFullName,
  accountNumber,
  placeholder,
  originRef,
  onClose,
}: {
  url: string | null
  /** Ảnh nhỏ cùng tài khoản (giữ khi dọn bộ đệm). */
  sibling: string | null
  /** Lấy ảnh qua bộ đệm trên máy (mã của chính mình). */
  cache: boolean
  /** Ảnh nhỏ (trong `originRef`) đã tải xong: vẽ lại để lót tạm khi ảnh to chưa về. */
  placeholder: boolean
  payload: string
  label: string
  bankShortName: string
  bankFullName: string
  accountNumber: string
  /** Nút mã nhỏ: chỗ bay ra và bay về. */
  originRef: RefObject<HTMLButtonElement | null>
  onClose: () => void
}) {
  const { t } = useI18n()
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  useExitAnimation(rootRef, 260, {
    // Bản sao (đang đóng) bay về mã nhỏ. Mã nhỏ không còn (rời trang cùng
    // lúc) thì chỉ mờ đi tại chỗ.
    onClone: (clone) => {
      const panel = clone.querySelector<HTMLElement>('.lightbox-panel')
      const region = panel?.querySelector('[data-qr-region]')
      const origin = originRef.current
      if (!panel || !region) return
      // cloneNode không chép nội dung canvas: ảnh lót (nếu ảnh to chưa về) vẽ lại.
      const lining = panel.querySelector<HTMLCanvasElement>('canvas[data-qr-placeholder]')
      if (lining) paintThumb(lining, origin)
      const timing = { duration: ZOOM_OUT_MS, easing: appEasing(), fill: 'forwards' as const }
      if (!origin?.isConnected) {
        panel.animate([{ opacity: 1 }, { opacity: 0 }], timing)
        return
      }
      const to = flipTransform(
        panel.getBoundingClientRect(),
        region.getBoundingClientRect(),
        thumbQrRect(origin),
      )
      panel.animate(
        [
          { transform: 'none', opacity: 1 },
          { opacity: 1, offset: 0.6 },
          { transform: to, opacity: 0 },
        ],
        timing,
      )
    },
  })
  // Esc chỉ đóng lớp trên cùng + khoá cuộn trang phía sau (overlayStack.ts).
  useOverlayStack(onClose)
  const own = useOwnQr(cache ? url : null, sibling)
  const [imgFailed, setFailed] = useState(url === null)
  const failed = imgFailed || own.failed
  const src = cache ? own.src : url
  const [loaded, setLoaded] = useState(false)
  /** Ảnh to đã hiện hẳn (hết hiệu ứng mờ dần) → gỡ ảnh nhỏ lót bên dưới. */
  const [settled, setSettled] = useState(false)
  const placeholderRef = useRef<HTMLCanvasElement>(null)

  // Vẽ ảnh lót trước lần vẽ đầu.
  useLayoutEffect(() => {
    if (placeholderRef.current) paintThumb(placeholderRef.current, originRef.current)
  }, [placeholder, originRef])

  // Trước lần vẽ đầu (layout effect): tấm ảnh chưa bao giờ hiện ở chỗ cuối.
  useLayoutEffect(() => {
    const panel = panelRef.current
    const region = panel?.querySelector('[data-qr-region]')
    const origin = originRef.current
    if (!panel || !region || !origin || prefersReducedMotion()) return
    // Đo ở chỗ cuối thật: animation còn đang chạy (StrictMode chạy effect hai
    // lần) thì getBoundingClientRect trả hình đã biến đổi → phép bay rỗng.
    panel.getAnimations().forEach((a) => a.cancel())
    const from = flipTransform(
      panel.getBoundingClientRect(),
      region.getBoundingClientRect(),
      thumbQrRect(origin),
    )
    const animation = panel.animate(
      [
        { transform: from, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: ZOOM_IN_MS, easing: appEasing() },
    )
    return () => animation.cancel()
    // Chỉ lúc mở (`originRef` là ref, không đổi): đổi sang bản tự dựng giữa
    // chừng không bay lại.
  }, [originRef])

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (failed || loaded) return
    const timer = window.setTimeout(() => setFailed(true), SEPAY_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [failed, loaded])

  return createPortal(
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      {/* Màu phủ cố định, không lấy từ slate: chế độ tối đảo slate thành xám
          sáng. Dài quá đáy màn hình như lớp mờ của Modal (thanh công cụ của
          trình duyệt mobile). */}
      <div
        aria-hidden="true"
        className="modal-backdrop pointer-events-none fixed inset-x-0 top-0 h-[calc(100lvh+10rem)] bg-[rgb(12_11_10/0.78)] backdrop-blur-md"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        // Ảnh cao hơn rộng (540×633): bề rộng còn bị chặn theo chiều cao màn
        // hình × 0,85 để cả ảnh lọt màn hình thấp / nằm ngang.
        // `origin-top-left`: gốc của transform trong flipTransform.
        className="lightbox-panel relative w-[min(100%,32rem,calc((100dvh-3rem)*0.85))] origin-top-left overflow-hidden rounded-2xl bg-[#fff] shadow-2xl outline-none"
      >
        {failed ? (
          <div className="flex flex-col items-center px-6 pt-6 pb-5">
            <div data-qr-region className="aspect-square w-full">
              <LocalQr payload={payload} label={label} />
            </div>
            {/* Cùng thông tin với chân ảnh SePay (`showinfo` + `fullacc`). */}
            <p className="mt-3 text-base font-medium text-[#1c1917]">{bankShortName}</p>
            <p className="text-sm font-medium text-[#1c1917] tabular-nums select-text">
              {t('bank.qrAccountLine', { number: accountNumber })}
            </p>
            <p className="text-center text-xs text-[#57534e]">{bankFullName}</p>
          </div>
        ) : (
          <div className="relative aspect-[540/633] w-full">
            {/* Chờ ảnh to: vẽ lại chính ảnh nhỏ (đang hiện trên trang) vào đúng
                vùng mã — thứ bay ra là mã nhỏ phóng lên, rồi khung compact hiện
                dần đè lên. Canvas chứ không `<img>` cùng URL: SePay không gửi
                header cache nên `<img>` mới tải lại, trắng trơn mấy khung đầu;
                drawImage từ ảnh đã giải mã thì có ngay, không request nào.
                Giữ tới khi ảnh to hiện hẳn (ảnh SePay nền trong suốt, gỡ sớm
                là chớp trắng). Ảnh nhỏ chưa có thì ô xám. */}
            {!settled &&
              (placeholder ? (
                <canvas
                  ref={placeholderRef}
                  data-qr-placeholder
                  aria-hidden="true"
                  width={360}
                  height={360}
                  className="pointer-events-none absolute"
                  style={PLACEHOLDER_STYLE}
                />
              ) : (
                <div aria-hidden="true" className="absolute inset-0 bg-[#f1f1f0]" />
              ))}
            {/* Vùng mã trong ảnh, chỉ để đo cho hiệu ứng phóng. */}
            <div
              data-qr-region
              aria-hidden="true"
              className="pointer-events-none absolute aspect-square"
              style={{
                left: `${COMPACT_QR.left * 100}%`,
                top: `${COMPACT_QR.top * 100}%`,
                width: `${COMPACT_QR.size * 100}%`,
              }}
            />
            <img
              src={src ?? undefined}
              alt={label}
              width={SEPAY_COMPACT_SIZE.width}
              height={SEPAY_COMPACT_SIZE.height}
              decoding="async"
              draggable={false}
              referrerPolicy="no-referrer"
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
              onTransitionEnd={() => {
                if (loaded) setSettled(true)
              }}
              className={`relative h-full w-full transition-opacity duration-200 ease-(--ease-app) ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/** QR dựng trên máy: một `<path>` cho mọi ô đen, viền trắng 2 ô như ảnh SePay. */
function LocalQr({ payload, label }: { payload: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(payload, { ecc: 'M', border: 2 })
    let d = ''
    qr.data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`
      }),
    )
    return { size: qr.size, path: d }
  }, [payload])
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="h-full w-full"
    >
      <path d={path} fill="#000" />
    </svg>
  )
}
