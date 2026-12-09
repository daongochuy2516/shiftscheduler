import type { TranslationKey } from '../i18n/translations'
import type { ThemeLook } from '../types'

/**
 * Năm giao diện mẫu có sẵn. Xem trước miễn phí; "Áp dụng" mới tạo một bản sao
 * trong tài khoản (tốn một slot). Ba màu mỗi mẫu, chọn rực có chủ ý: độ sáng
 * thật do paintTheme quyết định theo nền (chữ luôn đọc được), màu ở đây chỉ
 * góp sắc độ — chọn màu nhạt thì nền ra nhạt thếch.
 *
 * Không mẫu nào bật kính (`glass`): làm mờ phía sau tốn GPU, người dùng tự
 * bật trong trình sửa nếu muốn.
 */
export type ThemeTemplateId = 'dawn' | 'mint' | 'ocean' | 'forest' | 'dusk'

export interface ThemeTemplate {
  id: ThemeTemplateId
  nameKey: TranslationKey
  look: ThemeLook
}

export const THEME_TEMPLATES: readonly ThemeTemplate[] = [
  {
    // Đào → hồng → oải hương: buổi sáng ấm, đọc cả ngày không mỏi.
    id: 'dawn',
    nameKey: 'themeTemplate.dawn',
    look: {
      base: 'light',
      colors: ['#ffa36c', '#ff6f9c', '#9b7bff'],
      angle: 135,
      intensity: 90,
      buttons: true,
      glass: false,
    },
  },
  {
    // Bạc hà → xanh nước → xanh trời: mát, sạch.
    id: 'mint',
    nameKey: 'themeTemplate.mint',
    look: {
      base: 'light',
      colors: ['#34c99a', '#3aa8d8', '#7b8cf0'],
      angle: 150,
      intensity: 60,
      buttons: true,
      glass: false,
    },
  },
  {
    // Xanh biển sâu → lam → ngọc: như nhìn xuống biển đêm.
    id: 'ocean',
    nameKey: 'themeTemplate.ocean',
    look: {
      base: 'dark',
      colors: ['#1b4dd8', '#0f8fd6', '#14b8a6'],
      angle: 200,
      intensity: 90,
      buttons: true,
      glass: false,
    },
  },
  {
    // Lục sẫm → lá → vàng rêu: tán rừng có nắng xuyên.
    id: 'forest',
    nameKey: 'themeTemplate.forest',
    look: {
      base: 'dark',
      colors: ['#0e6b55', '#4f7d32', '#b39a3c'],
      angle: 160,
      intensity: 75,
      buttons: true,
      glass: false,
    },
  },
  {
    // Tím than → mận → cam đất: trời vừa tắt nắng.
    id: 'dusk',
    nameKey: 'themeTemplate.dusk',
    look: {
      base: 'dark',
      colors: ['#5b3bd6', '#c2367f', '#ff7a3d'],
      angle: 135,
      intensity: 90,
      buttons: true,
      glass: false,
    },
  },
]
