import { CheckCircle2, Pause, Play, Square, Timer, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

const DEFAULT_TITLE = 'Latuq — Multi-Stage Daily Planner';

function formatClock(totalSeconds) {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeElapsedSecs(session, nowMs) {
  if (!session) return 0;
  const startMs = Date.parse(session.started_at);
  const refMs =
    session.status === 'paused' && session.paused_at
      ? Date.parse(session.paused_at)
      : nowMs;
  const raw = Math.floor((refMs - startMs) / 1000) - Number(session.paused_secs || 0);
  return Math.max(0, raw);
}

export default function FloatingTimer({
  activeSession,
  linkedScheduleId,
  tasks,
  mobileFullView = false,
  onStartQuick,
  onPause,
  onResume,
  onComplete,
  onDiscard,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [quickTaskId, setQuickTaskId] = useState('');

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [activeSession]);

  const task = useMemo(
    () => tasks.find((t) => t.id === activeSession?.task_id) || null,
    [tasks, activeSession]
  );

  const segment = useMemo(
    () =>
      task?.task_segments?.find((s) => s.id === activeSession?.segment_id) || null,
    [task, activeSession]
  );

  const elapsedSecs = computeElapsedSecs(activeSession, nowMs);
  const targetMins = Number(
    segment?.estimated_mins ?? segment?.duration_mins ?? task?.estimated_mins ?? 25
  );
  const remainingSecs = Math.max(0, targetMins * 60 - elapsedSecs);

  // Sync live document.title while active
  useEffect(() => {
    if (!activeSession) {
      document.title = DEFAULT_TITLE;
      return;
    }
    const label = segment?.title || task?.title || 'Focus';
    const prefix = activeSession.status === 'paused' ? '⏸ ' : '';
    document.title = `${prefix}${formatClock(remainingSecs)} · ${label} — Latuq`;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [activeSession, remainingSecs, segment, task]);

  if (!activeSession) {
    if (!mobileFullView) return null;

    // Mobile Timer tab empty state with quick launcher
    const fallbackTaskId = quickTaskId || tasks[0]?.id || '';
    const fallbackTask = tasks.find((t) => t.id === fallbackTaskId);
    const fallbackSegId = fallbackTask?.task_segments?.[0]?.id || null;

    return (
      <div className="ink-surface p-6 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--latuq-accent)]/30 flex items-center justify-center text-[var(--latuq-ink)]">
          <Timer className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-base font-bold text-[var(--latuq-ink)]">No Active Timer</h2>
          <p className="text-xs text-[var(--latuq-ink-muted)] mt-1">
            Start a stage from Stages or Calendar, or launch a quick focus session below.
          </p>
        </div>

        {tasks.length > 0 && (
          <div className="w-full max-w-xs flex flex-col gap-2">
            <select
              value={fallbackTaskId}
              onChange={(e) => setQuickTaskId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)]"
            >
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onStartQuick(fallbackTaskId, fallbackSegId)}
              className="py-2.5 rounded-xl text-xs font-semibold bg-[var(--latuq-ink)] text-[var(--latuq-bg)] inline-flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Start Focus Session
            </button>
          </div>
        )}
      </div>
    );
  }

  const isPaused = activeSession.status === 'paused';
  const taskColor = task?.color || '#B5CDE6';

  return (
    <div
      className={
        mobileFullView
          ? 'ink-surface p-5 flex flex-col gap-4'
          : 'fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-xl glass-panel px-4 py-3 shadow-2xl'
      }
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-3 h-8 rounded-full shrink-0"
            style={{ backgroundColor: taskColor }}
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--latuq-ink)] truncate">
              {segment?.title || task?.title || 'Focus Session'}
            </div>
            <div className="text-[11px] text-[var(--latuq-ink-muted)] truncate">
              {segment ? task?.title : 'Deep Work'} · Elapsed {Math.floor(elapsedSecs / 60)}m
            </div>
          </div>
        </div>

        <div className="text-xl sm:text-2xl font-bold tabular-nums text-[var(--latuq-ink)] shrink-0">
          {formatClock(remainingSecs)}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mt-2.5">
        {isPaused ? (
          <button
            type="button"
            onClick={() => onResume(activeSession.id)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--latuq-ink)] text-[var(--latuq-bg)] inline-flex items-center gap-1"
          >
            <Play className="w-3.5 h-3.5" />
            Resume
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onPause(activeSession.id)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)] inline-flex items-center gap-1"
          >
            <Pause className="w-3.5 h-3.5" />
            Pause
          </button>
        )}

        <button
          type="button"
          onClick={() => onComplete(activeSession.id, linkedScheduleId)}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--latuq-accent)] text-[#1C3B47] inline-flex items-center gap-1"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Finish & Log
        </button>

        <button
          type="button"
          onClick={() => onDiscard(activeSession.id)}
          title="Discard session without logging"
          className="p-1.5 rounded-lg border border-[var(--latuq-border)] text-[var(--latuq-ink-muted)] hover:text-red-500"
        >
          {mobileFullView ? <Square className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
