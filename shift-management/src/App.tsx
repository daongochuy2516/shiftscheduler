import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { I18nProvider } from './i18n/I18nContext'
import { ThemeProvider } from './theme/ThemeContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { LoginPage } from './pages/LoginPage'
import { TimelinePage } from './pages/TimelinePage'
import { AllShiftsPage } from './pages/AllShiftsPage'
import { SummaryPage } from './pages/SummaryPage'
import { MyShiftsPage } from './pages/MyShiftsPage'
import { PendingPage } from './pages/PendingPage'
import { ActionLogPage } from './pages/ActionLogPage'
import { StatusPage } from './pages/StatusPage'
import { OpsPage } from './pages/OpsPage'
import { HelpPage } from './pages/HelpPage'
import { ProfilePage } from './pages/ProfilePage'
import { TooltipLayer } from './components/Tooltip'
import { UpdatePrompt } from './components/UpdatePrompt'

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />

              {/* Everything below requires a session. */}
              <Route element={<ProtectedRoute />}>
                <Route index element={<TimelinePage />} />
                <Route path="shifts" element={<AllShiftsPage />} />
                <Route path="summary" element={<SummaryPage />} />
                <Route path="my-shifts" element={<MyShiftsPage />} />
                <Route path="pending" element={<PendingPage />} />
                <Route path="logs" element={<ActionLogPage />} />
                <Route path="status" element={<StatusPage />} />
                <Route path="ops" element={<OpsPage />} />
                {/* Trang Tài khoản cũ đã gộp vào Ops: link cũ vẫn mở đúng chỗ. */}
                <Route path="accounts" element={<Navigate to="/ops" replace />} />
                <Route path="help" element={<HelpPage />} />
                <Route path="me" element={<ProfilePage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
        {/* Tooltip tự vẽ cho mọi phần tử có `data-tooltip`, kể cả trang đăng nhập. */}
        <TooltipLayer />
        {/* Nhắc tải lại khi service worker đã có bản mới (pwa/serviceWorker.ts). */}
        <UpdatePrompt />
      </I18nProvider>
    </ThemeProvider>
  )
}
