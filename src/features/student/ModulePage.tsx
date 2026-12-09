import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useSession } from '../../app/session'
import { PulseError, type StudentModule, type TestForStudent } from '../../data/types'
import { en, messageForError } from '../../i18n/en'
import { Button, Card, StatusPill } from '../../ui/pulse-ui-kit/react'

/**
 * One module, and in V0 one thing inside it: its entrance test. The test lives
 * here and nowhere else — a test without its module means nothing.
 */
export function ModulePage() {
  const { moduleId = '' } = useParams()
  const { repo } = useSession()
  const [module, setModule] = useState<StudentModule | null>(null)
  const [test, setTest] = useState<TestForStudent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    Promise.all([repo.student.module(moduleId), repo.student.test(moduleId)])
      .then(([m, t]) => {
        if (cancelled) return
        setModule(m)
        setTest(t)
      })
      .catch((e) => !cancelled && setError(e instanceof PulseError ? messageForError(e.code) : en.common.error))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [repo, moduleId])

  if (loading) return <p className="text-ink-muted">{en.common.loading}</p>

  if (error) {
    return (
      <p className="pl-error" role="alert">
        {error}
      </p>
    )
  }

  if (!module) {
    return (
      <div>
        <p className="pl-error" role="alert">
          {en.student.notYours}
        </p>
        <Link to="/modules" className="pl-btn pl-btn--ghost">
          {en.nav.myModules}
        </Link>
      </div>
    )
  }

  const status = module.testStatus
  const questionCount = test?.questions.length ?? 0

  return (
    <div className="grid gap-6">
      <header>
        <h1 className="font-serif text-h2">{module.title}</h1>
        <p className="text-ink-muted text-sm">{module.className}</p>
      </header>

      <Card>
        <StatusPill tone={status === 'handed-in' ? 'sage' : 'gold'}>
          {status === 'handed-in' ? en.status.handedIn : en.test.title}
        </StatusPill>
        <h2 className="font-serif text-h3">{en.test.title}</h2>

        {status === 'none' && (
          <p className="text-ink-muted">{en.student.notPublished}</p>
        )}

        {status === 'not-started' && (
          <>
            <p className="text-ink-muted">{en.student.intro(questionCount, test?.timeLimitMinutes ?? 20)}</p>
            <Link to={`/modules/${module.id}/test`} className="pl-btn pl-btn--primary pl-btn--lg pl-btn--block">
              {en.test.start}
            </Link>
          </>
        )}

        {status === 'in-progress' && (
          <>
            <p className="text-ink-muted">{en.student.resumeNote}</p>
            <Link to={`/modules/${module.id}/test`} className="pl-btn pl-btn--primary pl-btn--lg pl-btn--block">
              {en.test.resume}
            </Link>
          </>
        )}

        {status === 'handed-in' && (
          <p className="text-ink-muted">{en.student.handedInNote}</p>
        )}
      </Card>

      <Button variant="ghost" onClick={() => history.back()}>
        {en.common.back}
      </Button>
    </div>
  )
}
