import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Minus,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

const START_HOUR = 6;
const END_HOUR = 23;
const HOUR_HEIGHT = 60; // 1px per minute

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm || '09:00').split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function snapTo15(totalMins) {
  return Math.round(totalMins / 15) * 15;
}

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function shiftDate(dateStr, deltaDays) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function getSuggestedDuration(task) {
  if (!task) return 30;
  const segs = task.task_segments || [];
  if (segs.length > 0) {
    return segs.reduce((sum, s) => sum + Number(s.duration_mins || 0), 0);
  }
  return Number(task.estimated_mins) || 30;
}

// Compute side-by-side column lanes for colliding time blocks
function computeOverlapLayout(blocks) {
  const sorted = [...blocks]
    .map((b) => ({
      ...b,
      startMin: timeToMinutes(b.start_time),
      endMin: timeToMinutes(b.end_time),
    }))
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const layout = new Map();
  let group = [];
  let groupEnd = -1;

  const flushGroup = () => {
    if (group.length === 0) return;
    const cols = [];
    for (const item of group) {
      let colIdx = cols.findIndex((colEnd) => colEnd <= item.startMin);
      if (colIdx === -1) {
        colIdx = cols.length;
        cols.push(item.endMin);
      } else {
        cols[colIdx] = item.endMin;
      }
      layout.set(item.id, { col: colIdx, totalCols: 1, hasOverlap: group.length > 1 });
    }
    const totalCols = cols.length;
    for (const item of group) {
      const entry = layout.get(item.id);
      entry.totalCols = totalCols;
    }
    group = [];
    groupEnd = -1;
  };

  for (const item of sorted) {
    if (group.length === 0 || item.startMin < groupEnd) {
      group.push(item);
      groupEnd = Math.max(groupEnd, item.endMin);
    } else {
      flushGroup();
      group.push(item);
      groupEnd = item.endMin;
    }
  }
  flushGroup();
  return layout;
}

export default function DayTimeline({
  date,
  onChangeDate,
  tasks,
  schedules,
  onCreateSchedule,
  onUpdateSchedule,
  onDeleteSchedule,
  onFocusTask,
}) {
  const [selectedTaskId, setSelectedTaskId] = useState(tasks[0]?.id || '');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('09:30');
  const [showAddForm, setShowAddForm] = useState(false);

  const [editingBlock, setEditingBlock] = useState(null);
  const [editStart, setEditStart] = useState('09:00');
  const [editEnd, setEditEnd] = useState('09:30');

  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const t = setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!selectedTaskId && tasks.length > 0) {
      setSelectedTaskId(tasks[0].id);
    }
  }, [tasks, selectedTaskId]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setShowAddForm(false);
        setEditingBlock(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const scheduledTaskIds = useMemo(() => new Set(schedules.map((s) => s.task_id)), [schedules]);
  const overlapLayout = useMemo(() => computeOverlapLayout(schedules), [schedules]);

  const isToday = date === getTodayStr();
  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);
  const totalScheduledMins = schedules.reduce(
    (sum, b) => sum + Math.max(0, timeToMinutes(b.end_time) - timeToMinutes(b.start_time)),
    0
  );
  const overlapCount = Array.from(overlapLayout.values()).filter((v) => v.hasOverlap).length;

  function openSlotForm(hour, taskOverride = null) {
    const targetTask = taskOverride || taskMap.get(selectedTaskId) || tasks[0];
    const dur = getSuggestedDuration(targetTask);
    const startMin = hour * 60;
    const endMin = Math.min(23 * 60 + 45, startMin + dur);
    if (targetTask) setSelectedTaskId(targetTask.id);
    setStartTime(minutesToTime(startMin));
    setEndTime(minutesToTime(endMin));
    setShowAddForm(true);
  }

  function handleSelectTaskForAdd(taskId) {
    setSelectedTaskId(taskId);
    const task = taskMap.get(taskId);
    const dur = getSuggestedDuration(task);
    const startMin = timeToMinutes(startTime);
    setEndTime(minutesToTime(Math.min(23 * 60 + 45, startMin + dur)));
  }

  async function handleAddSubmit(e) {
    e.preventDefault();
    if (!selectedTaskId) return;
    await onCreateSchedule({
      task_id: selectedTaskId,
      date,
      start_time: startTime,
      end_time: endTime,
    });
    setShowAddForm(false);
  }

  async function handleDropOnHour(e, hour) {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    const task = taskMap.get(taskId);
    if (!task) return;
    const dur = getSuggestedDuration(task);
    const startMin = hour * 60;
    const endMin = Math.min(23 * 60 + 45, startMin + dur);
    await onCreateSchedule({
      task_id: task.id,
      date,
      start_time: minutesToTime(startMin),
      end_time: minutesToTime(endMin),
    });
  }

  function startEditBlock(block) {
    setEditingBlock(block);
    setEditStart(block.start_time);
    setEditEnd(block.end_time);
  }

  async function saveEditBlock(e) {
    e.preventDefault();
    if (!editingBlock) return;
    await onUpdateSchedule(editingBlock.id, {
      start_time: editStart,
      end_time: editEnd,
    });
    setEditingBlock(null);
  }

  async function resizeBlock(block, deltaMins) {
    const startMin = timeToMinutes(block.start_time);
    const endMin = snapTo15(timeToMinutes(block.end_time) + deltaMins);
    const nextEnd = Math.max(startMin + 15, Math.min(23 * 60 + 45, endMin));
    await onUpdateSchedule(block.id, {
      end_time: minutesToTime(nextEnd),
    });
  }

  const nowTopPx = ((nowMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT;
  const showNowLine = isToday && nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
      {/* Main Hourly Grid */}
      <section className="glass-panel p-5 flex flex-col gap-4">
        {/* Date Switcher Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-[var(--washi-paper)]">Daily Time-Blocks</h2>
            <div className="flex items-center gap-3 mt-0.5 text-xs text-[var(--hagane-steel)] tabular-nums">
              <span>
                {schedules.length} blocks · {Math.floor(totalScheduledMins / 60)}h {totalScheduledMins % 60}m planned
              </span>
              {overlapCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--blood-fresh)] font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Overlap detected
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeDate(shiftDate(date, -1))}
              className="p-1.5 bg-[var(--sumi-ink)] border border-[rgba(239,232,216,0.14)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(getTodayStr())}
              className={`px-3 py-1 text-xs font-medium border ${
                isToday
                  ? 'bg-[var(--shin-crimson)] border-[var(--shin-crimson)] text-[var(--washi-paper)]'
                  : 'bg-[var(--sumi-ink)] border-[rgba(239,232,216,0.14)] text-[var(--washi-paper)]'
              }`}
            >
              Today
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && onChangeDate(e.target.value)}
              className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] px-2.5 py-1 text-xs tabular-nums text-[var(--washi-paper)] focus:outline-none focus:border-[var(--shin-crimson)]"
            />
            <button
              type="button"
              onClick={() => onChangeDate(shiftDate(date, 1))}
              className="p-1.5 bg-[var(--sumi-ink)] border border-[rgba(239,232,216,0.14)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Add Block Inline Bar */}
        {showAddForm && (
          <form
            onSubmit={handleAddSubmit}
            className="ink-surface p-3 flex flex-wrap items-center gap-2"
          >
            <select
              value={selectedTaskId}
              onChange={(e) => handleSelectTaskForAdd(e.target.value)}
              className="flex-1 min-w-[180px] bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.18)] rounded px-2.5 py-1.5 text-xs text-[var(--washi-paper)]"
            >
              {tasks.length === 0 && <option value="">No tasks available</option>}
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({getSuggestedDuration(t)}m)
                </option>
              ))}
            </select>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.18)] rounded px-2 py-1.5 text-xs tabular-nums text-[var(--washi-paper)]"
            />
            <span className="text-xs text-[var(--hagane-steel)]">to</span>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.18)] rounded px-2 py-1.5 text-xs tabular-nums text-[var(--washi-paper)]"
            />
            <button
              type="submit"
              disabled={!selectedTaskId || startTime >= endTime}
              className="px-3 py-1.5 text-xs font-semibold bg-[var(--shin-crimson)] hover:bg-[var(--blood-fresh)] disabled:opacity-40 text-[var(--washi-paper)] rounded"
            >
              Place Block
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Edit Block Popover Bar */}
        {editingBlock && (
          <form
            onSubmit={saveEditBlock}
            className="ink-surface p-3 border-[var(--kogane-gold)] flex flex-wrap items-center gap-2"
          >
            <span className="text-xs font-medium text-[var(--kogane-gold)] truncate max-w-[200px]">
              Edit: {editingBlock.task_title}
            </span>
            <input
              type="time"
              value={editStart}
              onChange={(e) => setEditStart(e.target.value)}
              className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.18)] rounded px-2 py-1 text-xs tabular-nums text-[var(--washi-paper)]"
            />
            <span className="text-xs text-[var(--hagane-steel)]">to</span>
            <input
              type="time"
              value={editEnd}
              onChange={(e) => setEditEnd(e.target.value)}
              className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.18)] rounded px-2 py-1 text-xs tabular-nums text-[var(--washi-paper)]"
            />
            <button
              type="submit"
              disabled={editStart >= editEnd}
              className="px-3 py-1 text-xs font-semibold bg-[var(--kogane-gold)] text-[var(--yoru-void)] rounded disabled:opacity-40"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingBlock(null)}
              className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Hourly Grid */}
        <div className="relative h-[560px] overflow-y-auto pr-1 border-t border-[rgba(239,232,216,0.1)]">
          <div className="relative" style={{ height: `${hours.length * HOUR_HEIGHT}px` }}>
            {hours.map((hour, idx) => (
              <div
                key={hour}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleDropOnHour(e, hour)}
                onClick={() => openSlotForm(hour)}
                style={{ top: `${idx * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                className="group absolute inset-x-0 flex items-start border-b border-[rgba(239,232,216,0.06)] hover:bg-[rgba(239,232,216,0.025)] cursor-pointer transition-colors"
              >
                <span className="w-14 shrink-0 pt-1.5 pr-2 text-right text-[11px] tabular-nums text-[var(--hagane-steel)] select-none">
                  {minutesToTime(hour * 60)}
                </span>
                <div className="flex-1 h-full border-l border-[rgba(239,232,216,0.08)] relative">
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute right-2 top-1.5 inline-flex items-center gap-1 text-[11px] text-[var(--hagane-steel)]">
                    <Plus className="w-3 h-3" /> Schedule here
                  </span>
                </div>
              </div>
            ))}

            {/* Current Time Line */}
            {showNowLine && (
              <div
                style={{ top: `${nowTopPx}px` }}
                className="pointer-events-none absolute left-12 right-0 z-20 flex items-center"
              >
                <span className="w-2 h-2 rounded-full bg-[var(--blood-fresh)] -ml-1" />
                <div className="flex-1 h-[1.5px] bg-[var(--blood-fresh)] opacity-85" />
              </div>
            )}

            {/* Scheduled Blocks */}
            {schedules.map((block) => {
              const startMin = timeToMinutes(block.start_time);
              const endMin = timeToMinutes(block.end_time);
              const duration = Math.max(10, endMin - startMin);
              const topPx = ((startMin - START_HOUR * 60) / 60) * HOUR_HEIGHT;
              const heightPx = Math.max(34, (duration / 60) * HOUR_HEIGHT - 2);

              const lane = overlapLayout.get(block.id) || {
                col: 0,
                totalCols: 1,
                hasOverlap: false,
              };
              const widthPct = 100 / lane.totalCols;
              const leftPct = lane.col * widthPct;

              const linkedTask = taskMap.get(block.task_id);
              const segs = linkedTask?.task_segments || [];
              const isCurrentBlock = isToday && nowMinutes >= startMin && nowMinutes < endMin;

              return (
                <div
                  key={block.id}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    top: `${Math.max(0, topPx)}px`,
                    height: `${heightPx}px`,
                    left: `calc(60px + (100% - 68px) * ${leftPct / 100})`,
                    width: `calc((100% - 68px) * ${widthPct / 100} - 4px)`,
                  }}
                  className={`absolute z-10 px-2.5 py-1.5 rounded-md border flex flex-col justify-between overflow-hidden transition-colors ${
                    isCurrentBlock
                      ? 'bg-[rgba(163,22,33,0.28)] border-[var(--blood-fresh)] animate-live-pulse'
                      : lane.hasOverlap
                      ? 'bg-[rgba(163,22,33,0.22)] border-[var(--blood-fresh)]'
                      : 'bg-[rgba(20,24,31,0.92)] border-[rgba(239,232,216,0.18)] hover:border-[var(--shin-crimson)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isCurrentBlock && (
                        <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-[var(--blood-fresh)] text-[var(--washi-paper)] shrink-0">
                          NOW
                        </span>
                      )}
                      <span className="text-xs font-semibold text-[var(--washi-paper)] truncate">
                        {block.task_title}
                      </span>
                      {block.goal_tag && heightPx >= 40 && (
                        <span className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] bg-[rgba(10,14,22,0.7)] border border-[rgba(239,232,216,0.12)] text-[var(--kogane-gold)] shrink-0">
                          {block.goal_tag}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => resizeBlock(block, -15)}
                        title="Shorten 15m"
                        className="p-0.5 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => resizeBlock(block, 15)}
                        title="Extend 15m"
                        className="p-0.5 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditBlock(block)}
                        title="Edit time"
                        className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onFocusTask(block.task_id)}
                        title="Focus on this task"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-[var(--shin-crimson)] hover:bg-[var(--blood-fresh)] text-[var(--washi-paper)] rounded"
                      >
                        <Play className="w-2.5 h-2.5" />
                        Focus
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSchedule(block.id)}
                        title="Remove block"
                        className="p-1 text-[var(--hagane-steel)] hover:text-[var(--blood-fresh)]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {heightPx >= 44 && (
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--hagane-steel)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {block.start_time} – {block.end_time} ({duration}m)
                      </span>

                      {segs.length > 0 && (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Layers className="w-3 h-3 text-[var(--kogane-gold)] shrink-0" />
                          <div className="flex h-1.5 w-16 overflow-hidden bg-[var(--yoru-void)]">
                            {segs.map((s) => (
                              <div
                                key={s.id}
                                style={{ flex: s.duration_mins }}
                                className={
                                  s.is_done === 1
                                    ? 'bg-[var(--kogane-gold)]'
                                    : 'bg-[var(--shin-crimson)]'
                                }
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Side Panel: Available Tasks to Schedule */}
      <aside className="glass-panel p-4 flex flex-col gap-3">
        <div>
          <h3 className="font-display text-base text-[var(--washi-paper)]">Available Tasks</h3>
          <p className="text-xs text-[var(--hagane-steel)] mt-0.5">
            Drag onto an hour slot or click + to place.
          </p>
        </div>

        <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {tasks.length === 0 ? (
            <p className="text-xs text-[var(--hagane-steel)] py-4 text-center">
              Create tasks in the Tasks view first.
            </p>
          ) : (
            tasks.map((task) => {
              const suggestedMins = getSuggestedDuration(task);
              const isScheduledToday = scheduledTaskIds.has(task.id);
              const segCount = (task.task_segments || []).length;

              return (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
                  className="ink-surface blade-hover p-3 flex items-start justify-between gap-2 cursor-grab active:cursor-grabbing"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--washi-paper)] truncate">
                      {task.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] tabular-nums text-[var(--hagane-steel)]">
                      <span>{suggestedMins}m</span>
                      {segCount > 0 && (
                        <span className="text-[var(--kogane-gold)]">{segCount} segs</span>
                      )}
                      {isScheduledToday && (
                        <span className="text-[var(--washi-paper)] opacity-75">· scheduled</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openSlotForm(9, task)}
                    title="Schedule this task"
                    className="p-1.5 text-[var(--hagane-steel)] hover:text-[var(--kogane-gold)] shrink-0"
                  >
                    <CalendarPlus className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
