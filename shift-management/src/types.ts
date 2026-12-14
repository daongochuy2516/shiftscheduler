/**
 * Domain types. These mirror the Supabase table columns 1:1 so that the
 * mock backend and the real backend are interchangeable.
 *
 * Times are kept as "HH:mm" strings (Postgres `time` values are read/written
 * as "HH:mm:ss"; see lib/time.ts for the normalisation helpers).
 * Dates are kept as "yyyy-MM-dd" strings (Postgres `date`).
 */

export type UUID = string

/**
 * Một người trong danh bạ nhân viên — phần của `profiles` mà mọi người đăng
 * nhập đọc được (011 thu quyền đọc các cột còn lại).
 */
export interface Profile {
  id: UUID
  display_name: string
  /**
   * `false` = không hiện người này trong các bảng xếp ca và ô chọn nhân viên
   * (ví dụ tài khoản quản lý chỉ vào để xem). `null` = migration 007 chưa
   * chạy: coi như hiện.
   */
  displayed: boolean | null
  created_at: string
}

/**
 * Hồ sơ đầy đủ: của chính người đăng nhập, hoặc danh sách admin đọc qua
 * `list_accounts()` (011). Email và vai trò của người khác không bao giờ có
 * trong danh bạ.
 */
export interface Account extends Profile {
  email: string
  /**
   * `null` = migration 005 chưa chạy: chưa có vai trò, không luật chấm công
   * nào được áp (xem lib/attendance.ts).
   */
  role: 'staff' | 'admin' | null
  /**
   * Ngày vào công ty (yyyy-MM-dd), cột của 016. `null` = admin chưa đặt.
   * Vắng mặt (`undefined`) = 016 chưa chạy — khác `null` để trang Tài khoản
   * biết có được gửi cột này lên không (gửi cột chưa có là PGRST204).
   */
  joined_on?: string | null
  /**
   * Ngày nghỉ việc (yyyy-MM-dd), 016. `null` = đang làm. Từ ngày này trở đi
   * người đó chỉ xem được trang Hồ sơ (`lib/employment.ts`); database chặn
   * mọi thứ khác. Chỉ đặt được trong Supabase (SQL Editor / Table Editor) —
   * web chỉ đọc, kể cả admin. Vắng mặt = 016 chưa chạy, như `joined_on`.
   */
  left_on?: string | null
}

/** Những gì admin sửa được ở trang Tài khoản. */
export interface ProfileInput {
  display_name: string
  displayed: boolean
  /** Bỏ trống (`undefined`) = không gửi cột — bắt buộc khi 016 chưa chạy. */
  joined_on?: string | null
  // Không có left_on: ngày nghỉ chỉ đặt trong Supabase, web không ghi (016).
}

export interface Shift {
  id: UUID
  title: string
  /** yyyy-MM-dd */
  date: string
  /** HH:mm */
  start_time: string
  /** HH:mm */
  end_time: string
  note: string | null
  created_by: UUID | null
  /** Set when this shift was materialised from a template. */
  template_id: UUID | null
  created_at: string
  updated_at: string
}

/**
 * A recurring shift definition. Staff claim one for a given day, which
 * materialises a real `shift` (once per template per day) and adds an
 * assignment for the claimer.
 */
export interface ShiftTemplate {
  id: UUID
  title: string
  /** HH:mm */
  start_time: string
  /** HH:mm */
  end_time: string
  note: string | null
  /** 0 = Sunday … 6 = Saturday. Empty means it repeats every day. */
  weekdays: number[]
  is_active: boolean
  /** Khoá trong bảng màu (lib/colors.ts). `null` = chưa chọn, tự hash theo id. */
  color: string | null
  created_by: UUID | null
  created_at: string
  updated_at: string
}

/**
 * Nơi trực (012_locations.sql): Fanpage, Discord… Gắn vào từng lượt phân
 * công chứ không vào ca — một người có thể trực nhiều nơi cùng lúc. Chỉ admin
 * thêm / sửa / ẩn / xoá; ẩn (`is_active = false`) thì không chọn mới được
 * nhưng các lượt cũ vẫn giữ và vẫn hiện tên.
 */
export interface Location {
  id: UUID
  name: string
  /**
   * Tên tắt cho chỗ hẹp (khối ca ngắn trên dòng thời gian), ví dụ "Page".
   * `null` = tự cắt từ `name` (`locationShortName`). Cột của 014: chưa chạy
   * thì luôn `null`.
   */
  short_name: string | null
  /** Khoá trong bảng màu (lib/colors.ts). `null` = tự hash theo id. */
  color: string | null
  sort_order: number
  is_active: boolean
  created_by: UUID | null
  created_at: string
  updated_at: string
}

/** Những gì admin sửa được ở một nơi trực. */
export interface LocationInput {
  name: string
  short_name: string | null
  color: string | null
  sort_order: number
  is_active: boolean
}

/**
 * Một dòng nhật ký thao tác. Bảng chỉ cho đọc: log do trigger trong database
 * sinh ra, không có đường nào để client tạo/sửa/xoá.
 */
export interface ActionLog {
  id: UUID
  /** ISO timestamp */
  created_at: string
  actor_id: UUID | null
  /**
   * Ảnh chụp tại thời điểm ghi log — còn đọc được sau khi tài khoản bị xoá.
   * Cột `actor_email` vẫn được ghi nhưng không ai đọc được qua API (011).
   */
  actor_name: string | null
  /** 'shift.created', 'assignment.claimed', 'template.toggled', … */
  action: string
  entity_type: string
  entity_id: UUID | null
  summary: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  metadata: Record<string, unknown>
}

export interface ActionLogFilters {
  /** yyyy-MM-dd, tính từ 00:00 ngày đó theo giờ máy người dùng. */
  from: string | null
  /** yyyy-MM-dd, tính tới hết 23:59 ngày đó. */
  to: string | null
  /**
   * Nhân viên liên quan, AND: dòng phải dính tới **tất cả** người được chọn —
   * là người thực hiện, người bị tác động (`metadata.target_user_id`), hoặc
   * nằm trong danh sách bị gỡ khi xoá ca (`metadata.staff_removed`).
   */
  staffIds: UUID[]
  action: string | null
  entityType: string | null
  /** Khớp trong summary. */
  search: string | null
}

export interface ActionLogQuery extends ActionLogFilters {
  page: number
  pageSize: number
}

export interface ActionLogPage {
  rows: ActionLog[]
  /** Tổng số dòng khớp bộ lọc, dùng để phân trang. */
  total: number
}

export interface TemplateInput {
  title: string
  start_time: string
  end_time: string
  note: string | null
  weekdays: number[]
  is_active: boolean
  color: string
}

export type AssignmentStatus = 'pending' | 'confirmed'

export interface ShiftAssignment {
  id: UUID
  shift_id: UUID
  user_id: UUID
  /** HH:mm */
  start_time: string
  /** HH:mm */
  end_time: string
  status: AssignmentStatus
  /**
   * Thời điểm điểm danh (ISO), do database ghi. `null` khi chưa xác nhận,
   * hoặc đã xác nhận từ trước khi có migration 005.
   */
  confirmed_at: string | null
  note: string | null
  /**
   * Nơi trực của người này trong ca (id trong `locations`), không trùng, đã
   * sắp theo id. Luôn là mảng: `[]` khi chưa chọn hoặc migration 012 chưa chạy.
   * Mảng không có khoá ngoại — id của nơi đã xoá thì hiện là "không rõ".
   */
  location_ids: UUID[]
  created_at: string
  updated_at: string
}

/**
 * Một lát cắt ca cần tải. Không bao giờ có "tải tất cả": mỗi màn hình xin
 * đúng phần nó hiển thị.
 *
 * - `range`: theo ngày (`from`/`to` là yyyy-MM-dd, bỏ trống một đầu = mở),
 *   có thể lọc thêm những ca có **tất cả** các nhân viên trong `userIds` (AND).
 * - `user`: mọi ca có người này.
 * - `pending`: mọi ca còn ít nhất một lượt chờ xác nhận.
 * - `shift`: đúng một ca theo id (rỗng nếu ca đã bị xoá) — cho chỗ chỉ biết
 *   id mà không biết ngày hiện tại của ca, như một dòng Nhật ký.
 */
export type ShiftQuery =
  | {
      kind: 'range'
      from: string | null
      to: string | null
      userIds?: UUID[]
    }
  | { kind: 'user'; userId: UUID }
  | { kind: 'pending' }
  | { kind: 'shift'; shiftId: UUID }

/** A shift together with its assignments — the shape the UI works with. */
export interface ShiftWithAssignments extends Shift {
  assignments: ShiftAssignment[]
}

/**
 * Ngày ca sớm nhất và muộn nhất — điểm dừng của cuộn vô hạn. Cả hai `null`
 * khi không có ca nào.
 */
export interface ShiftDateBounds {
  earliest: string | null
  latest: string | null
}

/**
 * Payload for creating/updating a shift and its roster in one go.
 *
 * `template_id` is deliberately optional and omitted by the edit form: leaving
 * the key out means an update never clears a shift's link to its template.
 */
export interface ShiftInput {
  title: string
  date: string
  start_time: string
  end_time: string
  note: string | null
  template_id?: UUID | null
}

export interface AssignmentInput {
  /** Present when editing an existing assignment, absent when adding a new one. */
  id?: UUID
  user_id: UUID
  start_time: string
  end_time: string
  status: AssignmentStatus
  note: string | null
  /**
   * Bỏ trống (`undefined`) = không gửi cột, giữ nguyên giá trị đang có (lượt
   * mới thì `[]`). Phải bỏ trống khi migration 012 chưa chạy, không thì máy
   * chủ báo không có cột.
   */
  location_ids?: UUID[]
}

// ---- giao diện gradient (017) ----

/** Nền của một giao diện gradient: mọi luật của chế độ sáng / tối vẫn áp. */
export type ThemeBase = 'light' | 'dark'

/**
 * Phần "trông thế nào" của một giao diện gradient — đủ để vẽ, không gắn với
 * ai. Mẫu có sẵn (lib/themeTemplates.ts) và bản xem trước khi đang chỉnh chỉ
 * là `ThemeLook`; lưu vào tài khoản mới thành `ThemePreset`.
 */
export interface ThemeLook {
  base: ThemeBase
  /** 1–5 màu `#rrggbb` chữ thường, theo thứ tự dải gradient. */
  colors: string[]
  /** Hướng dải màu, độ: 0–359 (0 = từ dưới lên, 90 = từ trái sang, như CSS). */
  angle: number
  /** Độ đậm màu 0–100: bao nhiêu màu gradient thấm vào nền và bề mặt. */
  intensity: number
  /** Nút chính (nền màu nhấn, chữ trắng) cũng tô gradient. */
  buttons: boolean
  /**
   * Liquid Glass (liquid glass): header, thẻ, hộp thoại, menu trong mờ và
   * làm mờ phần phía sau. Cột của 018: chưa chạy thì đọc về `false` và không
   * gửi lên.
   */
  glass: boolean
}

/** Dữ liệu gửi lên khi tạo / sửa một giao diện đã lưu. */
export interface ThemePresetInput extends ThemeLook {
  /** 1–40 ký tự sau khi bỏ khoảng trắng hai đầu. */
  name: string
}

/**
 * Một giao diện gradient đã lưu, riêng từng tài khoản (bảng `theme_presets`
 * của 017). Mỗi người tối đa `MAX_THEME_PRESETS` (lib/themeGradient.ts) —
 * database chặn thật. Chỉ chủ sở hữu đọc / ghi được; không vào nhật ký.
 */
export interface ThemePreset extends ThemePresetInput {
  id: UUID
  user_id: UUID
  /** ISO timestamp */
  created_at: string
  /** ISO timestamp — đổi mỗi lần sửa; dùng để biết bản lưu trên máy đã cũ. */
  updated_at: string
}

/** Đúng hai thông tin được lưu — không có tên chủ tài khoản hay gì khác (019). */
export interface BankAccountInput {
  bank_name: string
  /** Chỉ chữ số, 6–20 số (lib/bank.ts chuẩn hoá trước khi gửi). */
  account_number: string
}

/**
 * Tài khoản ngân hàng của một người (bảng `bank_accounts` của 019), mỗi người
 * tối đa một. Chính chủ và admin đọc được; CHỈ chính chủ sửa / xoá được —
 * admin cũng không. Không vào Nhật ký chung: mọi thay đổi ghi vào nhật ký
 * riêng `BankAccountLog`.
 */
export interface BankAccount extends BankAccountInput {
  user_id: UUID
  /** ISO timestamp */
  created_at: string
  /** ISO timestamp */
  updated_at: string
}

export type BankLogAction = 'created' | 'updated' | 'deleted'

/**
 * Một dòng nhật ký riêng của tài khoản ngân hàng (`bank_account_logs`, 019) —
 * chỉ trigger ghi. Cùng luật xem với `BankAccount`: chính chủ xem của mình,
 * admin xem tất cả. `old_*` rỗng khi thêm mới, `new_*` rỗng khi xoá.
 */
export interface BankAccountLog {
  id: UUID
  /** Tài khoản ngân hàng của ai. */
  user_id: UUID
  /** Ai lưu — luôn là chính chủ qua web; `null` = thao tác trong SQL Editor. */
  actor_id: UUID | null
  action: BankLogAction
  old_bank_name: string | null
  old_account_number: string | null
  new_bank_name: string | null
  new_account_number: string | null
  /** ISO timestamp */
  created_at: string
}
