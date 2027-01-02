"use client";

import { useState } from "react";
import { IconCheck, IconPlus, IconTrash } from "~/components/icons";
import type { ReleaseTodoItem, TodoPriorityId } from "~/utils/api";

interface ReleaseTodosProps {
  todos: ReleaseTodoItem[];
  defaultDueDate?: string;
  onCreate: (payload: {
    title: string;
    due_date?: string | null;
    priority: TodoPriorityId;
  }) => Promise<void>;
  onToggle: (todo: ReleaseTodoItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const PRIORITY_STYLE: Record<TodoPriorityId, string> = {
  high: "bg-red-50 text-red-700 border-red-200",
  medium: "bg-amber-50 text-amber-800 border-amber-200",
  low: "bg-sv-surface-subtle text-sv-text-muted border-sv-border",
};

export function ReleaseTodos({
  todos,
  defaultDueDate = "",
  onCreate,
  onToggle,
  onDelete,
}: ReleaseTodosProps) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [priority, setPriority] = useState<TodoPriorityId>("medium");
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [busy, setBusy] = useState(false);

  const completedCount = todos.filter((t) => t.completed).length;
  const pct = todos.length > 0 ? Math.round((completedCount / todos.length) * 100) : 0;

  const visible = todos.filter((t) => {
    if (filter === "open") return !t.completed;
    if (filter === "done") return t.completed;
    return true;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await onCreate({
        title: clean,
        due_date: dueDate || null,
        priority,
      });
      setTitle("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Progress bar */}
      <div className="rounded-xl border border-sv-border bg-sv-surface p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="sv-mono-label text-[10px] text-sv-accent">Release Checklist</p>
          <p className="text-[14px] font-medium text-sv-text mt-0.5">
            {completedCount} of {todos.length} tasks done ({pct}%)
          </p>
        </div>
        <div className="w-full sm:w-56 h-2 rounded-full bg-sv-surface-subtle overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Add form */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="rounded-xl border border-sv-border bg-sv-surface p-4 flex flex-wrap items-center gap-2.5"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a release task (e.g. Check Ep 2 captions, Design YT thumbnail)..."
          className="sv-input flex-1 min-w-[220px] px-3.5 py-2 text-[13.5px]"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="sv-input px-3 py-2 text-xs font-mono"
          title="Due date (shows on Calendar)"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as TodoPriorityId)}
          className="sv-input px-3 py-2 text-xs"
        >
          <option value="low">Low priority</option>
          <option value="medium">Medium</option>
          <option value="high">High priority</option>
        </select>
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="sv-btn-primary py-2 px-4 text-xs disabled:opacity-45"
        >
          <IconPlus className="size-3.5" />
          <span>{busy ? "Adding…" : "Add task"}</span>
        </button>
      </form>

      {/* Filter pills */}
      <div className="inline-flex rounded-full border border-sv-border bg-sv-surface p-0.5">
        {(["all", "open", "done"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1 rounded-full text-xs font-medium capitalize cursor-pointer ${
              filter === f ? "bg-sv-ink text-white" : "text-sv-text-secondary"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Task rows */}
      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-sv-border bg-sv-surface-subtle/40 p-10 text-center text-[13px] text-sv-text-muted">
          No tasks here yet. Tasks with a due date automatically show up on your Calendar.
        </div>
      ) : (
        <div className="rounded-xl border border-sv-border bg-sv-surface divide-y divide-sv-border">
          {visible.map((t) => (
            <div
              key={t.id}
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-sv-surface-subtle/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => void onToggle(t)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <span
                  className={`size-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    t.completed
                      ? "bg-emerald-500 border-emerald-500 text-white"
                      : "border-sv-border-strong bg-sv-surface"
                  }`}
                >
                  {t.completed && <IconCheck className="size-3.5" />}
                </span>
                <span
                  className={`text-[13.5px] truncate ${
                    t.completed ? "line-through text-sv-text-muted" : "text-sv-text"
                  }`}
                >
                  {t.title}
                </span>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {t.due_date && (
                  <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-sv-surface-subtle border border-sv-border text-sv-text-secondary">
                    {t.due_date}
                  </span>
                )}
                <span
                  className={`font-mono text-[9.5px] uppercase px-2 py-0.5 rounded border ${PRIORITY_STYLE[t.priority]}`}
                >
                  {t.priority}
                </span>
                <button
                  type="button"
                  onClick={() => void onDelete(t.id)}
                  className="p-1.5 text-sv-text-muted hover:text-sv-danger cursor-pointer"
                  aria-label="Delete task"
                >
                  <IconTrash className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
