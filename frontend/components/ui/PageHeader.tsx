import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
  back,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
  /** The page this one belongs to, as a small link above the title. */
  back?: { href: string; label: string };
  className?: string;
}) {
  return (
    <header className={cn("mb-4 space-y-2 sm:mb-6 lg:mb-8", className)}>
      {breadcrumb}
      {back && (
        <Link href={back.href} className="-mt-2 inline-flex min-h-control items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-h1 text-navy-900">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-ink-soft sm:mt-1.5 sm:text-base">{description}</p>}
        </div>
        {actions && <div className="flex w-full flex-wrap items-center gap-2 max-sm:[&>*]:flex-1 sm:w-auto">{actions}</div>}
      </div>
    </header>
  );
}
