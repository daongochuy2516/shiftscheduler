import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  paintTheme,
  THEME_PAINT_VARS,
  validateThemeInput,
  type ThemePaint,
} from '../lib/themeGradient'
import type { ThemeLook, ThemePreset, UUID } from '../types'

/**
 * `oled`: tối với nền đen tuyền (#000) cho màn OLED — điểm ảnh đen tắt hẳn,
 * đỡ chói ban đêm. Vẫn đặt `data-theme="dark"` để mọi luật của chế độ tối áp
 * dụng, thêm `data-oled` để index.css đè riêng các bề mặt thành đen.
 *
 * `custom`: một giao diện gradient đã lưu trong tài khoản (017), chọn **theo
 * máy** — điện thoại để OLED, máy tính dùng gradient được. `data-theme` lấy
 * theo nền của giao diện, thêm `data-gradient` (và `data-gradient-buttons`
 * khi tô cả nút chính, `data-glass` khi bật hiệu ứng kính — 018); các biến
 * màu đặt thẳng lên `<html>`.
 */
export type ThemePref = 'system' | 'light' | 'dark' | 'oled' | 'custom'
export type BaseThemePref = Exclude<ThemePref, 'custom'>

export interface ActiveCustomTheme {
  presetId: UUID
  userId: UUID
  name: string
  updatedAt: string
  look: ThemeLook
}

// Trùng với script chống nháy trong index.html — đổi một chỗ phải đổi cả hai
// (cả hai khoá, định dạng JSON của STORAGE_CUSTOM_KEY, tên thuộc tính
// data-gradient / data-gradient-buttons / data-glass).
const STORAGE_KEY = 'scheduler.theme'
/**
 * `{ v: 1, presetId, userId, name, updatedAt, look, paint }` — `paint` là
 * `ThemePaint` đã tính sẵn để script trong index.html áp trước lần vẽ đầu
 * mà không cần toán màu. JSON hỏng / thiếu thì coi như 'system'.
 */
const STORAGE_CUSTOM_KEY = 'scheduler.themeCustom'
const STORAGE_VERSION = 1
const DARK_QUERY = '(prefers-color-scheme: dark)'
/**
 * Màu thanh tiêu đề / thanh trạng thái khi cài như app: trùng nền header
 * (`bg-white`, bản tối là `--color-white` trong index.css). Script chống
 * nháy trong index.html lặp lại hai màu này. Giao diện gradient dùng
 * `paint.themeColor` (cũng là `--color-white` của nó).
 */
const THEME_COLOR = { light: '#ffffff', dark: '#1f1f1f', oled: '#000000' } as const
/**
 * Điện thoại / máy tính bảng: icon thanh trạng thái theo giao diện máy, nên
 * thanh cũng phải theo máy. iPadOS báo mình là Mac; phân biệt bằng màn cảm ứng
 * (giống `detectIos` trong pwa/install.ts). Script trong index.html lặp lại.
 */
const STATUS_BAR_FOLLOWS_DEVICE =
  /Android|iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

export interface ThemeContextValue {
  pref: ThemePref
  /** Switch to a base mode (clears the custom theme on this device). */
  setPref: (pref: BaseThemePref) => void
  /** Active custom preset on this device when pref === 'custom', else null. */
  custom: ActiveCustomTheme | null
  /** Make a saved preset the active theme on this device. */
  applyPreset: (preset: ThemePreset) => void
  /** Live preview while the drawer is editing / previewing; null = show the real theme. Not persisted. */
  setPreview: (look: ThemeLook | null) => void
  /**
   * Reconcile with the signed-in user's presets (call after every successful load).
   * presets === null (017 not run) or active preset not in list (deleted / other user)
   * → fall back to the active preset's base mode. Same id with newer updated_at → repaint
   * and re-persist.
   */
  syncPresets: (userId: UUID, presets: ThemePreset[] | null) => void
  /**
   * Người đang đăng nhập trên máy (`null` = đã đăng xuất). Giao diện đang dùng
   * thuộc người khác → về chế độ nền của nó ngay, không chờ tải danh sách:
   * máy dùng chung không giữ gradient (và tên giao diện) của người trước —
   * kể cả khi danh sách của người sau tải hỏng. AuthProvider gọi.
   */
  syncUser: (userId: UUID | null) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

interface StoredState {
  pref: ThemePref
  custom: ActiveCustomTheme | null
}

/**
 * `glass` có thể vắng: JSON lưu trước khi có hiệu ứng kính (018) — đọc là
 * `false` (xem `readCustom`), không coi là hỏng.
 */
function isLook(value: unknown): value is ThemeLook {
  if (!value || typeof value !== 'object') return false
  const look = value as Partial<ThemeLook>
  return (
    (look.base === 'light' || look.base === 'dark') &&
    typeof look.buttons === 'boolean' &&
    (look.glass === undefined || typeof look.glass === 'boolean') &&
    // Dùng chung kiểm tra với database; tên ở đây không quan trọng.
    validateThemeInput({ ...(look as ThemeLook), name: 'x' }) === null
  )
}

function readCustom(): ActiveCustomTheme | null {
  const raw = localStorage.getItem(STORAGE_CUSTOM_KEY)
  if (!raw) return null
  const data = JSON.parse(raw) as Record<string, unknown> | null
  if (
    !data ||
    data.v !== STORAGE_VERSION ||
    typeof data.presetId !== 'string' ||
    typeof data.userId !== 'string' ||
    typeof data.name !== 'string' ||
    typeof data.updatedAt !== 'string' ||
    !isLook(data.look)
  ) {
    return null
  }
  return {
    presetId: data.presetId,
    userId: data.userId,
    name: data.name,
    updatedAt: data.updatedAt,
    look: { ...data.look, glass: data.look.glass === true },
  }
}

function readStored(): StoredState {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'oled') {
      return { pref: stored, custom: null }
    }
    if (stored === 'custom') {
      const custom = readCustom()
      if (custom) return { pref: 'custom', custom }
    }
  } catch {
    // Storage unavailable / JSON hỏng — follow the device.
  }
  return { pref: 'system', custom: null }
}

/**
 * Ghi giao diện đang dùng. `paint` lưu kèm để script chống nháy chỉ việc
 * áp; React luôn tính lại từ `look` khi chạy, nên bản cũ (engine đổi giữa
 * hai phiên bản) cũng chỉ sai trong khoảnh khắc trước khi app mount.
 */
function persist(pref: ThemePref, custom: ActiveCustomTheme | null) {
  try {
    if (pref === 'custom' && custom) {
      localStorage.setItem(
        STORAGE_CUSTOM_KEY,
        JSON.stringify({ v: STORAGE_VERSION, ...custom, paint: paintTheme(custom.look) }),
      )
      localStorage.setItem(STORAGE_KEY, 'custom')
      return
    }
    localStorage.removeItem(STORAGE_CUSTOM_KEY)
    if (pref === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    // Preference just won't survive a reload.
  }
}

function applyTheme(pref: ThemePref, paint: ThemePaint | null) {
  const root = document.documentElement
  const oled = !paint && pref === 'oled'
  const dark = paint
    ? paint.base === 'dark'
    : pref === 'dark' ||
      oled ||
      (pref === 'system' && window.matchMedia(DARK_QUERY).matches)
  root.dataset.theme = dark ? 'dark' : 'light'
  if (oled) root.dataset.oled = ''
  else delete root.dataset.oled

  // Gỡ hết rồi mới đặt: chuyển từ gradient về chế độ thường (hoặc đổi qua
  // lại khi xem trước) không được sót biến nào — kể cả biến do script chống
  // nháy đặt trước khi React chạy.
  for (const name of THEME_PAINT_VARS) root.style.removeProperty(name)
  if (paint) {
    root.dataset.gradient = ''
    if (paint.buttons) root.dataset.gradientButtons = ''
    else delete root.dataset.gradientButtons
    // `paint.glass` có thể vắng ở paint cũ — chỉ `true` mới bật.
    if (paint.glass === true) root.dataset.glass = ''
    else delete root.dataset.glass
    for (const [name, value] of Object.entries(paint.vars)) root.style.setProperty(name, value)
  } else {
    delete root.dataset.gradient
    delete root.dataset.gradientButtons
    delete root.dataset.glass
  }

  // index.html có hai thẻ theme-color theo `media` sáng / tối của máy. Theo
  // máy: trả mỗi thẻ về màu của nó, trình duyệt tự chọn — không đổi màu bằng
  // JS, vì app đã cài trên Android có thể bỏ qua màu đổi sau khi tải trang
  // mà icon thanh trạng thái vẫn theo giao diện máy (thanh trắng, icon trắng).
  // Vì icon theo máy nên trên Android / iOS thanh luôn theo máy, kể cả khi
  // chọn hẳn Sáng / Tối hay một giao diện gradient. Máy tính: chọn hẳn thì cả
  // hai thẻ một màu cho thanh tiêu đề cửa sổ khớp header (chữ trên đó trình
  // duyệt tự chọn cho tương phản).
  const followDevice = (pref === 'system' && !paint) || STATUS_BAR_FOLLOWS_DEVICE
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    const forDark = followDevice
      ? (meta.getAttribute('media')?.includes('dark') ?? dark)
      : dark
    // Máy tính chọn hẳn OLED: thanh tiêu đề đen như header. Gradient: màu
    // header của chính nó. Điện thoại vẫn theo máy (màu tối thường) — xem trên.
    const color =
      paint && !followDevice
        ? paint.themeColor
        : forDark
          ? oled && !followDevice
            ? THEME_COLOR.oled
            : THEME_COLOR.dark
          : THEME_COLOR.light
    if (meta.getAttribute('content') !== color) meta.setAttribute('content', color)
  })
}

function toActive(preset: ThemePreset): ActiveCustomTheme {
  return {
    presetId: preset.id,
    userId: preset.user_id,
    name: preset.name,
    updatedAt: preset.updated_at,
    look: {
      base: preset.base,
      colors: [...preset.colors],
      angle: preset.angle,
      intensity: preset.intensity,
      buttons: preset.buttons,
      // Hàng đọc từ bản lưu offline cũ / trước 018 có thể thiếu cột này.
      glass: preset.glass === true,
    },
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StoredState>(() => {
    const stored = readStored()
    // `paint` lưu cho script chống nháy có thể do engine cũ tính: ghi lại lúc
    // mở app để lần tải sau khớp với bản đang vẽ (ghi lặp cũng vô hại).
    if (stored.custom) persist('custom', stored.custom)
    return stored
  })
  const [preview, setPreviewState] = useState<ThemeLook | null>(null)
  const { pref, custom } = state

  // Xem trước thắng giao diện thật; giao diện thật chỉ vẽ khi pref là custom.
  const paint = useMemo(() => {
    if (preview) return paintTheme(preview)
    if (pref === 'custom' && custom) return paintTheme(custom.look)
    return null
  }, [preview, pref, custom])

  useEffect(() => {
    applyTheme(pref, paint)
    if (pref !== 'system' || paint) return
    const media = window.matchMedia(DARK_QUERY)
    const onChange = () => applyTheme('system', null)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [pref, paint])

  const setPref = useCallback((next: BaseThemePref) => {
    setState({ pref: next, custom: null })
    persist(next, null)
  }, [])

  const applyPreset = useCallback((preset: ThemePreset) => {
    const active = toActive(preset)
    setState({ pref: 'custom', custom: active })
    persist('custom', active)
  }, [])

  const setPreview = useCallback((look: ThemeLook | null) => {
    setPreviewState(look)
  }, [])

  const syncPresets = useCallback((userId: UUID, presets: ThemePreset[] | null) => {
    // Ghi localStorage ngay trong updater: kết quả chỉ phụ thuộc `current`
    // nên chạy hai lần (StrictMode) vẫn ghi đúng một giá trị.
    setState((current) => {
      if (current.pref !== 'custom' || !current.custom) return current
      const active = current.custom
      const found =
        presets && active.userId === userId ? presets.find((p) => p.id === active.presetId) : undefined
      if (!found) {
        // Đã xoá (ở máy khác), của người khác, hay 017 chưa chạy: về nền của
        // giao diện đó — người dùng vẫn ở sáng / tối như đang thấy.
        const fallback: BaseThemePref = active.look.base
        persist(fallback, null)
        return { pref: fallback, custom: null }
      }
      if (found.updated_at === active.updatedAt && found.name === active.name) return current
      const next = toActive(found)
      persist('custom', next)
      return { pref: 'custom', custom: next }
    })
  }, [])

  const syncUser = useCallback((userId: UUID | null) => {
    setState((current) => {
      if (current.pref !== 'custom' || !current.custom) return current
      if (current.custom.userId === userId) return current
      const fallback: BaseThemePref = current.custom.look.base
      persist(fallback, null)
      return { pref: fallback, custom: null }
    })
  }, [])

  const value = useMemo(
    () => ({
      pref,
      setPref,
      custom: pref === 'custom' ? custom : null,
      applyPreset,
      setPreview,
      syncPresets,
      syncUser,
    }),
    [pref, setPref, custom, applyPreset, setPreview, syncPresets, syncUser],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>')
  return ctx
}
