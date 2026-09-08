// Shared 4-up dashboard stat tile — promoted from the page-local pattern that
// originated on dashboard-lifter/page.tsx, with an icon slot added since the
// Figma "Lifter Dashboard" spec pairs each card with a small icon chip.
export function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="dash-mission-gradient-bg flex items-center gap-3 rounded-[30px] border-[0.5px] border-dash-calendar-muted px-5 py-5 shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
      <div className="flex h-[51px] w-[51px] shrink-0 items-center justify-center rounded-full bg-dash-refer-icon-bg">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="truncate font-outfit text-[16px] font-medium text-auth-text">{label}</p>
        <p className="mt-0.5 font-outfit text-[32px] font-medium leading-[40px] text-auth-text">{value}</p>
      </div>
    </div>
  );
}
