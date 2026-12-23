"use client";

import { FileSearch, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "@/components/ui/Dialog";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/cn";
import { useFeatures } from "@/lib/features";
import { useT } from "@/lib/i18n";
import { labelText, QUICK_ACTIONS, routesFor } from "@/lib/nav";
import { formatDate } from "@/lib/records";
import { hitTarget, MIN_SEARCH, type SearchResult } from "@/lib/search";

interface Item {
  id: string;
  href: string;
  text: string;
  /** Shown at the right: page, shortcut, or what kind of health entry it is. */
  kind: string;
  extra?: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  words: string;
}

/**
 * Command palette (Ctrl/Cmd+K). It finds pages, shortcuts to pages and, when the server has search
 * switched on, entries in the person's own health data. Nothing in it changes anything: each
 * result only navigates. Pages stay on top, so Enter never changes its target when data arrives.
 */
export function SearchCommand() {
  const { t } = useT();
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [mac, setMac] = useState(false);
  const id = useId();

  useEffect(() => setMac(/mac|iphone|ipad/i.test(navigator.platform)), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const features = useFeatures();
  const items = useMemo<Item[]>(() => {
    const pages = routesFor(user?.role === "admin", features).map((r) => ({ id: `p-${r.href}`, href: r.href, text: labelText(r.label, t), kind: t("shell.search.page"), icon: r.icon, words: r.keywords?.join(" ") ?? "" }));
    const actions = QUICK_ACTIONS.map((a) => ({ id: `a-${a.id}`, href: a.href, text: t(a.label), kind: t("shell.search.action"), icon: a.icon, words: a.keywords.join(" ") }));
    return [...actions, ...pages];
  }, [t, user?.role, features]);

  const q = query.trim().toLowerCase();
  const wanted = features.search && open && q.length >= MIN_SEARCH ? q : null;
  const [found, setFound] = useState<{ q: string; result: SearchResult | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const timer = setTimeout(() => {
      api<SearchResult>("/search", { method: "POST", body: { q: wanted } })
        .then((result) => current && setFound({ q: wanted, result }))
        .catch(() => current && setFound({ q: wanted, result: null }));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [wanted]);

  // Only the answer to what is typed now is shown, never an older one.
  const answer = wanted && found?.q === wanted ? found : null;
  const searching = wanted !== null && answer === null;
  const failed = answer !== null && answer.result === null;
  const hits = (answer?.result?.items ?? []).flatMap<Item>((h) => {
    const target = hitTarget(h);
    if (!target) return [];
    const extra = [h.detail, h.day && formatDate(h.day), h.snippet].filter(Boolean).join(" · ");
    return [{ id: `h-${h.type}-${h.id}`, href: target.href(h.id), text: h.title || t("search.noname"), kind: t(target.label), icon: FileSearch, words: "", extra }];
  });
  const total = Object.values(answer?.result?.totals ?? {}).reduce((a, b) => a + b, 0);
  const matches = q ? items.filter((i) => `${i.text} ${i.words}`.toLowerCase().includes(q)) : items;
  const results = [...matches, ...hits];
  const title = features.search ? t("search.title") : t("shell.search.title");

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };
  const go = (item: Item | undefined) => {
    if (!item) return;
    close();
    router.push(item.href);
  };

  function onKeyDown(e: React.KeyboardEvent) {
    if (results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[active]);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("shell.search")}
        aria-keyshortcuts="Control+K Meta+K"
        className="inline-flex min-h-control min-w-[44px] items-center justify-center gap-2 rounded-lg border border-line bg-surface px-2 text-sm text-ink-soft hover:bg-mint-100 lg:min-w-[12rem] lg:justify-start lg:px-3"
      >
        <Search className="h-5 w-5 shrink-0" aria-hidden />
        <span className="hidden lg:inline">{t("shell.search")}</span>
        <kbd className="ml-auto hidden rounded border border-line px-1.5 text-xs lg:inline">{mac ? "⌘K" : "Ctrl K"}</kbd>
      </button>

      {/* At page level: inside the top bar it would lie under the phone menu at the bottom. */}
      {open && createPortal(
        <Dialog open onClose={close} title={title} className="max-w-lg">
          <input
            role="combobox"
            aria-expanded
            aria-autocomplete="list"
            aria-controls={`${id}-list`}
            aria-activedescendant={results.length ? `${id}-o${active}` : undefined}
            aria-label={title}
            value={query}
            placeholder={features.search ? t("search.placeholder") : t("shell.search.placeholder")}
            maxLength={100}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="min-h-control w-full rounded-control border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-soft/70"
          />
          <p className="mt-2 text-xs text-ink-soft">{features.search ? t("search.hint") : t("shell.search.hint")}</p>
          <p role="status" className="sr-only">
            {searching ? t("search.busy") : t("shell.search.count", { count: results.length })}
          </p>
          {searching && <p aria-hidden className="mt-2 text-sm text-ink-soft">{t("search.busy")}</p>}
          {failed && <p role="alert" className="mt-2 text-sm font-medium text-danger-700">{t("search.failed")}</p>}
          {results.length === 0 ? (
            !searching && !failed && <p className="py-4 text-sm text-ink-soft">{features.search ? t("search.empty") : t("shell.search.empty")}</p>
          ) : (
            <ul id={`${id}-list`} role="listbox" aria-label={title} className="mt-2 max-h-72 overflow-y-auto">
              {results.map((r, i) => (
                <li
                  key={r.id}
                  id={`${id}-o${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r)}
                  className={cn("flex min-h-control cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 text-sm", i === active ? "bg-mint-100 text-teal-700" : "text-ink")}
                >
                  <r.icon className="h-5 w-5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 break-words">
                    {r.text}
                    {r.extra && <span className="line-clamp-2 text-xs text-ink-soft">{r.extra}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-ink-soft">{r.kind}</span>
                </li>
              ))}
            </ul>
          )}
          {total > hits.length && hits.length > 0 && <p className="mt-2 text-xs text-ink-soft tnum">{t("search.more", { shown: hits.length, total })}</p>}
        </Dialog>,
        document.body,
      )}
    </>
  );
}
