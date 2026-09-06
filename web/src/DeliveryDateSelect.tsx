import { DayPicker } from "@daypicker/persian";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useState } from "react";
import { persianDate, persianNumber, todayISO } from "./shared";

function dateFromISO(value: string) {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function dateToISO(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function DeliveryDateSelect({ id, value, onChange, workDays = 0, onWorkDayPick, invalid, describedBy, allowPast = false }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  workDays?: number;
  onWorkDayPick?: (count: number) => void;
  invalid?: boolean;
  describedBy?: string;
  allowPast?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = dateFromISO(value);
  const today = dateFromISO(todayISO())!;
  const endMonth = new Date(today);
  endMonth.setFullYear(endMonth.getFullYear() + 2);

  function pickWorkDays(count: number) {
    onWorkDayPick?.(count);
    setOpen(false);
  }

  return (
    <div>
      <button
        id={id}
        className="field flex items-center justify-between gap-3 text-right font-bold"
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-controls={`${id}-calendar`}
        aria-describedby={describedBy}
        aria-expanded={open}
        aria-invalid={invalid}
      >
        <span className={selected ? "text-ink" : "text-ink/60"} aria-live="polite">{selected ? persianDate(value) : "انتخاب تاریخ از تقویم"}</span>
        <CalendarDays className="size-5 shrink-0 text-teal" aria-hidden="true" />
      </button>
      {onWorkDayPick && <div className="mt-3 rounded-2xl bg-ledger/45 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-bold text-ink/75" htmlFor={`${id}-work-days`}>یا تعداد روز کاری از امروز</label>
          <span className="relative">
            <select
              id={`${id}-work-days`}
              className="min-h-11 appearance-none rounded-xl border border-ink/15 bg-white py-2 pr-3 pl-9 text-sm font-bold text-teal"
              value={workDays}
              onChange={(event) => pickWorkDays(Number(event.target.value))}
              aria-describedby={`${id}-work-days-help`}
            >
              <option value={0} disabled>انتخاب تعداد</option>
              {Array.from({ length: 30 }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{persianNumber(count)} روز کاری</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-teal" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label="انتخاب سریع روز کاری">
          {[3, 7, 14, 30].map((count) => <button
            key={count}
            type="button"
            aria-pressed={workDays === count}
            aria-label={`${persianNumber(count)} روز کاری`}
            className={`min-h-11 rounded-xl border text-sm font-bold transition-colors ${workDays === count ? "border-teal bg-teal text-white" : "border-ink/10 bg-white text-ink hover:border-teal/50"}`}
            onClick={() => pickWorkDays(count)}
          >{persianNumber(count)} روز</button>)}
        </div>
        <p id={`${id}-work-days-help`} className="mt-2 text-[11px] leading-6 text-ink/65">پنجشنبه، جمعه و تعطیلات رسمی محاسبه نمی‌شوند.</p>
      </div>}
      {open && (
        <div id={`${id}-calendar`} className="delivery-calendar mt-2 rounded-2xl border border-ledger bg-white p-3 shadow-sm" role="region" aria-label="تقویم تاریخ تحویل">
          <DayPicker
            mode="single"
            captionLayout={allowPast ? "dropdown" : "label"}
            navLayout="after"
            selected={selected}
            defaultMonth={selected ?? today}
            startMonth={allowPast ? undefined : today}
            endMonth={endMonth}
            disabled={allowPast ? undefined : { before: today }}
            onSelect={(day) => {
              if (!day) return;
              onChange(dateToISO(day));
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
