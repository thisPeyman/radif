import { addDays, addMonths, differenceInCalendarDays, format, startOfMonth, subMonths } from "date-fns-jalali";
import { ChevronLeft, ChevronRight, LoaderCircle, Package } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NavLink } from "react-router";
import { ErrorNotice } from "../components";
import { api, persianNumber, todayISO, type Shop } from "../shared";

type ShopReport = {
  orderCount: number;
  confirmedOrderCount: number;
  confirmedOrderValue: number;
  averageOrderValue: number;
  statusCounts: Record<string, number>;
  topProducts: { id: number; name: string; quantity: number }[];
};

function dateFromISO(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function dateToISO(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function jalaliMonth(value: Date) {
  return `${format(value, "LLLL")} ${persianNumber(format(value, "yyyy"))}`;
}

function reportPeriods(month: Date) {
  const today = dateFromISO(todayISO());
  const currentMonth = startOfMonth(today);
  const selectedFrom = startOfMonth(month);
  const isCurrent = format(selectedFrom, "yyyy-MM") === format(currentMonth, "yyyy-MM");
  const selectedTo = isCurrent ? addDays(today, 1) : addMonths(selectedFrom, 1);
  const previousFrom = subMonths(selectedFrom, 1);
  const matchingPreviousTo = addDays(previousFrom, differenceInCalendarDays(selectedTo, selectedFrom));
  const previousTo = isCurrent && matchingPreviousTo < selectedFrom ? matchingPreviousTo : selectedFrom;
  return { selectedFrom, selectedTo, previousFrom, previousTo, isCurrent };
}

function reportPath(shopID: number, from: Date, to: Date) {
  return `/api/shops/${shopID}/report?from=${dateToISO(from)}&to=${dateToISO(to)}`;
}

function MetricDelta({ current, previous, points = false }: { current: number; previous: number; points?: boolean }) {
  if (previous === 0) {
    return <span className="text-[.7rem] font-bold text-ink/55">{current === 0 ? "بدون تغییر" : "ماه قبل سفارشی نبود"}</span>;
  }
  const change = points ? current - previous : ((current - previous) / previous) * 100;
  const rounded = points ? Number(Math.abs(change).toFixed(1)) : Math.round(Math.abs(change));
  if (rounded === 0) return <span className="text-[.7rem] font-bold text-ink/55">بدون تغییر نسبت به ماه قبل</span>;
  return (
    <span className={`text-[.7rem] font-black ${change > 0 ? "text-teal" : "text-error"}`}>
      {change > 0 ? "افزایش" : "کاهش"} {persianNumber(rounded)} {points ? "واحد درصد" : "٪"}
    </span>
  );
}

export default function ReportPage({ shop }: { shop: Shop }) {
  const [month, setMonth] = useState(() => startOfMonth(dateFromISO(todayISO())));
  const [reports, setReports] = useState<{ selected: ShopReport; previous: ShopReport }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const periods = useMemo(() => reportPeriods(month), [month]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setReports(undefined);
    Promise.all([
      api<ShopReport>(reportPath(shop.id, periods.selectedFrom, periods.selectedTo), { signal: controller.signal }),
      api<ShopReport>(reportPath(shop.id, periods.previousFrom, periods.previousTo), { signal: controller.signal }),
    ])
      .then(([selected, previous]) => setReports({ selected, previous }))
      .catch((reason) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setError(reason instanceof Error ? reason.message : "گزارش دریافت نشد.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [periods, reload, shop.id]);

  const selected = reports?.selected;
  const previous = reports?.previous;
  const confirmationRate = selected?.orderCount ? selected.confirmedOrderCount / selected.orderCount * 100 : 0;
  const previousConfirmationRate = previous?.orderCount ? previous.confirmedOrderCount / previous.orderCount * 100 : 0;
  const pendingCount = selected ? (selected.statusCounts.waiting_info ?? 0) + (selected.statusCounts.waiting_payment ?? 0) : 0;
  const outcomes = selected ? [
    { label: "تأییدشده", count: selected.confirmedOrderCount, color: "bg-teal" },
    { label: "در انتظار", count: pendingCount, color: "bg-saffron" },
    { label: "لغوشده", count: selected.statusCounts.cancelled ?? 0, color: "bg-error" },
  ] : [];

  return (
    <section className="page-content pb-8">
      <p className="page-kicker">{shop.name}</p>
      <h1 className="page-title">گزارش ماهانه</h1>
      <p className="mt-1 text-sm font-bold text-ink/60">فروش‌های ثبت‌شده در ردیف، ماه به ماه</p>

      <article className="mt-6 overflow-hidden rounded-[1.75rem] border border-ink/15 bg-white shadow-[0_16px_45px_rgb(24_59_78_/_0.09)]" aria-busy={loading}>
        <div className="grid grid-cols-[3rem_1fr_3rem] items-center border-b border-dashed border-ink/25 bg-ledger/45 p-2.5">
          <button
            className="grid size-12 place-items-center rounded-2xl text-ink transition hover:bg-white focus-visible:outline-2 focus-visible:outline-teal"
            type="button"
            onClick={() => setMonth((value) => subMonths(value, 1))}
            aria-label="ماه قبل"
            disabled={loading}
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
          <div className="text-center">
            <p className="text-[.65rem] font-black tracking-[.12em] text-teal">دفتر فروش</p>
            <h2 className="mt-0.5 text-lg font-black">{jalaliMonth(month)}</h2>
            {periods.isCurrent && <p className="text-[.65rem] font-bold text-ink/55">تا پایان امروز</p>}
          </div>
          <button
            className="grid size-12 place-items-center rounded-2xl text-ink transition hover:bg-white focus-visible:outline-2 focus-visible:outline-teal disabled:opacity-25"
            type="button"
            onClick={() => setMonth((value) => addMonths(value, 1))}
            aria-label="ماه بعد"
            disabled={loading || periods.isCurrent}
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
        </div>

        {loading && <div className="grid min-h-72 place-items-center"><LoaderCircle className="size-7 animate-spin text-teal" aria-label="در حال دریافت گزارش" /></div>}
        {!loading && error && <div className="p-5"><ErrorNotice retry={() => setReload((value) => value + 1)}>{error}</ErrorNotice></div>}

        {!loading && !error && selected?.orderCount === 0 && (
          <div className="px-6 py-10 text-center">
            <p className="text-lg font-black">در این ماه سفارشی ثبت نشده</p>
            <p className="mt-2 text-sm leading-7 text-ink/60">با دکمه‌های بالا ماه دیگری را بررسی کنید.</p>
            {periods.isCurrent && <NavLink className="primary-button mt-6 w-full" to="/orders/new">ثبت سفارش جدید</NavLink>}
          </div>
        )}

        {!loading && !error && selected && previous && selected.orderCount > 0 && (
          <>
            <div className="px-5 pt-6 pb-2">
              <p className="text-xs font-black text-ink/55">ارزش سفارش‌های تأییدشده</p>
              <p className="mt-2 text-[2rem] font-black leading-tight tracking-tight">
                {persianNumber(selected.confirmedOrderValue)} <span className="text-sm text-ink/60">تومان</span>
              </p>
              <div className="mt-3"><MetricDelta current={selected.confirmedOrderValue} previous={previous.confirmedOrderValue} /></div>
              <p className="mt-2 text-[.68rem] font-bold text-ink/45">
                {periods.isCurrent ? `در مقایسه با همین بازه از ${jalaliMonth(periods.previousFrom)}` : `در مقایسه با ${jalaliMonth(periods.previousFrom)}`}
              </p>
            </div>

            <dl className="mx-5 mt-3 divide-y divide-ledger border-y border-ledger">
              <div className="grid min-h-20 grid-cols-[1fr_auto] items-center gap-4 py-3">
                <dt><p className="text-sm font-black">سفارش تأییدشده</p><MetricDelta current={selected.confirmedOrderCount} previous={previous.confirmedOrderCount} /></dt>
                <dd className="text-2xl font-black">{persianNumber(selected.confirmedOrderCount)}</dd>
              </div>
              <div className="grid min-h-20 grid-cols-[1fr_auto] items-center gap-4 py-3">
                <dt><p className="text-sm font-black">میانگین ارزش سفارش</p><MetricDelta current={selected.averageOrderValue} previous={previous.averageOrderValue} /></dt>
                <dd className="text-left"><span className="block text-xl font-black">{persianNumber(selected.averageOrderValue)}</span><span className="text-[.65rem] font-bold text-ink/55">تومان</span></dd>
              </div>
              <div className="grid min-h-20 grid-cols-[1fr_auto] items-center gap-4 py-3">
                <dt><p className="text-sm font-black">نرخ تأیید سفارش‌ها</p><MetricDelta current={confirmationRate} previous={previousConfirmationRate} points /></dt>
                <dd className="text-2xl font-black">{persianNumber(Math.round(confirmationRate))}٪</dd>
              </div>
            </dl>

            <div className="p-5 pt-6">
              <div className="flex h-2.5 overflow-hidden rounded-full bg-ledger" aria-hidden="true">
                {outcomes.map((outcome) => <span className={outcome.color} key={outcome.label} style={{ width: `${outcome.count / selected.orderCount * 100}%` }} />)}
              </div>
              <ul className="mt-4 grid grid-cols-3 gap-2">
                {outcomes.map((outcome) => (
                  <li key={outcome.label}>
                    <span className={`mb-2 block size-2 rounded-full ${outcome.color}`} aria-hidden="true" />
                    <span className="block text-[.67rem] font-bold text-ink/55">{outcome.label}</span>
                    <span className="mt-0.5 block text-sm font-black">{persianNumber(outcome.count)} <span className="text-[.65rem] text-ink/45">سفارش</span></span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </article>

      {!loading && !error && selected && selected.orderCount > 0 && (
        <section className="mt-8" aria-labelledby="top-products-title">
          <div className="flex items-center justify-between gap-4 border-b border-ink/15 pb-3">
            <div>
              <p className="text-[.65rem] font-black tracking-[.1em] text-teal">محصول‌های این ماه</p>
              <h2 className="mt-1 text-lg font-black" id="top-products-title">پرفروش‌ها بر اساس تعداد</h2>
            </div>
            <Package className="size-5 text-teal" aria-hidden="true" />
          </div>
          {selected.topProducts.length === 0 ? (
            <p className="py-6 text-sm leading-7 text-ink/60">هنوز سفارش تأییدشده‌ای برای رتبه‌بندی محصول‌ها وجود ندارد.</p>
          ) : (
            <ol className="divide-y divide-ledger">
              {selected.topProducts.map((product, index) => (
                <li className="grid min-h-16 grid-cols-[2rem_1fr_auto] items-center gap-3" key={product.id}>
                  <span className="font-black text-saffron">{persianNumber(index + 1).padStart(2, "۰")}</span>
                  <span className="min-w-0 truncate text-sm font-black">{product.name}</span>
                  <span className="text-xs font-black text-teal">{persianNumber(product.quantity)} عدد</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </section>
  );
}
