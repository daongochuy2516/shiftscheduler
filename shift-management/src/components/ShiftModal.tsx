import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Lock,
  Plus,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  UserRound,
} from 'lucide-react'
import type {
  AssignmentInput,
  AssignmentStatus,
  ShiftInput,
  ShiftWithAssignments,
  UUID,
} from '../types'
import { useAuth } from '../auth/AuthContext'
import { useSchedule } from '../data/ScheduleContext'
import { useI18n } from '../i18n/I18nContext'
import type { TranslationKey } from '../i18n/translations'
import { useNotify } from '../notifications/NotificationContext'
import { isListed } from '../lib/profiles'
import {
  deleteBlock,
  hasOthers,
  hoursLocked,
  locationsLocked,
  mustKeepLocation,
  removeBlock,
  type DeleteBlock,
  type RemoveBlock,
} from '../lib/attendance'
import { activeLocations, normalizeLocationIds } from '../lib/locations'
import { uiRestricted } from '../lib/uiBypass'
import {
  formatDuration,
  formatShiftWhen,
  isInvalidRange,
  normalizeTime,
  toMinutes,
} from '../lib/time'
import { Avatar } from './Avatar'
import { Modal } from './Modal'
import { Select } from './Select'
import { DateInput } from './DateInput'
import {
  LocationPicker,
  ShiftSimpleView,
  type EditorRow,
  type JoinDraft,
} from './ShiftSimpleView'

/** `key` is a local-only React key; new rows have no database id yet. */
type Row = EditorRow

/**
 * Chế độ Đơn giản / Nâng cao do ShiftEditorProvider giữ (nằm trên URL ở
 * `shiftView`, nhớ thêm ở localStorage), form chỉ nhận và báo đổi.
 */
export type EditorMode = 'simple' | 'advanced'

let rowCounter = 0
function nextKey() {
  rowCounter += 1
  return `row-${rowCounter}`
}

function toRows(shift: ShiftWithAssignments | null): Row[] {
  if (!shift) return []
  return shift.assignments
    .slice()
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))
    .map((a) => ({
      key: a.id,
      id: a.id,
      user_id: a.user_id,
      start_time: normalizeTime(a.start_time),
      end_time: normalizeTime(a.end_time),
      status: a.status,
      note: a.note,
      // Dạng chuẩn ngay từ đầu: so "đã sửa" bằng JSON không lệch vì thứ tự.
      location_ids: normalizeLocationIds(a.location_ids ?? []),
    }))
}

// min-h-11 = 44px cho ngón tay; text-base ngăn Safari iOS phóng to trang khi
// focus. Từ 640px trở lên trả về kích thước cũ của bản PC.
const inputClass =
  'glass-field w-full min-h-11 sm:min-h-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base sm:text-sm text-slate-900 shadow-xs outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'

const lockedInputClass =
  'w-full min-h-11 sm:min-h-0 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-base sm:text-sm text-slate-500 outline-none cursor-not-allowed'

const labelClass = 'block text-xs font-medium text-slate-600 mb-1'

/**
 * Chỉ báo lý do khi bị khoá theo luật (đã điểm danh, quá 30 phút) — để biết vì
 * sao và lúc nào thì hết được làm. Khoá chỉ vì ca có người khác thì không ghi
 * gì: nhân viên mở ca nào của nhóm cũng gặp, một loạt "bạn không có quyền"
 * chỉ làm rối.
 */
const DELETE_LOCK_TEXT: Partial<Record<DeleteBlock, TranslationKey>> = {
  confirmed: 'shift.deleteLockedConfirmed',
  late: 'shift.deleteLockedLate',
}

const ROW_LOCK_TEXT: Partial<Record<RemoveBlock, TranslationKey>> = {
  confirmed: 'shift.rowLocked',
  late: 'shift.rowLockedLate',
}

export function ShiftModal({
  shift,
  defaultDate,
  highlightAssignmentId,
  mode,
  onModeChange,
  onClose,
}: {
  /** null = create mode */
  shift: ShiftWithAssignments | null
  /** yyyy-MM-dd used when creating */
  defaultDate: string
  highlightAssignmentId?: UUID | null
  /** Chỉ có nghĩa khi sửa ca đã có. */
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  onClose: () => void
}) {
  const {
    profiles,
    rosterProfiles,
    createShift,
    updateShift,
    deleteShift,
    setAssignmentStatus,
    locations,
    locationsAvailable,
    locationsLoaded,
  } = useSchedule()
  const { t } = useI18n()
  const isEdit = shift !== null
  /**
   * Chỉ ca đã có mới có hai chế độ. Đơn giản lo phần của chính mình;
   * Nâng cao là form đầy đủ. Cả hai sửa chung `form` + `rows` bên dưới.
   */
  const simple = isEdit && mode === 'simple'
  function setMode(next: EditorMode) {
    onModeChange(next)
    setConfirmingDelete(false)
  }
  /**
   * Ca sinh ra từ ca mẫu: khung giờ tổng do mẫu quy định nên khoá lại.
   * Nhân viên vẫn sửa được giờ riêng của từng người bên dưới.
   */
  const lockedWindow = shift?.template_id != null

  /**
   * Luật cho nhân viên thường (admin được miễn): lượt đã điểm danh bị khoá;
   * chỉ admin gỡ được người khác; tự rời ca chỉ trong 30 phút đầu; ca có
   * người khác hay đã có điểm danh thì không xoá. Database chặn thật (005 +
   * 006); ở đây chỉ khoá sẵn những gì nó sẽ từ chối, kèm lý do. Tính trên
   * bản đã lưu, vì database xét bản đã lưu.
   */
  const { user } = useAuth()
  const restricted = uiRestricted(user)
  const confirmedIds = useMemo(
    () =>
      new Set(
        (shift?.assignments ?? [])
          .filter((a) => a.status === 'confirmed')
          .map((a) => a.id),
      ),
    [shift],
  )
  const [openedAt] = useState(() => new Date())
  /**
   * Không dời ngày: ca đã có người điểm danh (005), hoặc đã tới giờ điểm danh
   * của một lượt trong ca — dời ngày sẽ mở lại cửa sổ đã qua (010, luật G).
   */
  const dateLock: 'confirmed' | 'started' | null = !restricted || !shift
    ? null
    : confirmedIds.size > 0
      ? 'confirmed'
      : shift.assignments.some((a) =>
            hoursLocked(shift.date, normalizeTime(a.start_time), openedAt),
          )
        ? 'started'
        : null
  const dateLocked = dateLock !== null
  const deleteLock =
    restricted && shift ? deleteBlock(shift, user?.id ?? null, openedAt) : null
  /**
   * Ca có người khác: tên / ngày / giờ thuộc về cả nhóm, chỉ admin sửa (006).
   * Ghi chú của ca thì ai cũng sửa được.
   */
  const infoLocked = restricted && !!shift && hasOthers(shift, user?.id ?? null)
  const savedById = useMemo(
    () => new Map((shift?.assignments ?? []).map((a) => [a.id, a])),
    [shift],
  )

  const [form, setForm] = useState<ShiftInput>(() => ({
    title: shift?.title ?? '',
    date: shift?.date ?? defaultDate,
    start_time: normalizeTime(shift?.start_time ?? '09:00'),
    end_time: normalizeTime(shift?.end_time ?? '17:00'),
    note: shift?.note ?? null,
  }))
  const [rows, setRows] = useState<Row[]>(() => toRows(shift))
  const [pristine] = useState(() => JSON.stringify({ form, rows }))
  const dirty = JSON.stringify({ form, rows }) !== pristine
  /** Phần nhận ca đang điền dở trong chế độ Đơn giản (ShiftSimpleView giữ). */
  const [joinDirty, setJoinDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  /**
   * Lỗi "chưa nhập tiêu đề" chỉ hiện sau khi bấm lưu: form mới mở thì ô đương
   * nhiên trống, báo lỗi ngay là trách người dùng khi họ chưa làm gì.
   */
  const [showTitleError, setShowTitleError] = useState(false)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const notify = useNotify()
  const highlightRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    highlightRef.current?.scrollIntoView({ block: 'center' })
  }, [])

  const usedUserIds = useMemo(
    () => new Set(rows.map((r) => r.user_id)),
    [rows],
  )
  const availableProfiles = useMemo(
    () => rosterProfiles.filter((p) => !usedUserIds.has(p.id)),
    [rosterProfiles, usedUserIds],
  )

  function patchRow(key: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  /**
   * Ai thêm được vào ca. Nhân viên chỉ thêm chính mình — thêm người khác là
   * việc của admin (006).
   */
  const addableIds = restricted
    ? user && !usedUserIds.has(user.id)
      ? [user.id]
      : []
    : availableProfiles.map((p) => p.id)

  function addRow() {
    const candidate = addableIds[0]
    if (!candidate) return
    setRows((prev) => [
      ...prev,
      {
        key: nextKey(),
        user_id: candidate,
        start_time: form.start_time,
        end_time: form.end_time,
        status: 'pending',
        note: null,
        location_ids: [],
      },
    ])
  }

  function removeRow(key: string) {
    setRows((prev) => prev.filter((r) => r.key !== key))
  }

  // ---- validation -------------------------------------------------------
  const titleError =
    form.title.trim() === '' ? t('shift.errTitleRequired') : null
  const shiftRangeError = isInvalidRange(form.start_time, form.end_time)
    ? t('shift.errShiftRange')
    : null
  /**
   * Nơi trực bắt buộc trên ca sinh từ ca mẫu (015), chỉ khi đã có 012:
   * - Dòng mới của chính mình là "nhận ca" — ai cũng phải chọn, admin cũng vậy.
   * - Dòng đã lưu của mình: nhân viên không được bỏ hết nơi trực đang có. Lượt
   *   vốn trống từ trước (dữ liệu cũ) thì giữ trống vẫn lưu được, vì database
   *   chỉ xét khi danh sách nơi trực đổi.
   * Dòng của người khác thì không đụng: admin thêm / sửa hộ không bị luật này.
   */
  const locationErrors = useMemo(() => {
    const map = new Map<string, string>()
    if (!shift || shift.template_id == null || !locationsAvailable || !user) {
      return map
    }
    const noActive = activeLocations(locations).length === 0
    // `restricted` để cờ bypassuirestrict mở khoá này như các khoá khác.
    const keepRule = restricted && mustKeepLocation(shift, user)
    for (const row of rows) {
      if (row.user_id !== user.id || (row.location_ids ?? []).length > 0) continue
      const saved = row.id ? savedById.get(row.id) : undefined
      const claiming = !saved
      const emptying = !!saved && keepRule && (saved.location_ids ?? []).length > 0
      if (!claiming && !emptying) continue
      // Ô chọn của dòng vẫn đưa nơi trực đã lưu (kể cả nơi nay đã ẩn), nên
      // chỉ khi không còn lựa chọn nào mới nói "nhờ admin" — hay "tải lỗi"
      // nếu danh sách chưa tải được. Còn thì chỉ cần "chọn ít nhất một".
      const noOptions = noActive && (saved?.location_ids ?? []).length === 0
      map.set(
        row.key,
        !noOptions
          ? t('shift.errLocationRequired')
          : locationsLoaded
            ? t('claim.noLocations')
            : t('claim.locationsNotLoaded'),
      )
    }
    return map
  }, [
    shift,
    locationsAvailable,
    locationsLoaded,
    user,
    locations,
    restricted,
    rows,
    savedById,
    t,
  ])

  const rowErrors = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of rows) {
      if (isInvalidRange(row.start_time, row.end_time)) {
        map.set(row.key, t('shift.errRowRange'))
      } else {
        const locationError = locationErrors.get(row.key)
        if (locationError) map.set(row.key, locationError)
      }
    }
    return map
  }, [rows, locationErrors, t])

  /**
   * Chế độ Đơn giản không vẽ lỗi từng dòng của form đầy đủ: báo lỗi nơi trực
   * của lượt mình ở chân form, cạnh nút Lưu đang bị khoá.
   */
  const myLocationError = rows
    .filter((r) => r.user_id === user?.id)
    .map((r) => locationErrors.get(r.key))
    .find(Boolean)

  /** Non-blocking: staff scheduled outside the shift's own window. */
  const rowWarnings = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of rows) {
      if (rowErrors.has(row.key)) continue
      if (
        toMinutes(row.start_time) < toMinutes(form.start_time) ||
        toMinutes(row.end_time) > toMinutes(form.end_time)
      ) {
        map.set(row.key, t('shift.warnOutside'))
      }
    }
    return map
  }, [rows, rowErrors, form.start_time, form.end_time, t])

  const canSave =
    !titleError && !shiftRangeError && rowErrors.size === 0 && !saving
  /**
   * Nút lưu của form đầy đủ không khoá vì thiếu tiêu đề — bấm vào mới kiểm tra
   * (handleSave). Các lỗi khác đã hiện tại chỗ ngay khi gõ nên vẫn khoá nút.
   */
  const saveBlocked = !!shiftRangeError || rowErrors.size > 0 || saving

  async function handleSave() {
    if (titleError) {
      setShowTitleError(true)
      titleRef.current?.focus()
      return
    }
    if (!canSave) return
    await persist(
      rows,
      isEdit
        ? { ok: 'notif.shift.saved', fail: 'notif.shift.saveFailed' }
        : { ok: 'notif.shift.created', fail: 'notif.shift.createFailed' },
    )
  }

  /**
   * Lưu cả ca với danh sách người cho trước. Thành công thì đóng form; lỗi
   * thì giữ form để sửa tiếp — kết quả nào cũng báo bằng thông báo.
   */
  async function persist(
    nextRows: Row[],
    outcome: { ok: TranslationKey; fail: TranslationKey; when?: string },
  ) {
    setSaving(true)
    const payload: ShiftInput = {
      ...form,
      title: form.title.trim(),
      note: form.note?.trim() ? form.note.trim() : null,
      // Khoá ở UI thôi chưa đủ: chốt lại giờ gốc trước khi gửi đi.
      ...(lockedWindow && shift
        ? {
            start_time: normalizeTime(shift.start_time),
            end_time: normalizeTime(shift.end_time),
          }
        : {}),
    }
    // Chưa chạy 012 thì không có cột location_ids: gửi nó là PostgREST báo
    // lỗi (PGRST204), nên chỉ gửi khi đã có bảng nơi trực.
    const assignments: AssignmentInput[] = nextRows.map(
      ({ key: _key, location_ids, ...rest }) => ({
        ...rest,
        note: rest.note?.trim() ? rest.note.trim() : null,
        ...(locationsAvailable
          ? { location_ids: normalizeLocationIds(location_ids ?? []) }
          : {}),
      }),
    )
    const params = { title: payload.title }
    try {
      if (isEdit) {
        await updateShift(shift.id, payload, assignments)
      } else {
        await createShift(payload, assignments)
      }
      notify.success(
        outcome.ok,
        params,
        outcome.when ??
          formatShiftWhen(payload.date, payload.start_time, payload.end_time),
      )
      onClose()
    } catch (err) {
      notify.error(outcome.fail, err, params)
      setSaving(false)
    }
  }

  // ---- chế độ Đơn giản: mỗi hành động lưu ngay ---------------------------
  function joinShift(draft: JoinDraft) {
    if (!user) return
    void persist(
      [
        ...rows,
        {
          key: nextKey(),
          user_id: user.id,
          start_time: draft.start_time,
          end_time: draft.end_time,
          status: 'pending',
          note: draft.note,
          location_ids: draft.location_ids,
        },
      ],
      {
        ok: 'notif.shift.joined',
        fail: 'notif.shift.joinFailed',
        when: formatShiftWhen(form.date, draft.start_time, draft.end_time),
      },
    )
  }

  function leaveShift(key: string) {
    const mine = rows.find((r) => r.key === key)
    void persist(
      rows.filter((r) => r.key !== key),
      {
        ok: 'notif.shift.left',
        fail: 'notif.shift.leaveFailed',
        when: mine
          ? formatShiftWhen(form.date, mine.start_time, mine.end_time)
          : undefined,
      },
    )
  }

  async function checkIn(assignmentId: UUID) {
    if (!shift) return
    const assignment = shift.assignments.find((a) => a.id === assignmentId)
    const params = { title: shift.title }
    setSaving(true)
    try {
      await setAssignmentStatus(assignmentId, 'confirmed')
      notify.success(
        'notif.shift.checkedIn',
        params,
        assignment &&
          formatShiftWhen(shift.date, assignment.start_time, assignment.end_time),
      )
      onClose()
    } catch (err) {
      // Database là nơi quyết định (đồng hồ máy chủ): câu từ chối hiện nguyên văn.
      notify.error('notif.shift.checkInFailed', err, params)
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!shift) return
    const params = { title: shift.title }
    setSaving(true)
    try {
      await deleteShift(shift.id)
      notify.success(
        'notif.shift.deleted',
        params,
        formatShiftWhen(shift.date, shift.start_time, shift.end_time),
      )
      onClose()
    } catch (err) {
      notify.error('notif.shift.deleteFailed', err, params)
      setSaving(false)
    }
  }

  return (
    <Modal
      title={isEdit ? t('shift.edit') : t('shift.new')}
      subtitle={
        isEdit
          ? t('shift.assignedCount', { count: rows.length })
          : t('shift.createSubtitle')
      }
      onClose={onClose}
      // Đang lưu thì form tự đóng khi xong; đừng hỏi lại vì một bản sắp lưu.
      dirty={(dirty || joinDirty) && !saving}
      footer={
        simple ? (
          // Hành động chính nằm trong thân form; chân form chỉ còn lưu phần
          // giờ/ghi chú đang sửa dở.
          <>
            {dirty && myLocationError && (
              <span className="mr-auto text-xs font-medium text-rose-600">
                {myLocationError}
              </span>
            )}
            <button
              type="button"
              className="glass-btn rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
              onClick={onClose}
              disabled={saving}
            >
              {dirty ? t('common.cancel') : t('common.close')}
            </button>
            {dirty && (
              <button
                type="button"
                className="rounded-md btn-gradient bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
                onClick={handleSave}
                disabled={!canSave}
              >
                {saving ? t('common.saving') : t('shift.saveChanges')}
              </button>
            )}
          </>
        ) : confirmingDelete ? (
          <>
            <span className="mr-auto text-sm text-slate-600">
              {t('shift.deleteConfirm')}
            </span>
            <button
              type="button"
              className="glass-btn rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
              onClick={() => setConfirmingDelete(false)}
              disabled={saving}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="glass-btn-solid rounded-md bg-rose-600 px-3 py-1.5 text-sm font-medium text-white shadow-xs transition hover:bg-rose-500 disabled:opacity-60"
              onClick={handleDelete}
              disabled={saving}
            >
              {saving ? t('common.deleting') : t('shift.deleteAction')}
            </button>
          </>
        ) : (
          <>
            {isEdit && deleteLock && DELETE_LOCK_TEXT[deleteLock] && (
              <span className="mr-auto inline-flex items-start gap-1.5 text-xs text-slate-500">
                <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                {t(DELETE_LOCK_TEXT[deleteLock])}
              </span>
            )}
            {isEdit && !deleteLock && (
              <button
                type="button"
                className="mr-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
                onClick={() => setConfirmingDelete(true)}
                disabled={saving}
              >
                <Trash2 className="h-4 w-4" />
                {t('common.delete')}
              </button>
            )}
            <button
              type="button"
              className="glass-btn rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
              onClick={onClose}
              disabled={saving}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="rounded-md btn-gradient bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={handleSave}
              disabled={saveBlocked}
            >
              {saving
                ? t('common.saving')
                : isEdit
                  ? t('shift.saveChanges')
                  : t('shift.create')}
            </button>
          </>
        )
      }
    >
      <div className="space-y-5">
        {isEdit && (
          <div
            role="group"
            aria-label={t('shift.mode.label')}
            data-tour="mode-toggle"
            className="glass-btn flex rounded-md bg-slate-100 p-0.5 sm:inline-flex"
          >
            {(
              [
                { id: 'simple', label: 'shift.mode.simple', Icon: UserRound },
                {
                  id: 'advanced',
                  label: 'shift.mode.advanced',
                  Icon: SlidersHorizontal,
                },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                data-tour={`mode-${id}`}
                onClick={() => setMode(id)}
                aria-pressed={mode === id}
                className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded px-3 text-sm font-medium transition sm:min-h-0 sm:flex-none sm:py-1 ${
                  mode === id
                    ? 'glass-seg-active bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t(label)}
              </button>
            ))}
          </div>
        )}

        {simple && shift && (
          <ShiftSimpleView
            shift={shift}
            rows={rows}
            highlightAssignmentId={highlightAssignmentId ?? null}
            saving={saving}
            onPatchRow={patchRow}
            onJoin={joinShift}
            onLeave={leaveShift}
            onCheckIn={(id) => void checkIn(id)}
            onJoinDirtyChange={setJoinDirty}
          />
        )}

        {!simple && (
          <>
            {/* ---- Shift details ---- */}
            <section className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="shift-title">
                  {t('common.title')}
                </label>
                <input
                  ref={titleRef}
                  id="shift-title"
                  className={infoLocked ? lockedInputClass : inputClass}
                  disabled={infoLocked}
                  value={form.title}
                  placeholder={t('shift.titlePlaceholder')}
                  aria-invalid={showTitleError && !!titleError}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
                {showTitleError && titleError && (
                  <p className="mt-1 text-xs text-rose-600">{titleError}</p>
                )}
              </div>

              <div>
                <label className={labelClass} htmlFor="shift-date">
                  {t('common.date')}
                </label>
                <DateInput
                  id="shift-date"
                  className={
                    dateLocked || infoLocked ? lockedInputClass : inputClass
                  }
                  value={form.date}
                  disabled={dateLocked || infoLocked}
                  aria-describedby={dateLocked ? 'shift-date-lock' : undefined}
                  onChange={(date) => setForm({ ...form, date })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass} htmlFor="shift-start">
                    {t('common.starts')}
                  </label>
                  <input
                    id="shift-start"
                    type="time"
                    className={
                      lockedWindow || infoLocked ? lockedInputClass : inputClass
                    }
                    value={form.start_time}
                    disabled={lockedWindow || infoLocked}
                    aria-describedby={lockedWindow ? 'shift-window-lock' : undefined}
                    onChange={(e) =>
                      setForm({ ...form, start_time: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="shift-end">
                    {t('common.ends')}
                  </label>
                  <input
                    id="shift-end"
                    type="time"
                    className={
                      lockedWindow || infoLocked ? lockedInputClass : inputClass
                    }
                    value={form.end_time}
                    disabled={lockedWindow || infoLocked}
                    aria-describedby={lockedWindow ? 'shift-window-lock' : undefined}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  />
                </div>
              </div>

              {lockedWindow && (
                <p
                  id="shift-window-lock"
                  className="inline-flex items-start gap-1.5 text-xs text-slate-500 sm:col-span-2"
                >
                  <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                  {t('shift.lockedByTemplate')}
                </p>
              )}

              {dateLocked && !infoLocked && (
                <p
                  id="shift-date-lock"
                  className="inline-flex items-start gap-1.5 text-xs text-slate-500 sm:col-span-2"
                >
                  <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                  {t(
                    dateLock === 'started'
                      ? 'shift.dateLockedStarted'
                      : 'shift.dateLocked',
                  )}
                </p>
              )}

              {shiftRangeError && (
                <p className="text-xs text-rose-600 sm:col-span-2">
                  {shiftRangeError}
                </p>
              )}

              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="shift-note">
                  {t('common.note')}{' '}
                  <span className="font-normal text-slate-400">
                    {t('common.optional')}
                  </span>
                </label>
                <textarea
                  id="shift-note"
                  rows={2}
                  className={inputClass}
                  value={form.note ?? ''}
                  placeholder={t('shift.notePlaceholder')}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
              </div>
            </section>

            {/* ---- Roster ---- */}
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-medium text-slate-900">
                  {t('shift.staffOnShift')}
                </h3>
                <button
                  type="button"
                  onClick={addRow}
                  disabled={addableIds.length === 0}
                  className="glass-btn inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {restricted ? t('shift.addMe') : t('shift.addStaff')}
                </button>
              </div>

              {rows.length === 0 ? (
                <button
                  type="button"
                  onClick={addRow}
                  disabled={addableIds.length === 0}
                  className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-slate-300 px-4 py-8 text-sm text-slate-500 transition hover:border-indigo-400 hover:bg-indigo-50/40 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Plus className="h-5 w-5" />
                  {restricted ? t('shift.addMe') : t('shift.noOneAssigned')}
                </button>
              ) : (
                <ul className="space-y-2">
                  {rows.map((row) => {
                    const error = rowErrors.get(row.key)
                    const warning = rowWarnings.get(row.key)
                    const profile = profiles.find((p) => p.id === row.user_id)
                    const isHighlighted =
                      !!highlightAssignmentId && row.id === highlightAssignmentId
                    // Nhân viên không đổi người trên dòng nào (đổi sang tên
                    // khác = thêm người khác). Lượt của người khác khoá hết;
                    // lượt của mình đã điểm danh thì chỉ còn sửa ghi chú.
                    const saved = row.id ? savedById.get(row.id) : undefined
                    const removeLock =
                      restricted && saved
                        ? removeBlock(saved, user?.id ?? null, openedAt)
                        : null
                    const othersRow =
                      restricted && !!saved && saved.user_id !== user?.id
                    // 010, luật G: tới giờ điểm danh thì giờ của lượt đứng yên.
                    const hoursStarted =
                      restricted &&
                      !!shift &&
                      !!saved &&
                      !othersRow &&
                      saved.status !== 'confirmed' &&
                      hoursLocked(shift.date, normalizeTime(saved.start_time), openedAt)
                    const rowLocked =
                      removeLock === 'confirmed' || othersRow || hoursStarted
                    const personLocked = restricted
                    // 012: nơi trực của lượt người khác / đã điểm danh thì
                    // nhân viên không đổi được (pending thì đổi tự do).
                    const rowLocationsLocked =
                      restricted && !!saved && locationsLocked(saved, user)
                    const rowInputClass = rowLocked ? lockedInputClass : inputClass
                    return (
                      <li key={row.key}>
                        <div
                          ref={isHighlighted ? highlightRef : undefined}
                          className={`rounded-lg border bg-white p-3 transition ${
                            error
                              ? 'border-rose-300 bg-rose-50/40'
                              : isHighlighted
                                ? 'glass-inset border-indigo-400 ring-2 ring-indigo-500/20'
                                : 'glass-inset border-slate-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-end gap-3">
                            <div className="min-w-[10rem] flex-1">
                              <label className={labelClass}>
                                {t('common.staff')}
                              </label>
                              <div className="flex items-center gap-2">
                                <Avatar
                                  name={profile?.display_name ?? '?'}
                                  seed={row.user_id}
                                  size="sm"
                                />
                                <Select
                                  aria-label={t('common.staff')}
                                  className={
                                    personLocked ? lockedInputClass : inputClass
                                  }
                                  value={row.user_id}
                                  disabled={personLocked}
                                  onChange={(user_id) =>
                                    patchRow(row.key, { user_id })
                                  }
                                  // Người đang ẩn không có trong danh sách chọn,
                                  // trừ khi đã nằm sẵn trên dòng này.
                                  options={profiles
                                    .filter(
                                      (p) => isListed(p) || p.id === row.user_id,
                                    )
                                    .map((p) => ({
                                      value: p.id,
                                      label: p.display_name,
                                      disabled:
                                        p.id !== row.user_id && usedUserIds.has(p.id),
                                    }))}
                                />
                              </div>
                            </div>

                            <div className="w-28">
                              <label className={labelClass}>
                                {t('common.from')}
                              </label>
                              <input
                                type="time"
                                className={rowInputClass}
                                value={row.start_time}
                                disabled={rowLocked}
                                onChange={(e) =>
                                  patchRow(row.key, { start_time: e.target.value })
                                }
                              />
                            </div>

                            <div className="w-28">
                              <label className={labelClass}>{t('common.to')}</label>
                              <input
                                type="time"
                                className={rowInputClass}
                                value={row.end_time}
                                disabled={rowLocked}
                                onChange={(e) =>
                                  patchRow(row.key, { end_time: e.target.value })
                                }
                              />
                            </div>

                            <div className="w-36">
                              <label className={labelClass}>
                                {t('common.status')}
                              </label>
                              {/* Nhân viên điểm danh bằng nút Xác nhận ở danh sách
                                  ca, nơi có kiểm tra giờ — không đổi tay ở đây. */}
                              <Select<AssignmentStatus>
                                aria-label={t('common.status')}
                                className={restricted ? lockedInputClass : inputClass}
                                value={row.status}
                                disabled={restricted}
                                onChange={(status) => patchRow(row.key, { status })}
                                options={[
                                  { value: 'pending', label: t('status.pending') },
                                  { value: 'confirmed', label: t('status.confirmed') },
                                ]}
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => removeRow(row.key)}
                              disabled={removeLock !== null}
                              aria-label={t('shift.removeStaff', {
                                name: profile?.display_name ?? '',
                              })}
                              className="mb-0.5 flex h-11 w-11 items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:pointer-events-none disabled:opacity-30 sm:h-9 sm:w-9"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          <LocationPicker
                            className="mt-2"
                            value={row.location_ids ?? []}
                            initial={saved?.location_ids}
                            disabled={rowLocationsLocked}
                            onChange={(location_ids) =>
                              patchRow(row.key, { location_ids })
                            }
                            labelClassName={labelClass}
                          />

                          <div className="mt-2">
                            <input
                              className={othersRow ? lockedInputClass : inputClass}
                              disabled={othersRow}
                              value={row.note ?? ''}
                              placeholder={t('shift.personNotePlaceholder')}
                              onChange={(e) =>
                                patchRow(row.key, { note: e.target.value })
                              }
                            />
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            {!error && (
                              <span className="text-slate-500">
                                {formatDuration(row.start_time, row.end_time)}
                              </span>
                            )}
                            {error && (
                              <span className="font-medium text-rose-600">
                                {error}
                              </span>
                            )}
                            {warning && (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <AlertTriangle className="h-3 w-3" />
                                {warning}
                              </span>
                            )}
                            {removeLock && !othersRow && ROW_LOCK_TEXT[removeLock] && (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Lock className="h-3 w-3" />
                                {t(ROW_LOCK_TEXT[removeLock])}
                              </span>
                            )}
                            {hoursStarted && (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Lock className="h-3 w-3" />
                                {t('shift.hoursLockedStarted')}
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}

              {profiles.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  {t('shift.noStaffAccounts')}
                </p>
              ) : restricted ? null : availableProfiles.length === 0 && rows.length > 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  {t('shift.everyoneAssigned')}
                </p>
              ) : null}
            </section>
          </>
        )}
      </div>
    </Modal>
  )
}
