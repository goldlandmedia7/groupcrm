interface PageTitleProps {
  title: string;
  subtitle?: string;
}

/** The heading every list page starts with: name, then one line on what it holds. */
export function PageTitle({ title, subtitle }: PageTitleProps) {
  return (
    <div className="mb-2 space-y-1">
      <h1 className="text-xl font-bold tracking-tight md:text-2xl">{title}</h1>
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  );
}
