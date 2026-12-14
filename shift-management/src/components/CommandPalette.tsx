import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import {
  Bell,
  BookOpen,
  Calculator,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  KeyRound,
  Languages,
  Layers,
  LayoutList,
  LogOut,
  MapPin,
  Monitor,
  Moon,
  MoonStar,
  Palette,
  Plus,
  ScrollText,
  Search,
  Sun,
  User,
  UserCog,
  IdCard,
  Users,
  Network,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useSchedule } from '../data/ScheduleContext'
import { useI18n } from '../i18n/I18nContext'
import type { Lang, TranslationKey } from '../i18n/translations'
import { useNotifications } from '../notifications/NotificationContext'
import { useTheme, type BaseThemePref } from '../theme/ThemeContext'
import { quickCalc, type CalcResult } from '../lib/quickCalc'
import { scrollRoot } from '../lib/scrollRoot'
import { uiCanManageTemplates, uiIsAdmin } from '../lib/uiBypass'
import { formatMinutesDuration, fromDateKey, toDateKey } from '../lib/time'
import { useExitAnimation } from './useExitAnimation'
import { useTwoStep } from './useTwoStep'
import { useTour } from '../help/TourProvider'
import { TOURS, TOUR_ORDER } from '../help/tours'
import { corrections } from '../lib/autocorrect'
import { validDateParam } from '../lib/canonicalParams'

/**
 * `help`: trang Hướng dẫn và các bài từng bước. Tách riêng để luôn xếp cuối —
 * gõ "điểm danh" là muốn tới chỗ điểm danh, không phải đọc bài về nó.
 */
type Group = 'result' | 'nav' | 'action' | 'staff' | 'help'

interface Command {
  id: string
  group: Group
  icon: typeof Search
  label: string
  hint?: string
  /** Từ khoá để tìm, đã bỏ dấu — gồm cả tiếng Việt lẫn tiếng Anh. */
  keywords: string
  /** `keep`: giữ bảng mở (chép kết quả, bấm đăng xuất lần đầu). */
  run: () => 'close' | 'keep'
}

const GROUP_LABEL: Record<Group, TranslationKey> = {
  result: 'palette.group.result',
  nav: 'palette.group.nav',
  action: 'palette.group.action',
  staff: 'palette.group.staff',
  help: 'palette.group.help',
}

/** Tên ngôn ngữ viết bằng chính ngôn ngữ đó — giống nhau ở mọi giao diện. */
const LANG_NAME: Record<Lang, string> = { vi: 'Tiếng Việt', en: 'English' }

/** Từ khoá riêng của từng ngôn ngữ (đã bỏ dấu), gồm cả mã `vi` / `en`. */
const LANG_COMMANDS: { id: Lang; kw: string }[] = [
  { id: 'vi', kw: 'vi tieng viet vietnamese' },
  { id: 'en', kw: 'en english tieng anh' },
]

/** "Ngày" → "ngay": gõ không dấu vẫn tìm được. */
function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
}

const splitWords = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * Một từ gõ vào khớp tốt tới đâu với một chuỗi (nhãn hay từ khoá). Bậc từ cao
 * xuống thấp: trùng cả dấu → trùng nguyên từ → đầu từ → nằm giữa từ. Trùng cả
 * dấu đứng đầu để gõ "tối" ra "Giao diện: Tối" trước "Ca của tôi" — hai chữ
 * chỉ khác nhau ở dấu, bỏ dấu đi là như nhau.
 */
function wordScore(text: string, raw: string | null, tok: string): number {
  if (raw) {
    const exact = splitWords(text.normalize('NFC').toLowerCase())
    if (exact.includes(raw)) return 6
    if (exact.some((w) => w.startsWith(raw))) return 5
  }
  const folded = splitWords(fold(text))
  if (folded.includes(tok)) return 4
  if (folded.some((w) => w.startsWith(tok))) return 3
  return fold(text).includes(tok) ? 1 : 0
}

/**
 * Điểm của một lệnh cho cả câu gõ. Khớp ở nhãn (thứ người dùng nhìn thấy)
 * nặng gấp đôi khớp ở từ khoá ẩn. `raws[i]` là từ gốc còn dấu, `null` khi từ
 * đó đã được tự sửa (lib/autocorrect.ts) — lúc đó dấu gốc không còn ý nghĩa.
 */
function commandScore(c: Command, raws: (string | null)[], tokens: string[]): number {
  return tokens.reduce(
    (sum, tok, i) =>
      sum +
      Math.max(wordScore(c.label, raws[i], tok) * 2, wordScore(c.keywords, raws[i], tok)),
    0,
  )
}

/**
 * Bảng lệnh nhanh, mở bằng Ctrl + K (⌘K trên Mac): đi tới trang, chạy thao
 * tác, xem ca của một người, và tính nhanh (số, giờ, ngày — xem
 * lib/quickCalc.ts). Kết quả là ngày thì Enter mở lịch ngày đó; số / giờ /
 * thời lượng thì Enter chép.
 */
export function CommandPalette({
  onClose,
  onCreateShift,
  onClaimTemplate,
  onManageLocations,
  onChangePassword,
  onCustomizeTheme,
  onSignOut,
}: {
  onClose: () => void
  onCreateShift: () => void
  onClaimTemplate: () => void
  /** Mở hộp Quản lý nơi trực (chỉ hiện lệnh với admin, khi đã chạy 012). */
  onManageLocations: () => void
  onChangePassword: () => void
  /** Mở ngăn Giao diện (ThemeDrawer). */
  onCustomizeTheme: () => void
  onSignOut: () => void
}) {
  const { t, lang, setLang, dateLocale } = useI18n()
  const { user } = useAuth()
  // Danh sách để chọn / lọc người: bỏ tài khoản đang ẩn (quản lý…).
  const { rosterProfiles, locationsAvailable, themePresets } = useSchedule()
  const { pref, setPref, custom, applyPreset } = useTheme()
  const { setCenterOpen } = useNotifications()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  /**
   * Ngày đang xem (Lịch / Tổng kết), không có thì hôm nay. Lệnh mở Lịch / Tổng
   * kết ghi sẵn `date=` để link luôn đầy đủ và đổi chế độ xem không nhảy ngày.
   */
  const viewedDate = validDateParam(params.get('date')) ?? toDateKey(new Date())
  const signOut = useTwoStep(onSignOut)
  const { start: startTour } = useTour()

  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  useExitAnimation(rootRef, 260)

  // Như Modal: khoá cuộn trang phía sau.
  useEffect(() => {
    const locked = [document.documentElement, scrollRoot()].filter(
      (el): el is HTMLElement => el !== null,
    )
    const previous = locked.map((el) => el.style.overflow)
    locked.forEach((el) => (el.style.overflow = 'hidden'))
    return () => locked.forEach((el, i) => (el.style.overflow = previous[i]))
  }, [])

  useEffect(() => {
    if (!copiedId) return
    const id = window.setTimeout(() => setCopiedId(null), 1500)
    return () => window.clearTimeout(id)
  }, [copiedId])

  const isAdmin = uiIsAdmin(user)
  // Cùng điều kiện với mục "Quản lý nơi trực" trong menu Tạo ca.
  const canManageLocations = locationsAvailable && uiCanManageTemplates(user)

  // ---- danh sách lệnh cố định ---------------------------------------------
  const fixed = useMemo<Command[]>(() => {
    const go = (path: string) => () => {
      navigate(path)
      return 'close' as const
    }
    const themes: { id: BaseThemePref; icon: typeof Sun; label: TranslationKey; kw: string }[] = [
      { id: 'light', icon: Sun, label: 'theme.light', kw: 'giao dien sang theme light' },
      { id: 'dark', icon: Moon, label: 'theme.dark', kw: 'giao dien toi theme dark' },
      { id: 'oled', icon: MoonStar, label: 'theme.oled', kw: 'giao dien toi oled den tuyen amoled black theme dark' },
      { id: 'system', icon: Monitor, label: 'theme.systemShort', kw: 'giao dien he thong theme system auto' },
    ]
    const list: Command[] = [
      { id: 'nav-day', group: 'nav', icon: CalendarDays, label: t('nav.timeline'), keywords: 'lich ngay schedule calendar day timeline', run: go(`/?date=${viewedDate}`) },
      { id: 'nav-week', group: 'nav', icon: CalendarDays, label: t('palette.weekView'), keywords: 'lich tuan schedule calendar week', run: go(`/?view=week&date=${viewedDate}`) },
      { id: 'nav-month', group: 'nav', icon: CalendarDays, label: t('palette.monthView'), keywords: 'lich thang schedule calendar month', run: go(`/?view=month&date=${viewedDate}`) },
      { id: 'nav-shifts', group: 'nav', icon: LayoutList, label: t('nav.allShifts'), keywords: 'tat ca ca all shifts list danh sach', run: go('/shifts') },
      { id: 'nav-summary', group: 'nav', icon: ClipboardCheck, label: t('nav.summary'), keywords: 'tong ket summary cham cong tinh cong hours', run: go(`/summary?date=${viewedDate}`) },
      { id: 'nav-mine', group: 'nav', icon: User, label: t('nav.myShifts'), keywords: 'ca cua toi my shifts', run: go('/my-shifts') },
      { id: 'nav-pending', group: 'nav', icon: Clock3, label: t('nav.pending'), keywords: 'cho xac nhan pending diem danh confirm', run: go('/pending') },
      { id: 'nav-logs', group: 'nav', icon: ScrollText, label: t('nav.actionLog'), keywords: 'nhat ky activity log logs', run: go('/logs') },
      { id: 'nav-profile', group: 'nav', icon: IdCard, label: t('nav.profile'), keywords: 'ho so cua toi ca nhan profile about me thong tin email ngay vao nghi viec ngan hang bank so tai khoan stk', run: go('/me') },
      { id: 'nav-status', group: 'nav', icon: Network, label: t('nav.status'), keywords: 'trang thai status ket noi connection', run: go('/status') },
      { id: 'nav-help', group: 'help', icon: BookOpen, label: t('nav.help'), keywords: 'huong dan help docs tai lieu guide cach dung', run: go('/help') },
      ...(isAdmin
        ? [{ id: 'nav-ops', group: 'nav' as const, icon: UserCog, label: t('nav.ops'), keywords: 'ops tai khoan accounts users nguoi dung an hien ngan hang bank so tai khoan', run: go('/ops') }]
        : []),
      {
        id: 'act-claim', group: 'action', icon: Layers, label: t('newShift.fromTemplate'), keywords: 'nhan ca mau claim template tao ca new shift',
        run: () => (onClaimTemplate(), 'close'),
      },
      {
        id: 'act-new', group: 'action', icon: Plus, label: t('newShift.manual'), keywords: 'tao ca moi thu cong new shift create manual them',
        run: () => (onCreateShift(), 'close'),
      },
      ...(canManageLocations
        ? [{
            id: 'act-locations', group: 'action' as const, icon: MapPin, label: t('loc.manage'),
            keywords: 'quan ly noi truc dia diem vi tri manage locations location fanpage discord',
            run: () => (onManageLocations(), 'close' as const),
          }]
        : []),
      {
        id: 'act-notif', group: 'action', icon: Bell, label: t('notif.title'), keywords: 'thong bao notifications',
        run: () => (setCenterOpen(true), 'close'),
      },
      ...themes.map((th): Command => ({
        id: `act-theme-${th.id}`, group: 'action', icon: th.icon,
        label: t('palette.theme', { theme: t(th.label) }),
        hint: pref === th.id ? t('palette.current') : undefined,
        keywords: th.kw,
        run: () => (setPref(th.id), 'close'),
      })),
      {
        id: 'act-theme-custom', group: 'action', icon: Palette, label: t('theme.customize'),
        keywords: 'giao dien tuy chinh gradient mau nen theme custom customize preset mau co san discord',
        run: () => (onCustomizeTheme(), 'close'),
      },
      // Giao diện đã lưu của mình: gõ tên là dùng được ngay, khỏi mở ngăn.
      ...(themePresets ?? []).map((preset): Command => ({
        id: `act-theme-preset-${preset.id}`, group: 'action', icon: Palette,
        label: t('palette.theme', { theme: preset.name }),
        hint: pref === 'custom' && custom?.presetId === preset.id ? t('palette.current') : undefined,
        keywords: `giao dien theme gradient ${preset.name}`,
        run: () => (applyPreset(preset), 'close'),
      })),
      // Mỗi ngôn ngữ một lệnh, đặt thẳng chứ không đảo: gõ "en" rồi Enter hai
      // lần vẫn là tiếng Anh.
      ...LANG_COMMANDS.map(({ id, kw }): Command => ({
        id: `act-lang-${id}`, group: 'action', icon: Languages,
        label: t('palette.lang', { lang: LANG_NAME[id] }),
        hint: lang === id ? t('palette.current') : undefined,
        keywords: `ngon ngu language doi ${kw}`,
        run: () => (setLang(id), 'close'),
      })),
      ...TOUR_ORDER.map((id): Command => ({
        id: `act-tour-${id}`, group: 'help', icon: GraduationCap,
        label: t('palette.tour', { title: TOURS[id].title[lang] }),
        keywords: `huong dan tung buoc wizard tour guide ${TOURS[id].title.vi} ${TOURS[id].title.en}`,
        run: () => (startTour(id), 'close'),
      })),
      {
        id: 'act-pwd', group: 'action', icon: KeyRound, label: t('pwd.title'), keywords: 'doi mat khau password change',
        run: () => (onChangePassword(), 'close'),
      },
      {
        id: 'act-signout', group: 'action', icon: LogOut,
        label: signOut.armed ? t('auth.signOutAgain') : t('auth.signOut'),
        keywords: 'dang xuat sign out logout thoat',
        run: () => (signOut.press(), 'keep'),
      },
    ]
    return list
  }, [t, lang, pref, custom, themePresets, isAdmin, canManageLocations, viewedDate, navigate, setPref, applyPreset, setLang, setCenterOpen, onCreateShift, onClaimTemplate, onManageLocations, onChangePassword, onCustomizeTheme, signOut, startTour])

  // ---- kết quả tính nhanh ---------------------------------------------------
  const calc = useMemo(() => quickCalc(query), [query])

  const results = useMemo<Command[]>(() => {
    const numberFmt = new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
      maximumFractionDigits: 10,
    })
    const copyCmd = (id: string, text: string, label: string, hint?: string): Command => ({
      id,
      group: 'result',
      icon: Calculator,
      label,
      hint: copiedId === id ? t('palette.copied') : (hint ?? t('palette.copy')),
      keywords: '',
      run: () => {
        void navigator.clipboard?.writeText(text)
        setCopiedId(id)
        return 'keep'
      },
    })
    const dayLabel = (d: Date) => format(d, 'EEEE, d/M/yyyy', { locale: dateLocale })

    return calc.map((r: CalcResult, i): Command => {
      const id = `calc-${i}`
      switch (r.kind) {
        case 'number': {
          const text = numberFmt.format(r.value)
          return copyCmd(id, String(Number(r.value.toFixed(10))), `= ${text}`)
        }
        case 'time': {
          const hhmm = `${String(Math.floor(r.minutes / 60)).padStart(2, '0')}:${String(r.minutes % 60).padStart(2, '0')}`
          const shift = r.dayOffset
            ? ` (${r.dayOffset > 0 ? '+' : '−'}${t('palette.days', { count: Math.abs(r.dayOffset) })})`
            : ''
          return copyCmd(id, hhmm, `= ${hhmm}${shift}`)
        }
        case 'duration': {
          const text = formatMinutesDuration(r.minutes)
          return copyCmd(id, text, `= ${text}`, `${t('palette.minutes', { count: r.minutes })} · ${copiedId === id ? t('palette.copied') : t('palette.copy')}`)
        }
        case 'days': {
          const text = t('palette.days', { count: r.days })
          return copyCmd(id, String(r.days), `= ${text}`)
        }
        case 'date':
          return {
            id, group: 'result', icon: CalendarDays,
            label: `= ${dayLabel(fromDateKey(r.date))}`,
            hint: t('palette.openDay'), keywords: '',
            run: () => (navigate(`/?date=${r.date}`), 'close'),
          }
        case 'datetime':
          return {
            id, group: 'result', icon: CalendarDays,
            label: `= ${format(r.at, 'HH:mm')} · ${dayLabel(r.at)}`,
            hint: t('palette.openDay'), keywords: '',
            run: () => (navigate(`/?date=${toDateKey(r.at)}`), 'close'),
          }
      }
    })
  }, [calc, lang, dateLocale, copiedId, t, navigate])

  // ---- lọc ------------------------------------------------------------------
  const { items, corrected } = useMemo(() => {
    const words = query.trim().split(/\s+/).filter(Boolean)
    // Chỉ gợi ý người khi đã gõ: danh sách cả nhóm ngay từ đầu thì quá dài.
    const staff: Command[] = words.length
      ? rosterProfiles.map((p) => ({
          id: `staff-${p.id}`,
          group: 'staff' as const,
          icon: Users,
          label: t('palette.staffShifts', { name: p.display_name }),
          // Danh bạ không có email (011), nên chỉ tìm được theo tên.
          keywords: 'ca shifts',
          run: () => (navigate(`/shifts?staff=${p.id}`), 'close' as const),
        }))
      : []
    const hays = [...fixed, ...staff].map((c) => fold(`${c.label} ${c.keywords}`))
    const known = (tok: string) => hays.some((hay) => hay.includes(tok))

    // Từ nào không khớp lệnh nào thì thử các cách sửa (lib/autocorrect.ts):
    // gõ nhanh "dark" mà bộ gõ tiếng Việt biến thành "dảk" vẫn ra kết quả.
    const original = words.map(fold)
    const tokens = words.map((w, i) => {
      const tok = original[i]
      if (known(tok)) return tok
      return corrections(w).find(known) ?? tok
    })
    const changed = tokens.some((tok, i) => tok !== original[i])
    const matches = (c: Command) => {
      const hay = fold(`${c.label} ${c.keywords}`)
      return tokens.every((tok) => hay.includes(tok))
    }

    // Nhóm Hướng dẫn luôn xuống cuối, kể cả khi chưa gõ gì (sort giữ ổn định
    // thứ tự các lệnh còn lại).
    const docsLast = (a: Command, b: Command) =>
      Number(a.group === 'help') - Number(b.group === 'help')
    const matched = [
      ...fixed.filter(matches),
      ...staff.filter(matches).slice(0, 6),
    ].sort(docsLast)
    if (!tokens.length) {
      return { items: [...results, ...matched], corrected: null }
    }

    // Xếp theo độ khớp. Danh sách vẽ tiêu đề nhóm mỗi khi đổi nhóm, nên giữ
    // các lệnh cùng nhóm liền nhau: nhóm nào có lệnh khớp nhất thì lên trước,
    // trong nhóm thì lệnh khớp hơn lên trước. Bằng điểm thì giữ thứ tự gốc.
    const raws = words.map((w, i) =>
      tokens[i] === original[i] ? w.normalize('NFC').toLowerCase() : null,
    )
    const score = new Map(matched.map((c) => [c.id, commandScore(c, raws, tokens)]))
    const best = new Map<Command['group'], number>()
    const groupOrder = new Map<Command['group'], number>()
    matched.forEach((c, i) => {
      best.set(c.group, Math.max(best.get(c.group) ?? 0, score.get(c.id) ?? 0))
      if (!groupOrder.has(c.group)) groupOrder.set(c.group, i)
    })
    const ranked = matched
      .map((c, i) => ({ c, i }))
      .sort(
        (a, b) =>
          // Tính năng trước tài liệu, dù bài hướng dẫn trùng chữ hơn.
          docsLast(a.c, b.c) ||
          (best.get(b.c.group) ?? 0) - (best.get(a.c.group) ?? 0) ||
          // Hai nhóm bằng điểm: giữ thứ tự nhóm gốc, không cho xen kẽ nhau.
          (groupOrder.get(a.c.group) ?? 0) - (groupOrder.get(b.c.group) ?? 0) ||
          (score.get(b.c.id) ?? 0) - (score.get(a.c.id) ?? 0) ||
          a.i - b.i,
      )
      .map(({ c }) => c)

    return {
      items: [...results, ...ranked],
      corrected: changed ? tokens.join(' ') : null,
    }
  }, [query, results, fixed, rosterProfiles, t, navigate])

  const activeIndex = Math.min(active, Math.max(0, items.length - 1))

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  function runAt(index: number) {
    const cmd = items[index]
    if (!cmd) return
    if (cmd.run() === 'close') onClose()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((activeIndex + 1) % Math.max(1, items.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((activeIndex - 1 + items.length) % Math.max(1, items.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      runAt(activeIndex)
    } else if (e.key === 'Escape') {
      // Không để Esc lọt xuống hộp thoại đang mở phía dưới (nếu có).
      e.stopPropagation()
      onClose()
    }
  }

  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent)

  return (
    <div ref={rootRef} className="fixed inset-0 z-[55]">
      <div
        aria-hidden="true"
        onMouseDown={onClose}
        className="modal-backdrop absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] dark:bg-black/60"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.title')}
        className="palette-panel glass-float relative mx-auto mt-[max(1rem,10vh)] flex max-h-[min(36rem,80dvh)] w-[calc(100%-2rem)] max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-4">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
            placeholder={t('palette.placeholder')}
            aria-label={t('palette.title')}
            className="min-h-13 w-full bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
          />
          <kbd className="hidden shrink-0 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-400 sm:block">
            Esc
          </kbd>
        </div>

        {/* Nói rõ đã tự sửa, để kết quả không trông như tìm bừa. */}
        {corrected && (
          <p className="border-b border-slate-100 px-4 py-1.5 text-xs text-slate-500">
            {t('palette.correctedTo', { query: corrected })}
          </p>
        )}

        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                {t('palette.empty')}
              </p>
              <p className="mt-1 text-xs text-slate-500">{t('palette.examples')}</p>
            </div>
          ) : (
            items.map((cmd, i) => {
              const Icon = cmd.icon
              const newGroup = i === 0 || items[i - 1].group !== cmd.group
              const isActive = i === activeIndex
              const danger = cmd.id === 'act-signout' && signOut.armed
              return (
                <div key={cmd.id}>
                  {newGroup && (
                    <p className="px-3 pt-2 pb-1 text-xs font-medium text-slate-400">
                      {t(GROUP_LABEL[cmd.group])}
                    </p>
                  )}
                  <button
                    type="button"
                    data-index={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => runAt(i)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                      danger
                        ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                        : isActive
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-700'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive || danger ? '' : 'text-slate-400'
                      }`}
                    />
                    <span
                      className={`min-w-0 flex-1 truncate ${
                        cmd.group === 'result' ? 'font-medium tabular-nums' : ''
                      }`}
                    >
                      {cmd.label}
                    </span>
                    {cmd.hint && (
                      <span className="shrink-0 truncate text-xs text-slate-400">
                        {cmd.hint}
                      </span>
                    )}
                  </button>
                </div>
              )
            })
          )}
        </div>

        <div className="hidden items-center gap-4 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500 sm:flex glass-footer">
          <span>
            <kbd className="font-medium">↑↓</kbd> {t('palette.hintMove')}
          </span>
          <span>
            <kbd className="font-medium">Enter</kbd> {t('palette.hintRun')}
          </span>
          <span className="ml-auto">
            <kbd className="font-medium">{mac ? '⌘K' : 'Ctrl K'}</kbd>
          </span>
        </div>
      </div>
    </div>
  )
}
