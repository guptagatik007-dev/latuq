import {
  ArrowRightCircle,
  Clock,
  Minus,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

const START_HOUR = 6;
const END_HOUR = 23;
const HOUR_HEIGHT = 64; // px per hour (16px per 15m)
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);

function toMins(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function fromMins(totalMins) {
  const clamped = Math.max(START_HOUR * 60, Math.min(23 * 60 + 45, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatHour(h) {
  return `${String(h).padStart(2, '0')}:00`;
}

function getWeekDates(anchorDateStr) {
  const d = new Date(`${anchorDateStr}T00:00:00`);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    return cur.toISOString().slice(0, 10);
  });
}

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function CalendarTimeline({
  activeDate,
  viewMode, // 'day' | 'week'
  schedules,
  gcalEvents = [],
  tasks,
  onSelectDate,
  onChangeViewMode,
  onCreateSchedule,
  onUpdateSchedule,
  onDeleteSchedule,
  onRollover,
  onStartTimer,
}) {
  const [nowMins, setNowMins] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });
  const [dropHoverMins, setDropHoverMins] = useState(null);
  const [slotModal, setSlotModal] = useState(null); // { date, startTime }
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [selectedSegmentId, setSelectedSegmentId] = useState('');
  const [slotDuration, setSlotDuration] = useState(45);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setNowMins(now.getHours() * 60 + now.getMinutes());
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const todayStr = getTodayStr();
  const weekDates = useMemo(() => getWeekDates(activeDate), [activeDate]);

  const daySchedules = useMemo(
    () => schedules.filter((s) => s.date === activeDate),
    [schedules, activeDate]
  );

  const dayGcalEvents = useMemo(
    () => gcalEvents.filter((ev) => ev.date === activeDate),
    [gcalEvents, activeDate]
  );

  const unfinishedCount = useMemo(
    () =>
      daySchedules.filter(
        (s) => Number(s.logged_mins || 0) < Number(s.planned_mins || 0)
      ).length,
    [daySchedules]
  );

  function snapYToMins(offsetY) {
    const rawMins = START_HOUR * 60 + (offsetY / HOUR_HEIGHT) * 60;
    const snapped = Math.round(rawMins / 15) * 15;
    return Math.max(START_HOUR * 60, Math.min(END_HOUR * 60 - 15, snapped));
  }

  async function handleDropOnDay(e) {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const snappedMins = snapYToMins(e.clientY - rect.top);
    setDropHoverMins(null);

    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/json'));
      if (payload?.type !== 'stage') return;
      const duration = Math.max(15, Math.min(240, Number(payload.plannedMins) || 30));
      const start_time = fromMins(snappedMins);
      const end_time = fromMins(snappedMins + duration);
      await onCreateSchedule({
        task_id: payload.taskId,
        segment_id: payload.segmentId,
        date: activeDate,
        start_time,
        end_time,
        planned_mins: duration,
      });
    } catch {
      // Ignore invalid drag data
    }
  }

  function openSlotPicker(e) {
    if (e.target.closest('[data-schedule-block="true"]')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const snappedMins = snapYToMins(e.clientY - rect.top);
    const defaultTask = tasks[0];
    setSelectedTaskId(defaultTask?.id || '');
    setSelectedSegmentId(defaultTask?.task_segments?.[0]?.id || '');
    setSlotDuration(45);
    setSlotModal({ date: activeDate, startTime: fromMins(snappedMins) });
  }

  async function handleConfirmSlot(e) {
    e.preventDefault();
    if (!slotModal || !selectedTaskId) return;
    const startMins = toMins(slotModal.startTime);
    const endTime = fromMins(startMins + Number(slotDuration || 45));
    await onCreateSchedule({
      task_id: selectedTaskId,
      segment_id: selectedSegmentId || null,
      date: slotModal.date,
      start_time: slotModal.startTime,
      end_time: endTime,
      planned_mins: Number(slotDuration || 45),
    });
    setSlotModal(null);
  }

  const showNowLine =
    activeDate === todayStr &&
    nowMins >= START_HOUR * 60 &&
    nowMins <= END_HOUR * 60;
  const nowTopPx = ((nowMins - START_HOUR * 60) / 60) * HOUR_HEIGHT;

  const activeTaskObj = tasks.find((t) => t.id === selectedTaskId);

  return (
    <section className="ink-surface flex flex-col overflow-hidden">
      {/* Timeline Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--latuq-border)]">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[var(--latuq-ink-muted)]" />
          <span className="text-sm font-semibold text-[var(--latuq-ink)]">
            {viewMode === 'day' ? `Timeline · ${activeDate}` : `Week of ${weekDates[0]}`}
          </span>
          <span className="text-xs text-[var(--latuq-ink-muted)] hidden sm:inline">
            Drag a stage or click a slot
          </span>
        </div>

        <div className="flex items-center gap-2">
          {unfinishedCount > 0 && viewMode === 'day' && (
            <button
              type="button"
              onClick={() => onRollover({ from_date: activeDate, mode: 'tomorrow' })}
              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--latuq-surface-muted)] hover:bg-[var(--latuq-accent)] text-[var(--latuq-ink)] hover:text-[#1C3B47] inline-flex items-center gap-1.5 transition-colors"
              title="Carry remaining time of unfinished blocks to tomorrow"
            >
              <ArrowRightCircle className="w-3.5 h-3.5" />
              Roll Over Unfinished ({unfinishedCount})
            </button>
          )}
        </div>
      </div>

      {/* Week View */}
      {viewMode === 'week' ? (
        <div className="grid grid-cols-1 sm:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[var(--latuq-border)] min-h-[520px]">
          {weekDates.map((d) => {
            const blocks = schedules.filter((s) => s.date === d);
            const totalPlanned = blocks.reduce((sum, b) => sum + Number(b.planned_mins || 0), 0);
            const isSelected = d === activeDate;
            const isToday = d === todayStr;
            const dayLabel = new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
            });

            return (
              <div
                key={d}
                onDragOver={(e) => e.preventDefault()}
                onDrop={async (e) => {
                  e.preventDefault();
                  try {
                    const payload = JSON.parse(e.dataTransfer.getData('application/json'));
                    if (payload?.type !== 'stage') return;
                    const duration = Math.max(15, Math.min(240, Number(payload.plannedMins) || 30));
                    await onCreateSchedule({
                      task_id: payload.taskId,
                      segment_id: payload.segmentId,
                      date: d,
                      start_time: '09:00',
                      end_time: fromMins(9 * 60 + duration),
                      planned_mins: duration,
                    });
                  } catch {
                    // ignore
                  }
                }}
                className={`p-2.5 flex flex-col gap-2 ${
                  isSelected ? 'bg-[var(--latuq-surface-muted)]/50' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectDate(d);
                    onChangeViewMode('day');
                  }}
                  className="flex items-center justify-between text-left pb-1.5 border-b border-[var(--latuq-border)]"
                >
                  <span
                    className={`text-xs font-semibold ${
                      isToday ? 'text-[var(--latuq-ink)] underline decoration-[var(--latuq-accent)] decoration-2' : 'text-[var(--latuq-ink)]'
                    }`}
                  >
                    {dayLabel}
                  </span>
                  <span className="text-[11px] tabular-nums text-[var(--latuq-ink-muted)]">
                    {(totalPlanned / 60).toFixed(1)}h
                  </span>
                </button>

                <div className="flex flex-col gap-1.5">
                  {blocks.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-lg p-2 text-[#2B2B2B] text-xs shadow-xs"
                      style={{ backgroundColor: b.task_color || '#B5CDE6' }}
                    >
                      <div className="font-semibold truncate">
                        {b.segment_title || b.task_title}
                      </div>
                      <div className="text-[10px] tabular-nums opacity-80 mt-0.5">
                        {b.start_time}–{b.end_time} · {b.logged_mins || 0}/{b.planned_mins}m
                      </div>
                    </div>
                  ))}
                  {gcalEvents
                    .filter((ev) => ev.date === d)
                    .map((ev) => (
                      <div
                        key={`gcal-${ev.id}`}
                        className="rounded-lg p-1.5 text-[11px] border border-dashed border-[var(--latuq-border)] bg-[var(--latuq-surface-muted)]/60 text-[var(--latuq-ink-muted)]"
                      >
                        <div className="font-medium truncate">{ev.summary}</div>
                        <div className="text-[10px] tabular-nums opacity-80">
                          {ev.start_time}–{ev.end_time} · GCal
                        </div>
                      </div>
                    ))}
                  {blocks.length === 0 &&
                    gcalEvents.filter((ev) => ev.date === d).length === 0 && (
                      <div className="text-[11px] text-[var(--latuq-ink-muted)] py-4 text-center opacity-70">
                        Drop stage
                      </div>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Day View */
        <div className="relative overflow-y-auto max-h-[680px] select-none">
          <div
            className="relative ml-14 mr-3 my-3"
            style={{ height: `${(END_HOUR - START_HOUR) * HOUR_HEIGHT}px` }}
            onDragOver={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              setDropHoverMins(snapYToMins(e.clientY - rect.top));
            }}
            onDragLeave={() => setDropHoverMins(null)}
            onDrop={handleDropOnDay}
            onClick={openSlotPicker}
          >
            {/* Hour Grid Lines */}
            {HOURS.slice(0, -1).map((hour, idx) => (
              <div
                key={hour}
                className="absolute inset-x-0 border-t border-[var(--latuq-border)]"
                style={{ top: `${idx * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
              >
                <span className="absolute -left-14 -top-2.5 w-12 text-right text-[11px] tabular-nums text-[var(--latuq-ink-muted)]">
                  {formatHour(hour)}
                </span>
              </div>
            ))}

            {/* Drop snap indicator */}
            {dropHoverMins !== null && (
              <div
                className="absolute inset-x-0 h-8 rounded-lg border-2 border-dashed border-[var(--latuq-ink)] bg-[var(--latuq-accent)]/30 pointer-events-none z-10 flex items-center px-3 text-xs font-medium text-[var(--latuq-ink)]"
                style={{
                  top: `${((dropHoverMins - START_HOUR * 60) / 60) * HOUR_HEIGHT}px`,
                }}
              >
                Drop at {fromMins(dropHoverMins)}
              </div>
            )}

            {/* Live Current-Time Line */}
            {showNowLine && (
              <div
                className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                style={{ top: `${nowTopPx}px` }}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#2B2B2B] ring-2 ring-[#A9D6E5] -ml-1.5" />
                <div className="flex-1 h-0.5 bg-[#A9D6E5]" />
              </div>
            )}

            {/* External Google Calendar Context Events (read-only) */}
            {dayGcalEvents.map((ev) => {
              const startMins = toMins(ev.start_time);
              const endMins = toMins(ev.end_time);
              if (endMins <= START_HOUR * 60 || startMins >= END_HOUR * 60) return null;
              const topPx = Math.max(0, ((startMins - START_HOUR * 60) / 60) * HOUR_HEIGHT);
              const heightPx = Math.max(26, ((endMins - startMins) / 60) * HOUR_HEIGHT);

              return (
                <div
                  key={`gcal-${ev.id}`}
                  data-schedule-block="true"
                  className="absolute left-1 right-1 rounded-xl px-2.5 py-1.5 border border-dashed border-[var(--latuq-border)] bg-[var(--latuq-surface-muted)]/75 text-[var(--latuq-ink-muted)] pointer-events-none z-[5] flex items-center justify-between gap-2 overflow-hidden"
                  style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                >
                  <span className="text-xs font-medium truncate">{ev.summary}</span>
                  <span className="text-[10px] tabular-nums shrink-0 opacity-80">
                    {ev.start_time}–{ev.end_time} · GCal
                  </span>
                </div>
              );
            })}

            {/* Allotted Blocks */}
            {daySchedules.map((block) => {
              const startMins = toMins(block.start_time);
              const endMins = toMins(block.end_time);
              const topPx = Math.max(0, ((startMins - START_HOUR * 60) / 60) * HOUR_HEIGHT);
              const heightPx = Math.max(38, ((endMins - startMins) / 60) * HOUR_HEIGHT);
              const planned = Number(block.planned_mins || endMins - startMins);
              const logged = Number(block.logged_mins || 0);
              const isUnfinished = logged < planned;

              return (
                <div
                  key={block.id}
                  data-schedule-block="true"
                  className="absolute left-1 right-1 rounded-xl p-2.5 text-[#2B2B2B] shadow-sm border border-black/10 flex flex-col justify-between overflow-hidden z-10"
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    backgroundColor: block.task_color || '#B5CDE6',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {block.segment_title || block.task_title}
                      </div>
                      {block.segment_title ? (
                        <div className="text-[11px] opacity-75 truncate">{block.task_title}</div>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded bg-white/55">
                        {logged}/{planned}m
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onStartTimer(block.task_id, block.segment_id || null, block.id)
                        }
                        title="Start timer for this block"
                        className="p-1 rounded-md bg-white/60 hover:bg-white transition-colors"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSchedule(block.id, {
                            logged_mins: Math.max(0, logged - 15),
                          })
                        }
                        title="Subtract 15m logged"
                        className="p-1 rounded-md bg-white/45 hover:bg-white/80"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSchedule(block.id, { logged_mins: logged + 15 })
                        }
                        title="Add 15m logged"
                        className="p-1 rounded-md bg-white/45 hover:bg-white/80"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      {isUnfinished && (
                        <button
                          type="button"
                          onClick={() =>
                            onRollover({
                              from_date: block.date,
                              schedule_ids: [block.id],
                              mode: 'tomorrow',
                            })
                          }
                          title="Roll over remaining minutes to tomorrow"
                          className="p-1 rounded-md bg-white/45 hover:bg-white/80"
                        >
                          <ArrowRightCircle className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteSchedule(block.id)}
                        title="Remove block"
                        className="p-1 rounded-md bg-white/45 hover:bg-red-100 text-red-700"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick-Allot Slot Modal */}
      {slotModal && (
        <div
          className="fixed inset-0 z-40 bg-black/35 flex items-center justify-center p-4"
          onClick={() => setSlotModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmSlot}
            className="ink-surface w-full max-w-sm p-4 flex flex-col gap-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--latuq-ink)]">
                Allot Block at {slotModal.startTime}
              </h3>
              <button
                type="button"
                onClick={() => setSlotModal(null)}
                className="p-1 text-[var(--latuq-ink-muted)] hover:text-[var(--latuq-ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--latuq-ink-muted)]">
                Project / Task
              </label>
              <select
                value={selectedTaskId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedTaskId(id);
                  const t = tasks.find((item) => item.id === id);
                  setSelectedSegmentId(t?.task_segments?.[0]?.id || '');
                }}
                className="px-2.5 py-2 text-xs rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)]"
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            {activeTaskObj?.task_segments?.length > 0 && (
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-[var(--latuq-ink-muted)]">
                  Stage (optional)
                </label>
                <select
                  value={selectedSegmentId}
                  onChange={(e) => setSelectedSegmentId(e.target.value)}
                  className="px-2.5 py-2 text-xs rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)]"
                >
                  <option value="">Whole task</option>
                  {activeTaskObj.task_segments.map((seg) => (
                    <option key={seg.id} value={seg.id}>
                      {seg.title} ({seg.actual_mins || 0}/{seg.estimated_mins || 25}m)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--latuq-ink-muted)]">
                Duration
              </label>
              <div className="flex items-center gap-1.5">
                {[15, 30, 45, 60, 90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSlotDuration(d)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-lg border ${
                      slotDuration === d
                        ? 'bg-[var(--latuq-ink)] text-[var(--latuq-bg)] border-[var(--latuq-ink)]'
                        : 'border-[var(--latuq-border)] text-[var(--latuq-ink)]'
                    }`}
                  >
                    {d}m
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={!selectedTaskId}
              className="mt-1 py-2 rounded-lg text-xs font-semibold bg-[var(--latuq-ink)] text-[var(--latuq-bg)] disabled:opacity-40"
            >
              Add to Timeline
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
