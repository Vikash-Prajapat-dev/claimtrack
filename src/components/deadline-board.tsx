"use client";

// Counts down every second and asks the server for the list every 15 seconds.
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Select } from "@/components/ui/field";
import type { BoardRow } from "@/lib/board";
import { levelFor } from "@/lib/sla";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface BoardData {
  now: string;
  amberAtPercent: number;
  rows: BoardRow[];
}

const POLL_MS = 15_000;

const colours = {
  green: "border-l-primary",
  amber: "border-l-amber-500 bg-amber-50",
  red: "border-l-destructive bg-red-50",
};
const textColours = { green: "text-primary", amber: "text-amber-800", red: "text-destructive" };

/** 75 seconds is "1:15", 2 hours is "2:00:00". */
function duration(ms: number): string {
  const total = Math.floor(Math.abs(ms) / 1000);
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

interface BoardProps {
  initial: BoardData;
  payers: { id: string; name: string }[];
  queryReasons: Record<string, string>;
}

export function DeadlineBoard({ initial, payers, queryReasons }: BoardProps) {
  const t = useTranslations();
  const locale = useLocale();
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => Date.parse(initial.now));
  const [stale, setStale] = useState(false);
  const [payerId, setPayerId] = useState("");
  // Countdowns follow the server's clock, so a desk PC with a wrong clock still shows the truth.
  const offset = useRef(0);

  useEffect(() => {
    let active = true;
    offset.current = Date.parse(initial.now) - Date.now();
    const poll = async () => {
      try {
        const response = await fetch("/api/board", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (response.status === 401 || response.status === 403) return window.location.assign("/login");
        if (!response.ok) throw new Error(`Board answered ${response.status}`);
        const next: BoardData = await response.json();
        if (!active) return;
        offset.current = Date.parse(next.now) - Date.now();
        setData(next);
        setStale(false);
      } catch (error) {
        console.error("Board did not update", error);
        if (active) setStale(true);
      }
    };
    // Straight away too: the page may have come from the browser's cache.
    void poll();
    const polling = setInterval(poll, POLL_MS);
    const ticking = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => {
      active = false;
      clearInterval(polling);
      clearInterval(ticking);
    };
  }, [initial.now]);

  const rows = data.rows.filter((row) => !payerId || row.payerId === payerId);

  return (
    <div className="flex flex-col gap-3">
      <Select value={payerId} onChange={(e) => setPayerId(e.target.value)} aria-label={t("fields.payerId")}>
        <option value="">{t("board.allPayers")}</option>
        {payers.map((payer) => (
          <option key={payer.id} value={payer.id}>
            {payer.name}
          </option>
        ))}
      </Select>
      <p className={cn("text-sm", stale ? "font-semibold text-destructive" : "text-muted-foreground")} role="status">
        {t(stale ? "board.stale" : "board.updated", { time: formatTime(new Date(data.now), locale) })}
      </p>
      {rows.length === 0 && <p className="text-muted-foreground">{t("board.none")}</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => {
          const remaining = row.deadline ? Date.parse(row.deadline) - now : row.remainingMs;
          const allowed = row.minutes * 60_000;
          const level = levelFor(allowed - remaining, allowed, data.amberAtPercent);
          const key = row.paused ? "paused" : level === "red" ? "overdue" : level === "amber" ? "dueSoon" : "left";
          return (
            <li key={row.id} data-level={level}>
              <Link href={`/claims/${row.id}`} className={cn("flex justify-between gap-3 rounded-md border border-l-8 p-3", colours[level])}>
                <span className="min-w-0">
                  <span className="block font-semibold">
                    {row.claimNo} · {row.patientName}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {row.payerName} · {t(`stages.${row.stage}`)}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {row.deadline
                      ? t("board.due", { time: formatTime(new Date(row.deadline), locale) })
                      : (row.queryCode && queryReasons[row.queryCode]) || t("board.answerQuery")}
                  </span>
                </span>
                <span className={cn("shrink-0 text-right font-semibold", textColours[level])}>
                  <span className="block font-mono text-xl tabular-nums">{duration(remaining)}</span>
                  <span className="block text-xs">{t(`board.${key}`)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
