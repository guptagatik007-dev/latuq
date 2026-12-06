import {
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Minus,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';

export const PASTEL_PALETTE = ['#F4B6B0', '#F6D6A0', '#BFD8B8', '#B5CDE6', '#CFC1E6'];

function fmtHours(mins) {
  const hrs = mins / 60;
  return `${hrs % 1 === 0 ? hrs.toFixed(0) : hrs.toFixed(1)}h`;
}

function fmtMins(mins) {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export default function StagesPanel({
  tasks,
  schedulesForDate,
  activeDate,
  dailyTargetMins,
  onChangeDailyTarget,
  onCreateTask,
  onDeleteTask,
  onAddSegment,
  onUpdateSegment,
  onDeleteSegment,
  onScheduleStage,
  onStartTimer,
}) {
  const [newTitle, setNewTitle] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [newColor, setNewColor] = useState(PASTEL_PALETTE[3]);
  const [creatingTask, setCreatingTask] = useState(false);

  const [collapsed, setCollapsed] = useState({});
  const [stageInputs, setStageInputs] = useState({});
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetHoursDraft, setTargetHoursDraft] = useState(String(dailyTargetMins / 60));

  const [editingActualId, setEditingActualId] = useState(null);
  const [actualDraft, setActualDraft] = useState('');

  const allottedMins = schedulesForDate.reduce(
    (sum, s) => sum + Number(s.planned_mins || 0),
    0
  );
  const doneMins = schedulesForDate.reduce(
    (sum, s) => sum + Number(s.logged_mins || 0),
    0
  );
  const allottedPct = Math.min(100, Math.round((allottedMins / Math.max(1, dailyTargetMins)) * 100));
  const donePct = Math.min(100, Math.round((doneMins / Math.max(1, dailyTargetMins)) * 100));

  async function handleCreateTask(e) {
    e.preventDefault();
    if (!newTitle.trim() || creatingTask) return;
    setCreatingTask(true);
    try {
      await onCreateTask({
        title: newTitle.trim(),
        goal_tag: newGoal.trim(),
        color: newColor,
      });
      setNewTitle('');
      setNewGoal('');
      const nextIdx = (PASTEL_PALETTE.indexOf(newColor) + 1) % PASTEL_PALETTE.length;
      setNewColor(PASTEL_PALETTE[nextIdx]);
    } finally {
      setCreatingTask(false);
    }
  }

  async function handleAddStage(e, taskId) {
    e.preventDefault();
    const draft = stageInputs[taskId] || { title: '', mins: '30', target_date: activeDate };
    if (!draft.title?.trim()) return;
    await onAddSegment(taskId, {
      title: draft.title.trim(),
      estimated_mins: Math.max(5, Number(draft.mins) || 30),
      target_date: draft.target_date || null,
    });
    setStageInputs((prev) => ({
      ...prev,
      [taskId]: { title: '', mins: '30', target_date: activeDate },
    }));
  }

  function saveDailyTarget() {
    const hrs = Number(targetHoursDraft);
    if (!Number.isNaN(hrs) && hrs >= 0.5 && hrs <= 24) {
      onChangeDailyTarget(Math.round(hrs * 60));
    }
    setEditingTarget(false);
  }

  function commitActualEdit(seg) {
    const val = Number(actualDraft);
    if (!Number.isNaN(val) && val >= 0) {
      onUpdateSegment(seg.id, { actual_mins: Math.round(val) });
    }
    setEditingActualId(null);
  }

  return (
    <section className="flex flex-col gap-4">
      {/* Today's Allotted Hours Budget Bar */}
      <div className="ink-surface p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--latuq-ink-muted)]">
              Today&apos;s Allotted Hours
            </h2>
            <p className="text-sm font-semibold tabular-nums text-[var(--latuq-ink)] mt-0.5">
              {fmtHours(allottedMins)} allotted · {fmtHours(doneMins)} done
            </p>
          </div>
          {editingTarget ? (
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={targetHoursDraft}
                onChange={(e) => setTargetHoursDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveDailyTarget()}
                className="w-16 px-2 py-1 text-xs tabular-nums rounded-md border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)]"
                autoFocus
              />
              <button
                type="button"
                onClick={saveDailyTarget}
                className="px-2 py-1 text-xs font-medium rounded-md bg-[var(--latuq-ink)] text-[var(--latuq-bg)]"
              >
                Save
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTargetHoursDraft(String(dailyTargetMins / 60));
                setEditingTarget(true);
              }}
              className="text-xs font-medium tabular-nums px-2.5 py-1 rounded-full border border-[var(--latuq-border)] text-[var(--latuq-ink-muted)] hover:text-[var(--latuq-ink)] transition-colors"
              title="Click to configure daily target hours"
            >
              Target: {fmtHours(dailyTargetMins)}
            </button>
          )}
        </div>

        <div className="relative h-2.5 w-full rounded-full bg-[var(--latuq-surface-muted)] overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
            style={{
              width: `${allottedPct}%`,
              backgroundColor: 'var(--latuq-accent)',
              opacity: 0.55,
            }}
          />
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
            style={{
              width: `${donePct}%`,
              backgroundColor: 'var(--latuq-ink)',
            }}
          />
        </div>
      </div>

      {/* New Project / Task Form */}
      <form onSubmit={handleCreateTask} className="ink-surface p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <input
            id="new-task-input"
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New project or task…"
            className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)] placeholder:text-[var(--latuq-ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--latuq-accent)]"
          />
          <input
            type="text"
            value={newGoal}
            onChange={(e) => setNewGoal(e.target.value)}
            placeholder="Tag"
            className="w-24 sm:w-28 px-2.5 py-2 text-xs rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)] placeholder:text-[var(--latuq-ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--latuq-accent)]"
          />
          <button
            type="submit"
            disabled={!newTitle.trim() || creatingTask}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--latuq-ink)] text-[var(--latuq-bg)] disabled:opacity-40 inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--latuq-ink-muted)]">Color:</span>
          {PASTEL_PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setNewColor(c)}
              aria-label={`Select color ${c}`}
              className={`w-5 h-5 rounded-full transition-transform ${
                newColor === c ? 'scale-110 ring-2 ring-[var(--latuq-ink)] ring-offset-1' : 'opacity-80 hover:opacity-100'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </form>

      {/* Collapsible Projects & Daily Stages */}
      <div className="flex flex-col gap-3">
        {tasks.length === 0 ? (
          <div className="ink-surface p-8 text-center text-sm text-[var(--latuq-ink-muted)]">
            No projects yet. Add a task above and break it into daily stages.
          </div>
        ) : (
          tasks.map((task) => {
            const isCollapsed = Boolean(collapsed[task.id]);
            const segments = task.task_segments || [];
            const taskColor = task.color || PASTEL_PALETTE[3];
            const totalEst = segments.reduce(
              (s, seg) => s + Number(seg.estimated_mins ?? seg.duration_mins ?? 25),
              0
            );
            const totalAct = segments.reduce((s, seg) => s + Number(seg.actual_mins || 0), 0);
            const draft = stageInputs[task.id] || {
              title: '',
              mins: '30',
              target_date: activeDate,
            };

            return (
              <div key={task.id} className="ink-surface overflow-hidden">
                {/* Task Header */}
                <div
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--latuq-border)]"
                  style={{ borderLeft: `4px solid ${taskColor}` }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                    }
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 shrink-0 text-[var(--latuq-ink-muted)]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0 text-[var(--latuq-ink-muted)]" />
                    )}
                    <span className="font-semibold text-sm text-[var(--latuq-ink)] truncate">
                      {task.title}
                    </span>
                    {task.goal_tag ? (
                      <span
                        className="text-[11px] font-medium px-2 py-0.5 rounded-full text-[#2B2B2B] shrink-0"
                        style={{ backgroundColor: taskColor }}
                      >
                        {task.goal_tag}
                      </span>
                    ) : null}
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs tabular-nums text-[var(--latuq-ink-muted)]">
                      {fmtMins(totalAct)} / {fmtMins(totalEst || task.estimated_mins || 25)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      title="Delete project"
                      className="p-1 text-[var(--latuq-ink-muted)] hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Stages List */}
                {!isCollapsed && (
                  <div className="p-3 flex flex-col gap-2">
                    {segments.map((seg) => {
                      const est = Number(seg.estimated_mins ?? seg.duration_mins ?? 25);
                      const act = Number(seg.actual_mins || 0);
                      const pct = Math.min(100, Math.round((act / Math.max(1, est)) * 100));
                      const remaining = Math.max(15, est - act);

                      return (
                        <div
                          key={seg.id}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/json',
                              JSON.stringify({
                                type: 'stage',
                                taskId: task.id,
                                segmentId: seg.id,
                                title: seg.title,
                                taskTitle: task.title,
                                plannedMins: remaining,
                                color: taskColor,
                              })
                            );
                          }}
                          className="rounded-xl border border-[var(--latuq-border)] bg-[var(--latuq-bg)] p-2.5 flex flex-col gap-2 cursor-grab active:cursor-grabbing"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <GripVertical className="w-3.5 h-3.5 text-[var(--latuq-ink-muted)] shrink-0" />
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSegment(seg.id, { is_done: seg.is_done ? 0 : 1 })
                                }
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                  seg.is_done
                                    ? 'bg-[var(--latuq-ink)] border-[var(--latuq-ink)] text-[var(--latuq-bg)]'
                                    : 'border-[var(--latuq-ink-muted)]'
                                }`}
                                aria-label="Toggle stage done"
                              >
                                {seg.is_done ? <Check className="w-3 h-3" /> : null}
                              </button>
                              <span
                                className={`text-xs font-medium truncate ${
                                  seg.is_done
                                    ? 'line-through text-[var(--latuq-ink-muted)]'
                                    : 'text-[var(--latuq-ink)]'
                                }`}
                              >
                                {seg.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {seg.target_date ? (
                                <span className="text-[10px] tabular-nums px-1.5 py-0.5 rounded bg-[var(--latuq-surface-muted)] text-[var(--latuq-ink-muted)]">
                                  {seg.target_date.slice(5)}
                                </span>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => onStartTimer(task.id, seg.id)}
                                title="Start timer for this stage"
                                className="p-1 rounded-md hover:bg-[var(--latuq-surface-muted)] text-[var(--latuq-ink)]"
                              >
                                <Play className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onScheduleStage(task.id, seg.id, remaining)}
                                title="Schedule onto timeline"
                                className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--latuq-surface-muted)] hover:bg-[var(--latuq-accent)] text-[var(--latuq-ink)] hover:text-[#1C3B47] inline-flex items-center gap-1 transition-colors"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                Schedule
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSegment(seg.id)}
                                title="Delete stage"
                                className="p-1 text-[var(--latuq-ink-muted)] hover:text-red-500"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {/* Progress bar + +/- 15m controls */}
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-[var(--latuq-surface-muted)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: taskColor,
                                }}
                              />
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSegment(seg.id, {
                                    actual_mins: Math.max(0, act - 15),
                                  })
                                }
                                title="Subtract 15m"
                                className="w-5 h-5 rounded flex items-center justify-center border border-[var(--latuq-border)] text-[var(--latuq-ink-muted)] hover:text-[var(--latuq-ink)]"
                              >
                                <Minus className="w-2.5 h-2.5" />
                              </button>

                              {editingActualId === seg.id ? (
                                <input
                                  type="number"
                                  min="0"
                                  value={actualDraft}
                                  onChange={(e) => setActualDraft(e.target.value)}
                                  onBlur={() => commitActualEdit(seg)}
                                  onKeyDown={(e) => e.key === 'Enter' && commitActualEdit(seg)}
                                  className="w-12 px-1 py-0.5 text-[11px] tabular-nums text-center rounded border border-[var(--latuq-border)] bg-[var(--latuq-surface)] text-[var(--latuq-ink)]"
                                  autoFocus
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingActualId(seg.id);
                                    setActualDraft(String(act));
                                  }}
                                  title="Click to edit actual minutes"
                                  className="text-[11px] tabular-nums text-[var(--latuq-ink-muted)] hover:text-[var(--latuq-ink)] px-1"
                                >
                                  {act} / {est}m
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateSegment(seg.id, { actual_mins: act + 15 })
                                }
                                title="Add 15m"
                                className="w-5 h-5 rounded flex items-center justify-center border border-[var(--latuq-border)] text-[var(--latuq-ink-muted)] hover:text-[var(--latuq-ink)]"
                              >
                                <Plus className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Add stage inline */}
                    <form
                      onSubmit={(e) => handleAddStage(e, task.id)}
                      className="flex flex-wrap items-center gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) =>
                          setStageInputs((prev) => ({
                            ...prev,
                            [task.id]: { ...draft, title: e.target.value },
                          }))
                        }
                        placeholder="+ Add daily stage…"
                        className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)] placeholder:text-[var(--latuq-ink-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--latuq-accent)]"
                      />
                      <input
                        type="number"
                        min="5"
                        step="5"
                        value={draft.mins}
                        onChange={(e) =>
                          setStageInputs((prev) => ({
                            ...prev,
                            [task.id]: { ...draft, mins: e.target.value },
                          }))
                        }
                        className="w-16 px-2 py-1.5 text-xs tabular-nums rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)]"
                        title="Estimated minutes"
                      />
                      <input
                        type="date"
                        value={draft.target_date || ''}
                        onChange={(e) =>
                          setStageInputs((prev) => ({
                            ...prev,
                            [task.id]: { ...draft, target_date: e.target.value },
                          }))
                        }
                        className="px-2 py-1.5 text-xs tabular-nums rounded-lg border border-[var(--latuq-border)] bg-[var(--latuq-bg)] text-[var(--latuq-ink)]"
                        title="Target date"
                      />
                      <button
                        type="submit"
                        disabled={!draft.title?.trim()}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[var(--latuq-surface-muted)] hover:bg-[var(--latuq-accent)] text-[var(--latuq-ink)] disabled:opacity-40"
                      >
                        Add
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
