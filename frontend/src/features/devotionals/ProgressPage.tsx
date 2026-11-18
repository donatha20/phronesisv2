import { formatPublicationDate, type Completion, type ReadingProgress } from '../../lib/api'
import { plural } from '../../lib/format'
import { Card } from '../../components/Card'
import { Icon } from '../../components/Icon'
import { StatGrid } from '../../components/StatGrid'
import { StatTile } from '../../components/StatTile'
import { LoadingCard } from '../../components/Skeleton'

const timeZone = 'Africa/Dar_es_Salaam'

/** Reading progress: the streak first, then the totals, then the history. The same layout for every role. */
export function ProgressPage({ progress }: { progress: ReadingProgress | null }) {
  if (!progress) return <LoadingCard label="Loading your progress…" />
  const { stats } = progress
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  const hint = stats.lastCompletedDate === today ? 'Today’s reading is done.'
    : stats.currentStreakDays > 0 ? 'Read today to keep your streak going.'
      : 'Read today’s devotion to start a new streak.'
  return <section aria-labelledby="progress-title" className="grid gap-4">
    <h2 id="progress-title" className="sr-only">My reading progress</h2>
    <div className="progress-top">
      <article className="streak-card">
        <span className="streak-flame" aria-hidden="true"><Icon name="flame" className="size-6" /></span>
        <div className="min-w-0">
          <p className="streak-label">Current streak</p>
          <p className="streak-number">{plural(stats.currentStreakDays, 'day')}</p>
          <p className="streak-hint">{hint}</p>
        </div>
      </article>
      <StatGrid count={2}>
        <StatTile icon="book" label="Completed readings" value={stats.totalCompletions} />
        <StatTile icon="flame" label="Longest streak" value={plural(stats.longestStreakDays, 'day')} />
      </StatGrid>
    </div>
    <Card className="p-5">
      <h3 className="section-title">Reading history</h3>
      {progress.results.length
        ? <ul className="mt-3 divide-y divide-ink/10">{progress.results.map((entry: Completion) => <li key={entry.id} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-3"><span className="min-w-0 font-medium">{entry.devotional.title}</span><span className="text-sm text-muted">{formatPublicationDate(entry.devotional.publication_date)}</span></li>)}</ul>
        : <p className="mt-3 text-muted">Completed readings will appear here.</p>}
    </Card>
    <p className="text-sm text-muted">A streak continues when you have read today or yesterday. A missed full day resets it.</p>
  </section>
}
