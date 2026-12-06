import { Calendar, CheckSquare, Flame, HelpCircle, Moon, Sun, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { schedulesApi } from './api/schedules.js';
import { tasksApi } from './api/tasks.js';
import DayTimeline from './components/DayTimeline.jsx';
import FocusPlayer from './components/FocusPlayer.jsx';
import SegmentEditor from './components/SegmentEditor.jsx';
import TaskList from './components/TaskList.jsx';

const NAV_ITEMS = [
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, shortcut: '1' },
  { id: 'schedule', label: 'Schedule', icon: Calendar, shortcut: '2' },
  { id: 'focus', label: 'Focus', icon: Flame, shortcut: '3' },
];

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function getInitialTheme() {
  const saved = localStorage.getItem('focus-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export default function App() {
  const [view, setView] = useState('tasks');
  const [theme, setTheme] = useState(getInitialTheme);
  const [zenMode, setZenMode] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const [tasks, setTasks] = useState([]);
  const [selectedTaskId, setSelectedTaskId] = useState(null);

  const [scheduleDate, setScheduleDate] = useState(getTodayStr);
  const [schedules, setSchedules] = useState([]);

  const [focusTaskId, setFocusTaskId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);

  const pushToast = useCallback((message, { type = 'info', onUndo = null } = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type, onUndo }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  // Apply theme to document root & persist
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('focus-theme', theme);
  }, [theme]);

  // Global keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setShowShortcuts(false);
        setZenMode(false);
        return;
      }

      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }

      if (e.key === '1') {
        setZenMode(false);
        setView('tasks');
      } else if (e.key === '2') {
        setZenMode(false);
        setView('schedule');
      } else if (e.key === '3') {
        setView('focus');
      } else if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if ((e.key === 'n' || e.key === 'N') && view === 'tasks') {
        e.preventDefault();
        document.getElementById('new-task-input')?.focus();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view]);

  const loadTasks = useCallback(async () => {
    try {
      const data = await tasksApi.getTasks();
      setTasks(data);
      setSelectedTaskId((prev) => {
        if (prev && data.some((t) => t.id === prev)) return prev;
        return data[0]?.id || null;
      });
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const loadSchedules = useCallback(
    async (date) => {
      try {
        const data = await schedulesApi.getSchedules(date);
        setSchedules(data);
      } catch (err) {
        pushToast(err.message, { type: 'error' });
      }
    },
    [pushToast]
  );

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    loadSchedules(scheduleDate);
  }, [scheduleDate, loadSchedules]);

  async function handleCreateTask(payload) {
    try {
      const created = await tasksApi.createTask(payload);
      setTasks((prev) => [created, ...prev]);
      setSelectedTaskId(created.id);
      return created;
    } catch (err) {
      pushToast(err.message, { type: 'error' });
      return null;
    }
  }

  async function handleUpdateTask(id, payload) {
    try {
      const updated = await tasksApi.updateTask(id, payload);
      setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
      loadSchedules(scheduleDate);
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleDeleteTask(id) {
    const target = tasks.find((t) => t.id === id);
    try {
      await tasksApi.deleteTask(id);
      setTasks((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (selectedTaskId === id) {
          setSelectedTaskId(next[0]?.id || null);
        }
        return next;
      });
      loadSchedules(scheduleDate);

      if (target) {
        pushToast(`Deleted "${target.title}"`, {
          onUndo: async () => {
            const restored = await tasksApi.createTask({
              title: target.title,
              goal_tag: target.goal_tag,
              estimated_mins: target.estimated_mins,
              status: target.status,
            });
            setTasks((prev) => [restored, ...prev]);
            setSelectedTaskId(restored.id);
          },
        });
      }
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleAddSegment(taskId, payload) {
    try {
      await tasksApi.addSegment(taskId, payload);
      await loadTasks();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleUpdateSegment(segmentId, payload) {
    try {
      await tasksApi.updateSegment(segmentId, payload);
      await loadTasks();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleDeleteSegment(segmentId) {
    try {
      await tasksApi.deleteSegment(segmentId);
      await loadTasks();
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleReorderSegments(taskId, segmentIds) {
    try {
      const updatedTask = await tasksApi.reorderSegments(taskId, segmentIds);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleCreateSchedule(payload) {
    try {
      const created = await schedulesApi.createSchedule(payload);
      setSchedules((prev) =>
        [...prev, created].sort((a, b) => a.start_time.localeCompare(b.start_time))
      );
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleUpdateSchedule(id, payload) {
    try {
      const updated = await schedulesApi.updateSchedule(id, payload);
      setSchedules((prev) =>
        prev
          .map((s) => (s.id === id ? updated : s))
          .sort((a, b) => a.start_time.localeCompare(b.start_time))
      );
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  async function handleDeleteSchedule(id) {
    const target = schedules.find((s) => s.id === id);
    try {
      await schedulesApi.deleteSchedule(id);
      setSchedules((prev) => prev.filter((s) => s.id !== id));
      if (target) {
        pushToast(`Removed "${target.task_title}" block`, {
          onUndo: async () => {
            await handleCreateSchedule({
              task_id: target.task_id,
              date: target.date,
              start_time: target.start_time,
              end_time: target.end_time,
            });
          },
        });
      }
    } catch (err) {
      pushToast(err.message, { type: 'error' });
    }
  }

  function handleFocusTask(taskId) {
    setFocusTaskId(taskId);
    setView('focus');
  }

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) || null;
  const hideShell = zenMode && view === 'focus';

  return (
    <div className="yoru-canvas min-h-screen text-[var(--washi-paper)] flex flex-col lg:flex-row pb-20 lg:pb-0 transition-colors">
      {/* Desktop Vertical Edge Nav */}
      {!hideShell && (
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex flex-col justify-between w-16 shrink-0 bg-[var(--sumi-ink)] border-r border-[rgba(239,232,216,0.12)] py-6 items-center"
        >
          <div className="flex flex-col items-center gap-5">
            <div
              className="w-9 h-9 bg-[var(--shin-crimson)] flex items-center justify-center font-display font-bold text-lg text-[#EFE8D8]"
              title="Latuq"
            >
              剣
            </div>
            <div className="w-6 h-px bg-[rgba(159,168,181,0.25)]" />
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  title={`${item.label} (${item.shortcut})`}
                  className={`p-2.5 transition-colors ${
                    active
                      ? 'text-[var(--blood-fresh)] border-l-2 border-[var(--blood-fresh)]'
                      : 'text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowShortcuts(true)}
              title="Keyboard shortcuts (?)"
              className="p-2 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </nav>
      )}

      {/* Main Content */}
      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-5 ${
          hideShell ? 'max-w-4xl justify-center' : 'max-w-[1440px]'
        }`}
      >
        {!hideShell && (
          <header className="animate-iaido flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[rgba(159,168,181,0.2)]">
            <div>
              <h1 className="font-display text-3xl font-bold text-[var(--washi-paper)]">
                {view === 'tasks'
                  ? 'Tasks & Timelines'
                  : view === 'schedule'
                  ? 'Daily Schedule'
                  : 'Active Focus Player'}
              </h1>
              <p className="text-sm text-[var(--hagane-steel)] mt-1">
                {view === 'tasks'
                  ? 'Organize tasks by goal and split each one into ordered focus segments.'
                  : view === 'schedule'
                  ? 'Time-block your day by placing tasks into dedicated focus windows.'
                  : 'Timestamp-accurate focus sessions with segment progression and daily summary.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                      view === item.id
                        ? 'bg-[var(--shin-crimson)] border-[var(--shin-crimson)] text-[#EFE8D8]'
                        : 'bg-[var(--sumi-ink)] border-[rgba(159,168,181,0.22)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                className="lg:hidden p-1.5 border border-[rgba(159,168,181,0.22)] text-[var(--hagane-steel)]"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </header>
        )}

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[0, 1].map((idx) => (
              <div key={idx} className="glass-panel p-5 space-y-3 animate-pulse">
                <div className="h-5 w-40 bg-[rgba(159,168,181,0.18)] rounded" />
                <div className="h-10 w-full bg-[rgba(159,168,181,0.12)] rounded" />
                <div className="h-16 w-full bg-[rgba(159,168,181,0.1)] rounded" />
                <div className="h-16 w-full bg-[rgba(159,168,181,0.1)] rounded" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {view === 'tasks' && (
              <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-5 items-start">
                <TaskList
                  tasks={tasks}
                  selectedTaskId={selectedTaskId}
                  onSelectTask={setSelectedTaskId}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onDeleteTask={handleDeleteTask}
                />
                <SegmentEditor
                  task={selectedTask}
                  onAddSegment={handleAddSegment}
                  onUpdateSegment={handleUpdateSegment}
                  onDeleteSegment={handleDeleteSegment}
                  onReorderSegments={handleReorderSegments}
                />
              </div>
            )}

            {view === 'schedule' && (
              <DayTimeline
                date={scheduleDate}
                onChangeDate={setScheduleDate}
                tasks={tasks}
                schedules={schedules}
                onCreateSchedule={handleCreateSchedule}
                onUpdateSchedule={handleUpdateSchedule}
                onDeleteSchedule={handleDeleteSchedule}
                onFocusTask={handleFocusTask}
              />
            )}

            {view === 'focus' && (
              <FocusPlayer
                tasks={tasks}
                focusTaskId={focusTaskId}
                onSelectFocusTask={setFocusTaskId}
                onMarkSegmentDone={async (_taskId, segmentId, isDone) => {
                  await handleUpdateSegment(segmentId, { is_done: isDone });
                }}
                zenMode={zenMode}
                onToggleZen={() => setZenMode((z) => !z)}
                onNotify={(msg) => pushToast(msg)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Glass Bar */}
      {!hideShell && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 glass-panel rounded-none border-x-0 border-b-0 flex items-center justify-around py-2.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex flex-col items-center gap-1 text-xs ${
                  active ? 'text-[var(--blood-fresh)]' : 'text-[var(--hagane-steel)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
      )}

      {/* Subtle Corner Shortcut Trigger (desktop) */}
      {!hideShell && (
        <button
          type="button"
          onClick={() => setShowShortcuts(true)}
          title="Keyboard shortcuts (?)"
          className="hidden lg:inline-flex fixed bottom-4 right-4 z-20 w-8 h-8 items-center justify-center bg-[var(--sumi-ink)] border border-[rgba(159,168,181,0.25)] text-xs font-semibold text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
        >
          ?
        </button>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcuts && (
        <div
          onClick={() => setShowShortcuts(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel p-5 w-full max-w-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg text-[var(--washi-paper)]">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {[
                ['1 / 2 / 3', 'Switch Tasks / Schedule / Focus'],
                ['N', 'Focus New Task input (Tasks view)'],
                ['Space', 'Start / Pause / Resume (Focus view)'],
                ['?', 'Toggle this shortcuts legend'],
                ['Esc', 'Close modals or exit Zen mode'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between py-1 border-b border-[rgba(159,168,181,0.12)]">
                  <span className="text-[var(--hagane-steel)]">{desc}</span>
                  <kbd className="px-2 py-0.5 bg-[var(--sumi-ink)] border border-[rgba(159,168,181,0.28)] font-mono text-[11px] text-[var(--washi-paper)]">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-16 lg:bottom-14 right-4 z-40 flex flex-col gap-2 max-w-xs w-full pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto glass-panel px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 ${
                toast.type === 'error' ? 'border-[var(--blood-fresh)]' : ''
              }`}
            >
              <span className="text-[var(--washi-paper)]">{toast.message}</span>
              <div className="flex items-center gap-2 shrink-0">
                {toast.onUndo && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onUndo();
                      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    }}
                    className="font-semibold text-[var(--kogane-gold)] hover:underline"
                  >
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                  className="text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
