import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  Link2,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Timer,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { gcalApi } from './api/gcal.js';
import { schedulesApi } from './api/schedules.js';
import { sessionsApi } from './api/sessions.js';
import { tasksApi } from './api/tasks.js';
import CalendarTimeline from './components/CalendarTimeline.jsx';
import FloatingTimer from './components/FloatingTimer.jsx';
import LoadingSpinner from './components/LoadingSpinner.jsx';
import SplashIntro from './components/SplashIntro.jsx';
import StagesPanel from './components/StagesPanel.jsx';

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getWeekBounds(anchorDateStr) {
  const d = new Date(`${anchorDateStr}T00:00:00`);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    start: monday.toISOString().slice(0, 10),
    end: sunday.toISOString().slice(0, 10),
  };
}

function fromMins(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function toMins(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function getInitialTheme() {
  const saved = localStorage.getItem('latuq-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialDailyTarget() {
  const saved = Number(localStorage.getItem('latuq-daily-target-mins'));
  return !Number.isNaN(saved) && saved >= 30 ? saved : 480;
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [mobileTab, setMobileTab] = useState('stages'); // 'stages' | 'calendar' | 'timer'
  const [activeDate, setActiveDate] = useState(getTodayStr);
  const [viewMode, setViewMode] = useState('day'); // 'day' | 'week'
  const [dailyTargetMins, setDailyTargetMins] = useState(getInitialDailyTarget);

  const [tasks, setTasks] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [linkedScheduleId, setLinkedScheduleId] = useState(() =>
    localStorage.getItem('latuq-linked-schedule-id')
  );

  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);

  const [gcalStatus, setGcalStatus] = useState({
    configured: false,
    connected: false,
    target_calendar_id: null,
    calendar_name: null,
  });
  const [gcalCalendars, setGcalCalendars] = useState([]);
  const [gcalEvents, setGcalEvents] = useState([]);
  const [showGcalMenu, setShowGcalMenu] = useState(false);
  const [gcalSyncing, setGcalSyncing] = useState(false);

  const pushToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('latuq-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#1F1F1F' : '#F6F4EF');
    }
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('latuq-daily-target-mins', String(dailyTargetMins));
  }, [dailyTargetMins]);

  useEffect(() => {
    if (linkedScheduleId) {
      localStorage.setItem('latuq-linked-schedule-id', linkedScheduleId);
    } else {
      localStorage.removeItem('latuq-linked-schedule-id');
    }
  }, [linkedScheduleId]);

  const loadTasks = useCallback(async () => {
    const data = await tasksApi.getTasks();
    setTasks(data);
  }, []);

  const loadSchedules = useCallback(async () => {
    if (viewMode === 'week') {
      const { start, end } = getWeekBounds(activeDate);
      const data = await schedulesApi.getSchedulesRange(start, end);
      setSchedules(data);
    } else {
      const data = await schedulesApi.getSchedules(activeDate);
      setSchedules(data);
    }
  }, [activeDate, viewMode]);

  const loadActiveSession = useCallback(async () => {
    const sess = await sessionsApi.getActiveSession();
    setActiveSession(sess);
    if (!sess) setLinkedScheduleId(null);
  }, []);

  const loadGcalStatus = useCallback(async () => {
    try {
      const status = await gcalApi.getStatus();
      setGcalStatus(status);
      return status;
    } catch {
      return { configured: false, connected: false };
    }
  }, []);

  const loadGcalEvents = useCallback(
    async (connectedOverride) => {
      const isConnected =
        connectedOverride !== undefined ? connectedOverride : gcalStatus.connected;
      if (!isConnected) {
        setGcalEvents([]);
        return;
      }
      try {
        const range =
          viewMode === 'week'
            ? getWeekBounds(activeDate)
            : { start: activeDate, end: activeDate };
        const events = await gcalApi.getEvents(range.start, range.end);
        setGcalEvents(events);
      } catch {
        setGcalEvents([]);
      }
    },
    [activeDate, viewMode, gcalStatus.connected]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gcalParam = params.get('gcal');
    if (gcalParam === 'connected') {
      pushToast('Google Calendar connected');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (gcalParam === 'error' || gcalParam === 'unconfigured') {
      pushToast('Google Calendar connection failed or not configured', 'error');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [pushToast]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [, , , status] = await Promise.all([
          loadTasks(),
          loadSchedules(),
          loadActiveSession(),
          loadGcalStatus(),
        ]);
        if (mounted && status?.connected) {
          await loadGcalEvents(true);
        }
      } catch (err) {
        if (mounted) pushToast(err.message || 'Failed to load workspace', 'error');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadTasks, loadSchedules, loadActiveSession, loadGcalStatus, pushToast]);

  useEffect(() => {
    loadSchedules().catch((err) => pushToast(err.message, 'error'));
    loadGcalEvents().catch(() => {});
  }, [activeDate, viewMode, loadSchedules, loadGcalEvents, pushToast]);

  const schedulesForActiveDate = useMemo(
    () => schedules.filter((s) => s.date === activeDate),
    [schedules, activeDate]
  );

  // --- Task & Stage Mutations ---
  async function handleCreateTask(payload) {
    try {
      await tasksApi.createTask(payload);
      await loadTasks();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleDeleteTask(taskId) {
    try {
      await tasksApi.deleteTask(taskId);
      await Promise.all([loadTasks(), loadSchedules()]);
      pushToast('Project deleted');
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleAddSegment(taskId, payload) {
    try {
      await tasksApi.addSegment(taskId, payload);
      await loadTasks();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleUpdateSegment(segmentId, payload) {
    try {
      await tasksApi.updateSegment(segmentId, payload);
      await Promise.all([loadTasks(), loadSchedules()]);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleDeleteSegment(segmentId) {
    try {
      await tasksApi.deleteSegment(segmentId);
      await Promise.all([loadTasks(), loadSchedules()]);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  // --- Schedule & Rollover Mutations ---
  async function handleScheduleStage(taskId, segmentId, plannedMins = 30) {
    // Pick next free slot starting at 09:00 or after the last block today
    const sorted = [...schedulesForActiveDate].sort((a, b) =>
      a.start_time.localeCompare(b.start_time)
    );
    let startMins = 9 * 60;
    if (sorted.length > 0) {
      const lastEnd = toMins(sorted[sorted.length - 1].end_time);
      startMins = Math.max(9 * 60, lastEnd);
    }
    if (startMins > 22 * 60) startMins = 9 * 60;
    const duration = Math.max(15, Math.min(240, Math.round(plannedMins / 15) * 15 || 30));

    try {
      await schedulesApi.createSchedule({
        task_id: taskId,
        segment_id: segmentId,
        date: activeDate,
        start_time: fromMins(startMins),
        end_time: fromMins(startMins + duration),
        planned_mins: duration,
      });
      await loadSchedules();
      pushToast(`Scheduled for ${fromMins(startMins)}`);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleCreateSchedule(payload) {
    try {
      await schedulesApi.createSchedule(payload);
      await loadSchedules();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleUpdateSchedule(id, payload) {
    try {
      await schedulesApi.updateSchedule(id, payload);
      await loadSchedules();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleDeleteSchedule(id) {
    try {
      await schedulesApi.deleteSchedule(id);
      await loadSchedules();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleRollover(payload) {
    try {
      const res = await schedulesApi.rollover(payload);
      await loadSchedules();
      if (res.rolled_over_count > 0) {
        pushToast(`Rolled over ${res.rolled_over_count} block(s) to ${res.to_date}`);
      } else {
        pushToast('No unfinished blocks to roll over');
      }
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  // --- Floating Timer Mutations ---
  async function handleStartTimer(taskId, segmentId = null, scheduleId = null) {
    try {
      if (activeSession) {
        await sessionsApi.completeSession(activeSession.id, 'aborted');
      }
      const created = await sessionsApi.startSession({
        task_id: taskId,
        segment_id: segmentId,
      });
      setActiveSession(created);
      setLinkedScheduleId(scheduleId || null);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handlePauseTimer(sessionId) {
    try {
      const updated = await sessionsApi.pauseSession(sessionId);
      setActiveSession(updated);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleResumeTimer(sessionId) {
    try {
      const updated = await sessionsApi.resumeSession(sessionId);
      setActiveSession(updated);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleCompleteTimer(sessionId, scheduleId) {
    try {
      const res = await sessionsApi.completeSession(sessionId, 'completed', scheduleId);
      setActiveSession(null);
      setLinkedScheduleId(null);
      await Promise.all([loadTasks(), loadSchedules()]);
      pushToast(`Logged ${res.logged_mins || 0}m of focused work`);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleDiscardTimer(sessionId) {
    try {
      await sessionsApi.completeSession(sessionId, 'aborted');
      setActiveSession(null);
      setLinkedScheduleId(null);
      pushToast('Session discarded');
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  // --- Google Calendar Actions ---
  async function handleConnectGcal() {
    if (!gcalStatus.configured) {
      pushToast(
        'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server .env to enable Google Calendar',
        'error'
      );
      return;
    }
    window.location.href = gcalApi.getAuthUrl();
  }

  async function handleToggleGcalMenu() {
    const next = !showGcalMenu;
    setShowGcalMenu(next);
    if (next && gcalCalendars.length === 0) {
      try {
        const cals = await gcalApi.getCalendars();
        setGcalCalendars(cals);
      } catch {
        // ignore
      }
    }
  }

  async function handleSelectCalendar(payload) {
    try {
      const updated = await gcalApi.selectCalendar(payload);
      setGcalStatus((prev) => ({
        ...prev,
        target_calendar_id: updated.target_calendar_id,
        calendar_name: updated.calendar_name,
      }));
      setShowGcalMenu(false);
      await loadGcalEvents(true);
      pushToast(`Syncing with "${updated.calendar_name}"`);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  async function handleSyncNow() {
    setGcalSyncing(true);
    try {
      await Promise.all([loadSchedules(), loadGcalEvents(true)]);
      pushToast('Google Calendar synced');
    } finally {
      setGcalSyncing(false);
      setShowGcalMenu(false);
    }
  }

  async function handleDisconnectGcal() {
    try {
      await gcalApi.disconnect();
      setGcalStatus((prev) => ({
        ...prev,
        connected: false,
        target_calendar_id: null,
        calendar_name: null,
      }));
      setGcalCalendars([]);
      setGcalEvents([]);
      setShowGcalMenu(false);
      pushToast('Google Calendar disconnected');
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }

  const stepDays = viewMode === 'week' ? 7 : 1;

  return (
    <div className="latuq-canvas min-h-screen text-[var(--latuq-ink)] flex flex-col transition-colors">
      <SplashIntro theme={theme} />

      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--latuq-border)] bg-[var(--latuq-bg)]/90 backdrop-blur-md">
        <div className="max-w-[1480px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <img
              src={theme === 'dark' ? '/brand/mark-light.svg' : '/brand/mark-ink.svg'}
              alt="Latuq"
              className="w-7 h-7 object-contain select-none"
            />
            <span className="font-display font-bold text-lg tracking-tight text-[var(--latuq-ink)]">
              Latuq
            </span>
          </div>

          {/* Date Navigator + Day/Week Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="inline-flex items-center rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setActiveDate((d) => addDays(d, -stepDays))}
                className="p-1.5 rounded-md hover:bg-[var(--latuq-surface-muted)] text-[var(--latuq-ink)]"
                aria-label="Previous"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveDate(getTodayStr())}
                className="px-2.5 py-1 text-xs font-semibold text-[var(--latuq-ink)] hover:bg-[var(--latuq-surface-muted)] rounded-md"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setActiveDate((d) => addDays(d, stepDays))}
                className="p-1.5 rounded-md hover:bg-[var(--latuq-surface-muted)] text-[var(--latuq-ink)]"
                aria-label="Next"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="hidden sm:inline-flex items-center rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-surface)] p-0.5">
              {['day', 'week'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md capitalize transition-colors ${
                    viewMode === mode
                      ? 'bg-[var(--latuq-ink)] text-[var(--latuq-bg)]'
                      : 'text-[var(--latuq-ink-muted)] hover:text-[var(--latuq-ink)]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Right Controls: GCal Status/Connect + Theme Toggle */}
          <div className="flex items-center gap-2 relative">
            {gcalStatus.connected ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={handleToggleGcalMenu}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--latuq-border)] bg-[var(--latuq-surface)] text-[var(--latuq-ink)] hover:bg-[var(--latuq-surface-muted)] transition-colors"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="max-w-[110px] sm:max-w-[160px] truncate">
                    {gcalStatus.calendar_name || 'Google Calendar'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--latuq-ink-muted)]" />
                </button>

                {showGcalMenu && (
                  <div className="absolute right-0 mt-2 w-64 ink-surface p-2 shadow-xl z-40 flex flex-col gap-1">
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--latuq-ink-muted)]">
                      Target Calendar
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectCalendar({ create_latuq: true })}
                      className="text-left px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-[var(--latuq-surface-muted)] text-[var(--latuq-ink)]"
                    >
                      + Create / Use &quot;Latuq&quot; Calendar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectCalendar({ calendar_id: 'primary' })}
                      className={`text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-[var(--latuq-surface-muted)] ${
                        gcalStatus.target_calendar_id === 'primary'
                          ? 'font-semibold text-[var(--latuq-ink)] bg-[var(--latuq-surface-muted)]/60'
                          : 'text-[var(--latuq-ink-muted)]'
                      }`}
                    >
                      Primary Calendar
                    </button>
                    {gcalCalendars
                      .filter((c) => !c.primary)
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectCalendar({ calendar_id: c.id })}
                          className={`text-left px-2.5 py-1.5 rounded-lg text-xs truncate hover:bg-[var(--latuq-surface-muted)] ${
                            gcalStatus.target_calendar_id === c.id
                              ? 'font-semibold text-[var(--latuq-ink)] bg-[var(--latuq-surface-muted)]/60'
                              : 'text-[var(--latuq-ink-muted)]'
                          }`}
                        >
                          {c.summary}
                        </button>
                      ))}

                    <div className="my-1 border-t border-[var(--latuq-border)]" />
                    <button
                      type="button"
                      onClick={handleSyncNow}
                      disabled={gcalSyncing}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-[var(--latuq-surface-muted)] text-[var(--latuq-ink)]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${gcalSyncing ? 'animate-spin' : ''}`} />
                      Sync Now
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectGcal}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-red-500/10 text-red-600 dark:text-red-400"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Disconnect
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleConnectGcal}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--latuq-border)] bg-[var(--latuq-surface)] text-[var(--latuq-ink)] hover:bg-[var(--latuq-surface-muted)] transition-colors"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Connect Google Calendar</span>
                <span className="sm:hidden">GCal</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-surface)] text-[var(--latuq-ink)] hover:bg-[var(--latuq-surface-muted)]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split-Screen Workspace */}
      <main className="flex-1 w-full max-w-[1480px] mx-auto px-4 sm:px-6 py-5 pb-28 md:pb-24">
        {loading ? (
          <div className="ink-surface p-12 flex items-center justify-center min-h-[320px]">
            <LoadingSpinner theme={theme} size={56} label="Loading Latuq…" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[1.05fr_1.35fr] gap-5 items-start">
            {/* Left Panel: Stages & Budget */}
            <div className={mobileTab === 'stages' ? 'block' : 'hidden md:block'}>
              <StagesPanel
                tasks={tasks}
                schedulesForDate={schedulesForActiveDate}
                activeDate={activeDate}
                dailyTargetMins={dailyTargetMins}
                onChangeDailyTarget={setDailyTargetMins}
                onCreateTask={handleCreateTask}
                onDeleteTask={handleDeleteTask}
                onAddSegment={handleAddSegment}
                onUpdateSegment={handleUpdateSegment}
                onDeleteSegment={handleDeleteSegment}
                onScheduleStage={handleScheduleStage}
                onStartTimer={(taskId, segId) => handleStartTimer(taskId, segId, null)}
              />
            </div>

            {/* Right Panel: Interactive Calendar Timeline */}
            <div className={mobileTab === 'calendar' ? 'block' : 'hidden md:block'}>
              <CalendarTimeline
                activeDate={activeDate}
                viewMode={viewMode}
                schedules={schedules}
                gcalEvents={gcalEvents}
                tasks={tasks}
                onSelectDate={setActiveDate}
                onChangeViewMode={setViewMode}
                onCreateSchedule={handleCreateSchedule}
                onUpdateSchedule={handleUpdateSchedule}
                onDeleteSchedule={handleDeleteSchedule}
                onRollover={handleRollover}
                onStartTimer={handleStartTimer}
              />
            </div>

            {/* Mobile-only Timer Tab */}
            {mobileTab === 'timer' && (
              <div className="md:hidden">
                <FloatingTimer
                  activeSession={activeSession}
                  linkedScheduleId={linkedScheduleId}
                  tasks={tasks}
                  mobileFullView
                  onStartQuick={(taskId, segId) => handleStartTimer(taskId, segId, null)}
                  onPause={handlePauseTimer}
                  onResume={handleResumeTimer}
                  onComplete={handleCompleteTimer}
                  onDiscard={handleDiscardTimer}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Docked Floating Timer (hidden on mobile Timer tab to avoid duplicate) */}
      <div className={mobileTab === 'timer' ? 'hidden md:block' : 'block'}>
        <FloatingTimer
          activeSession={activeSession}
          linkedScheduleId={linkedScheduleId}
          tasks={tasks}
          onStartQuick={(taskId, segId) => handleStartTimer(taskId, segId, null)}
          onPause={handlePauseTimer}
          onResume={handleResumeTimer}
          onComplete={handleCompleteTimer}
          onDiscard={handleDiscardTimer}
        />
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--latuq-border)] bg-[var(--latuq-surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 h-14">
          {[
            { id: 'stages', label: 'Stages', icon: Layers },
            { id: 'calendar', label: 'Calendar', icon: Calendar },
            { id: 'timer', label: 'Timer', icon: Timer },
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'text-[var(--latuq-ink)]'
                    : 'text-[var(--latuq-ink-muted)]'
                }`}
              >
                <div
                  className={`px-3 py-0.5 rounded-full ${
                    active ? 'bg-[var(--latuq-accent)]/45' : ''
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-xs">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`ink-surface px-3.5 py-2.5 text-xs font-medium shadow-lg border-l-4 ${
                t.type === 'error'
                  ? 'border-l-red-500 text-red-600 dark:text-red-400'
                  : 'border-l-[var(--latuq-accent)] text-[var(--latuq-ink)]'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
