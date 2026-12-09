import type { ThemeBase, ThemeLook, ThemePresetInput } from '../types'

/**
 * Giao diện gradient: từ một `ThemeLook` (nền sáng / tối, 1–5 màu, hướng, độ
 * đậm) tính ra bộ biến màu đặt lên `<html>`. Hàm thuần, không phụ thuộc DOM —
 * kết quả (`ThemePaint`) được lưu nguyên vào localStorage để script chống
 * nháy trong index.html áp trước lần vẽ đầu mà không phải tính lại.
 *
 * Tương phản được bảo đảm bằng cách dựng: **độ sáng** mọi bề mặt lấy từ thang
 * của chế độ sáng / tối gốc, màu người dùng chỉ góp **sắc độ (hue) và độ rực
 * (chroma)**. Vì thế chọn màu gì (kể cả #000 trên nền sáng) chữ vẫn đọc được.
 * Làm trong OKLCH (cảm nhận đều) rồi đưa về sRGB bằng cách giảm chroma tới khi
 * nằm trong gam màu; đầu ra luôn là hex để trình duyệt nào cũng hiểu.
 */

/** Mỗi tài khoản lưu tối đa ngần này giao diện. Database chặn thật (017). */
export const MAX_THEME_PRESETS = 5
export const MAX_THEME_COLORS = 5
export const THEME_NAME_MAX = 40

// ---------------------------------------------------------------------------
// Kiểm tra dữ liệu — bản phía client của các `check` trong 017.
// ---------------------------------------------------------------------------

const HEX6 = /^#[0-9a-f]{6}$/

/** Normalise '#ABC' / 'abc' / '#AABBCC' → '#aabbcc'; null if invalid. */
/** HSL (độ, 0–1, 0–1) → `#rrggbb`. */
function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(v * 255).toString(16).padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

/**
 * Bộ màu ngẫu nhiên cho nút "Surprise Me!" của trình chỉnh: 2–3 màu cùng một
 * "họ" (các sắc cách nhau 25–50°, thỉnh thoảng nhảy hẳn sang sắc đối) và một
 * hướng dải màu. Chỉ chọn sắc và độ rực — độ sáng cuối cùng do `paintTheme`
 * quyết theo nền Sáng / Tối nên kết quả nào cũng đọc được. Độ đậm và nền do
 * người dùng chọn, không đụng tới. `rng` để thử nghiệm; mặc định `Math.random`.
 */
export function randomThemeLook(rng: () => number = Math.random): { colors: string[]; angle: number } {
  const between = (lo: number, hi: number) => lo + rng() * (hi - lo)
  const count = rng() < 0.6 ? 3 : 2
  const start = between(0, 360)
  const step = between(25, 50) * (rng() < 0.5 ? 1 : -1)
  const jump = rng() < 0.3 ? between(120, 180) : 0
  const colors = Array.from({ length: count }, (_, i) => {
    const hue = (start + step * i + (i === count - 1 ? jump : 0) + 360) % 360
    return hslToHex(hue, between(0.62, 0.86), between(0.46, 0.62))
  })
  return { colors, angle: Math.floor(between(0, 360)) }
}

export function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
  }
  if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`
  return null
}

/**
 * Client copy of the DB checks; returns a reason code or null.
 * Tên được xét sau khi bỏ khoảng trắng hai đầu — bên gửi lên máy chủ phải gửi
 * `name.trim()` (database cắt / đòi tên không có khoảng trắng hai đầu theo
 * `[[:space:]]`, và không chỉ toàn khoảng trắng — xem 017). Đếm theo ký tự
 * (code point) như `char_length` của Postgres, không theo UTF-16.
 */
export function validateThemeInput(
  input: ThemePresetInput,
): null | 'name' | 'colors' | 'angle' | 'intensity' {
  const nameLength = [...input.name.trim()].length
  if (nameLength < 1 || nameLength > THEME_NAME_MAX) return 'name'
  if (
    !Array.isArray(input.colors) ||
    input.colors.length < 1 ||
    input.colors.length > MAX_THEME_COLORS ||
    !input.colors.every((c) => typeof c === 'string' && HEX6.test(c))
  ) {
    return 'colors'
  }
  if (!Number.isInteger(input.angle) || input.angle < 0 || input.angle > 359) return 'angle'
  if (!Number.isInteger(input.intensity) || input.intensity < 0 || input.intensity > 100) {
    return 'intensity'
  }
  return null
}

// ---------------------------------------------------------------------------
// Toán màu: sRGB ↔ OKLab ↔ OKLCH (Björn Ottosson, 2020).
// ---------------------------------------------------------------------------

/** [L, a, b] trong OKLab. */
type Lab = readonly [number, number, number]
/** [L, C, H°] trong OKLCH. */
type Lch = readonly [number, number, number]
type Rgb = readonly [number, number, number]

function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

function linearToSrgb(v: number): number {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
}

function hexToLinear(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ]
}

function linearToHex(rgb: Rgb): string {
  return (
    '#' +
    rgb
      .map((v) => {
        const byte = Math.round(linearToSrgb(Math.min(1, Math.max(0, v))) * 255)
        return byte.toString(16).padStart(2, '0')
      })
      .join('')
  )
}

function linearToOklab([r, g, b]: Rgb): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function oklabToLinear([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

function labToLch([L, a, b]: Lab): Lch {
  const h = (Math.atan2(b, a) * 180) / Math.PI
  return [L, Math.hypot(a, b), h < 0 ? h + 360 : h]
}

function lchToLab([L, C, H]: Lch): Lab {
  const rad = (H * Math.PI) / 180
  return [L, C * Math.cos(rad), C * Math.sin(rad)]
}

const GAMUT_EPS = 1e-6

function inGamut(rgb: Rgb): boolean {
  return rgb.every((v) => v >= -GAMUT_EPS && v <= 1 + GAMUT_EPS)
}

/**
 * Đưa một màu OKLCH vào sRGB bằng cách giữ L và H, giảm C (tìm nhị phân).
 * Giữ L là điều quan trọng: tương phản phụ thuộc độ sáng, không phụ thuộc
 * độ rực — cắt từng kênh RGB (clip) sẽ làm lệch độ sáng.
 */
function gamutMap([L, C, H]: Lch): Lab {
  const l = Math.min(1, Math.max(0, L))
  if (inGamut(oklabToLinear(lchToLab([l, C, H])))) return lchToLab([l, C, H])
  let lo = 0
  let hi = C
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (inGamut(oklabToLinear(lchToLab([l, mid, H])))) lo = mid
    else hi = mid
  }
  return lchToLab([l, lo, H])
}

function labToHex(lab: Lab): string {
  return linearToHex(oklabToLinear(lab))
}

/** Độ chói tương đối theo WCAG 2 (sau khi làm tròn về hex như trình duyệt vẽ). */
function luminanceOfHex(hex: string): number {
  const [r, g, b] = hexToLinear(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Tỉ lệ tương phản WCAG 2 giữa hai màu hex. */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = luminanceOfHex(hexA)
  const b = luminanceOfHex(hexB)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function lerpLab(a: Lab, b: Lab, t: number): Lab {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

// ---------------------------------------------------------------------------
// Thang màu gốc của từng nền (độ sáng lấy từ đây, không bao giờ từ màu người dùng).
// ---------------------------------------------------------------------------

const ACCENT_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const
type AccentStep = (typeof ACCENT_STEPS)[number]

/** Indigo của Tailwind v4 — giao diện sáng không đè, nên đây là bản đang dùng. */
const LIGHT_INDIGO: Record<AccentStep, Lch> = {
  50: [0.962, 0.018, 272.314],
  100: [0.93, 0.034, 272.788],
  200: [0.87, 0.065, 274.039],
  300: [0.785, 0.115, 274.713],
  400: [0.673, 0.182, 276.935],
  500: [0.585, 0.233, 277.117],
  600: [0.511, 0.262, 276.966],
  700: [0.457, 0.24, 277.023],
  800: [0.398, 0.195, 277.366],
  900: [0.359, 0.144, 278.697],
  950: [0.257, 0.09, 281.288],
}

/** Indigo của `[data-theme='dark']` trong index.css — đổi ở đó thì đổi ở đây. */
const DARK_INDIGO: Record<AccentStep, Lch> = {
  50: [0.255, 0.037, 277.1],
  100: [0.29, 0.051, 277.1],
  200: [0.34, 0.07, 277.1],
  300: [0.42, 0.093, 277.1],
  400: [0.52, 0.128, 277.1],
  500: [0.6, 0.163, 277.1],
  600: [0.57, 0.175, 277.1],
  700: [0.76, 0.128, 277.1],
  800: [0.82, 0.105, 277.1],
  900: [0.87, 0.082, 277.1],
  950: [0.9, 0.058, 277.1],
}

const SURFACE_KEYS = ['white', 'slate-50', 'slate-100', 'slate-200', 'slate-300'] as const
type SurfaceKey = (typeof SURFACE_KEYS)[number]

/** Bề mặt của giao diện sáng: trắng + slate ấm trong khối `@theme` của index.css. */
const LIGHT_SURFACES: Record<SurfaceKey, Lch> = {
  white: [1, 0, 0],
  'slate-50': [0.985, 0.002, 85],
  'slate-100': [0.968, 0.003, 85],
  'slate-200': [0.929, 0.004, 85],
  'slate-300': [0.869, 0.005, 85],
}

/** Bề mặt của giao diện tối (`[data-theme='dark']` trong index.css). */
const DARK_SURFACE_HEX: Record<SurfaceKey, string> = {
  white: '#1f1f1f',
  'slate-50': '#232323',
  'slate-100': '#2a2a2a',
  'slate-200': '#313131',
  'slate-300': '#3c3c3c',
}

/**
 * Độ rực tối đa thấm vào từng bề mặt (ở độ đậm 100). Nhỏ có chủ ý: thẻ,
 * header, hộp thoại vẫn là mặt phẳng đặc, chỉ hơi ngả màu — gradient thật
 * chỉ nằm ở nền trang.
 */
const SURFACE_TINT: Record<ThemeBase, Record<SurfaceKey, number>> = {
  light: { white: 0.012, 'slate-50': 0.016, 'slate-100': 0.02, 'slate-200': 0.024, 'slate-300': 0.028 },
  // Nền tối chứa được nhiều sắc hơn ở cùng độ chênh cảm nhận: thẻ xám trung
  // tính trên nền màu sâu trông như dán đè, ngả theo nền mới thành một bộ.
  dark: { white: 0.024, 'slate-50': 0.027, 'slate-100': 0.03, 'slate-200': 0.033, 'slate-300': 0.036 },
}

/** Màu dưới ngưỡng chroma này coi như xám: không có sắc độ để mượn. */
const NEAR_GREY = 0.03

/**
 * Độ sáng nền trang: xuất phát từ nền của chế độ gốc (sáng: slate-100; tối:
 * #181818 của `[data-theme='dark'] body`) và chỉ lùi theo **độ đậm**, KHÔNG
 * theo độ sáng của màu người dùng. Để màu người dùng quyết định độ sáng thì
 * #000 trên nền sáng kéo nền xuống ngang slate-200 (chip `bg-slate-100` /
 * viền `border-slate-200` lẫn vào nền, đảo lớp), còn trắng trên nền tối đẩy
 * nền sát thẻ #1f1f1f. Màu chỉ góp hue và chroma — đúng lời hứa ở đầu file.
 */
function pageLightness(base: ThemeBase, k: number): number {
  // Độ đậm cao được lùi độ sáng một đoạn ngắn (sáng: tối đi; tối: sáng lên):
  // ghim cứng ở nền gốc thì sRGB gần trắng / gần đen không chứa nổi màu —
  // nền ra nhạt thếch dù chọn màu rực. Đoạn lùi vẫn sáng hơn slate-200 (sáng)
  // nên không đảo lớp. Nền sáng tối đi thì chữ phụ slate-500 vẽ thẳng trên
  // nền sẫm theo (`mutedTextFor`) để giữ ≥ 4,5:1; nền tối sáng lên vẫn còn
  // xa chữ (#9d9d9d) nên không phải bù.
  return base === 'light'
    ? LIGHT_SURFACES['slate-100'][0] - PAGE_L_SHIFT.light * k
    : linearToOklab(hexToLinear('#181818'))[0] + PAGE_L_SHIFT.dark * k
}
const PAGE_L_SHIFT: Record<ThemeBase, number> = { light: 0.035, dark: 0.07 }
/**
 * Mỗi điểm dừng lệch sáng / tối theo màu gốc của nó (màu tối hơn → điểm dừng
 * sâu hơn), tối đa ngần này ở độ đậm 100: dải màu có chiều sâu thay vì một
 * mặt phẳng đổi màu.
 */
const PAGE_L_SPREAD: Record<ThemeBase, number> = { light: 0.012, dark: 0.03 }
/** Nền trang ở độ đậm 100: pastel rõ (sáng) / tông sâu (tối), không chói. */
const PAGE_CHROMA_CAP: Record<ThemeBase, number> = { light: 0.1, dark: 0.13 }

/**
 * Accent mượn chroma tương đối so với indigo-600 gốc, nhưng không dưới nửa:
 * chọn toàn pastel thì link / ô tích / nút vẫn phải nhận ra là "màu nhấn".
 */
const ACCENT_SCALE_MIN = 0.5

/**
 * Chữ trắng trên nền accent-600 (nút chính) phải ≥ 4,5:1 (WCAG AA). Ngưỡng
 * cao hơn một chút để làm tròn hex không đẩy xuống dưới.
 */
const WHITE_ON_ACCENT_MIN = 4.6

/** slate-500 của giao diện sáng (khối `@theme` trong index.css). */
const LIGHT_MUTED_TEXT: Lch = [0.554, 0.007, 85]
/** slate-500 của giao diện tối (`[data-theme='dark']`, #9d9d9d) — xám trung tính. */
const DARK_MUTED_TEXT_HEX = '#9d9d9d'
/** Chữ phụ trên nền trang phải giữ ít nhất ngần này. */
const MUTED_TEXT_MIN = 4.6

/**
 * slate-500 vừa đủ đậm (nền sáng: sẫm hơn; nền tối: sáng hơn) để đọc được
 * trên **mọi** nền trong `backgrounds` (hex). `null` = bản gốc đã đủ, không
 * đè biến. Nền sáng xét nền tối nhất, nền tối xét nền sáng nhất — chỉ độ
 * sáng đổi, hue / chroma giữ của slate gốc.
 */
function mutedTextFor(base: ThemeBase, backgrounds: string[]): string | null {
  const start: Lch =
    base === 'light' ? LIGHT_MUTED_TEXT : labToLch(linearToOklab(hexToLinear(DARK_MUTED_TEXT_HEX)))
  const worst = (hex: string) => Math.min(...backgrounds.map((bg) => contrastRatio(hex, bg)))
  if (worst(labToHex(gamutMap(start))) >= MUTED_TEXT_MIN) return null
  const step = base === 'light' ? -0.005 : 0.005
  let L = start[0]
  let hex = labToHex(gamutMap(start))
  while (base === 'light' ? L > 0.35 : L < 0.95) {
    L += step
    hex = labToHex(gamutMap([L, start[1], start[2]]))
    if (worst(hex) >= MUTED_TEXT_MIN) return hex
  }
  return hex
}

/** Hạ độ sáng (giữ hue, gam màu) tới khi chữ trắng đọc được. */
function darkenForWhiteText(lch: Lch): Lab {
  let [L] = lch
  let lab = gamutMap(lch)
  while (contrastRatio('#ffffff', labToHex(lab)) < WHITE_ON_ACCENT_MIN && L > 0.2) {
    L -= 0.005
    lab = gamutMap([L, lch[1], lch[2]])
  }
  return lab
}

/**
 * `linear-gradient` với các điểm dừng trung gian tính sẵn trong OKLab: nội
 * suy sRGB mặc định của trình duyệt làm hai màu đối nhau xỉn thành xám ở
 * giữa; `in oklab` thì Safari / Firefox cũ bỏ cả khai báo. Một màu → hai
 * điểm dừng giống nhau (gradient một điểm dừng không hợp lệ ở mọi trình duyệt).
 *
 * `fix` chạy trên MỌI điểm dừng phát ra, kể cả điểm nội suy: giữa hai màu
 * đối nhau, điểm OKLab ở giữa mất chroma và lệch độ chói — với nút chính nó
 * có thể tụt dưới 4,5:1 với chữ trắng dù hai đầu đều đạt.
 */
function buildGradient(
  angle: number,
  stops: Lab[],
  fix: (lab: Lab) => Lab = (x) => x,
  // Cách ghi một điểm dừng: hex đặc (mặc định), hay `rgb(… / a)` cho nút kính.
  format: (lab: Lab) => string = labToHex,
): string {
  if (stops.length === 0) return 'none'
  if (stops.length === 1) {
    const color = format(fix(stops[0]))
    return `linear-gradient(${angle}deg, ${color} 0%, ${color} 100%)`
  }
  const SUB = 4
  const parts: string[] = []
  const segments = stops.length - 1
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < SUB; j++) {
      const t = j / SUB
      const pos = ((i + t) / segments) * 100
      parts.push(`${format(fix(lerpLab(stops[i], stops[i + 1], t)))} ${round2(pos)}%`)
    }
  }
  parts.push(`${format(fix(stops[stops.length - 1]))} 100%`)
  return `linear-gradient(${angle}deg, ${parts.join(', ')})`
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

/** Mọi màu hex trong một chuỗi CSS (các điểm dừng mà gradient thật sự vẽ). */
function hexesIn(css: string): string[] {
  return [...css.matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0])
}

// ---------------------------------------------------------------------------
// Liquid Glass (`look.glass`, 018) — theo Liquid Glass của Apple.
// ---------------------------------------------------------------------------

/**
 * Bề mặt kính = màu bề mặt (`--color-white` đã ngả màu) phủ với độ đục
 * `alpha` lên thứ nằm sau. Trình duyệt trộn trong không gian sRGB đã mã hoá
 * gamma (không phải tuyến tính), và `saturate()` của CSS cũng chạy ở đó — tính
 * y như vậy để con số kiểm tra khớp với điểm ảnh thật.
 *
 * Bốn tầng, mỗi tầng một độ đục và một tập "nền xấu nhất có thể nằm sau":
 * - `card` (`.glass` trong dòng chảy trang): sau nó chỉ có nền trang. Không
 *   làm mờ (dải màu trơn thì mờ hay không cũng vậy) nên không tạo stacking
 *   context / containing block — xem index.css.
 * - `bar` (`.glass` đang `sticky` / `fixed`: header): nội dung cuộn qua bên
 *   dưới. Trong hơn hẳn bản cũ; riêng iOS / iPadOS dùng bản `-ios` đục
 *   ≥ 0,78 — iOS 26 chỉ lấy màu thanh trạng thái từ header khi nền của nó
 *   đục ≥ 0,75 (index.css chọn bằng `@supports (-webkit-touch-callout: none)`).
 * - `float` (`.glass-float`: hộp thoại, ngăn kéo, menu, ô chọn, toast,
 *   tooltip; và thanh điều hướng nổi trên mobile): nằm trên nội dung bất kỳ,
 *   kể cả lớp phủ tối của hộp thoại.
 * - `control` (`.glass-btn`, `.glass-field`): nút phụ / ô nhập nằm trên một
 *   tấm kính hay thẳng trên nền trang. Không làm mờ.
 *
 * Mọi bề mặt kính còn có "ánh" (`--glass-sheen`, dải sáng từ góc trên trái)
 * và quầng sáng trong mép (`--glass-glow`): cả hai làm nền sáng lên — ở nền
 * tối là bất lợi cho chữ sáng, nên được tính vào màu ghép.
 */
type GlassTier = 'card' | 'bar' | 'float' | 'control'

/**
 * Độ đục khởi điểm (gần với Liquid Glass: thấy rõ dải màu sau mọi tấm);
 * paintTheme chỉ được nâng lên khi chữ cần, không hạ.
 */
const GLASS_ALPHA: Record<ThemeBase, Record<GlassTier, number>> = {
  light: { card: 0.4, bar: 0.55, float: 0.62, control: 0.5 },
  dark: { card: 0.3, bar: 0.55, float: 0.52, control: 0.4 },
}
/** Header kính trên iOS / iPadOS vẫn phải đủ đục cho iOS 26 tô thanh trạng thái theo nó. */
const GLASS_BAR_MIN_ALPHA = 0.78
/** Khớp `saturate()` của `backdrop-filter` trong index.css (cùng `blur(28px)`). */
const GLASS_SATURATE = 1.7
/**
 * Một mảng màu đặc (nút chính, nút xoá…) nằm dưới lớp mờ `blur(28px)` không
 * giữ nguyên màu: ở giữa một mảng cao h, rộng w chỉ còn
 * erf(h / 2 / (28·√2)) · erf(w / 2 / (28·√2)) là màu của nó. Mảng đặc lớn
 * nhất trong app là nút cao 44px (`min-h-11`, kể cả nút rộng hết màn hình:
 * ~57%) và nút nổi 56×56 (~46%); chấm / badge nhỏ hơn nhiều. Lấy 60%, phần
 * còn lại là nền quanh nó. Thêm mảng đặc cao hơn 48px thì nâng số này.
 */
const GLASS_FILL_SHARE = 0.6
/**
 * Chữ chính trên kính: thẻ giữ AAA như mọi bề mặt khác của gradient; thanh,
 * lớp nổi và nút / ô nhập là AA (4,5:1, thêm chút dư cho làm tròn hex) — trong
 * hơn mới thấy được kính, mà chữ trên đó vẫn đọc tốt.
 */
const GLASS_BODY_MIN: Record<GlassTier, number> = { card: 7, bar: 4.6, float: 4.6, control: 4.6 }
/**
 * Chữ phụ (slate-500) được đậm lên để giữ 4,6:1 trên kính, nhưng không quá
 * mốc này — quá nữa nó lẫn với slate-600 và mất thứ bậc; khi đó tăng độ đục.
 */
const GLASS_MUTED_LIMIT: Record<ThemeBase, number> = { light: 0.48, dark: 0.74 }
/** Chữ chính: light slate-900 (`@theme`), dark slate-900 (#dcdcdc). */
const BODY_TEXT: Record<ThemeBase, string> = {
  light: labToHex(gamutMap([0.208, 0.004, 85])),
  dark: '#dcdcdc',
}
/** Chữ của nút phụ (`text-slate-700`): light `@theme`, dark #c8c8c8. */
const CONTROL_TEXT: Record<ThemeBase, string> = {
  light: labToHex(gamutMap([0.372, 0.006, 85])),
  dark: '#c8c8c8',
}
/**
 * Ánh từ góc trên trái (`linear-gradient(135deg, sheen, transparent 45%)`)
 * và quầng sáng trong mép (`inset 0 0 12px glow`, tối 8px) — trắng với độ
 * đục này. Nền tối nhẹ hơn nhiều (mỗi chút trắng là bớt tương phản của chữ sáng)
 * nhưng vẫn phải nhìn thấy: ánh + quầng chính là thứ làm tấm kính tối ra
 * "kính" thay vì hình chữ nhật tối phẳng. Phần độ đục bù lại do
 * pickGlassAlpha lo (màu ghép đã tính ánh + quầng).
 */
const GLASS_SHEEN: Record<ThemeBase, number> = { light: 0.35, dark: 0.05 }
const GLASS_GLOW: Record<ThemeBase, number> = { light: 0.3, dark: 0.16 }
/**
 * Nút chính kính màu (`--glass-accent-gradient`): độ đục khởi điểm và ánh
 * riêng (nhẹ hơn: chữ trắng nằm ngay đó). Điểm dừng được hạ độ sáng thêm tối
 * đa `GLASS_ACCENT_MAX_DARKEN` (OKLCH L) trước khi phải tăng độ đục — hạ quá
 * thì nút thành màu bùn.
 */
const GLASS_ACCENT_ALPHA: Record<ThemeBase, number> = { light: 0.78, dark: 0.62 }
const GLASS_ACCENT_SHEEN = 0.12
/**
 * Rê chuột nút chính: `filter: brightness(1.08)` (index.css,
 * `.btn-gradient:hover`) làm sáng chính lớp màu của nút (điểm dừng + ánh),
 * không làm sáng nền phía sau. Chữ trắng phải đạt cả lúc đó.
 */
const GLASS_ACCENT_HOVER = 1.08
// Nền sáng: nút nằm trên kính gần trắng, hạ sâu là cam thành nâu, hồng thành
// mận — ưu tiên tăng độ đục, giữ màu.
const GLASS_ACCENT_MAX_DARKEN: Record<ThemeBase, number> = { light: 0.08, dark: 0.12 }
/**
 * Viên thuốc sau mục đang chọn của thanh điều hướng nổi: sáng thì sẫm nhẹ
 * (như iOS 26), tối thì sáng nhẹ.
 */
const GLASS_PILL: Record<ThemeBase, { color: 'body' | 'white'; alpha: number }> = {
  light: { color: 'body', alpha: 0.07 },
  dark: { color: 'white', alpha: 0.1 },
}
/**
 * Mảng màu đặc lớn ngoài màu nhấn (nút xoá rose, xác nhận emerald, cảnh báo
 * amber — các `bg-*-500/600` trong component). Sáng: Tailwind v4 gốc; tối:
 * khối `[data-theme='dark']` của index.css.
 */
const STOCK_FILLS: Record<ThemeBase, Lch[]> = {
  light: [
    [0.645, 0.246, 16.439],
    [0.586, 0.253, 17.585],
    [0.696, 0.17, 162.48],
    [0.596, 0.145, 163.225],
    [0.769, 0.188, 70.08],
  ],
  dark: [
    [0.6, 0.172, 16.4],
    [0.57, 0.184, 16.4],
    [0.6, 0.119, 162.5],
    [0.57, 0.128, 162.5],
    [0.6, 0.132, 70.1],
  ],
}
/**
 * Lớp phủ của hộp thoại: sáng `bg-slate-900/40` (tối đi — tệ hơn cho chữ tối),
 * tối `bg-black/50` (lớp nhạt nhất trong các hộp thoại — tối đi ít nhất, tệ
 * nhất cho chữ sáng).
 */
const DIM: Record<ThemeBase, { color: string; alpha: number }> = {
  light: { color: labToHex(gamutMap([0.208, 0.004, 85])), alpha: 0.4 },
  dark: { color: '#000000', alpha: 0.5 },
}

/**
 * Màu 8 bit mỗi kênh gói thành 0xRRGGBB — đúng thứ trình duyệt vẽ ra. Phần
 * kính ghép hàng nghìn màu mỗi lần vẽ (ngăn Giao diện vẽ lại mỗi lần kéo
 * thanh trượt) nên tính bằng số, không qua chuỗi hex.
 */
type Px = number
const LINEAR_8BIT = Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255))
const WHITE_PX: Px = 0xffffff

function px(hex: string): Px {
  return parseInt(hex.slice(1), 16)
}

function pxToHex(p: Px): string {
  return '#' + p.toString(16).padStart(6, '0')
}

function pxLuminance(p: Px): number {
  return (
    0.2126 * LINEAR_8BIT[(p >> 16) & 255] +
    0.7152 * LINEAR_8BIT[(p >> 8) & 255] +
    0.0722 * LINEAR_8BIT[p & 255]
  )
}

function ratio(lumA: number, lumB: number): number {
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05)
}

function pack(r: number, g: number, b: number): Px {
  const byte = (v: number) => Math.round(clamp(v, 0, 255))
  return (byte(r) << 16) | (byte(g) << 8) | byte(b)
}

/** `top` với độ đục `alpha` phủ lên `bottom` (trộn sRGB như trình duyệt). */
function overPx(top: Px, alpha: number, bottom: Px): Px {
  const u = 1 - alpha
  return pack(
    ((top >> 16) & 255) * alpha + ((bottom >> 16) & 255) * u,
    ((top >> 8) & 255) * alpha + ((bottom >> 8) & 255) * u,
    (top & 255) * alpha + (bottom & 255) * u,
  )
}

/** `saturate(s)` của CSS (ma trận feColorMatrix, chạy trên giá trị sRGB). */
function saturatePx(p: Px, s: number): Px {
  const r = (p >> 16) & 255
  const g = (p >> 8) & 255
  const b = p & 255
  return pack(
    (0.213 + 0.787 * s) * r + (0.715 - 0.715 * s) * g + (0.072 - 0.072 * s) * b,
    (0.213 - 0.213 * s) * r + (0.715 + 0.285 * s) * g + (0.072 - 0.072 * s) * b,
    (0.213 - 0.213 * s) * r + (0.715 - 0.715 * s) * g + (0.072 + 0.928 * s) * b,
  )
}

/** `filter: brightness(f)`: nhân từng kênh sRGB, cắt ở 255. */
function scalePx(p: Px, f: number): Px {
  return pack(((p >> 16) & 255) * f, ((p >> 8) & 255) * f, (p & 255) * f)
}

function over(top: string, alpha: number, bottom: string): string {
  return pxToHex(overPx(px(top), alpha, px(bottom)))
}

/** Từng kênh lớn nhất: phủ màu lên nó sáng hơn (≥ từng kênh) phủ lên bất kỳ màu nào trong tập. */
function channelMax(colors: Px[]): Px {
  let r = 0
  let g = 0
  let b = 0
  for (const p of colors) {
    r = Math.max(r, (p >> 16) & 255)
    g = Math.max(g, (p >> 8) & 255)
    b = Math.max(b, p & 255)
  }
  return (r << 16) | (g << 8) | b
}

/**
 * Phần quầng sáng còn lại ở chỗ có chữ. Quầng là bóng inset bám mép, mờ dần
 * theo đường Gauss: sáng `inset 0 0 12px` (σ = 6px), tối `inset 0 0 8px`
 * (σ = 4px, hẹp hơn để quầng sáng rõ ở mép mà không lan tới chữ — xem
 * `--glass-rim` trong index.css). Cách mép 8px (đệm nhỏ nhất của chữ trên
 * kính, `py-2`): sáng ~9%, tối ~2%; ở góc hai mép cộng lại gấp đôi. Lấy dư
 * thêm: 25% / 10%.
 */
const GLASS_GLOW_AT_TEXT: Record<ThemeBase, number> = { light: 0.25, dark: 0.1 }

/** Độ đục của ánh + quầng chồng lên nhau ở chỗ có chữ sáng nhất (gần góc trên trái). */
function sheenAlpha(base: ThemeBase): number {
  return 1 - (1 - GLASS_SHEEN[base]) * (1 - GLASS_GLOW[base] * GLASS_GLOW_AT_TEXT[base])
}

/**
 * Màu thấy được của bề mặt kính trên từng nền. Có làm mờ thì tính cả hai
 * cách vẽ trong index.css: thanh làm mờ ở `::before` (lọc cả nền của chính
 * thanh → saturate sau khi trộn), lớp nổi làm mờ trên phần tử (chỉ lọc phía
 * sau → trộn sau khi saturate). `sheen` > 0: thêm bản có ánh trắng phủ lên.
 */
function glassComposites(
  surface: Px,
  alpha: number,
  backdrops: Px[],
  blurred: boolean,
  sheen: number,
): Px[] {
  const out = new Set<Px>()
  for (const b of backdrops) {
    const plain = overPx(surface, alpha, b)
    if (blurred) {
      const seen = [
        saturatePx(plain, GLASS_SATURATE),
        overPx(surface, alpha, saturatePx(b, GLASS_SATURATE)),
      ]
      for (const c of seen) {
        out.add(c)
        if (sheen > 0) out.add(overPx(WHITE_PX, sheen, c))
      }
      if (sheen > 0) out.add(saturatePx(overPx(WHITE_PX, sheen, plain), GLASS_SATURATE))
    } else {
      out.add(plain)
      if (sheen > 0) out.add(overPx(WHITE_PX, sheen, plain))
    }
  }
  return [...out]
}

function hexToSrgb(hex: string): readonly [number, number, number] {
  const n = px(hex)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function rgbWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToSrgb(hex).map((v) => Math.round(v * 255))
  return `rgb(${r} ${g} ${b} / ${round2(alpha)})`
}

/**
 * Độ đục của một tầng: bắt đầu từ `start`, nâng dần tới khi chữ chính
 * (`text`, ≥ `bodyMin`) đọc được trên mọi nền xấu nhất **và** chữ phụ đạt
 * 4,6:1 mà không phải đậm quá `GLASS_MUTED_LIMIT`. Trả về cả các màu ghép để
 * paintTheme tính slate-500 chung cho mọi tầng.
 */
function pickGlassAlpha(
  base: ThemeBase,
  surface: string,
  start: number,
  backdrops: Px[],
  opts: { blurred: boolean; sheen: number; text: string; bodyMin: number },
): { alpha: number; composites: Px[] } {
  const muted: Lch =
    base === 'light' ? LIGHT_MUTED_TEXT : labToLch(linearToOklab(hexToLinear(DARK_MUTED_TEXT_HEX)))
  const mutedLum = luminanceOfHex(labToHex(gamutMap([GLASS_MUTED_LIMIT[base], muted[1], muted[2]])))
  const textLum = luminanceOfHex(opts.text)
  const unique = [...new Set(backdrops)]
  const surfacePx = px(surface)
  const at = (alpha: number) => glassComposites(surfacePx, alpha, unique, opts.blurred, opts.sheen)
  const passes = (composites: Px[]) =>
    composites.every((c) => {
      const lum = pxLuminance(c)
      return ratio(textLum, lum) >= opts.bodyMin && ratio(mutedLum, lum) >= MUTED_TEXT_MIN
    })
  // Dò thô 0,05 rồi mịn 0,01 từ bước thô cuối còn trượt. Kết quả luôn là độ
  // đục đã kiểm tra đạt (hoặc 1).
  let alpha = start
  let composites = at(alpha)
  if (passes(composites)) return { alpha, composites }
  let failed = alpha
  while (alpha < 1) {
    alpha = Math.min(1, round2(alpha + 0.05))
    composites = at(alpha)
    if (passes(composites)) break
    failed = alpha
  }
  for (let a = round2(failed + 0.01); a < alpha; a = round2(a + 0.01)) {
    const c = at(a)
    if (passes(c)) return { alpha: a, composites: c }
  }
  return { alpha, composites }
}

/**
 * Nút chính kính màu: các điểm dừng của `--accent-gradient` ghi thành
 * `rgb(… / a)`. Chữ trắng phải ≥ 4,6:1 khi nút nằm trên nền sáng nhất có thể
 * (`worst`, đã lấy từng kênh lớn nhất) và có ánh trắng phủ lên — cả lúc rê
 * chuột (`GLASS_ACCENT_HOVER`). Với mỗi độ đục
 * (từ khởi điểm, +0,02): hạ độ sáng từng điểm dừng (cả điểm nội suy) tới khi
 * đạt, tối đa `GLASS_ACCENT_MAX_DARKEN`; không đủ thì tăng độ đục. Độ đục 1
 * thì hạ tới khi đạt.
 */
function glassAccentGradient(
  base: ThemeBase,
  angle: number,
  stops: Lab[],
  worst: Px,
): { css: string; alpha: number } {
  // Lúc nghỉ và lúc rê chuột (lớp màu của nút ×1,08, ánh trắng thì vẫn trắng).
  const passes = (hex: string, alpha: number) =>
    [1, GLASS_ACCENT_HOVER].every(
      (f) =>
        ratio(
          1,
          pxLuminance(overPx(WHITE_PX, GLASS_ACCENT_SHEEN, overPx(scalePx(px(hex), f), alpha, worst))),
        ) >= WHITE_ON_ACCENT_MIN,
    )
  let alpha = GLASS_ACCENT_ALPHA[base]
  for (;;) {
    let ok = true
    const a = alpha
    const fix = (lab: Lab): Lab => {
      const solid = darkenForWhiteText(labToLch(lab))
      const [L0, C, H] = labToLch(solid)
      let L = L0
      let out = solid
      while (!passes(labToHex(out), a) && L > 0.15) {
        L -= 0.005
        if (a < 1 && L < L0 - GLASS_ACCENT_MAX_DARKEN[base]) {
          ok = false
          break
        }
        out = gamutMap([L, C, H])
      }
      return out
    }
    const css = buildGradient(angle, stops, fix, (lab) => rgbWithAlpha(labToHex(lab), a))
    if (ok || alpha >= 1) return { css, alpha }
    alpha = Math.min(1, round2(alpha + 0.02))
  }
}

/**
 * Biến của kính + các màu ghép trên nền xấu nhất (để tính slate-500). Nền
 * xấu nhất: sáng = tối nhất (chữ tối), tối = sáng nhất (chữ sáng); xét cả
 * tập thay vì đoán trước cái nào, vì sau saturate độ chói không đơn điệu.
 */
function paintGlass(
  base: ThemeBase,
  vars: Record<string, string>,
  angle: number,
  accentStops: Lab[],
): { vars: Record<string, string>; composites: string[]; barColor: string } {
  const surface = vars['--color-white']
  const surfacePx = px(surface)
  const page = [...new Set([...hexesIn(vars['--app-gradient']), vars['--app-bg']])].map(px)
  const surfaces = SURFACE_KEYS.map((key) => px(vars[`--color-${key}`]))
  const fills = [
    vars['--color-indigo-500'],
    vars['--color-indigo-600'],
    ...hexesIn(vars['--accent-gradient']),
    // Màu Tailwind gốc vượt gam sRGB: trình duyệt có thể cắt từng kênh
    // (Chrome) thay vì giảm chroma — xét cả hai cách.
    ...STOCK_FILLS[base].flatMap((lch) => [labToHex(gamutMap(lch)), labToHex(lchToLab(lch))]),
  ].map(px)
  const sheen = sheenAlpha(base)
  const text = BODY_TEXT[base]

  const card = pickGlassAlpha(base, surface, GLASS_ALPHA[base].card, page, {
    blurred: false,
    sheen,
    text,
    bodyMin: GLASS_BODY_MIN.card,
  })
  // Thẻ kính (trên nền trang) cũng cuộn qua dưới header / nằm sau lớp nổi.
  const cardsOverPage = page.map((p) => overPx(surfacePx, card.alpha, p))
  const large = [...page, ...surfaces, ...cardsOverPage]
  // Phần còn lại quanh mảng màu: xét cả nền tối nhất lẫn sáng nhất — sau
  // saturate, độ chói không đơn điệu nên không đoán trước cái nào tệ hơn.
  const byLum = [...large].sort((x, y) => pxLuminance(x) - pxLuminance(y))
  const surrounds = [byLum[0], byLum[byLum.length - 1]]
  const blurredFills = fills.flatMap((f) => surrounds.map((s) => overPx(f, GLASS_FILL_SHARE, s)))
  const content = [...large, ...blurredFills]

  const bar = pickGlassAlpha(base, surface, GLASS_ALPHA[base].bar, content, {
    blurred: true,
    sheen: 0,
    text,
    bodyMin: GLASS_BODY_MIN.bar,
  })
  const dim = DIM[base]
  const dimPx = px(dim.color)
  const float = pickGlassAlpha(
    base,
    surface,
    GLASS_ALPHA[base].float,
    [...content, ...content.map((c) => overPx(dimPx, dim.alpha, c))],
    { blurred: true, sheen, text, bodyMin: GLASS_BODY_MIN.float },
  )

  // Nút phụ / ô nhập: trên thẻ, thanh, lớp nổi (kể cả chân hộp thoại
  // slate-50 40%) hoặc thẳng trên nền trang. Nền tối lấy slate-100 (sáng hơn
  // thẻ một bậc) để nút nổi lên khỏi tấm kính thay vì lõm xuống.
  const controlSurface = base === 'light' ? surface : vars['--color-slate-100']
  const slate50 = px(vars['--color-slate-50'])
  const footers = float.composites.map((c) => overPx(slate50, 0.4, c))
  const control = pickGlassAlpha(
    base,
    controlSurface,
    GLASS_ALPHA[base].control,
    [...page, ...card.composites, ...bar.composites, ...float.composites, ...footers],
    { blurred: false, sheen: 0, text: CONTROL_TEXT[base], bodyMin: GLASS_BODY_MIN.control },
  )
  const controlHover = Math.min(1, round2(control.alpha + 0.15))

  // Nút chính kính màu: nền sáng nhất nó có thể nằm lên (nút nổi FAB nằm
  // trên cả nội dung trắng ở nền sáng).
  const accentWorst = channelMax([
    ...large,
    ...card.composites,
    ...bar.composites,
    ...float.composites,
    ...control.composites,
    ...(base === 'light' ? [WHITE_PX] : []),
  ])
  const accent = glassAccentGradient(base, angle, accentStops, accentWorst)

  const pill = GLASS_PILL[base]
  const pillColor = pill.color === 'body' ? text : '#ffffff'
  // Chữ + icon của mục đang chọn (thanh điều hướng nổi, `.glass-seg-active`): bậc accent đầu
  // tiên (từ 600, đậm dần về phía chữ) đọc được ≥ 4,6:1 trên viên thuốc phủ
  // lên mọi màu thanh có thể có; indigo-600 ở nền tối là màu nền nút, chỉ
  // ~1,7:1 khi thanh trôi qua một mảng màu nhấn. Không bậc nào đạt thì chữ chính.
  // Cùng viên thuốc đó còn là mục đang chọn của menu header (trên thanh) và
  // của nhóm nút Ngày / Tuần / Tháng, Đơn giản / Nâng cao (trên nút phụ) —
  // `.glass-seg-active` — nên xét cả ba tầng.
  const pillLums = [...float.composites, ...bar.composites, ...control.composites].map((c) =>
    pxLuminance(overPx(px(pillColor), pill.alpha, c)),
  )
  const tabText =
    ([600, 700, 800, 900, 950] as const)
      .map((step) => vars[`--color-indigo-${step}`])
      .find((hex) => {
        const lum = luminanceOfHex(hex)
        return pillLums.every((l) => ratio(lum, l) >= MUTED_TEXT_MIN)
      }) ?? text

  // slate-500 chỉ phụ thuộc độ chói của nền: chỉ cần hai đầu (tối nhất, sáng
  // nhất) của mọi màu ghép — chữ phụ luôn nằm ngoài khoảng đó.
  // Chân hộp thoại / ô lồng trong lớp nổi (`.glass-footer`, `.glass-inset`:
  // slate-50 40%) cũng có chữ phụ.
  const all = [
    ...card.composites,
    ...bar.composites,
    ...float.composites,
    ...control.composites,
    ...footers,
  ]
  const sorted = all.sort((x, y) => pxLuminance(x) - pxLuminance(y))
  const white = (a: number) => `rgb(255 255 255 / ${a})`
  const iosBar = Math.max(bar.alpha, GLASS_BAR_MIN_ALPHA)
  return {
    vars: {
      '--glass-bg': rgbWithAlpha(surface, card.alpha),
      '--glass-bg-bar': rgbWithAlpha(surface, bar.alpha),
      '--glass-bg-bar-ios': rgbWithAlpha(surface, iosBar),
      '--glass-bg-float': rgbWithAlpha(surface, float.alpha),
      '--glass-bg-control': rgbWithAlpha(controlSurface, control.alpha),
      '--glass-bg-control-hover': rgbWithAlpha(controlSurface, controlHover),
      // Bản đặc của thẻ kính (thẻ phủ lên nền trang trung bình) cho ô dính
      // bên trong thẻ (`.glass-sticky`): phải che nội dung cuộn qua dưới nó
      // mà không thành mảng trắng giữa tấm kính. Đã nằm trong `card.composites`
      // (`page` gồm `--app-bg`) nên chữ trên nó đủ tương phản như trên thẻ.
      '--glass-solid': over(surface, card.alpha, vars['--app-bg']),
      // Mép bắt sáng: sáng nhất ở trên trái, yếu hơn ở dưới phải (hai bóng
      // inset lệch nhau), cộng quầng sáng mờ trong mép. Đứng yên.
      '--glass-edge': base === 'light' ? white(0.9) : white(0.3),
      '--glass-edge-lo': base === 'light' ? white(0.5) : white(0.12),
      '--glass-glow': white(GLASS_GLOW[base]),
      '--glass-sheen': white(GLASS_SHEEN[base]),
      '--glass-sheen-accent': white(GLASS_ACCENT_SHEEN),
      // Viền mảnh là một đường sáng, không phải đường xám: tách tấm kính khỏi
      // nền bằng bóng đổ và mép bắt sáng như kính thật.
      '--glass-border': base === 'light' ? white(0.6) : white(0.12),
      '--glass-pill': rgbWithAlpha(pillColor, pill.alpha),
      '--glass-tab-text': tabText,
      '--glass-accent-gradient': accent.css,
    },
    composites: [sorted[0], sorted[sorted.length - 1]].map(pxToHex),
    barColor: pxToHex(saturatePx(overPx(surfacePx, bar.alpha, px(vars['--app-bg'])), GLASS_SATURATE)),
  }
}

// ---------------------------------------------------------------------------
// paintTheme
// ---------------------------------------------------------------------------

/** Everything needed to paint a look. Pure, deterministic. */
export interface ThemePaint {
  base: ThemeBase
  /** CSS custom properties to set on <html> (name → value), all plain colours / gradients. */
  vars: Record<string, string>
  /** Header / card surface colour as '#rrggbb' — used for <meta name=theme-color> on desktop. */
  themeColor: string
  buttons: boolean
  /** Liquid Glass: ThemeContext / index.html đặt `data-glass` trên <html>. */
  glass: boolean
}

/**
 * Tên mọi biến `paintTheme` có thể đặt. ThemeContext dùng để gỡ sạch khi
 * chuyển về chế độ thường (kể cả biến do script chống nháy đặt).
 */
export const THEME_PAINT_VARS: readonly string[] = [
  ...ACCENT_STEPS.map((s) => `--color-indigo-${s}`),
  ...SURFACE_KEYS.map((k) => `--color-${k}`),
  // Chỉ đặt khi nền sáng tối tới mức chữ phụ gốc không còn đủ tương phản
  // (bản không kính; bản có kính là `--glass-muted`).
  '--color-slate-500',
  '--app-bg',
  '--app-gradient',
  '--accent-gradient',
  // Chỉ đặt khi `look.glass` (index.css: `.glass` / `.glass-float` /
  // `.glass-btn` / `.glass-field` / `.glass-tabbar`, nút chính kính màu).
  '--glass-bg',
  '--glass-bg-bar',
  '--glass-bg-bar-ios',
  '--glass-bg-float',
  '--glass-bg-control',
  '--glass-bg-control-hover',
  '--glass-solid',
  '--glass-edge',
  '--glass-edge-lo',
  '--glass-glow',
  '--glass-sheen',
  '--glass-sheen-accent',
  '--glass-border',
  '--glass-pill',
  '--glass-tab-text',
  '--glass-accent-gradient',
  '--glass-muted',
]

export function paintTheme(look: ThemeLook): ThemePaint {
  const base: ThemeBase = look.base === 'dark' ? 'dark' : 'light'
  const k = clamp(Number.isFinite(look.intensity) ? look.intensity : 0, 0, 100) / 100
  const angle = Math.round(clamp(Number.isFinite(look.angle) ? look.angle : 0, 0, 359))
  const sources: Lch[] = look.colors
    .slice(0, MAX_THEME_COLORS)
    .map((c) => normalizeHex(c))
    .filter((c): c is string => c !== null)
    .map((hex) => labToLch(linearToOklab(hexToLinear(hex))))

  // Màu rực nhất quyết định sắc độ của accent và của phần ngả màu trên bề mặt.
  const lead = sources.reduce<Lch | null>((best, c) => (!best || c[1] > best[1] ? c : best), null)
  const chromatic = lead !== null && lead[1] >= NEAR_GREY
  const ladder = base === 'light' ? LIGHT_INDIGO : DARK_INDIGO
  const vars: Record<string, string> = {}

  // ---- accent (--color-indigo-*): độ sáng theo thang gốc, hue của màu dẫn ----
  const stock600 = ladder[600]
  const accentScale = chromatic ? clamp(lead[1] / stock600[1], ACCENT_SCALE_MIN, 1) : 1
  let accent600: Lab = gamutMap(stock600)
  for (const step of ACCENT_STEPS) {
    const [L, C, H] = ladder[step]
    // Toàn màu xám: giữ nguyên indigo gốc của nền (vẫn qua gamutMap / kiểm
    // tương phản để kết quả luôn hợp lệ).
    const lch: Lch = chromatic ? [L, C * accentScale, lead[2]] : [L, C, H]
    const lab = step === 600 ? darkenForWhiteText(lch) : gamutMap(lch)
    if (step === 600) accent600 = lab
    vars[`--color-indigo-${step}`] = labToHex(lab)
  }

  // ---- bề mặt: giữ độ sáng gốc, thấm chút màu theo độ đậm ----
  const tintStrength = chromatic ? k * Math.min(1, lead[1] / 0.1) : 0
  let surfaceWhite = '#ffffff'
  for (const key of SURFACE_KEYS) {
    const stock: Lab =
      base === 'light'
        ? lchToLab(LIGHT_SURFACES[key])
        : linearToOklab(hexToLinear(DARK_SURFACE_HEX[key]))
    let lab = stock
    if (tintStrength > 0 && lead) {
      const c = SURFACE_TINT[base][key]
      // Trắng tuyệt đối không mang được màu (L = 1 là hết gam): hạ một chút
      // vừa đủ để giữ chút sắc, chênh không thấy được về tương phản.
      const L = key === 'white' && base === 'light' ? 1 - c * 0.5 : stock[0]
      const tinted = gamutMap([L, c, lead[2]])
      lab = lerpLab(stock, tinted, tintStrength)
    }
    const hex = labToHex(lab)
    vars[`--color-${key}`] = hex
    if (key === 'white') surfaceWhite = hex
  }

  // ---- nền trang: mỗi màu một điểm dừng, độ sáng ghim ở nền gốc ----
  const pageL = pageLightness(base, k)
  const cap = PAGE_CHROMA_CAP[base]
  const spread = PAGE_L_SPREAD[base] * k
  const pageStops: Lab[] = sources.map(([L, C, H]) =>
    gamutMap([
      pageL + clamp((L - 0.6) * 0.1, -1, 1) * spread,
      Math.min(C, cap) * k,
      H,
    ]),
  )
  if (pageStops.length === 0) pageStops.push(gamutMap([pageL, 0, 0]))
  const avg = pageStops.reduce<Lab>(
    (acc, s) => [acc[0] + s[0] / pageStops.length, acc[1] + s[1] / pageStops.length, acc[2] + s[2] / pageStops.length],
    [0, 0, 0],
  )
  vars['--app-bg'] = labToHex(avg)
  vars['--app-gradient'] = buildGradient(angle, pageStops)

  // ---- nút chính: hue của từng màu ở độ sáng accent-600 (chữ trắng đọc được) ----
  const accentStops: Lab[] = sources.map(([, C, H]) =>
    C < NEAR_GREY
      ? accent600 // màu xám trong bộ (vd. trắng / đen) → dùng accent, không ra nút xám
      : darkenForWhiteText([
          stock600[0],
          stock600[1] * clamp(C / stock600[1], ACCENT_SCALE_MIN, 1),
          H,
        ]),
  )
  if (accentStops.length === 0) accentStops.push(accent600)
  vars['--accent-gradient'] = buildGradient(angle, accentStops, (lab) =>
    darkenForWhiteText(labToLch(lab)),
  )

  // ---- kính: độ đục từng tầng, rồi chữ phụ đủ đọc trên mọi bề mặt ----
  const glass = look.glass === true
  const glassPaint = glass ? paintGlass(base, vars, angle, accentStops) : null
  if (glassPaint) Object.assign(vars, glassPaint.vars)

  // Chữ phụ: nền sáng luôn xét nền trang (như trước); có kính thì xét thêm
  // mọi màu kính thấy được. Nền tối chỉ cần khi có kính — trên nền trang tối
  // #9d9d9d vẫn còn xa đủ.
  // Bản có kính đi riêng trong `--glass-muted` (index.css đặt nó thành
  // `--color-slate-500` của <body> khi kính bật): `--color-slate-500` trên
  // <html> luôn là bản không kính, để "giảm độ trong suốt" trả về đúng giao
  // diện gradient không kính. Có kính thì luôn ghi `--glass-muted` (kể cả khi
  // bằng màu gốc) — index.css không có cách nào khác để biết màu gốc.
  const pageHexes = [...pageStops, avg].map(labToHex)
  if (base === 'light') {
    const muted = mutedTextFor('light', pageHexes)
    if (muted) vars['--color-slate-500'] = muted
  }
  if (glassPaint) {
    const stock =
      base === 'light' ? labToHex(gamutMap(LIGHT_MUTED_TEXT)) : DARK_MUTED_TEXT_HEX
    const glassMuted =
      base === 'light'
        ? mutedTextFor('light', [...pageHexes, ...glassPaint.composites])
        : mutedTextFor('dark', [...hexesIn(vars['--app-gradient']), ...glassPaint.composites])
    vars['--glass-muted'] = glassMuted ?? vars['--color-slate-500'] ?? stock
  }

  return {
    base,
    vars,
    // Kính: thanh tiêu đề cửa sổ khớp header trong mờ trên nền trang.
    themeColor: glassPaint ? glassPaint.barColor : surfaceWhite,
    buttons: look.buttons === true,
    glass,
  }
}

/** CSS `linear-gradient(...)` of the raw colours for small swatches in the UI. */
export function swatchGradient(look: Pick<ThemeLook, 'colors' | 'angle'>): string {
  const colors = look.colors
    .map((c) => normalizeHex(c))
    .filter((c): c is string => c !== null)
  if (colors.length === 0) colors.push('#808080')
  if (colors.length === 1) colors.push(colors[0])
  const angle = Number.isFinite(look.angle) ? Math.round(look.angle) : 0
  return `linear-gradient(${angle}deg, ${colors.join(', ')})`
}
