import {
  Bell,
  Check,
  ChevronRight,
  Clock,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipForward,
  Square,
  Volume2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sessionsApi } from '../api/sessions.js';

const DEFAULT_DOC_TITLE = 'Kenshin Focus — Tactical Time-Blocking & Deep Work';

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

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
  const raw = Math.floor((refMs - startMs) / 1000) - (session.paused_secs || 0);
  return Math.max(0, raw);
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export default function FocusPlayer({
  tasks,
  focusTaskId,
  onSelectFocusTask,
  onMarkSegmentDone,
  zenMode,
  onToggleZen,
  onNotify,
}) {
  const [activeSession, setActiveSession] = useState(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState(null);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [summary, setSummary] = useState({
    date: getTodayStr(),
    session_count: 0,
    total_focused_mins: 0,
    sessions: [],
  });
  const [completionPrompt, setCompletionPrompt] = useState(null); // { taskId, segmentId, nextSegment }
  const [error, setError] = useState(null);

  const handlingExpiryRef = useRef(false);

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const activeTaskId = activeSession?.task_id || focusTaskId || tasks[0]?.id || null;
  const activeTask = activeTaskId ? taskMap.get(activeTaskId) || null : null;
  const segments = activeTask?.task_segments || [];

  // Determine which segment is targeted
  const currentSegment = useMemo(() => {
    if (activeSession?.segment_id) {
      return segments.find((s) => s.id === activeSession.segment_id) || null;
    }
    if (selectedSegmentId) {
      const found = segments.find((s) => s.id === selectedSegmentId);
      if (found) return found;
    }
    return segments.find((s) => s.is_done === 0) || segments[0] || null;
  }, [activeSession, selectedSegmentId, segments]);

  const targetMins = currentSegment
    ? Number(currentSegment.duration_mins) || 25
    : Number(activeTask?.estimated_mins) || 25;

  const loadSummary = useCallback(async () => {
    try {
      const data = await sessionsApi.getSummary(getTodayStr());
      setSummary(data);
    } catch {
      // non-fatal
    }
  }, []);

  // Restore active/paused session on mount (survives page reload)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const restored = await sessionsApi.getActiveSession();
        if (!mounted) return;
        if (restored) {
          setActiveSession(restored);
          onSelectFocusTask(restored.task_id);
          if (restored.segment_id) setSelectedSegmentId(restored.segment_id);
        }
      } catch (err) {
        if (mounted) setError(err.message);
      }
      loadSummary();
    })();
    return () => {
      mounted = false;
    };
  }, [loadSummary, onSelectFocusTask]);

  // UI re-render ticker (timestamps are the source of truth)
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [activeSession]);

  const elapsedSecs = computeElapsedSecs(activeSession, nowMs);
  const totalTargetSecs = targetMins * 60;
  const remainingSecs = activeSession
    ? Math.max(0, totalTargetSecs - elapsedSecs)
    : totalTargetSecs;

  // Update document.title with live countdown
  useEffect(() => {
    if (activeSession && (activeSession.status === 'active' || activeSession.status === 'paused')) {
      const prefix = activeSession.status === 'paused' ? 'PAUSED' : formatClock(remainingSecs);
      document.title = `[${prefix}] ${activeTask?.title || 'Focus'} — Kenshin Focus`;
    } else {
      document.title = DEFAULT_DOC_TITLE;
    }
    return () => {
      document.title = DEFAULT_DOC_TITLE;
    };
  }, [activeSession, remainingSecs, activeTask]);

  // Handle segment/timer reaching 00:00
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'active') return;
    if (remainingSecs > 0 || handlingExpiryRef.current) return;

    handlingExpiryRef.current = true;
    (async () => {
      try {
        playChime();
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('Focus segment complete', {
            body: activeTask?.title || 'Time is up — great focus.',
          });
        }
        await sessionsApi.completeSession(activeSession.id, 'completed');
        onNotify?.('Focus session completed');
        const finishedSegId = activeSession.segment_id;
        const finishedTaskId = activeSession.task_id;
        setActiveSession(null);

        if (finishedSegId) {
          await onMarkSegmentDone(finishedTaskId, finishedSegId, 1);
          const idx = segments.findIndex((s) => s.id === finishedSegId);
          const nextSeg = segments.slice(idx + 1).find((s) => s.is_done === 0) || null;

          if (autoAdvance && nextSeg) {
            setSelectedSegmentId(nextSeg.id);
            const nextSess = await sessionsApi.startSession({
              task_id: finishedTaskId,
              segment_id: nextSeg.id,
            });
            setActiveSession(nextSess);
            setNowMs(Date.now());
          } else {
            setCompletionPrompt({
              taskId: finishedTaskId,
              segmentId: finishedSegId,
              nextSegment: nextSeg,
            });
          }
        }
        await loadSummary();
      } catch (err) {
        setError(err.message);
      } finally {
        handlingExpiryRef.current = false;
      }
    })();
  }, [
    activeSession,
    remainingSecs,
    autoAdvance,
    segments,
    onMarkSegmentDone,
    loadSummary,
  ]);

  async function handleStart(segmentOverride = null) {
    if (!activeTask) return;
    setCompletionPrompt(null);
    setError(null);
    const segId = segmentOverride?.id ?? currentSegment?.id ?? null;
    if (segId) setSelectedSegmentId(segId);
    try {
      const created = await sessionsApi.startSession({
        task_id: activeTask.id,
        segment_id: segId,
      });
      setActiveSession(created);
      setNowMs(Date.now());
      loadSummary();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePause() {
    if (!activeSession) return;
    try {
      const updated = await sessionsApi.pauseSession(activeSession.id);
      setActiveSession(updated);
      setNowMs(Date.now());
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResume() {
    if (!activeSession) return;
    try {
      const updated = await sessionsApi.resumeSession(activeSession.id);
      setActiveSession(updated);
      setNowMs(Date.now());
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleComplete(status = 'completed') {
    if (!activeSession) return;
    try {
      await sessionsApi.completeSession(activeSession.id, status);
      if (status === 'completed' && activeSession.segment_id) {
        await onMarkSegmentDone(activeSession.task_id, activeSession.segment_id, 1);
      }
      setActiveSession(null);
      onNotify?.(status === 'completed' ? 'Focus session completed' : 'Focus session aborted');
      await loadSummary();
    } catch (err) {
      setError(err.message);
    }
  }

  async function requestNotifications() {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      onNotify?.('Background notifications enabled');
    }
  }

  // Space shortcut: Start / Pause / Resume active timer
  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!activeSession && activeTask) handleStart();
        else if (activeSession?.status === 'active') handlePause();
        else if (activeSession?.status === 'paused') handleResume();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const progress =
    totalTargetSecs > 0 ? Math.min(1, elapsedSecs / totalTargetSecs) : 0;
  const radius = 76;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_360px] gap-5 items-start">
      {/* Main Focus Timer Card */}
      <section className="glass-panel glass-panel--featured p-6 flex flex-col gap-5">
        {/* Task Selector & Auto-Advance */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <select
              value={activeTaskId || ''}
              disabled={Boolean(activeSession)}
              onChange={(e) => {
                onSelectFocusTask(e.target.value);
                setSelectedSegmentId(null);
                setCompletionPrompt(null);
              }}
              className="w-full bg-[rgba(10,14,22,0.75)] border border-[rgba(239,232,216,0.18)] rounded px-3 py-2 text-sm text-[var(--washi-paper)] disabled:opacity-70 focus:outline-none focus:border-[var(--blood-fresh)]"
            >
              {tasks.length === 0 && <option value="">No tasks available</option>}
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.estimated_mins}m)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--hagane-steel)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="accent-[var(--blood-fresh)]"
              />
              Auto-advance
            </label>

            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={requestNotifications}
                title="Enable background completion alerts"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-[rgba(239,232,216,0.16)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
              >
                <Bell className="w-3.5 h-3.5" />
                Alerts
              </button>
            )}

            <button
              type="button"
              onClick={onToggleZen}
              title={zenMode ? 'Exit Zen mode (Esc)' : 'Zen / Fullscreen mode'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs border transition-colors ${
                zenMode
                  ? 'bg-[var(--shin-crimson)] border-[var(--shin-crimson)] text-[var(--washi-paper)]'
                  : 'border-[rgba(239,232,216,0.16)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]'
              }`}
            >
              {zenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {zenMode ? 'Exit Zen' : 'Zen'}
            </button>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 bg-[rgba(10,14,22,0.8)] border border-[var(--blood-fresh)] text-xs text-[var(--washi-paper)]">
            {error}
          </div>
        )}

        {/* Segment Stepper Timeline */}
        {segments.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--hagane-steel)]">
              <span>Segment Timeline</span>
              <span className="tabular-nums">
                {segments.filter((s) => s.is_done === 1).length}/{segments.length} done
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {segments.map((seg, idx) => {
                const isCurrent = currentSegment?.id === seg.id;
                const isDone = seg.is_done === 1;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    disabled={Boolean(activeSession)}
                    onClick={() => setSelectedSegmentId(seg.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border transition-colors ${
                      isCurrent
                        ? 'bg-[var(--shin-crimson)] border-[var(--blood-fresh)] text-[var(--washi-paper)]'
                        : isDone
                        ? 'bg-[rgba(184,145,47,0.16)] border-[var(--kogane-gold)] text-[var(--kogane-gold)]'
                        : 'bg-[rgba(10,14,22,0.65)] border-[rgba(239,232,216,0.14)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]'
                    } disabled:cursor-default`}
                  >
                    {isDone && <Check className="w-3 h-3" />}
                    <span className="tabular-nums">{idx + 1}.</span>
                    <span className="truncate max-w-[140px]">{seg.title}</span>
                    <span className="tabular-nums opacity-80">{seg.duration_mins}m</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Segment Completion Prompt (when auto-advance is off) */}
        {completionPrompt && (
          <div className="ink-surface p-3.5 border-[var(--kogane-gold)] flex flex-wrap items-center justify-between gap-3 animate-hanko">
            <div className="flex items-center gap-2 text-xs text-[var(--washi-paper)]">
              <Volume2 className="w-4 h-4 text-[var(--kogane-gold)]" />
              <span>
                Segment complete!{' '}
                {completionPrompt.nextSegment
                  ? `Next: "${completionPrompt.nextSegment.title}" (${completionPrompt.nextSegment.duration_mins}m)`
                  : 'All segments finished.'}
              </span>
            </div>
            {completionPrompt.nextSegment && (
              <button
                type="button"
                onClick={() => handleStart(completionPrompt.nextSegment)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[var(--kogane-gold)] text-[var(--yoru-void)] rounded"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Start Next Segment
              </button>
            )}
          </div>
        )}

        {/* Timer Ring */}
        <div className="flex flex-col items-center justify-center py-4">
          <div className="relative flex items-center justify-center">
            <svg className="w-48 h-48 -rotate-90" viewBox="0 0 180 180">
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="rgba(239, 232, 216, 0.12)"
                strokeWidth="6"
              />
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={
                  activeSession?.status === 'active'
                    ? 'var(--blood-fresh)'
                    : activeSession?.status === 'paused'
                    ? 'var(--kogane-gold)'
                    : 'var(--shin-crimson)'
                }
                strokeWidth="6"
                strokeLinecap="butt"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-300 ease-linear"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                className={`px-2 py-0.5 text-[10px] font-semibold tracking-widest uppercase border mb-1.5 ${
                  activeSession?.status === 'active'
                    ? 'bg-[var(--blood-fresh)] border-[var(--blood-fresh)] text-[var(--washi-paper)] animate-live-pulse'
                    : activeSession?.status === 'paused'
                    ? 'bg-[rgba(184,145,47,0.2)] border-[var(--kogane-gold)] text-[var(--kogane-gold)]'
                    : 'bg-[rgba(10,14,22,0.7)] border-[rgba(239,232,216,0.16)] text-[var(--hagane-steel)]'
                }`}
              >
                {activeSession?.status === 'active'
                  ? 'LIVE'
                  : activeSession?.status === 'paused'
                  ? 'PAUSED'
                  : 'READY'}
              </span>

              <span className="text-5xl font-bold tabular-nums tracking-tight text-[var(--washi-paper)]">
                {formatClock(remainingSecs)}
              </span>

              <span className="text-xs text-[var(--hagane-steel)] mt-1 max-w-[160px] truncate">
                {currentSegment ? currentSegment.title : activeTask?.title || 'Select a task'}
              </span>
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {!activeSession && (
            <button
              type="button"
              disabled={!activeTask}
              onClick={() => handleStart()}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[var(--blood-fresh)] hover:bg-[var(--shin-crimson)] disabled:opacity-40 text-[var(--washi-paper)] rounded-md transition-colors"
            >
              <Play className="w-4 h-4" />
              Start Focus
            </button>
          )}

          {activeSession?.status === 'active' && (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[var(--sumi-ink)] border border-[rgba(239,232,216,0.24)] hover:border-[var(--washi-paper)] text-[var(--washi-paper)] rounded-md"
            >
              <Pause className="w-4 h-4" />
              Pause
            </button>
          )}

          {activeSession?.status === 'paused' && (
            <button
              type="button"
              onClick={handleResume}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[var(--blood-fresh)] hover:bg-[var(--shin-crimson)] text-[var(--washi-paper)] rounded-md"
            >
              <Play className="w-4 h-4" />
              Resume
            </button>
          )}

          {activeSession && (
            <>
              <button
                type="button"
                onClick={() => handleComplete('completed')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[var(--kogane-gold)] text-[var(--yoru-void)] rounded-md hover:opacity-90"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                Complete
              </button>
              <button
                type="button"
                onClick={() => handleComplete('aborted')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[rgba(10,14,22,0.75)] border border-[rgba(239,232,216,0.16)] text-[var(--hagane-steel)] hover:text-[var(--blood-fresh)] rounded-md"
              >
                <Square className="w-3.5 h-3.5" />
                Abort
              </button>
            </>
          )}
        </div>
      </section>

      {/* Daily Summary Stats Panel */}
      <aside className="glass-panel p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg text-[var(--washi-paper)]">Daily Summary</h3>
            <p className="text-xs text-[var(--hagane-steel)] tabular-nums">{summary.date}</p>
          </div>
          <Flame className="w-5 h-5 text-[var(--blood-fresh)]" />
        </div>

        {/* Stat Tiles */}
        <div className="grid grid-cols-2 gap-3">
          <div className="ink-surface p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--hagane-steel)]">
              Focused Time
            </div>
            <div className="text-2xl font-bold tabular-nums text-[var(--washi-paper)] mt-1">
              {summary.total_focused_mins}m
            </div>
          </div>
          <div className="ink-surface p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--hagane-steel)]">
              Completed
            </div>
            <div className="text-2xl font-bold tabular-nums text-[var(--kogane-gold)] mt-1">
              {summary.session_count}
            </div>
          </div>
        </div>

        {/* Today's Session Log */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-[var(--hagane-steel)]">
            Today&apos;s Sessions
          </div>
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
            {summary.sessions.length === 0 ? (
              <p className="ink-surface p-4 text-xs text-[var(--hagane-steel)] text-center">
                No sessions recorded today yet.
              </p>
            ) : (
              summary.sessions.map((s) => {
                const task = taskMap.get(s.task_id);
                const seg = task?.task_segments?.find((sg) => sg.id === s.segment_id);
                const endMs = s.ended_at ? Date.parse(s.ended_at) : nowMs;
                const activeSecs = Math.max(
                  0,
                  Math.round((endMs - Date.parse(s.started_at)) / 1000) - (s.paused_secs || 0)
                );

                return (
                  <div
                    key={s.id}
                    className="ink-surface px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-[var(--washi-paper)] truncate">
                        {task?.title || 'Task'}
                      </div>
                      {seg && (
                        <div className="text-[11px] text-[var(--hagane-steel)] flex items-center gap-1 truncate">
                          <ChevronRight className="w-3 h-3 shrink-0" />
                          {seg.title}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="inline-flex items-center gap-1 text-[var(--hagane-steel)]">
                        <Clock className="w-3 h-3" />
                        {Math.round(activeSecs / 60)}m
                      </span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] uppercase border ${
                          s.status === 'completed'
                            ? 'border-[var(--kogane-gold)] text-[var(--kogane-gold)]'
                            : s.status === 'active'
                            ? 'border-[var(--blood-fresh)] text-[var(--blood-fresh)]'
                            : 'border-[rgba(159,168,181,0.3)] text-[var(--hagane-steel)]'
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
