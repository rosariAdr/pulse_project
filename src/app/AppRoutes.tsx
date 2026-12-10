import { Navigate, Route, Routes, useLocation } from 'react-router'
import { DoorScreen } from '../features/door/DoorScreen'
import { ResetPasswordScreen } from '../features/door/ResetPasswordScreen'
import { HandedIn } from '../features/student/HandedIn'
import { ModulePage } from '../features/student/ModulePage'
import { MyModules } from '../features/student/MyModules'
import { TestRun } from '../features/student/TestRun'
import { RawResults } from '../features/teacher/RawResults'
import { TeacherModules } from '../features/teacher/TeacherModules'
import { TestBuilder } from '../features/teacher/TestBuilder'
import { en } from '../i18n/en'
import { Button } from '../ui/pulse-ui-kit/react'
import { Shell } from './Shell'
import { useSession } from './session'

/**
 * V0 has two journeys and one door. A signed-out visitor only ever sees the
 * door; a student never sees a teacher route and the other way round — the
 * screens are gated here for clarity, and by RLS for safety.
 */
export function AppRoutes() {
  const { viewer, loading, error, retry } = useSession()
  const { pathname } = useLocation()

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center">
        <p className="text-ink-muted">{en.common.loading}</p>
      </main>
    )
  }

  // Both links (reset and confirmation) land here and sign the person in for one thing only: choosing a password.
  // Without this, a recovery session would carry them straight to their modules.
  if (pathname === '/reset-password') return <ResetPasswordScreen />

  // Pulse could not be reached: the visitor is not signed out, so no door.
  if (error) {
    return (
      <main className="grid min-h-screen place-items-center gap-4 p-6">
        <p className="pl-error" role="alert">{error}</p>
        <Button variant="primary" onClick={retry}>{en.common.retry}</Button>
      </main>
    )
  }

  if (!viewer) return <DoorScreen />

  if (viewer.kind === 'student') {
    return (
      <Routes>
        <Route path="/modules" element={<Shell title={en.nav.myModules}><MyModules /></Shell>} />
        <Route path="/modules/:moduleId" element={<Shell title={en.student.module}><ModulePage /></Shell>} />
        <Route path="/modules/:moduleId/test" element={<Shell title={en.test.title}><TestRun /></Shell>} />
        <Route path="/modules/:moduleId/handed-in" element={<Shell title={en.test.title}><HandedIn /></Shell>} />
        <Route path="*" element={<Navigate to="/modules" replace />} />
      </Routes>
    )
  }

  return (
    <Routes>
      <Route path="/teacher" element={<Shell title={en.nav.myModules}><TeacherModules /></Shell>} />
      <Route path="/teacher/:moduleId/test" element={<Shell title={en.test.title}><TestBuilder /></Shell>} />
      <Route path="/teacher/:moduleId" element={<Shell title={en.nav.rawResults}><RawResults /></Shell>} />
      <Route path="*" element={<Navigate to="/teacher" replace />} />
    </Routes>
  )
}
