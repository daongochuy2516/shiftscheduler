import type {
  Account,
  ActionLogPage,
  ActionLogQuery,
  AssignmentInput,
  BankAccount,
  BankAccountInput,
  BankAccountLog,
  Location,
  LocationInput,
  Profile,
  ProfileInput,
  ShiftDateBounds,
  ShiftInput,
  ShiftQuery,
  ShiftTemplate,
  ShiftWithAssignments,
  TemplateInput,
  ThemePreset,
  ThemePresetInput,
  UUID,
} from '../types'

/** Máy chủ từ chối vì người gọi không có quyền (không phải lỗi mạng). */
export class ForbiddenError extends Error {}

/** Kết quả `listThemePresets`. */
export interface ThemePresetList {
  presets: ThemePreset[]
  /**
   * Cột `glass` (018) đã có chưa. Chưa thì mọi `presets[i].glass` là `false`,
   * cột không được gửi khi ghi, và trình chỉnh ẩn ô "Liquid Glass". Biết
   * được cả khi danh sách rỗng (bản Supabase hỏi thẳng cột đó), nên không suy
   * ra từ các dòng.
   */
  glass: boolean
}

/** Giờ riêng của người nhận ca mẫu (`HH:mm`), thay cho giờ của ca mẫu. */
export interface ClaimTimes {
  start_time: string
  end_time: string
}

/**
 * Câu báo khi giờ nhận ca không hợp lệ — hai backend dùng chung, kiểm tra
 * trước khi ghi gì để không tạo ca rồi phải xoá.
 */
export const CLAIM_TIME_RANGE_MESSAGE = 'Giờ kết thúc phải sau giờ bắt đầu.'

/** Giờ cho lượt mới khi nhận ca mẫu; ném lỗi nếu khoảng giờ sai. */
export function claimAssignmentTimes(
  template: { start_time: string; end_time: string },
  times: ClaimTimes | null,
): ClaimTimes {
  if (!times) return { start_time: template.start_time, end_time: template.end_time }
  if (!/^\d{2}:\d{2}$/.test(times.start_time) || !/^\d{2}:\d{2}$/.test(times.end_time)) {
    throw new Error(CLAIM_TIME_RANGE_MESSAGE)
  }
  if (times.end_time <= times.start_time) throw new Error(CLAIM_TIME_RANGE_MESSAGE)
  return times
}

/**
 * The whole data surface the UI depends on. The mock backend and the Supabase
 * backend both implement this, so switching is a one-line change in
 * `data/index.ts`.
 */
export interface SchedulerBackend {
  /**
   * Danh bạ: mọi người, kể cả người đang ẩn (`displayed = false`). Chỉ tên và
   * hiện / ẩn — email, vai trò là của `listAccounts`.
   */
  listProfiles(): Promise<Profile[]>

  /**
   * Sửa tên hiển thị / hiện-ẩn của một tài khoản. Chỉ admin — database chặn
   * mọi người khác (007_accounts.sql).
   */
  updateProfile(id: UUID, input: ProfileInput): Promise<void>

  /**
   * Các ca khớp `query`, kèm toàn bộ phân công của từng ca (kể cả khi lọc
   * theo người hay trạng thái, ca trả về vẫn đủ người).
   */
  listShifts(query: ShiftQuery): Promise<ShiftWithAssignments[]>

  /**
   * Ngày ca sớm nhất và muộn nhất, tuỳ chọn chỉ tính ca có **tất cả** người
   * trong `userIds`. Dùng làm điểm dừng khi cuộn tải dần, để không tải mãi
   * những tháng rỗng.
   */
  shiftDateBounds(userIds: UUID[]): Promise<ShiftDateBounds>

  /**
   * Creates a shift and its roster in one call.
   * Returns the saved shift.
   */
  createShift(
    input: ShiftInput,
    assignments: AssignmentInput[],
  ): Promise<ShiftWithAssignments>

  /**
   * Updates a shift and reconciles its roster: assignments with an `id` are
   * updated, ones without are inserted, and any existing assignment missing
   * from the list is deleted.
   */
  updateShift(
    id: UUID,
    input: ShiftInput,
    assignments: AssignmentInput[],
  ): Promise<ShiftWithAssignments>

  deleteShift(id: UUID): Promise<void>

  /** Updates a single assignment's status without touching the rest. */
  setAssignmentStatus(
    assignmentId: UUID,
    status: AssignmentInput['status'],
  ): Promise<void>

  // ---- recurring shift templates ----

  /**
   * Returns every template, or `null` when the feature has not been installed
   * in the database yet (the migration hasn't been run). Returning null rather
   * than throwing keeps the rest of the app working.
   */
  listTemplates(): Promise<ShiftTemplate[] | null>

  createTemplate(input: TemplateInput): Promise<void>
  updateTemplate(id: UUID, input: TemplateInput): Promise<void>
  deleteTemplate(id: UUID): Promise<void>

  /**
   * Adds `userId` to the template's shift on `date`, creating that shift from
   * the template if nobody has claimed it yet, with `locationIds` as their
   * places on duty (`[]` = none / migration 012 not run: the column is not
   * sent). A second claim by the same person adds any new locations to their
   * existing assignment ("Sáng – Fanpage" then "Sáng – Discord" = one
   * assignment with both); with nothing new it is a no-op.
   *
   * `times` = the claimer's own hours for a NEW assignment (e.g. 20:00–23:00
   * in an 18:00–23:00 shift); `null` = the template's hours. The shift itself
   * always keeps the template's hours, and a day already claimed keeps its
   * assignment's hours (change them in the shift form).
   */
  claimTemplate(
    templateId: UUID,
    date: string,
    userId: UUID,
    locationIds: UUID[],
    times: ClaimTimes | null,
  ): Promise<void>

  // ---- nơi trực (012) ----

  /**
   * Mọi nơi trực, kể cả đang ẩn, theo `sort_order` rồi tên. `null` khi
   * migration 012 chưa chạy — giao diện ẩn mọi thứ về nơi trực.
   */
  listLocations(): Promise<Location[] | null>

  /** Chỉ admin — database chặn mọi người khác (trigger của 012). */
  createLocation(input: LocationInput): Promise<void>
  updateLocation(id: UUID, input: LocationInput): Promise<void>
  /**
   * Bị từ chối khi còn lượt nào dùng nơi này (mảng không có khoá ngoại nên
   * trigger chặn thay): còn dùng thì ẩn, đừng xoá.
   */
  deleteLocation(id: UUID): Promise<void>

  // ---- action log (chỉ đọc) ----

  /**
   * Một trang nhật ký thao tác, hoặc `null` khi migration 003 chưa được chạy.
   *
   * Cố ý chỉ có phương thức đọc: nhật ký do trigger trong database sinh ra và
   * vai trò `authenticated` không có quyền ghi, nên một hàm createActionLog
   * trong tầng này sẽ là lời hứa suông.
   */
  listActionLogs(query: ActionLogQuery): Promise<ActionLogPage | null>

  /**
   * Giờ hiện tại của máy chủ — đồng hồ mà luật điểm danh dùng. `null` khi
   * migration 009 chưa chạy; phía gọi tự lùi về giờ máy.
   */
  serverTime(): Promise<Date | null>

  /**
   * Danh sách tài khoản đầy đủ (email, vai trò) cho trang Tài khoản. Máy chủ
   * tự kiểm tra người gọi là admin (`list_accounts()` của 011); không phải
   * thì ném `ForbiddenError` — không tin `role` trong phiên hay cờ
   * `bypassuirestrict`. `null` khi migration 011 chưa chạy.
   */
  listAccounts(): Promise<Account[] | null>

  // ---- giao diện gradient (017) ----

  /**
   * Giao diện đã lưu của **người đang đăng nhập** (RLS chỉ trả của mình), cũ
   * trước mới sau, kèm cờ `glass` (018 đã chạy chưa). `null` khi migration
   * 017 chưa chạy — giao diện ẩn phần "Đã lưu" và nút Áp dụng / Lưu, bốn
   * chế độ có sẵn vẫn dùng được.
   */
  listThemePresets(): Promise<ThemePresetList | null>

  /**
   * Lưu một giao diện mới cho người đang đăng nhập, trả về bản đã lưu (để
   * dùng ngay). Đã đủ `MAX_THEME_PRESETS` thì database từ chối.
   */
  createThemePreset(input: ThemePresetInput): Promise<ThemePreset>
  updateThemePreset(id: UUID, input: ThemePresetInput): Promise<void>
  deleteThemePreset(id: UUID): Promise<void>

  // ---- tài khoản ngân hàng (019) ----

  /**
   * Tài khoản ngân hàng mà người đang đăng nhập được xem: của chính mình, và
   * của mọi người nếu là admin (RLS quyết định, không phải giao diện).
   * `userId` = chỉ của người đó; `null` = mọi dòng được xem. `null` khi 019
   * chưa chạy.
   */
  listBankAccounts(userId: UUID | null): Promise<BankAccount[] | null>

  /**
   * Nhật ký riêng của tài khoản ngân hàng, mới trước, tối đa `BANK_LOG_LIMIT`
   * dòng — cùng luật xem như `listBankAccounts`. `null` khi 019 chưa chạy.
   */
  listBankAccountLogs(userId: UUID | null): Promise<BankAccountLog[] | null>

  /**
   * Thêm / sửa tài khoản ngân hàng của `userId`. Chỉ được khi `userId` là
   * chính người đang đăng nhập — kể cả admin cũng bị từ chối với người khác
   * (`BANK_OWNER_ONLY_MESSAGE`). Database ghi nhật ký riêng.
   */
  saveBankAccount(userId: UUID, input: BankAccountInput): Promise<void>
  /** Xoá tài khoản ngân hàng của chính mình; luật như `saveBankAccount`. */
  deleteBankAccount(userId: UUID): Promise<void>

  /**
   * Calls `onChange` whenever shifts or assignments change elsewhere.
   * Returns an unsubscribe function.
   */
  subscribe(onChange: () => void): () => void
}
