import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import type {
  AssignmentInput,
  AssignmentStatus,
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
import { useAuth } from '../auth/AuthContext'
import { useTheme } from '../theme/ThemeContext'
import { backend, isRecordId } from './index'
import type { ClaimTimes } from './backend'
import { sortLocations } from '../lib/locations'
import { isListed } from '../lib/profiles'
import { OFFLINE_ERROR_MESSAGE, isNetworkError } from '../lib/network'
import {
  createShiftStore,
  shiftQueryKey,
  type ShiftQueryState,
  type ShiftStore,
} from './shiftStore'

interface ScheduleContextValue {
  /** Bộ đệm ca theo lát cắt — đọc qua `useShifts`, không dùng trực tiếp. */
  store: ShiftStore
  /** Mọi tài khoản, kể cả người đang ẩn — dùng để tra tên. */
  profiles: Profile[]
  profilesById: Map<UUID, Profile>
  /** Những người hiện trong ô chọn / bộ lọc nhân viên (bỏ người đang ẩn). */
  rosterProfiles: Profile[]
  /** False khi migration 007 chưa chạy (cột `displayed` chưa có). */
  accountsAvailable: boolean
  templates: ShiftTemplate[]
  /** False when the templates migration has not been run yet. */
  templatesAvailable: boolean
  /**
   * Mọi nơi trực, kể cả đang ẩn (để tra tên cho lượt cũ), theo `sort_order`
   * rồi tên. Chỉ nơi chọn được: `activeLocations` trong lib/locations.ts.
   */
  locations: Location[]
  /** False khi migration 012 chưa chạy: ẩn mọi thứ về nơi trực. */
  locationsAvailable: boolean
  /**
   * Đã tải được danh sách nơi trực ít nhất một lần chưa. False khi lần tải
   * lỗi (vd offline mà bản lưu chưa có): lúc đó `locations` rỗng không có
   * nghĩa là "chưa có nơi trực nào", đừng bảo người dùng đi nhờ admin.
   */
  locationsLoaded: boolean
  /** Chỉ phản ánh nhân viên + ca mẫu. Ca có trạng thái tải riêng theo lát cắt. */
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  /** Ngày ca sớm nhất / muộn nhất, tuỳ chọn chỉ tính ca có tất cả `userIds`. */
  shiftDateBounds: (userIds: UUID[]) => Promise<ShiftDateBounds>
  /**
   * Bản mới nhất của một ca theo id, `null` nếu ca đã bị xoá. Hỏi thẳng máy
   * chủ, không qua bộ đệm: dùng để mở form sửa ca từ chỗ chỉ có id (Nhật
   * ký), và form cần đúng danh sách người hiện tại chứ không phải bản cũ.
   */
  fetchShift: (id: UUID) => Promise<ShiftWithAssignments | null>
  /**
   * Ca theo id nếu đã nằm sẵn trong bộ đệm (một màn hình nào đó vừa tải),
   * không hỏi mạng. Mở form từ link: có sẵn thì hiện ngay, không thì
   * `fetchShift`.
   */
  cachedShift: (id: UUID) => ShiftWithAssignments | null
  /**
   * Tăng mỗi lần dữ liệu đổi (mình lưu, hoặc Realtime báo người khác vừa
   * sửa). Thứ gì tự hỏi backend ngoài bộ đệm ca thì dựa vào số này để biết
   * lúc cần hỏi lại.
   */
  dataVersion: number
  createShift: (
    input: ShiftInput,
    assignments: AssignmentInput[],
  ) => Promise<void>
  updateShift: (
    id: UUID,
    input: ShiftInput,
    assignments: AssignmentInput[],
  ) => Promise<void>
  deleteShift: (id: UUID) => Promise<void>
  /** Chỉ admin (trang Tài khoản). */
  updateProfile: (id: UUID, input: ProfileInput) => Promise<void>
  setAssignmentStatus: (
    assignmentId: UUID,
    status: AssignmentStatus,
  ) => Promise<void>
  createTemplate: (input: TemplateInput) => Promise<void>
  updateTemplate: (id: UUID, input: TemplateInput) => Promise<void>
  deleteTemplate: (id: UUID) => Promise<void>
  /** Chỉ admin (012). */
  createLocation: (input: LocationInput) => Promise<void>
  updateLocation: (id: UUID, input: LocationInput) => Promise<void>
  /** Bị từ chối khi còn lượt nào dùng nơi này — khi đó ẩn thay vì xoá. */
  deleteLocation: (id: UUID) => Promise<void>
  /**
   * Claims one template across several days in one go, at `locationIds`
   * (`[]` = none). A day already claimed gets any new locations added.
   * `times` = the claimer's own hours for new assignments (`null` = the
   * template's); days already claimed keep theirs.
   */
  claimTemplate: (
    templateId: UUID,
    dates: string[],
    userId: UUID,
    locationIds: UUID[],
    times: ClaimTimes | null,
  ) => Promise<void>
  /**
   * Giao diện gradient đã lưu của mình (017), cũ trước mới sau. `null` = 017
   * chưa chạy. `[]` trước khi tải xong.
   */
  themePresets: ThemePreset[] | null
  /**
   * Lần tải đầu đã xong chưa (có danh sách, hoặc biết chắc 017 chưa chạy).
   * Tải lỗi (offline mà chưa có bản lưu) thì vẫn false: `[]` lúc đó không
   * có nghĩa là "chưa lưu gì", đừng cho tạo / áp dụng như còn đủ 5 chỗ.
   */
  themePresetsLoaded: boolean
  /**
   * Cột `glass` của 018 đã có chưa — `false` thì trình chỉnh ẩn ô "Hiệu ứng
   * kính" (lưu cũng không giữ được). `false` cả khi chưa tải xong, khi 017
   * chưa chạy, và khi chỉ có bản lưu offline cũ. Bản mẫu luôn `true`.
   */
  themeGlassAvailable: boolean
  /**
   * Lỗi của lần tải gần nhất khi chưa có danh sách (offline chưa có bản lưu,
   * lỗi máy chủ, quá giờ) — để ngăn giao diện hiện lý do + nút thử lại thay vì
   * "Đang tải…" mãi. `null` khi đang tải hoặc đã tải được.
   */
  themePresetsError: string | null
  /** Tải lại danh sách giao diện (nút Thử lại). */
  retryThemePresets: () => void
  /** Lưu giao diện mới, trả bản đã lưu để dùng ngay. Đủ 5 thì database từ chối. */
  createThemePreset: (input: ThemePresetInput) => Promise<ThemePreset>
  /**
   * Sửa giao diện, trả bản mới nhất trong danh sách vừa đọc lại (có
   * `updated_at` của máy chủ) để dùng ngay — `null` nếu không còn trong danh
   * sách.
   */
  updateThemePreset: (id: UUID, input: ThemePresetInput) => Promise<ThemePreset | null>
  deleteThemePreset: (id: UUID) => Promise<void>
}

/** Đúng các trường một lần lưu ghi lên giao diện (bỏ id, mốc thời gian nếu có). */
function presetFields(input: ThemePresetInput): ThemePresetInput {
  return {
    name: input.name.trim(),
    base: input.base,
    colors: [...input.colors],
    angle: input.angle,
    intensity: input.intensity,
    buttons: input.buttons,
    glass: input.glass === true,
  }
}

const ScheduleContext = createContext<ScheduleContextValue | null>(null)

export function ScheduleProvider({ children }: { children: ReactNode }) {
  // Một bộ đệm cho mỗi phiên đăng nhập: provider này chỉ mount khi đã đăng
  // nhập, nên đăng xuất là bộ đệm mất theo, không lọt dữ liệu sang tài khoản khác.
  const [store] = useState(() =>
    createShiftStore((query) => backend.listShifts(query)),
  )
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [templates, setTemplates] = useState<ShiftTemplate[]>([])
  const [templatesAvailable, setTemplatesAvailable] = useState(true)
  const [locations, setLocations] = useState<Location[]>([])
  const [locationsAvailable, setLocationsAvailable] = useState(true)
  const [locationsLoaded, setLocationsLoaded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [dataVersion, setDataVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // ---- giao diện gradient đã lưu (017) ----
  // Tải riêng, không theo `refresh`: không nằm trong Realtime và không đổi
  // khi ai đó sửa lịch — tải lại theo mỗi sự kiện ca chỉ tốn mạng.
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { syncPresets } = useTheme()
  // Qua ref: ThemeContext có thể tạo hàm mới khi giao diện đổi, không để việc
  // đó kéo theo tải lại danh sách.
  const syncPresetsRef = useRef(syncPresets)
  useEffect(() => {
    syncPresetsRef.current = syncPresets
  }, [syncPresets])
  const [themePresets, setThemePresets] = useState<ThemePreset[] | null>([])
  const [themePresetsLoaded, setThemePresetsLoaded] = useState(false)
  const [themePresetsError, setThemePresetsError] = useState<string | null>(null)
  const [themeGlassAvailable, setThemeGlassAvailable] = useState(false)
  const themeGlassRef = useRef(false)
  const themePresetsRef = useRef<ThemePreset[] | null>([])
  // Lần tải mới nhất. Lưu xong và có mạng lại đều tải, kết quả về không theo
  // thứ tự — chỉ lần bắt đầu sau cùng được ghi.
  const presetLoadTicket = useRef(0)

  const publishThemePresets = useCallback(
    (owner: UUID, next: ThemePreset[] | null) => {
      themePresetsRef.current = next
      setThemePresets(next)
      setThemePresetsLoaded(true)
      setThemePresetsError(null)
      // Giao diện đang dùng trên máy này đã bị xoá / sửa ở máy khác thì
      // ThemeContext đổi theo.
      syncPresetsRef.current(owner, next)
    },
    [],
  )

  /**
   * Tải danh sách. `false` khi lỗi (offline chưa có bản lưu, lỗi máy chủ):
   * khi đó KHÔNG gọi `syncPresets` — giữ nguyên giao diện đang dùng trên máy
   * thay vì coi như nó đã bị xoá.
   */
  const loadThemePresets = useCallback(async (): Promise<boolean> => {
    if (!userId) return false
    const ticket = ++presetLoadTicket.current
    setThemePresetsError(null)
    try {
      const next = await backend.listThemePresets()
      if (mounted.current && ticket === presetLoadTicket.current) {
        const glass = next?.glass === true
        themeGlassRef.current = glass
        setThemeGlassAvailable(glass)
        publishThemePresets(userId, next?.presets ?? null)
      }
      return true
    } catch (err) {
      // Chỉ báo lỗi, không đụng danh sách / giao diện đang dùng (xem trên).
      // Danh sách đã có thì ngăn vẫn hiện nó; lỗi chỉ hiện khi chưa có gì.
      if (mounted.current && ticket === presetLoadTicket.current) {
        // Lỗi mạng (không có bản lưu để đỡ) đổi thành câu offline cố định để
        // LoadError dịch, thay vì "Failed to fetch" nguyên văn.
        setThemePresetsError(
          isNetworkError(err)
            ? OFFLINE_ERROR_MESSAGE
            : err instanceof Error
              ? err.message
              : String(err),
        )
      }
      return false
    }
  }, [userId, publishThemePresets])

  /**
   * Sau mỗi lần ghi: đọc lại từ máy chủ. Ghi xong mà đọc lại hỏng (mạng chập
   * chờn) thì sửa bản đang có theo đúng điều vừa ghi, để danh sách và giao
   * diện đang dùng không giữ bản cũ.
   */
  const reloadThemePresets = useCallback(
    async (patch: (list: ThemePreset[]) => ThemePreset[]) => {
      if (await loadThemePresets()) return
      const current = themePresetsRef.current
      if (userId && mounted.current && current) {
        publishThemePresets(userId, patch(current))
      }
    },
    [loadThemePresets, publishThemePresets, userId],
  )

  // Provider mount lại mỗi lần đăng nhập nên đổi người dùng là tải từ đầu.
  // Có mạng lại: lần tải lúc offline có thể đã lỗi hoặc lấy bản lưu cũ.
  useEffect(() => {
    const load = () => {
      void loadThemePresets()
    }
    load()
    window.addEventListener('online', load)
    return () => window.removeEventListener('online', load)
  }, [loadThemePresets])

  const retryThemePresets = useCallback(() => {
    void loadThemePresets()
  }, [loadThemePresets])

  const createThemePreset = useCallback(
    async (input: ThemePresetInput) => {
      const saved = await backend.createThemePreset(input)
      await reloadThemePresets((list) => [
        ...list.filter((p) => p.id !== saved.id),
        saved,
      ])
      return saved
    },
    [reloadThemePresets],
  )

  const updateThemePreset = useCallback(
    async (id: UUID, input: ThemePresetInput) => {
      await backend.updateThemePreset(id, input)
      const updatedAt = new Date().toISOString()
      await reloadThemePresets((list) =>
        list.map((p) =>
          p.id === id
            ? {
                ...p,
                ...presetFields(input),
                // Chưa có cột (018) thì máy chủ không giữ được lựa chọn kính.
                glass: themeGlassRef.current && input.glass === true,
                updated_at: updatedAt,
              }
            : p,
        ),
      )
      // Lấy từ danh sách vừa đọc lại: ghép `input` vào bản cũ thì mang
      // `updated_at` cũ, máy này sẽ lưu một mốc lệch với máy chủ.
      return themePresetsRef.current?.find((p) => p.id === id) ?? null
    },
    [reloadThemePresets],
  )

  const deleteThemePreset = useCallback(
    async (id: UUID) => {
      await backend.deleteThemePreset(id)
      await reloadThemePresets((list) => list.filter((p) => p.id !== id))
    },
    [reloadThemePresets],
  )

  const loadMeta = useCallback(async () => {
    try {
      const [[nextProfiles, nextTemplates], nextLocations] = await Promise.all([
        Promise.all([backend.listProfiles(), backend.listTemplates()]),
        // Nơi trực tải riêng: lỗi ở đây không được kéo hỏng cả nhân viên lẫn ca
        // mẫu. Ví dụ vừa lên bản mới mà đang offline — bộ đệm IndexedDB có
        // sẵn 'profiles' / 'templates' của bản cũ nhưng chưa có 'locations'.
        backend.listLocations().catch(() => undefined),
      ])
      if (!mounted.current) return
      setProfiles(nextProfiles)
      // null means the templates migration hasn't been run.
      setTemplatesAvailable(nextTemplates !== null)
      setTemplates(nextTemplates ?? [])
      // null: 012 chưa chạy. undefined: tải lỗi — giữ danh sách đang có.
      if (nextLocations !== undefined) {
        setLocationsAvailable(nextLocations !== null)
        setLocations(sortLocations(nextLocations ?? []))
        setLocationsLoaded(true)
      }
      setError(null)
    } catch (err) {
      if (!mounted.current) return
      setError(err instanceof Error ? err.message : 'Failed to load schedule.')
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  /** Tải lại nhân viên + ca mẫu, và mọi lát cắt ca đang hiển thị. */
  const refresh = useCallback(async () => {
    await Promise.all([loadMeta(), store.invalidate()])
    if (mounted.current) setDataVersion((v) => v + 1)
  }, [loadMeta, store])

  useEffect(() => {
    void loadMeta()
    // Realtime: có người đổi dữ liệu thì chỉ tải lại phần đang được xem.
    const unsubscribe = backend.subscribe(() => {
      void refresh()
    })
    return unsubscribe
  }, [loadMeta, refresh])

  const createShift = useCallback(
    async (input: ShiftInput, assignments: AssignmentInput[]) => {
      await backend.createShift(input, assignments)
      await refresh()
    },
    [refresh],
  )

  const updateShift = useCallback(
    async (id: UUID, input: ShiftInput, assignments: AssignmentInput[]) => {
      await backend.updateShift(id, input, assignments)
      await refresh()
    },
    [refresh],
  )

  const deleteShift = useCallback(
    async (id: UUID) => {
      await backend.deleteShift(id)
      await refresh()
    },
    [refresh],
  )

  const updateProfile = useCallback(
    async (id: UUID, input: ProfileInput) => {
      await backend.updateProfile(id, input)
      await refresh()
    },
    [refresh],
  )

  const setAssignmentStatus = useCallback(
    async (assignmentId: UUID, status: AssignmentStatus) => {
      await backend.setAssignmentStatus(assignmentId, status)
      await refresh()
    },
    [refresh],
  )

  const createTemplate = useCallback(
    async (input: TemplateInput) => {
      await backend.createTemplate(input)
      await refresh()
    },
    [refresh],
  )

  const updateTemplate = useCallback(
    async (id: UUID, input: TemplateInput) => {
      await backend.updateTemplate(id, input)
      await refresh()
    },
    [refresh],
  )

  const deleteTemplate = useCallback(
    async (id: UUID) => {
      await backend.deleteTemplate(id)
      await refresh()
    },
    [refresh],
  )

  const createLocation = useCallback(
    async (input: LocationInput) => {
      await backend.createLocation(input)
      await refresh()
    },
    [refresh],
  )

  const updateLocation = useCallback(
    async (id: UUID, input: LocationInput) => {
      await backend.updateLocation(id, input)
      await refresh()
    },
    [refresh],
  )

  const deleteLocation = useCallback(
    async (id: UUID) => {
      await backend.deleteLocation(id)
      await refresh()
    },
    [refresh],
  )

  const claimTemplate = useCallback(
    async (
      templateId: UUID,
      dates: string[],
      userId: UUID,
      locationIds: UUID[],
      times: ClaimTimes | null,
    ) => {
      // Sequential rather than parallel: each day may have to create the
      // shift first, and the unique index would reject a burst of inserts.
      // One refresh at the end instead of one per day.
      try {
        for (const date of dates) {
          await backend.claimTemplate(templateId, date, userId, locationIds, times)
        }
      } finally {
        await refresh()
      }
    },
    [refresh],
  )

  const shiftDateBounds = useCallback(
    (userIds: UUID[]) => backend.shiftDateBounds(userIds),
    [],
  )
  const fetchShift = useCallback(
    async (id: UUID) =>
      // Id sai dạng (link gõ tay) thì coi như không có ca, đừng để Supabase
      // trả lỗi cú pháp uuid.
      isRecordId(id)
        ? ((await backend.listShifts({ kind: 'shift', shiftId: id }))[0] ?? null)
        : null,
    [],
  )
  const cachedShift = useCallback((id: UUID) => store.findShift(id), [store])

  const profilesById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles],
  )
  const rosterProfiles = useMemo(() => profiles.filter(isListed), [profiles])
  // Cột chưa có thì mọi dòng đều đọc về null.
  const accountsAvailable =
    profiles.length === 0 || profiles.some((p) => p.displayed !== null)

  const value = useMemo(
    () => ({
      store,
      profiles,
      profilesById,
      rosterProfiles,
      accountsAvailable,
      templates,
      templatesAvailable,
      locations,
      locationsAvailable,
      locationsLoaded,
      loading,
      error,
      refresh,
      shiftDateBounds,
      fetchShift,
      cachedShift,
      dataVersion,
      createShift,
      updateShift,
      deleteShift,
      updateProfile,
      setAssignmentStatus,
      createTemplate,
      updateTemplate,
      deleteTemplate,
      createLocation,
      updateLocation,
      deleteLocation,
      claimTemplate,
      themePresets,
      themePresetsLoaded,
      themeGlassAvailable,
      themePresetsError,
      retryThemePresets,
      createThemePreset,
      updateThemePreset,
      deleteThemePreset,
    }),
    [
      store,
      profiles,
      profilesById,
      rosterProfiles,
      accountsAvailable,
      templates,
      templatesAvailable,
      locations,
      locationsAvailable,
      locationsLoaded,
      loading,
      error,
      refresh,
      shiftDateBounds,
      fetchShift,
      cachedShift,
      dataVersion,
      createShift,
      updateShift,
      deleteShift,
      updateProfile,
      setAssignmentStatus,
      createTemplate,
      updateTemplate,
      deleteTemplate,
      createLocation,
      updateLocation,
      deleteLocation,
      claimTemplate,
      themePresets,
      themePresetsLoaded,
      themeGlassAvailable,
      themePresetsError,
      retryThemePresets,
      createThemePreset,
      updateThemePreset,
      deleteThemePreset,
    ],
  )

  return (
    <ScheduleContext.Provider value={value}>{children}</ScheduleContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSchedule(): ScheduleContextValue {
  const ctx = useContext(ScheduleContext)
  if (!ctx) throw new Error('useSchedule must be used inside <ScheduleProvider>')
  return ctx
}

const IDLE: ShiftQueryState = {
  shifts: [],
  loaded: false,
  loading: false,
  error: null,
}

/**
 * Các ca của đúng một lát cắt. Truyền `null` khi chưa đủ điều kiện để hỏi
 * (ví dụ chưa biết id người dùng) — hook trả trạng thái rỗng, không tải gì.
 *
 * Đổi lát cắt (sang tuần sau) thì `loaded` về false cho tới khi có dữ liệu;
 * còn lát cắt đang xem được làm tươi thì dữ liệu cũ vẫn giữ trên màn hình.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useShifts(query: ShiftQuery | null): ShiftQueryState {
  const { store } = useSchedule()
  const key = query ? shiftQueryKey(query) : null

  const subscribe = useCallback(
    (listener: () => void) =>
      key ? store.subscribe(key, listener) : () => undefined,
    [store, key],
  )
  const getSnapshot = useCallback(
    () => (key ? store.getSnapshot(key) : IDLE),
    [store, key],
  )

  return useSyncExternalStore(subscribe, getSnapshot)
}

/**
 * Nhiều lát cắt gộp làm một danh sách — dùng khi màn hình tải dần theo từng
 * tháng. Mỗi tháng vẫn là một lát riêng trong bộ đệm, nên tải thêm một tháng
 * không kéo lại những tháng đã có.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useShiftChunks(queries: ShiftQuery[]): ShiftQueryState {
  const { store } = useSchedule()
  const keys = queries.map(shiftQueryKey).join(',')

  const subscribe = useCallback(
    (listener: () => void) => {
      const unsubs = keys
        .split(',')
        .filter(Boolean)
        .map((key) => store.subscribe(key, listener))
      return () => unsubs.forEach((unsub) => unsub())
    },
    [store, keys],
  )
  const getSnapshot = useCallback(
    () => store.getCombinedSnapshot(keys.split(',').filter(Boolean)),
    [store, keys],
  )

  return useSyncExternalStore(subscribe, getSnapshot)
}

/** Tải trước các lát cắt kề bên, để bấm lùi/tới không phải chờ. */
// eslint-disable-next-line react-refresh/only-export-components
export function usePrefetchShifts(queries: ShiftQuery[], enabled: boolean) {
  const { store } = useSchedule()
  const keys = queries.map(shiftQueryKey).join(',')

  useEffect(() => {
    if (!enabled) return
    for (const key of keys.split(',')) store.prefetch(key)
  }, [store, keys, enabled])
}
