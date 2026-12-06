import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';

export default function SegmentEditor({
  task,
  onAddSegment,
  onUpdateSegment,
  onDeleteSegment,
  onReorderSegments,
}) {
  const [title, setTitle] = useState('');
  const [durationMins, setDurationMins] = useState(25);
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDuration, setEditDuration] = useState(25);
  const [dragIndex, setDragIndex] = useState(null);

  if (!task) {
    return (
      <section className="glass-panel p-8 flex flex-col items-center justify-center text-center min-h-[360px]">
        <Layers className="w-8 h-8 text-[var(--hagane-steel)] mb-3 opacity-60" />
        <h3 className="font-display text-lg text-[var(--washi-paper)]">No Task Selected</h3>
        <p className="text-xs text-[var(--hagane-steel)] mt-1 max-w-xs">
          Select a task on the left to split it into ordered sub-timeline segments.
        </p>
      </section>
    );
  }

  const segments = task.task_segments || [];
  const totalMins = segments.reduce((sum, s) => sum + Number(s.duration_mins || 0), 0);
  const doneMins = segments
    .filter((s) => s.is_done === 1)
    .reduce((sum, s) => sum + Number(s.duration_mins || 0), 0);

  async function handleAdd(e) {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAddSegment(task.id, {
        title: title.trim(),
        duration_mins: Math.max(1, Number(durationMins) || 25),
      });
      setTitle('');
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(seg) {
    setEditingId(seg.id);
    setEditTitle(seg.title);
    setEditDuration(seg.duration_mins);
  }

  async function saveEdit(e, segId) {
    e.preventDefault();
    if (!editTitle.trim()) return;
    await onUpdateSegment(segId, {
      title: editTitle.trim(),
      duration_mins: Math.max(1, Number(editDuration) || 1),
    });
    setEditingId(null);
  }

  async function moveSegment(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= segments.length) return;
    const next = [...segments];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await onReorderSegments(
      task.id,
      next.map((s) => s.id)
    );
  }

  async function handleDrop(dropIndex) {
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragIndex(null);
      return;
    }
    const next = [...segments];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(dropIndex, 0, moved);
    setDragIndex(null);
    await onReorderSegments(
      task.id,
      next.map((s) => s.id)
    );
  }

  return (
    <section className="glass-panel p-5 flex flex-col gap-5">
      {/* Selected Task Header */}
      <div className="border-b border-[rgba(239,232,216,0.12)] pb-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-[var(--washi-paper)]">{task.title}</h2>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[var(--hagane-steel)] tabular-nums">
              {task.goal_tag && (
                <span className="px-2 py-0.5 bg-[rgba(10,14,22,0.7)] border border-[rgba(239,232,216,0.12)] text-[var(--kogane-gold)]">
                  {task.goal_tag}
                </span>
              )}
              <span>{segments.length} segments</span>
              <span>·</span>
              <span>
                {doneMins}/{totalMins || task.estimated_mins} mins complete
              </span>
            </div>
          </div>
        </div>

        {/* Proportional Sub-Timeline Bar */}
        {segments.length > 0 && (
          <div className="mt-3.5 space-y-1.5">
            <div className="flex h-3 w-full overflow-hidden bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.14)]">
              {segments.map((seg, idx) => {
                const pct = totalMins > 0 ? (seg.duration_mins / totalMins) * 100 : 0;
                return (
                  <div
                    key={seg.id}
                    title={`${seg.title} (${seg.duration_mins}m)`}
                    style={{ width: `${pct}%` }}
                    className={`h-full transition-colors ${
                      idx > 0 ? 'border-l border-[var(--yoru-void)]' : ''
                    } ${
                      seg.is_done === 1
                        ? 'bg-[var(--kogane-gold)]'
                        : 'bg-[var(--shin-crimson)]'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Ordered Segments List */}
      <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
        {segments.length === 0 ? (
          <div className="ink-surface p-6 text-center text-xs text-[var(--hagane-steel)]">
            No segments yet. Split this task into timed steps below.
          </div>
        ) : (
          segments.map((seg, idx) => {
            const isEditing = editingId === seg.id;
            const isDone = seg.is_done === 1;

            return (
              <div
                key={seg.id}
                draggable={!isEditing}
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(idx)}
                className={`ink-surface px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                  dragIndex === idx ? 'border-[var(--shin-crimson)] opacity-70' : ''
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => saveEdit(e, seg.id)}
                    className="flex flex-1 flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="flex-1 min-w-[140px] bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.2)] rounded px-2 py-1 text-xs text-[var(--washi-paper)] focus:outline-none focus:border-[var(--shin-crimson)]"
                    />
                    <input
                      type="number"
                      min="1"
                      max="360"
                      value={editDuration}
                      onChange={(e) => setEditDuration(e.target.value)}
                      className="w-16 bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.2)] rounded px-2 py-1 text-xs tabular-nums text-[var(--washi-paper)]"
                    />
                    <button
                      type="submit"
                      className="p-1 text-[var(--kogane-gold)] hover:text-[var(--washi-paper)]"
                      title="Save"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      title="Cancel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="cursor-grab text-[var(--hagane-steel)] opacity-55 hover:opacity-100"
                        title="Drag to reorder"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateSegment(seg.id, { is_done: isDone ? 0 : 1 })}
                        className={`w-4 h-4 shrink-0 flex items-center justify-center border transition-colors ${
                          isDone
                            ? 'bg-[var(--kogane-gold)] border-[var(--kogane-gold)] text-[var(--yoru-void)]'
                            : 'border-[rgba(159,168,181,0.45)] hover:border-[var(--washi-paper)]'
                        }`}
                        aria-label={isDone ? 'Mark incomplete' : 'Mark complete'}
                      >
                        {isDone && <Check className="w-3 h-3 stroke-[3]" />}
                      </button>
                      <span className="text-xs tabular-nums text-[var(--hagane-steel)] w-4">
                        {idx + 1}.
                      </span>
                      <span
                        className={`text-sm truncate ${
                          isDone ? 'line-through text-[var(--hagane-steel)]' : 'text-[var(--washi-paper)]'
                        }`}
                      >
                        {seg.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="inline-flex items-center gap-1 text-xs tabular-nums text-[var(--hagane-steel)] mr-1.5">
                        <Clock className="w-3 h-3" />
                        {seg.duration_mins}m
                      </span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSegment(idx, -1)}
                        title="Move up"
                        className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)] disabled:opacity-25"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === segments.length - 1}
                        onClick={() => moveSegment(idx, 1)}
                        title="Move down"
                        className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)] disabled:opacity-25"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(seg)}
                        title="Edit segment"
                        className="p-1 text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSegment(seg.id)}
                        title="Delete segment"
                        className="p-1 text-[var(--hagane-steel)] hover:text-[var(--blood-fresh)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add Segment Form */}
      <form
        onSubmit={handleAdd}
        className="pt-3 border-t border-[rgba(239,232,216,0.1)] flex flex-wrap items-center gap-2"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New segment (e.g. Draft schema, Review PR)..."
          className="flex-1 min-w-[180px] bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-3 py-2 text-xs text-[var(--washi-paper)] placeholder:text-[rgba(159,168,181,0.55)] focus:outline-none focus:border-[var(--shin-crimson)]"
        />
        <div className="flex items-center gap-1">
          {[15, 25, 45].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setDurationMins(preset)}
              className={`px-2 py-1.5 text-xs tabular-nums border transition-colors ${
                Number(durationMins) === preset
                  ? 'bg-[var(--shin-crimson)] border-[var(--shin-crimson)] text-[var(--washi-paper)]'
                  : 'bg-[var(--yoru-void)] border-[rgba(239,232,216,0.14)] text-[var(--hagane-steel)] hover:text-[var(--washi-paper)]'
              }`}
            >
              {preset}m
            </button>
          ))}
          <input
            type="number"
            min="1"
            max="360"
            value={durationMins}
            onChange={(e) => setDurationMins(e.target.value)}
            className="w-14 bg-[var(--yoru-void)] border border-[rgba(239,232,216,0.16)] rounded-md px-2 py-1.5 text-xs tabular-nums text-[var(--washi-paper)] focus:outline-none focus:border-[var(--shin-crimson)]"
          />
        </div>
        <button
          type="submit"
          disabled={submitting || !title.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[var(--shin-crimson)] hover:bg-[var(--blood-fresh)] disabled:opacity-40 text-[var(--washi-paper)] rounded-md transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Segment
        </button>
      </form>
    </section>
  );
}
