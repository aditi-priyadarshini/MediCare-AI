import { BellRing, Check, FileText, HeartHandshake, House, LayoutGrid, MessageSquare, PackageOpen, Pill, ScanLine, TestTube, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

/** Pictures of the app with made-up data. Decorative: the text beside the phone says the same. */
const Row = ({ time, name, done }: { time: string; name: string; done?: boolean }) => (
  <div className="flex items-center gap-3 rounded-lg bg-sunken p-3">
    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", done ? "bg-teal-700 text-white" : "border-2 border-line-strong")}>
      {done && <Check className="h-4 w-4" strokeWidth={3} />}
    </span>
    <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{name}</span>
    <span className="text-xs text-ink-soft tnum">{time}</span>
  </div>
);

function Ring({ value }: { value: number }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="relative h-24 w-24">
      <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90" fill="none" strokeWidth="9" strokeLinecap="round">
        <circle cx="42" cy="42" r={r} className="stroke-white/20" />
        <circle cx="42" cy="42" r={r} className="stroke-teal-500" strokeDasharray={c} strokeDashoffset={c * (1 - value / 3)} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-2xl font-semibold text-white">{value}<span className="text-sm text-white/75">/3</span></span>
    </div>
  );
}

const Note = ({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) => (
  <p className="flex items-center gap-3 rounded-lg bg-amber-100 p-3 text-sm font-medium text-ink"><Icon className="h-4 w-4 shrink-0 text-amber-600" /> {children}</p>
);

const TABS = [House, FileText, Pill, MessageSquare, LayoutGrid];

const Doses = ({ taken }: { taken: number }) => (
  <div className="space-y-2.5">
    {[["8:00 am", "Morning tablet"], ["2:00 pm", "After lunch"], ["9:00 pm", "Night tablet"]].map(([time, name], i) => <Row key={time} time={time!} name={name!} done={i < taken} />)}
  </div>
);

const Today = () => (
  <>
    <div className="flex items-center justify-between rounded-card bg-brand-900 p-4 text-white">
      <div><p className="text-xl font-semibold">Today</p><p className="mt-1 text-sm text-white/80">2 doses to go</p></div>
      <Ring value={1} />
    </div>
    <Doses taken={1} />
    <Note icon={PackageOpen}>4 days of tablets left</Note>
  </>
);

const Reminder = () => (
  <>
    <div className="rounded-card border border-line bg-surface p-4 shadow-2">
      <p className="flex items-center gap-2 text-xs font-medium text-ink-soft"><BellRing className="bell h-4 w-4 text-teal-700" /> MediCare AI <span className="ml-auto">now</span></p>
      <p className="mt-2 text-lg font-semibold text-ink">Time for a medicine</p>
      <div className="mt-4 grid grid-cols-2 gap-2 text-center text-sm font-semibold">
        <span className="rounded-control bg-teal-700 py-2.5 text-white">Taken</span>
        <span className="rounded-control border border-line-strong py-2.5 text-ink">Skip</span>
      </div>
    </div>
    <Doses taken={0} />
    <Note icon={Check}>Only your tap marks a dose</Note>
  </>
);

/** A block pattern that looks like a pack code. It is not a readable one. */
const CELLS = Array.from({ length: 144 }, (_, i) => {
  const x = i % 12, y = Math.floor(i / 12);
  return x === 0 || y === 11 || (y === 0 && x % 2 === 0) || (x === 11 && y % 2 === 1) || (x * 7 + y * 11 + x * y) % 5 < 2;
});
const Scan = () => (
  <>
    <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-card bg-brand-950">
      <div className="grid w-1/2 -rotate-6 grid-cols-12 rounded-sm bg-white p-2.5">
        {CELLS.map((on, i) => <span key={i} className={cn("aspect-square", on && "bg-black")} />)}
      </div>
      <span className="absolute inset-[14%] rounded-xl border-[3px] border-teal-500 [mask:conic-gradient(#000_0_0)_0_0/28%_28%_no-repeat,conic-gradient(#000_0_0)_100%_0/28%_28%_no-repeat,conic-gradient(#000_0_0)_0_100%/28%_28%_no-repeat,conic-gradient(#000_0_0)_100%_100%/28%_28%_no-repeat]" />
      <span className="scan-line absolute inset-x-[14%] top-[14%] h-0.5 bg-teal-500 shadow-[0_0_18px_4px_var(--teal-500)]" />
    </div>
    <div className="rounded-lg bg-mint-100 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-teal-700"><ScanLine className="h-4 w-4" /> Code read</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-ink-soft">Expires</dt><dd className="font-semibold text-ink">Aug 2028</dd></div>
        <div><dt className="text-ink-soft">Batch</dt><dd className="font-semibold text-ink">EX1234</dd></div>
      </dl>
    </div>
  </>
);

const Report = () => (
  <>
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-lg font-semibold text-ink">HbA1c</p>
      <p className="text-sm text-ink-soft">Three reports, one line</p>
      <svg viewBox="0 0 240 150" className="mt-4 w-full" fill="none">
        <rect y="88" width="240" height="46" rx="8" className="fill-mint-200" />
        <path d="M14 30 C 60 34, 80 66, 120 70 S 190 100, 226 104" className="draw stroke-teal-700" strokeWidth="5" strokeLinecap="round" pathLength={1} />
        {[[14, 30], [120, 70], [226, 104]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="7" className="fill-surface stroke-teal-700" strokeWidth="4" />)}
      </svg>
      <p className="mt-2 text-xs text-ink-soft">Shaded: the range on your own report</p>
    </div>
    <div className="space-y-2.5">
      {([["Blood test", TestTube], ["Prescription", FileText]] as const).map(([n, Icon]) => <div key={n} className="flex items-center gap-3 rounded-lg bg-sunken p-3 text-sm font-semibold text-ink"><span className="flex h-8 w-8 items-center justify-center rounded-control bg-mint-200 text-brand-900"><Icon className="h-4 w-4" /></span> {n}</div>)}
    </div>
  </>
);

const Family = () => (
  <>
    <div className="flex items-center justify-between rounded-card bg-brand-900 p-4 text-white">
      <div><p className="text-xl font-semibold">All done</p><p className="mt-1 text-sm text-white/80">3 of 3 taken</p></div>
      <Ring value={3} />
    </div>
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="flex items-center gap-2 font-semibold text-ink"><HeartHandshake className="h-5 w-5 text-teal-700" /> Your daughter can see</p>
      {[["Doses", true], ["Medicines", true], ["Reports", false]].map(([n, on]) => (
        <p key={String(n)} className="mt-3 flex items-center justify-between text-sm text-ink">{n}
          <span className={cn("flex h-6 w-11 items-center rounded-full p-0.5", on ? "justify-end bg-teal-700" : "bg-line-strong")}><span className="h-5 w-5 rounded-full bg-white" /></span>
        </p>
      ))}
    </div>
    <Doses taken={3} />
  </>
);

export const SCREENS = [
  { clock: "9:41", tab: 0, body: <Today /> },
  { clock: "8:00", tab: 2, body: <Reminder /> },
  { clock: "11:30", tab: 4, body: <Scan /> },
  { clock: "4:00", tab: 1, body: <Report /> },
  { clock: "9:00", tab: 4, body: <Family /> },
];

/** Shows one screen; the others wait underneath, so changing is only a fade. */
export function Phone({ step, only = false, className }: { step: number; only?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn("day relative h-[600px] w-[292px] rounded-[46px] border border-white/20 bg-[#05100f] p-2.5 shadow-[0_40px_90px_-20px_rgb(0_0_0/0.7),inset_0_0_0_2px_rgb(255_255_255/0.08)]", className)}>
      <div className="relative h-full overflow-hidden rounded-[37px] bg-canvas">
        <span className="absolute left-1/2 top-2.5 z-10 h-6 w-20 -translate-x-1/2 rounded-full bg-[#05100f]" />
        {SCREENS.map((s, i) => (only && i !== step ? null : (
          <div key={s.clock} data-on={i === step || undefined} className={cn("phone-screen absolute inset-0 flex flex-col gap-3.5 px-4 pb-5 pt-3 transition-[opacity,transform] duration-500 ease-out", i === step ? "opacity-100" : i < step ? "-translate-y-6 opacity-0" : "translate-y-6 opacity-0")}>
            <div className="mb-3 flex justify-between px-3 text-xs font-semibold text-ink tnum"><span>{s.clock}</span><span className="font-medium text-ink-soft">Example</span></div>
            {s.body}
            <div className="absolute inset-x-0 bottom-0 flex justify-around rounded-t-xl border-t border-line bg-surface px-3 pb-5 pt-2.5">
              {TABS.map((Icon, t) => <span key={t} className={cn("flex h-8 w-11 items-center justify-center rounded-full", t === s.tab ? "bg-mint-200 text-brand-900" : "text-ink-soft")}><Icon className="h-[18px] w-[18px]" /></span>)}
            </div>
          </div>
        )))}
      </div>
    </div>
  );
}
