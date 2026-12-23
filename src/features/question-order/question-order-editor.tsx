"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";
import { LongText } from "@/components/ui-kit/long-text";

import { saveOrderAction } from "./actions";
import { moveItem, ORDER_MESSAGES } from "./save-order";

type QuestionOrderEditorProps = {
  periodId: string;
  /** Questions in their saved order. */
  questions: { id: string; body: string }[];
};

/**
 * Reorders the period's questions (AC1): drag and drop, or the ↑ ↓ buttons
 * for keyboard and touch users. The order is saved only with "Sırayı kaydet".
 */
export function QuestionOrderEditor({ periodId, questions }: QuestionOrderEditorProps) {
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState(questions);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const changed = order.some((question, index) => question.id !== questions[index]?.id);

  function move(from: number, to: number) {
    setOrder((current) => moveItem(current, from, to));
    setMessage(null);
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const result = await saveOrderAction(periodId, { questionIds: order.map((question) => question.id) });
      setMessage(result.ok ? { kind: "ok", text: "Sıra kaydedildi." } : { kind: "error", text: result.message });
    } catch {
      setMessage({ kind: "error", text: ORDER_MESSAGES.saveFailed });
    } finally {
      setSaving(false);
    }
  }

  if (questions.length < 2) return null;

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        aria-expanded={open}
        aria-controls={`order-${periodId}`}
        onClick={() => {
          setOpen((value) => !value);
          setOrder(questions);
          setMessage(null);
        }}
      >
        {open ? "Sıralamayı kapat" : "Soruları sırala"}
      </Button>

      {open && (
        <div id={`order-${periodId}`} className="flex flex-col gap-3 rounded-lg border p-3">
          <p className="text-sm text-muted-foreground">
            Soruları sürükleyip bırakın ya da oklarla taşı. Yönlendirmesi geriye düşen kurallar kırmızı
            işaretlenir; düzeltilmeden dönem başlatılamaz.
          </p>
          <ol className="flex flex-col gap-2">
            {order.map((question, index) => (
              <li
                key={question.id}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null) move(dragIndex, index);
                  setDragIndex(null);
                }}
                onDragEnd={() => setDragIndex(null)}
                className={`flex items-center gap-2 rounded-[var(--radius-card)] border bg-[var(--bg-surface)] py-1 pr-1 pl-3 text-sm ${
                  dragIndex === index ? "opacity-50" : ""
                } cursor-grab`}
              >
                <span aria-hidden className="text-muted-foreground">
                  ⋮⋮
                </span>
                <div className="min-w-0 flex-1 py-1">
                  <LongText text={`${index + 1}. ${question.body}`} lines={2} />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`${index + 1}. soruyu yukarı taşı`}
                  disabled={index === 0 || saving}
                  onClick={() => move(index, index - 1)}
                >
                  ↑
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`${index + 1}. soruyu aşağı taşı`}
                  disabled={index === order.length - 1 || saving}
                  onClick={() => move(index, index + 1)}
                >
                  ↓
                </Button>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={!changed || saving} onClick={() => void save()}>
              {saving ? "Kaydediliyor…" : "Sırayı kaydet"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!changed || saving}
              onClick={() => {
                setOrder(questions);
                setMessage(null);
              }}
            >
              Vazgeç
            </Button>
          </div>
          {message && (
            <StatusMessage variant={message.kind === "error" ? "error" : "success"}>{message.text}</StatusMessage>
          )}
        </div>
      )}
    </div>
  );
}
