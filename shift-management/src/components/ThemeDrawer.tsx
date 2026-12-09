import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  AlertTriangle,
  ArrowUp,
  Dices,
  Monitor,
  Moon,
  MoonStar,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import type { ThemeBase, ThemeLook, ThemePreset, ThemePresetInput, UUID } from '../types'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { useSchedule } from '../data/ScheduleContext'
import { useNotify } from '../notifications/NotificationContext'
import { useTheme, type BaseThemePref } from '../theme/ThemeContext'
import {
  MAX_THEME_COLORS,
  MAX_THEME_PRESETS,
  THEME_NAME_MAX,
  normalizeHex,
  randomThemeLook,
  swatchGradient,
  validateThemeInput,
} from '../lib/themeGradient'
import { THEME_TEMPLATES, type ThemeTemplateId } from '../lib/themeTemplates'
import { Checkbox } from './Checkbox'
import { LoadError } from './LoadError'
import { useOverlayStack } from './overlayStack'
import { useExitAnimation } from './useExitAnimation'
import { useTwoStep } from './useTwoStep'

/** Cảnh báo "chưa lưu" giữ bao lâu — cùng nhịp với Modal. */
const UNSAVED_CONFIRM_MS = 4000

const MODES: { id: BaseThemePref; icon: typeof Sun; label: TranslationKey }[] = [
  { id: 'system', icon: Monitor, label: 'theme.systemShort' },
  { id: 'light', icon: Sun, label: 'theme.light' },
  { id: 'dark', icon: Moon, label: 'theme.dark' },
  { id: 'oled', icon: MoonStar, label: 'theme.oled' },
]

const BASES: { id: ThemeBase; icon: typeof Sun; label: TranslationKey }[] = [
  { id: 'light', icon: Sun, label: 'theme.light' },
  { id: 'dark', icon: Moon, label: 'theme.dark' },
]

/** Không kèm màu viền: viền thường / viền lỗi do chỗ dùng chọn một trong hai. */
const fieldClass =
  'glass-field min-h-11 sm:min-h-0 rounded-md border bg-white px-2.5 py-1.5 text-base sm:text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
const inputClass = `w-full ${fieldClass}`
const labelClass = 'block text-xs font-medium text-slate-600'
const sectionTitle = 'text-xs font-medium text-slate-500'
const secondaryButton =
  'glass-btn inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 sm:py-1.5'
const primaryButton =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md btn-gradient bg-indigo-600 px-3 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-0 sm:py-1.5'
const iconBase =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition disabled:pointer-events-none disabled:opacity-40 sm:h-8 sm:w-8'
const iconButton = `${iconBase} text-slate-400 hover:bg-slate-100 hover:text-slate-700`

/**
 * Một màu trong form. `text` là chữ đang gõ trong ô mã (có thể dở dang),
 * `hex` là mã hợp lệ gần nhất — xem trước và ô chọn màu luôn dùng `hex`, nên
 * gõ dở "#4f" không làm cả app đổi màu lung tung.
 */
interface DraftColor {
  key: number
  hex: string
  text: string
}

interface Draft {
  /** `null` = giao diện mới. */
  id: UUID | null
  name: string
  base: ThemeBase
  colors: DraftColor[]
  angle: number
  intensity: number
  buttons: boolean
  glass: boolean
}

let colorKey = 0
const nextColorKey = () => ++colorKey

function draftFrom(id: UUID | null, name: string, look: ThemeLook): Draft {
  return {
    id,
    name,
    base: look.base,
    colors: look.colors.map((hex) => ({ key: nextColorKey(), hex, text: hex })),
    angle: look.angle,
    intensity: look.intensity,
    buttons: look.buttons,
    // Bản lưu trên máy từ trước 018 không có khoá này.
    glass: look.glass === true,
  }
}

function lookOf(draft: Draft): ThemeLook {
  return {
    base: draft.base,
    colors: draft.colors.map((c) => normalizeHex(c.text) ?? c.hex),
    angle: draft.angle,
    intensity: draft.intensity,
    buttons: draft.buttons,
    glass: draft.glass,
  }
}

function inputOf(draft: Draft): ThemePresetInput {
  return { ...lookOf(draft), name: draft.name.trim() }
}

/** So sánh form với bản gốc: bỏ `key` (chỉ để React phân biệt hàng). */
function fingerprint(draft: Draft): string {
  return JSON.stringify(inputOf(draft))
}

/**
 * Áp một mẫu hai lần thì tên thứ hai thành "Bình minh 2" — database không
 * cấm trùng tên, nhưng hai dòng y hệt nhau trong danh sách thì không biết
 * dòng nào là dòng nào.
 */
function uniqueName(base: string, presets: ThemePreset[]): string {
  const taken = new Set(presets.map((p) => p.name.trim().toLowerCase()))
  const fit = (s: string) => [...s].slice(0, THEME_NAME_MAX).join('').trim()
  if (!taken.has(base.toLowerCase())) return fit(base)
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`
    const candidate = fit([...base].slice(0, THEME_NAME_MAX - suffix.length).join('') + suffix)
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}

/**
 * Ngăn Giao diện: chọn chế độ có sẵn, xem thử / áp dụng mẫu, quản lý giao diện
 * gradient đã lưu (tối đa `MAX_THEME_PRESETS` mỗi tài khoản) và form chỉnh.
 *
 * Mọi thay đổi xem trước ngay trên cả app phía sau (`setPreview`), như trình
 * chỉnh theme của Discord — vì vậy không có lớp phủ tối. Đóng theo cách
 * nào cũng bỏ bản xem trước. Ngăn này thoáng qua nên không lên URL (như Đổi
 * mật khẩu).
 *
 * Từ 640px: cột bên phải. Mobile: tấm trượt từ đáy, cao tối đa 75dvh để phần
 * trên của app vẫn lộ ra cho thấy bản xem trước.
 *
 * Đang chỉnh mà có thay đổi chưa lưu: bấm nền không đóng, ✕ / Esc phải bấm hai
 * lần — giống `Modal` với `dirty`. Nút Huỷ trong form là ý định rõ ràng nên bỏ
 * thay đổi ngay.
 */
export function ThemeDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const { pref, setPref, custom, applyPreset, setPreview } = useTheme()
  const {
    themePresets,
    themePresetsLoaded,
    themePresetsError,
    retryThemePresets,
    themeGlassAvailable,
    createThemePreset,
    updateThemePreset,
    deleteThemePreset,
  } = useSchedule()
  const notify = useNotify()

  const rootRef = useRef<HTMLDivElement>(null)
  useExitAnimation(rootRef, 260)

  /** 017 đã chạy (hoặc chưa biết vì đang tải) — `null` là chắc chắn chưa có bảng. */
  const available = themePresets !== null
  const presets = useMemo(() => themePresets ?? [], [themePresets])
  const full = presets.length >= MAX_THEME_PRESETS
  const activeId = pref === 'custom' ? (custom?.presetId ?? null) : null

  const [previewId, setPreviewId] = useState<ThemeTemplateId | null>(null)
  const previewTemplate = THEME_TEMPLATES.find((tpl) => tpl.id === previewId) ?? null
  const [applying, setApplying] = useState(false)
  /**
   * Chặn bấm / Enter lần hai trong cùng nhịp, trước khi `applying` / `saving`
   * kịp vẽ lại nút thành disabled: mỗi lần gửi là một chỗ lưu.
   */
  const busyRef = useRef(false)
  /** Tải danh sách hỏng và chưa có gì để hiện: báo lý do thay vì "Đang tải…". */
  const loadFailed = !themePresetsLoaded && themePresetsError !== null

  const [draft, setDraft] = useState<Draft | null>(null)
  const [pristine, setPristine] = useState('')
  const [saving, setSaving] = useState(false)
  /** Lỗi tên trống chỉ hiện sau khi bấm Lưu, không phải lúc vừa mở form. */
  const [showNameError, setShowNameError] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const dirty = draft !== null && !saving && fingerprint(draft) !== pristine

  // ---- xem trước ------------------------------------------------------------
  const previewLook = useMemo<ThemeLook | null>(
    () => (draft ? lookOf(draft) : (previewTemplate?.look ?? null)),
    [draft, previewTemplate],
  )
  // Giữ bản mới nhất ở ref: effect chỉ chạy lại khi bản xem trước đổi, không
  // phụ thuộc việc `setPreview` có giữ nguyên tham chiếu hay không.
  const setPreviewRef = useRef(setPreview)
  useEffect(() => {
    setPreviewRef.current = setPreview
  })
  useEffect(() => {
    setPreviewRef.current(previewLook)
  }, [previewLook])
  useEffect(() => () => setPreviewRef.current(null), [])

  // ---- đóng: Esc, nền, ✕ ------------------------------------------------------
  const [warned, setWarned] = useState(false)
  useEffect(() => {
    if (!warned) return
    const id = window.setTimeout(() => setWarned(false), UNSAVED_CONFIRM_MS)
    return () => window.clearTimeout(id)
  }, [warned])
  const showWarning = dirty && warned

  function requestClose() {
    if (!dirty || warned) onClose()
    else setWarned(true)
  }

  // Từ 640px ngăn nằm cạnh phải và ĐẨY trang sang bên (`data-side-panel`,
  // index.css) chứ không đè lên: bản xem thử là cả app, che bớt nó đi là sai
  // mục đích. Trang vẫn cuộn / bấm được nên không khoá cuộn và không có lớp
  // bắt bấm ra ngoài. Dưới 640px vẫn là tấm trượt từ đáy, khoá như cũ. Chốt
  // một lần lúc mở — xoay máy / đổi cỡ cửa sổ khi đang mở không đổi kiểu.
  const [pushMode] = useState(() => window.matchMedia('(min-width: 640px)').matches)
  useEffect(() => {
    if (!pushMode) return
    const root = document.documentElement
    root.setAttribute('data-side-panel', '')
    return () => root.removeAttribute('data-side-panel')
  }, [pushMode])

  // Chung chồng lớp phủ với Modal: mở từ Ctrl + K đè lên form ca thì Esc chỉ
  // đóng ngăn này, và khoá cuộn được trả đúng khi lớp cuối cùng đóng — mỗi
  // lớp tự khoá / tự trả thì đóng lệch thứ tự là trang kẹt `overflow: hidden`.
  // Chế độ đẩy trang thì không khoá cuộn (xem trên).
  useOverlayStack(requestClose, !pushMode)

  // ---- thao tác ---------------------------------------------------------------
  function chooseMode(mode: BaseThemePref) {
    setPreviewId(null)
    setPref(mode)
  }

  async function applyTemplate() {
    if (!previewTemplate || full || !available || !themePresetsLoaded) return
    if (busyRef.current) return
    busyRef.current = true
    const name = uniqueName(t(previewTemplate.nameKey), presets)
    setApplying(true)
    try {
      const created = await createThemePreset({ ...previewTemplate.look, name })
      applyPreset(created)
      setPreviewId(null)
      notify.success('notif.theme.applied', { name })
    } catch (err) {
      notify.error('notif.theme.saveFailed', err, { name })
    } finally {
      busyRef.current = false
      setApplying(false)
    }
  }

  function openEditor(next: Draft) {
    setDraft(next)
    setPristine(fingerprint(next))
    setShowNameError(false)
    setWarned(false)
  }

  function openNew() {
    // Bắt đầu từ thứ đang thấy: mẫu đang xem thử, giao diện đang dùng, hay
    // mẫu đầu tiên cùng nền sáng / tối với màn hình bây giờ.
    const dark = document.documentElement.dataset.theme === 'dark'
    const source =
      previewTemplate?.look ??
      (pref === 'custom' && custom ? custom.look : null) ??
      (THEME_TEMPLATES.find((tpl) => tpl.look.base === (dark ? 'dark' : 'light')) ??
        THEME_TEMPLATES[0]).look
    const name = previewTemplate
      ? uniqueName(t(previewTemplate.nameKey), presets)
      : uniqueName(t('themeDrawer.newName', { n: presets.length + 1 }), presets)
    setPreviewId(null)
    openEditor(draftFrom(null, name, source))
  }

  function openEdit(preset: ThemePreset) {
    setPreviewId(null)
    openEditor(draftFrom(preset.id, preset.name, preset))
  }

  function choosePreset(preset: ThemePreset) {
    setPreviewId(null)
    applyPreset(preset)
  }

  async function removePreset(preset: ThemePreset) {
    const params = { name: preset.name }
    try {
      await deleteThemePreset(preset.id)
      // Xoá đúng cái đang dùng trên máy này: về chế độ nền của nó, không để
      // máy giữ một giao diện không còn trong tài khoản.
      if (activeId === preset.id) setPref(preset.base)
      notify.success('notif.theme.deleted', params)
    } catch (err) {
      notify.error('notif.theme.deleteFailed', err, params)
    }
  }

  async function save() {
    // Cùng điều kiện với nút Lưu: Enter trong ô tên không đi qua `disabled`.
    if (!draft || !canSave || busyRef.current) return
    const input = inputOf(draft)
    const reason = validateThemeInput(input)
    if (reason === 'name') {
      setShowNameError(true)
      nameRef.current?.focus()
      return
    }
    // Màu / hướng / độ đậm do form tự giữ trong giới hạn, không gõ sai được.
    if (reason) return
    const params = { name: input.name }
    busyRef.current = true
    setSaving(true)
    try {
      if (draft.id) {
        const before = presets.find((p) => p.id === draft.id)
        const fresh = await updateThemePreset(draft.id, input)
        // Lưu là dùng luôn: vừa nhìn thấy nó trên cả app, đóng form mà trả về
        // giao diện cũ thì như thể chưa lưu. Ưu tiên bản đọc lại (mốc
        // `updated_at` của máy chủ).
        const saved = fresh ?? (before ? { ...before, ...input } : null)
        if (saved) applyPreset(saved)
      } else {
        applyPreset(await createThemePreset(input))
      }
      notify.success('notif.theme.saved', params)
      setDraft(null)
    } catch (err) {
      notify.error('notif.theme.saveFailed', err, params)
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  // ---- form --------------------------------------------------------------------
  function patch(next: Partial<Draft>) {
    setDraft((d) => (d ? { ...d, ...next } : d))
  }
  function patchColor(key: number, next: Partial<DraftColor>) {
    setDraft((d) =>
      d ? { ...d, colors: d.colors.map((c) => (c.key === key ? { ...c, ...next } : c)) } : d,
    )
  }

  const nameLength = draft ? [...draft.name.trim()].length : 0
  const nameTooLong = nameLength > THEME_NAME_MAX
  const nameError = nameTooLong || (showNameError && nameLength === 0)
  /** Nút Lưu và Enter trong ô tên dùng chung điều kiện này. */
  const canSave = draft !== null && !saving && !nameTooLong && !(draft.id === null && full)

  const title = draft
    ? t(draft.id ? 'themeDrawer.editTitle' : 'themeDrawer.newTitle')
    : t('themeDrawer.title')

  return (
    // z-[52]: trên Modal (z-50) — mở từ Ctrl + K khi form ca đang mở thì ngăn
    // phải nằm trên, không bị lớp mờ của form che — dưới Ctrl + K (z-[55]).
    <div ref={rootRef} className="fixed inset-0 z-[52] sm:pointer-events-none">
      {/* Lớp bắt bấm ra ngoài (chỉ mobile), không tô màu: cả app phía sau chính
          là bản xem trước, phủ tối dù nhẹ cũng làm sai màu đang chọn. */}
      <div
        aria-hidden="true"
        onMouseDown={() => (dirty ? setWarned(true) : onClose())}
        className="absolute inset-0 sm:hidden"
      />
      <aside
        role="dialog"
        aria-modal={!pushMode}
        aria-label={title}
        className="glass-float pointer-events-auto absolute inset-x-0 bottom-0 flex max-h-[75dvh] flex-col rounded-t-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 motion-safe:animate-[sheet-in_320ms_var(--ease-app)] motion-safe:in-[.is-leaving]:animate-[sheet-out_220ms_ease-in_forwards] sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-(--side-panel-w) sm:rounded-none sm:motion-safe:animate-[drawer-in_280ms_var(--ease-app)] sm:motion-safe:in-[.is-leaving]:animate-[drawer-out_200ms_ease-in_forwards]"
      >
        <div className="flex justify-center pt-2 pb-1 sm:hidden">
          <span className="h-1 w-9 rounded-full bg-slate-300" />
        </div>

        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 pb-3 sm:pt-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-medium text-slate-900">{title}</h2>
            {!draft && (
              <p className="mt-0.5 text-sm text-pretty text-slate-500">
                {t('themeDrawer.subtitle')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t('common.close')}
            className={`-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition sm:h-9 sm:w-9 ${
              showWarning
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {showWarning && (
          <p
            role="alert"
            className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm font-medium text-rose-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {t('common.unsavedClose')}
          </p>
        )}

        <div
          className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
          style={draft ? undefined : { paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          {draft ? (
            // ---- form tạo / sửa ----
            <div className="space-y-5">
              <div>
                <label className={`${labelClass} mb-1`} htmlFor="theme-name">
                  {t('themeDrawer.name')}
                </label>
                <input
                  ref={nameRef}
                  id="theme-name"
                  className={`${inputClass} ${nameError ? 'border-rose-400' : 'border-slate-300'}`}
                  value={draft.name}
                  maxLength={THEME_NAME_MAX + 10}
                  aria-invalid={nameError}
                  onChange={(e) => patch({ name: e.target.value })}
                  onKeyDown={(e) => {
                    // Giữ phím thì trình duyệt lặp keydown: chỉ nhận lần nhấn đầu.
                    if (e.key === 'Enter' && !e.repeat) void save()
                  }}
                />
                {nameError && (
                  <p className="mt-1 text-xs text-rose-600">
                    {t('themeDrawer.errName', { max: THEME_NAME_MAX })}
                  </p>
                )}
              </div>

              <div>
                <span className={`${labelClass} mb-1`}>{t('themeDrawer.base')}</span>
                <div role="group" className="flex rounded-md bg-slate-100 p-0.5">
                  {BASES.map(({ id, icon: Icon, label }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={draft.base === id}
                      onClick={() => patch({ base: id })}
                      className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded px-3 text-sm font-medium transition sm:min-h-0 sm:py-1 ${
                        draft.base === id
                          ? 'bg-white text-indigo-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {t(label)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-baseline justify-between">
                  <span className={labelClass}>{t('themeDrawer.colors')}</span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {draft.colors.length}/{MAX_THEME_COLORS}
                  </span>
                </div>
                <ul className="space-y-1.5">
                  {draft.colors.map((c, i) => {
                    const invalid = normalizeHex(c.text) === null
                    return (
                      <li key={c.key} className="flex items-center gap-2">
                        {/* Ô chọn màu gốc nằm trong suốt trên ô vẽ: bấm mở
                            bảng màu của hệ điều hành, nhìn thì như mọi ô khác. */}
                        <label className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center sm:h-8 sm:w-8">
                          <span
                            className="h-8 w-8 rounded-md ring-1 ring-slate-900/15 ring-inset"
                            style={{ backgroundColor: c.hex }}
                          />
                          <input
                            type="color"
                            value={c.hex}
                            aria-label={t('themeDrawer.pickColor', { n: i + 1 })}
                            onChange={(e) => {
                              const hex = normalizeHex(e.target.value)
                              if (hex) patchColor(c.key, { hex, text: hex })
                            }}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                          />
                        </label>
                        <input
                          className={`${fieldClass} min-w-0 flex-1 tabular-nums ${invalid ? 'border-rose-400' : 'border-slate-300'}`}
                          value={c.text}
                          maxLength={7}
                          spellCheck={false}
                          autoCapitalize="off"
                          aria-label={t('themeDrawer.pickColor', { n: i + 1 })}
                          aria-invalid={invalid}
                          onChange={(e) => {
                            const hex = normalizeHex(e.target.value)
                            patchColor(c.key, hex ? { text: e.target.value, hex } : { text: e.target.value })
                          }}
                          // Bỏ dở / gõ sai thì trả về mã hợp lệ gần nhất.
                          onBlur={() => patchColor(c.key, { text: normalizeHex(c.text) ?? c.hex })}
                        />
                        <button
                          type="button"
                          disabled={draft.colors.length <= 1}
                          onClick={() =>
                            patch({ colors: draft.colors.filter((x) => x.key !== c.key) })
                          }
                          aria-label={t('themeDrawer.removeColor')}
                          data-tooltip={t('themeDrawer.removeColor')}
                          className={iconButton}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5">
                  {draft.colors.length < MAX_THEME_COLORS && (
                    <button
                      type="button"
                      onClick={() => {
                        const last = draft.colors[draft.colors.length - 1]
                        patch({
                          colors: [
                            ...draft.colors,
                            { key: nextColorKey(), hex: last.hex, text: last.hex },
                          ],
                        })
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50 sm:min-h-0 sm:py-1"
                    >
                      <Plus className="h-4 w-4" />
                      {t('themeDrawer.addColor')}
                    </button>
                  )}
                  {/* Thay cả bộ màu và hướng bằng một bộ ngẫu nhiên; nền, độ đậm
                      và các ô tích giữ nguyên. Xem thử ngay như mọi thay đổi. */}
                  <button
                    type="button"
                    onClick={() => {
                      const next = randomThemeLook()
                      patch({
                        colors: next.colors.map((hex) => ({ key: nextColorKey(), hex, text: hex })),
                        angle: next.angle,
                      })
                    }}
                    data-tooltip={t('themeDrawer.randomizeTip')}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50 sm:min-h-0 sm:py-1"
                  >
                    <Dices className="h-4 w-4" />
                    {t('themeDrawer.randomize')}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className={labelClass} htmlFor="theme-angle">
                    {t('themeDrawer.angle')}
                  </label>
                  {/* Mũi tên chỉ hướng dải màu chạy tới (0° = lên trên, như CSS). */}
                  <span className="flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                    <ArrowUp
                      aria-hidden="true"
                      className="h-3.5 w-3.5"
                      style={{ transform: `rotate(${draft.angle}deg)` }}
                    />
                    {draft.angle}°
                  </span>
                </div>
                <input
                  id="theme-angle"
                  type="range"
                  min={0}
                  max={359}
                  step={1}
                  value={draft.angle}
                  onChange={(e) => patch({ angle: Number(e.target.value) })}
                  className="theme-range h-11 w-full cursor-pointer sm:h-6"
                  style={{ '--fill': `${(draft.angle / 359) * 100}%` } as CSSProperties}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className={labelClass} htmlFor="theme-intensity">
                    {t('themeDrawer.intensity')}
                  </label>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {draft.intensity}%
                  </span>
                </div>
                <input
                  id="theme-intensity"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={draft.intensity}
                  onChange={(e) => patch({ intensity: Number(e.target.value) })}
                  className="theme-range h-11 w-full cursor-pointer sm:h-6"
                  style={{ '--fill': `${draft.intensity}%` } as CSSProperties}
                />
              </div>

              <div className="space-y-1">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-slate-700 sm:min-h-0">
                  <Checkbox
                    checked={draft.buttons}
                    onChange={(buttons) => patch({ buttons })}
                  />
                  {t('themeDrawer.buttons')}
                </label>
                {/* 018 chưa chạy thì cột `glass` không có: ẩn hẳn, bật lên mà
                    không lưu được thì như lừa người dùng. */}
                {themeGlassAvailable && (
                  <label className="flex min-h-11 cursor-pointer items-start gap-2.5 text-sm text-slate-700 sm:min-h-0 sm:pt-1.5">
                    <span className="flex h-5 items-center">
                      <Checkbox checked={draft.glass} onChange={(glass) => patch({ glass })} />
                    </span>
                    <span className="min-w-0">{t('themeDrawer.glass')}</span>
                  </label>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* ---- chế độ có sẵn ---- */}
              <section>
                <h3 className={`${sectionTitle} mb-2`}>{t('themeDrawer.modes')}</h3>
                <div role="group" className="grid grid-cols-4 gap-0.5 rounded-md bg-slate-100 p-0.5">
                  {MODES.map(({ id, icon: Icon, label }) => {
                    const on = pref === id && !previewId
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => chooseMode(id)}
                        className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded px-1 text-xs font-medium transition ${
                          on
                            ? 'bg-white text-indigo-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {t(label)}
                      </button>
                    )
                  })}
                </div>
              </section>

              {/* ---- mẫu có sẵn ---- */}
              <section>
                <h3 className={sectionTitle}>{t('themeDrawer.templates')}</h3>
                <p className="mt-0.5 mb-2 text-xs text-pretty text-slate-500">
                  {t('themeDrawer.templatesHint')}
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {THEME_TEMPLATES.map((tpl) => {
                    const on = previewId === tpl.id
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPreviewId(on ? null : tpl.id)}
                        className="group flex min-w-0 flex-col items-stretch gap-1 text-left"
                      >
                        <span
                          className={`h-10 rounded-md ring-1 ring-slate-900/10 ring-inset transition ${
                            on
                              ? 'outline-2 outline-offset-2 outline-indigo-500'
                              : 'group-hover:outline-2 group-hover:outline-offset-2 group-hover:outline-slate-300'
                          }`}
                          style={{ background: swatchGradient(tpl.look) }}
                        />
                        <span
                          className={`truncate text-xs ${on ? 'font-medium text-slate-900' : 'text-slate-600'}`}
                        >
                          {t(tpl.nameKey)}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {previewTemplate && (
                  <div className="glass-inset mt-3 rounded-lg bg-slate-50 py-2 pr-2 pl-3 ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Tên mẫu đã đậm dưới ô màu, ở đây chỉ nói trạng thái. */}
                      <p className="min-w-0 flex-1 truncate text-sm text-slate-600">
                        {t('themeDrawer.previewing')}
                      </p>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewId(null)}
                          className="glass-btn min-h-11 rounded-md px-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-200 sm:min-h-0 sm:py-1.5"
                        >
                          {t('themeDrawer.stopPreview')}
                        </button>
                        {available && (
                          <button
                            type="button"
                            onClick={() => void applyTemplate()}
                            disabled={full || applying || !themePresetsLoaded}
                            className={primaryButton}
                          >
                            {applying ? t('themeDrawer.applying') : t('themeDrawer.apply')}
                          </button>
                        )}
                      </div>
                    </div>
                    {available && full && (
                      <p className="mt-2 text-xs text-slate-500">
                        {t('themeDrawer.full', { max: MAX_THEME_PRESETS })}
                      </p>
                    )}
                    {available && loadFailed && (
                      <p className="mt-2 text-xs text-pretty text-slate-500">
                        {t('themeDrawer.loadFailedHint')}
                      </p>
                    )}
                  </div>
                )}
              </section>

              {/* ---- của bạn ---- */}
              <section>
                <div className="mb-2 flex items-baseline justify-between">
                  <h3 className={sectionTitle}>{t('themeDrawer.yours')}</h3>
                  {available && themePresetsLoaded && (
                    <span className="text-xs text-slate-400 tabular-nums">
                      {presets.length}/{MAX_THEME_PRESETS}
                    </span>
                  )}
                </div>

                {!available ? (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200 select-text">
                    {t('themeDrawer.notInstalled')}
                  </p>
                ) : loadFailed ? (
                  <div className="space-y-2">
                    <LoadError message={themePresetsError ?? ''} />
                    <button
                      type="button"
                      onClick={retryThemePresets}
                      className={secondaryButton}
                    >
                      {t('themeDrawer.retry')}
                    </button>
                  </div>
                ) : !themePresetsLoaded ? (
                  <p className="text-sm text-slate-500">{t('common.loading')}</p>
                ) : (
                  <>
                    {presets.length === 0 ? (
                      <p className="text-sm text-slate-500">{t('themeDrawer.empty')}</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {presets.map((preset) => (
                          <PresetRow
                            key={preset.id}
                            preset={preset}
                            active={activeId === preset.id}
                            onUse={() => choosePreset(preset)}
                            onEdit={() => openEdit(preset)}
                            onDelete={() => removePreset(preset)}
                          />
                        ))}
                      </ul>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <button
                        type="button"
                        onClick={openNew}
                        disabled={full}
                        className={secondaryButton}
                      >
                        <Plus className="h-4 w-4" />
                        {t('themeDrawer.new')}
                      </button>
                      {full && (
                        <p className="text-xs text-pretty text-slate-500">
                          {t('themeDrawer.full', { max: MAX_THEME_PRESETS })}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>

        {draft && (
          <footer
            className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 glass-footer"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <button
              type="button"
              onClick={() => setDraft(null)}
              disabled={saving}
              className="glass-btn min-h-11 rounded-md px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-200 sm:min-h-0 sm:py-1.5"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!canSave}
              className={primaryButton}
            >
              {saving ? t('common.saving') : t('common.save')}
            </button>
          </footer>
        )}
      </aside>
    </div>
  )
}

/**
 * Một giao diện đã lưu. Tách component để mỗi dòng có nút Xoá hai bước
 * (`useTwoStep`) của riêng nó.
 */
function PresetRow({
  preset,
  active,
  onUse,
  onEdit,
  onDelete,
}: {
  preset: ThemePreset
  active: boolean
  onUse: () => void
  onEdit: () => void
  onDelete: () => Promise<void>
}) {
  const { t } = useI18n()
  const [deleting, setDeleting] = useState(false)
  const remove = useTwoStep(() => {
    setDeleting(true)
    void onDelete().finally(() => setDeleting(false))
  })

  return (
    <li
      className={`flex items-center gap-3 rounded-lg py-1.5 pr-1 pl-2 ring-1 transition ${
        active ? 'bg-indigo-50 ring-indigo-200' : 'ring-slate-200'
      } ${deleting ? 'opacity-50' : ''}`}
    >
      <span
        aria-hidden="true"
        className="h-8 w-12 shrink-0 rounded-md ring-1 ring-slate-900/10 ring-inset"
        style={{ background: swatchGradient(preset) }}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900 select-text">{preset.name}</p>
        {/* Đang chờ bấm lần hai: dòng phụ thành lời nhắc, không đẩy lệch hàng. */}
        <p className={`truncate text-xs ${remove.armed ? 'text-rose-600' : 'text-slate-500'}`}>
          {remove.armed
            ? t('themeDrawer.deleteAgain')
            : [
                t(preset.base === 'dark' ? 'theme.dark' : 'theme.light'),
                t('themeDrawer.colorCount', { count: preset.colors.length }),
                ...(preset.glass ? [t('themeDrawer.glassShort')] : []),
              ].join(' · ')}
        </p>
      </div>
      {active ? (
        <span className="shrink-0 px-1.5 text-xs font-medium text-indigo-700">
          {t('themeDrawer.inUse')}
        </span>
      ) : (
        <button
          type="button"
          onClick={onUse}
          disabled={deleting}
          className="min-h-11 shrink-0 rounded-md px-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:min-h-0 sm:py-1"
        >
          {t('themeDrawer.use')}
        </button>
      )}
      <div className="flex shrink-0">
        <button
          type="button"
          onClick={onEdit}
          disabled={deleting}
          aria-label={t('common.edit')}
          data-tooltip={t('common.edit')}
          className={iconButton}
        >
          <Pencil className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={remove.press}
          onBlur={remove.reset}
          disabled={deleting}
          aria-label={remove.armed ? t('themeDrawer.deleteAgain') : t('common.delete')}
          data-tooltip={remove.armed ? t('themeDrawer.deleteAgain') : t('common.delete')}
          className={
            remove.armed
              ? `${iconBase} bg-rose-600 text-white hover:bg-rose-500`
              : `${iconBase} text-slate-400 hover:bg-rose-50 hover:text-rose-600`
          }
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  )
}
