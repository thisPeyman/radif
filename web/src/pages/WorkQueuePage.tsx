import { ArrowLeft, BadgeCheck, ClipboardCheck, LoaderCircle, PackageCheck, Send, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import { ErrorNotice } from "../components";
import { useListOrigin, useListPosition } from "../listNavigation";
import { api, customerFormDeadline, deliveryTiming, persianDate, persianDateTime, persianDigits, persianNumber, type Shop, type WorkQueueItem } from "../shared";

const actionCopy = {
  remind_customer: { title: "یادآوری تکمیل فرم", detail: "فرم مشتری هنوز تکمیل نشده؛ پیام یادآوری را از جزئیات سفارش کپی کنید.", icon: Send },
  review_final_payment: { title: "بررسی پرداخت نهایی", detail: "رسید نهایی را بررسی و تأیید کنید.", icon: BadgeCheck },
  review_initial_payment: { title: "بررسی پرداخت", detail: "رسید پرداخت مشتری را بررسی کنید.", icon: ClipboardCheck },
  start_preparing: { title: "شروع آماده‌سازی", detail: "زمان تحویل رسیده؛ سفارش را برای آماده‌سازی پیگیری کنید.", icon: PackageCheck },
  ship_order: { title: "ثبت ارسال سفارش", detail: "زمان تحویل رسیده؛ ارسال و کد رهگیری را ثبت کنید.", icon: Send },
} satisfies Record<WorkQueueItem["action"], { title: string; detail: string; icon: typeof BadgeCheck }>;

export default function WorkQueuePage({ shop }: { shop: Shop }) {
  const [items, setItems] = useState<WorkQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const listOrigin = useListOrigin("/work");
  useListPosition(!loading && !error);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<{ items: WorkQueueItem[] }>(`/api/shops/${shop.id}/work-queue`, { signal: controller.signal })
      .then((response) => setItems(response.items))
      .catch((reason) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setError(reason instanceof Error ? reason.message : "کارهای امروز دریافت نشد.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload, shop.id]);

  return (
    <section className="page-content pb-8">
      <p className="page-kicker">{shop.name}</p>
      <div className="mt-1 flex items-end justify-between gap-4">
        <div><h1 className="page-title mt-0">کارهای امروز</h1><p className="mt-1 text-sm font-bold text-ink/60">سفارش‌هایی که الان به توجه شما نیاز دارند.</p></div>
        {!loading && !error && <span className="mb-1 shrink-0 rounded-full bg-saffron/15 px-3 py-1 text-sm font-black text-ink">{persianNumber(items.length)} کار</span>}
      </div>

      {loading && <div className="grid min-h-72 place-items-center"><LoaderCircle className="size-7 animate-spin text-teal" aria-label="در حال دریافت کارهای امروز" /></div>}
      {!loading && error && <div className="mt-6"><ErrorNotice retry={() => setReload((value) => value + 1)}>{error}</ErrorNotice></div>}
      {!loading && !error && items.length === 0 && (
        <div className="mt-8 rounded-[1.75rem] border border-teal/20 bg-teal/8 px-6 py-10 text-center">
          <ShieldCheck className="mx-auto size-11 text-teal" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-black">فعلاً کار فوری ندارید</h2>
          <p className="mt-2 text-sm leading-7 text-ink/65">اگر سفارشی نیاز به بررسی یا پیگیری داشته باشد، همین‌جا می‌آید.</p>
          <NavLink className="secondary-button mt-6" to="/orders">مشاهده همه سفارش‌ها</NavLink>
        </div>
      )}
      {!loading && !error && items.length > 0 && <div className="mt-7 space-y-3">
        {items.map((item) => {
          const copy = actionCopy[item.action];
          const Icon = copy.icon;
          const timing = item.action === "start_preparing" || item.action === "ship_order" ? deliveryTiming(item.estimatedDeliveryDate) : undefined;
          const deadline = item.action === "remind_customer" ? customerFormDeadline(item.createdAt) : undefined;
          const deadlinePassed = deadline !== undefined && Date.now() >= new Date(deadline).getTime();
          return <NavLink className="block rounded-[1.5rem] border-r-4 border-saffron bg-white p-4 text-ink no-underline shadow-sm transition hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal" key={item.id} to={`/orders/${item.id}`} state={listOrigin}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="flex items-center gap-2 text-sm font-black"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-saffron/15 text-ink"><Icon className="size-4" aria-hidden="true" /></span>{copy.title}</p>{!deadlinePassed && <p className="mt-2 text-sm leading-6 text-ink/65">{copy.detail}</p>}</div>
              <ArrowLeft className="mt-1 size-5 shrink-0 text-ink/50" aria-hidden="true" />
            </div>
            {deadline && <p className="mt-3 text-xs font-bold leading-6 text-ink/70">{deadlinePassed ? "مهلت تکمیل فرم گذشته است؛ سفارش به‌صورت خودکار لغو می‌شود." : `مهلت تکمیل فرم: ${persianDateTime(deadline)}`}</p>}
            <div className="mt-4 flex items-end justify-between gap-3 border-t border-ledger pt-3">
              <div className="min-w-0"><p className="text-xs font-bold text-ink/55">{item.orderCode.replace(/\d/g, (digit) => persianDigits[Number(digit)])}</p><p className="mt-1 truncate text-sm font-black">{item.productSummary}</p>{item.customerFullName && <p className="mt-1 truncate text-xs font-bold text-ink/60">{item.customerFullName}</p>}</div>
              {timing && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${timing.days < 0 ? "bg-error/10 text-error" : "bg-saffron/15 text-ink"}`}>{timing.label}<span className="sr-only">، تحویل {persianDate(item.estimatedDeliveryDate)}</span></span>}
            </div>
          </NavLink>;
        })}
      </div>}
    </section>
  );
}
