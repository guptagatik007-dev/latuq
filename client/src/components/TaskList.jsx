import { Check, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
];

export default function TaskList({
  tasks,
  selectedTaskId,
  onSelectTask,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [goalFilter, setGoalFilter] = useState('all');

  // Create form state
  const [title, setTitle] = useState('');
  const [goalTag, setGoalTag] = useState('');
  const [estimatedMins, setEstimatedMins] = useState(30);
  const [status, setStatus] = useState('todo');

  // Inline edit state
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editGoalTag, setEditGoalTag] = useState('');
  const [editEstimatedMins, setEditEstimatedMins] = useState(30);
  const [editStatus, setEditStatus] = useState('todo');

  const uniqueGoals = Array.from(
    new Set(tasks.map((t) => (t.goal_tag || '').trim()).filter(Boolean))
  );

  const filteredTasks = tasks.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (goalFilter !== 'all' && (t.goal_tag || '').trim() !== goalFilter) return false;
    return true;
  });

  async function handleCreate(e) {
    e.preventDefault();
    if (!title.trim()) return;
    const created = await onCreateTask({
      title: title.trim(),
      goal_tag: goalTag.trim(),
      estimated_mins: Math.max(1, Number(estimatedMins) || 25),
      status,
    });
    setTitle('');
    if (created?.id) onSelectTask(created.id);
  }

  function startEdit(e, task) {
    e.stopPropagation();
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditGoalTag(task.goal_tag || '');
    setEditEstimatedMins(task.estimated_mins);
    setEditStatus(task.status);
  }

  async function saveEdit(e, taskId) {
    e.preventDefault();
    e.stopPropagation();
    if (!editTitle.trim()) return;
    await onUpdateTask(taskId, {
      title: editTitle.trim(),
      goal_tag: editGoalTag.trim(),
      estimated_mins: Math.max(1, Number(editEstimatedMins) || 25),
      status: editStatus,
    });
    setEditingId(null);
  }

  return (
    <section className="glass-panel p-5 flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl text-[var(--washi-paper)]">Tasks &amp; Goals</h2>
        <p className="text-xs text-[var(--hagane-steel)] mt-0.5">
          Select any task to split it into timed segments on the right.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {['all', 'todo', 'in_progress', 'done'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1 text-xs font-medium border transition-colors ${
                statusFilter === s
                  ? 'bg-[var(--shin-crimson)] border-[var(--shin-crimson)] text-[var(--washi-paper)]'
                  : 'bg-[var(--sumi-ink)] border-[rgba(239,232,216,0.12)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]'
              }`}
            >
              {s === 'all' ? 'All' : s === 'in_progress' ? 'In Progress' : s === 'todo' ? 'To Do' : 'Done'}
            </button>
          ))}
        </div>

        {uniqueGoals.length > 0 && (
          <select
            value={goalFilter}
            onChange={(e) => setGoalFilter(e.target.value)}
            className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-2.5 py-1 text-xs text-[var(--washi-paper)] focus:outline-none focus:border-[var(--kogane-gold)]"
          >
            <option value="all">All Goals</option>
            {uniqueGoals.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Create Task Form */}
      <form onSubmit={handleCreate} className="ink-surface p-3 flex flex-wrap items-center gap-2">
        <input
          id="new-task-input"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New task title... (Press N to focus)"
          className="flex-1 min-w-[180px] bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-3 py-1.5 text-sm text-[var(--washi-paper)] placeholder:text-[rgba(159,168,181,0.55)] focus:outline-none focus:border-[var(--shin-crimson)]"
        />
        <input
          type="text"
          value={goalTag}
          onChange={(e) => setGoalTag(e.target.value)}
          placeholder="Goal tag (e.g. Backend)"
          className="w-36 bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-2.5 py-1.5 text-xs text-[var(--washi-paper)] placeholder:text-[rgba(159,168,181,0.55)] focus:outline-none focus:border-[var(--kogane-gold)]"
        />
        <input
          type="number"
          min="1"
          max="480"
          value={estimatedMins}
          onChange={(e) => setEstimatedMins(e.target.value)}
          title="Estimated minutes"
          className="w-16 bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-2 py-1.5 text-xs tabular-nums text-[var(--washi-paper)]"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-2 py-1.5 text-xs text-[var(--washi-paper)]"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!title.trim()}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[var(--shin-crimson)] hover:bg-[var(--blood-fresh)] disabled:opacity-40 text-[var(--washi-paper)] rounded-md transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </form>

      {/* Task List */}
      <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
        {filteredTasks.length === 0 ? (
          <div className="ink-surface p-6 text-center text-xs text-[var(--hagane-steel)]">
            No tasks match the current filter.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isSelected = task.id === selectedTaskId;
            const isEditing = editingId === task.id;
            const segs = task.task_segments || [];
            const doneSegs = segs.filter((s) => s.is_done === 1).length;

            return (
              <div
                key={task.id}
                onClick={() => !isEditing && onSelectTask(task.id)}
                className={`ink-surface blade-hover p-3.5 cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-[var(--shin-crimson)] bg-[rgba(163,22,33,0.12)]'
                    : 'hover:border-[rgba(239,232,216,0.22)]'
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => saveEdit(e, task.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 min-w-[160px] bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.22)] rounded px-2.5 py-1 text-sm text-[var(--washi-paper)] focus:outline-none focus:border-[var(--shin-crimson)]"
                    />
                    <input
                      type="text"
                      value={editGoalTag}
                      onChange={(e) => setEditGoalTag(e.target.value)}
                      placeholder="Goal tag"
                      className="w-28 bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.22)] rounded px-2 py-1 text-xs text-[var(--washi-paper)]"
                    />
                    <input
                      type="number"
                      min="1"
                      max="480"
                      value={editEstimatedMins}
                      onChange={(e) => setEditEstimatedMins(e.target.value)}
                      className="w-14 bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.22)] rounded px-2 py-1 text-xs tabular-nums text-[var(--washi-paper)]"
                    />
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.22)] rounded px-2 py-1 text-xs text-[var(--washi-paper)]"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="p-1 text-[var(--kogane-gold)] hover:text-[var(--washi-paper)]"
                      title="Save"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(null);
                      }}
                      className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      title="Cancel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTask(task.id, {
                            status: task.status === 'done' ? 'todo' : 'done',
                          });
                        }}
                        className={`mt-0.5 w-4 h-4 shrink-0 flex items-center justify-center border transition-colors ${
                          task.status === 'done'
                            ? 'bg-[var(--shin-crimson)] border-[var(--shin-crimson)] text-[var(--washi-paper)] animate-hanko'
                            : 'border-[rgba(159,168,181,0.45)] hover:border-[var(--washi-paper)]'
                        }`}
                        aria-label="Toggle done"
                      >
                        {task.status === 'done' && <Check className="w-3 h-3 stroke-[3]" />}
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-sm font-medium ${
                              task.status === 'done'
                                ? 'line-through text-[var(--hagane-steel)]'
                                : 'text-[var(--washi-paper)]'
                            }`}
                          >
                            {task.title}
                          </span>
                          {task.goal_tag && (
                            <span className="px-1.5 py-0.5 text-[11px] bg-[rgba(10,14,22,0.75)] border border-[rgba(239,232,216,0.12)] text-[var(--kogane-gold)]">
                              {task.goal_tag}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 mt-1 text-xs text-[var(--hagane-steel)] tabular-nums">
                          <span>{task.estimated_mins}m</span>
                          <span className="uppercase text-[10px] tracking-wider">
                            {task.status.replace('_', ' ')}
                          </span>
                          {segs.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[var(--washi-paper)]">
                              <Layers className="w-3 h-3 text-[var(--kogane-gold)]" />
                              {doneSegs}/{segs.length}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => startEdit(e, task)}
                        title="Edit task"
                        className="p-1.5 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTask(task.id);
                        }}
                        title="Delete task"
                        className="p-1.5 text-[var(--hagane-steel)] hover:text-[var(--blood-fresh)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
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
