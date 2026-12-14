import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type { Bank } from '../lib/bankList'
import { findBank, searchBanks } from '../lib/bank'
import { useI18n } from '../i18n/I18nContext'
import { useExitAnimation } from './useExitAnimation'

/** Danh sách cao tối đa — để quyết định mở xuống hay mở lên. */
const PANEL_MAX_H = 288
/** Thấp nhất ngần này dù chỗ trống còn ít hơn (vẫn cuộn được). */
const PANEL_MIN_H = 120
/** Bảng rộng ít nhất ngần này (w-80) để đọc được tên đầy đủ khi ô hẹp. */
const PANEL_MIN_W = 320
const GAP = 4
const EDGE = 8

interface Placement {
  left: number
  width: number
  top?: number
  bottom?: number
  up: boolean
  /** Chiều cao tối đa của danh sách: phần còn NHÌN THẤY ở phía mở ra. */
  maxHeight: number
}

/**
 * Như `placePopover` nhưng đo theo visual viewport: ô này mở bàn phím ảo,
 * mà trên iOS / Android `innerHeight` không co lại khi bàn phím hiện — đo theo
 * nó thì danh sách mở xuống nằm khuất sau bàn phím, gõ tìm mà không thấy kết
 * quả. Chiều cao danh sách cũng bị chặn theo phần còn thấy.
 */
function placePanel(anchor: HTMLElement): Placement {
  const r = anchor.getBoundingClientRect()
  const vv = window.visualViewport
  const viewTop = vv ? vv.offsetTop : 0
  const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  const below = viewBottom - r.bottom - GAP - EDGE
  const above = r.top - viewTop - GAP - EDGE
  const up = below < Math.min(PANEL_MAX_H, 160) && above > below
  const maxHeight = Math.max(PANEL_MIN_H, Math.min(PANEL_MAX_H, up ? above : below))
  const vw = document.documentElement.clientWidth
  const width = Math.max(r.width, PANEL_MIN_W)
  const left = Math.max(EDGE, Math.min(r.left, vw - width - EDGE))
  return up
    ? { left, width: r.width, bottom: window.innerHeight - r.top + GAP, up, maxHeight }
    : { left, width: r.width, top: r.bottom + GAP, up, maxHeight }
}

/**
 * Ô chọn ngân hàng: lai giữa ô chữ và danh sách. Gõ để lọc (không dấu, theo
 * tên ngắn, mã VCB / TCB…, tên đầy đủ hay tên cũ), ↑ ↓ rồi Enter để chọn,
 * hoặc bấm mũi tên để xem cả danh sách. Chữ gõ KHÔNG bao giờ thành giá trị:
 * rời ô mà chưa chọn thì ô trở về ngân hàng đang chọn — chỉ lưu được tên có
 * trong danh sách (`supabase/020_bank_list.sql` chặn cả ở database).
 *
 * Cùng cách làm với `Select`: danh sách vẽ vào `document.body` và đặt
 * `fixed` theo ô (không bị khung cuộn cắt), tiêu điểm luôn ở ô nhập
 * (`aria-activedescendant`), Esc chỉ đóng danh sách chứ không đóng hộp thoại
 * bọc ngoài.
 *
 * `value` là tên đã lưu; tên không có trong danh sách (gõ tay trước 020)
 * hiện như ô trống — nơi gọi tự báo cho người dùng.
 */
export function BankSelect({
  id,
  value,
  onChange,
  className = '',
  invalid = false,
  describedBy,
  disabled = false,
}: {
  id?: string
  value: string
  onChange: (bankName: string) => void
  /** Lớp của ô nhập — truyền đúng lớp của các ô bên cạnh để khớp. */
  className?: string
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
}) {
  const { t } = useI18n()
  const listId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  /** Chữ đang gõ; `null` = không gõ gì, ô hiện ngân hàng đang chọn. */
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [placement, setPlacement] = useState<Placement | null>(null)

  const selected = findBank(value)
  const results = useMemo(() => searchBanks(query ?? ''), [query])

  function measure() {
    if (wrapRef.current) setPlacement(placePanel(wrapRef.current))
  }

  /**
   * Bôi đen cả tên đang hiện để gõ là thay luôn. Gọi cả khi bấm vào ô: cú
   * bấm làm ô nhận tiêu điểm sẽ đặt lại con trỏ SAU onFocus, xoá vùng chọn.
   */
  function selectShown() {
    const el = inputRef.current
    if (el && el.selectionStart === el.selectionEnd) el.select()
  }

  /** Mở danh sách; không gõ gì thì trỏ sẵn vào ngân hàng đang chọn. */
  function show(list: readonly Bank[] = results) {
    if (disabled) return
    measure()
    const at = selected ? list.indexOf(selected) : -1
    setActive(at >= 0 ? at : 0)
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setQuery(null)
  }

  /** Đóng mà tiêu điểm vẫn ở ô: bôi đen lại tên để gõ tiếp là tìm lại từ đầu. */
  const reselect = useRef(false)
  function closeKeepingFocus() {
    close()
    reselect.current = true
  }
  // Bôi đen NGAY sau khi ô vẽ lại tên (React đặt lại `value` là con trỏ về
  // cuối): chạy trước phím kế tiếp, gõ liền tay cũng không mất chữ đầu.
  useLayoutEffect(() => {
    if (!reselect.current || query !== null) return
    reselect.current = false
    if (document.activeElement === inputRef.current) inputRef.current?.select()
  })

  function choose(bank: Bank | undefined) {
    if (!bank) return
    closeKeepingFocus()
    if (bank.shortName !== value) onChange(bank.shortName)
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (disabled) return
    // Đang gõ bộ gõ có ghép chữ (Telex / VNI của macOS, bàn phím điện thoại):
    // Enter / ↑ ↓ là của bộ gõ, không phải chọn ngân hàng.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) show()
        else setActive((i) => Math.min(i + 1, results.length - 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) show()
        else setActive((i) => Math.max(i - 1, 0))
        break
      case 'Enter':
        // Đang mở danh sách thì Enter là chọn, không gửi form bọc ngoài.
        if (open) {
          e.preventDefault()
          choose(results[active])
        }
        break
      case 'Escape':
        if (open || query !== null) {
          // Chỉ đóng danh sách, không để Esc lan lên đóng luôn hộp thoại.
          e.preventDefault()
          e.stopPropagation()
          closeKeepingFocus()
        }
        break
      case 'Tab':
        close()
        break
    }
  }

  // Bấm ra ngoài thì đóng và bỏ chữ đang gõ.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (wrapRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
      setQuery(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // Ô bị khoá trong lúc đang mở (ví dụ đang lưu).
  if (disabled && open) setOpen(false)

  const shown = query ?? selected?.shortName ?? ''

  return (
    <div ref={wrapRef} className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          open && results[active] ? `${listId}-${active}` : undefined
        }
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        disabled={disabled}
        value={shown}
        placeholder={t('bank.bankNamePlaceholder')}
        // Chọn cả chữ khi vào ô: gõ là thay luôn tên đang hiện, khỏi xoá tay.
        onFocus={(e) => e.currentTarget.select()}
        onClick={() => {
          if (!open) {
            selectShown()
            show()
          } else if (query === null) {
            // Chưa gõ gì: bấm lại vào ô là đóng (trên điện thoại khỏi phải
            // nhắm vào nút mũi tên).
            close()
          }
        }}
        onChange={(e) => {
          const next = e.target.value
          setQuery(next)
          setActive(0)
          if (!open) {
            measure()
            setOpen(true)
          }
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          // Danh sách chặn mousedown nên bấm vào đó không làm ô mất tiêu
          // điểm; tới đây là thật sự rời ô.
          close()
        }}
        className={`${className} pr-24 sm:pr-20`}
      />
      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-1 pr-1">
        {selected && query === null && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] leading-none font-medium text-slate-500 tabular-nums">
            {selected.code}
          </span>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label={t('bank.showList')}
          data-tooltip={t('bank.showList')}
          disabled={disabled}
          // Giữ tiêu điểm ở ô nhập.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) close()
            else {
              inputRef.current?.focus()
              inputRef.current?.select()
              setQuery(null)
              show(searchBanks(''))
            }
          }}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-md text-slate-400 transition hover:text-slate-600 disabled:opacity-60 sm:h-7 sm:w-7"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open &&
        placement &&
        createPortal(
          <BankPanel
            id={listId}
            panelRef={panelRef}
            anchorRef={wrapRef}
            pos={placement}
            onReposition={setPlacement}
            results={results}
            query={query ?? ''}
            value={value}
            active={active}
            onHover={setActive}
            onChoose={choose}
          />,
          document.body,
        )}
    </div>
  )
}

function BankPanel({
  id,
  panelRef,
  anchorRef,
  pos,
  onReposition,
  results,
  query,
  value,
  active,
  onHover,
  onChoose,
}: {
  id: string
  panelRef: RefObject<HTMLDivElement | null>
  anchorRef: RefObject<HTMLDivElement | null>
  pos: Placement
  onReposition: (pos: Placement) => void
  results: readonly Bank[]
  query: string
  value: string
  active: number
  onHover: (index: number) => void
  onChoose: (bank: Bank) => void
}) {
  const { t } = useI18n()
  useExitAnimation(panelRef, 140)

  // Bám theo ô khi cuộn (cả khung cuộn trong hộp thoại — nghe ở pha capture)
  // và khi đổi cỡ cửa sổ / bàn phím ảo hiện ra.
  useEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => onReposition(placePanel(anchor)))
    }
    const vv = window.visualViewport
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    // Bàn phím ảo hiện / ẩn, hay trang bị đẩy lên khi gõ: chỉ visual
    // viewport đổi.
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
    }
  }, [anchorRef, onReposition])

  // Dòng đang trỏ luôn nằm trong khung nhìn khi đi bằng phím. Tìm trong
  // chính bảng này, không theo cả trang (bản sao đang mờ dần khi vừa đóng).
  useEffect(() => {
    panelRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [panelRef, active])

  return (
    <div
      ref={panelRef}
      // Giữ tiêu điểm trên ô nhập: bấm vào danh sách không làm ô mất tiêu điểm.
      onMouseDown={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width }}
      className={`select-panel glass-float fixed z-[65] w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-slate-900/10 ${
        pos.up ? 'is-up' : ''
      }`}
    >
      {/* Listbox luôn có mặt (rỗng khi không khớp) để aria-controls của ô
          không trỏ vào chỗ trống; câu "không có" đọc qua vùng status. */}
      {results.length === 0 && (
        <p role="status" className="px-3 py-3 text-sm text-slate-500">
          {t('bank.noMatch', { query: query.trim() })}
        </p>
      )}
      <div
        id={id}
        role="listbox"
        aria-label={t('bank.bankName')}
        style={{ maxHeight: pos.maxHeight }}
        className={`overflow-y-auto overscroll-contain ${results.length > 0 ? 'p-1' : ''}`}
      >
          {results.map((bank, i) => {
            const isSelected = bank.shortName === value
            return (
              <div
                key={bank.code}
                id={`${id}-${i}`}
                data-index={i}
                role="option"
                aria-selected={isSelected}
                onPointerMove={() => {
                  if (i !== active) onHover(i)
                }}
                onClick={() => onChoose(bank)}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 sm:min-h-9 ${
                  i === active ? 'bg-slate-100' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-2 text-base sm:text-sm">
                    <span
                      className={`truncate ${
                        isSelected ? 'font-medium text-indigo-700' : 'font-medium text-slate-900'
                      }`}
                    >
                      {bank.shortName}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                      {bank.code}
                    </span>
                  </p>
                  <p className="truncate text-xs text-slate-500">{bank.name}</p>
                </div>
                <Check
                  className={`h-4 w-4 shrink-0 ${isSelected ? 'text-indigo-600' : 'invisible'}`}
                />
              </div>
            )
          })}
      </div>
    </div>
  )
}
