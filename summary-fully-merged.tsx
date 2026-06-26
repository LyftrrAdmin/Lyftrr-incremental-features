import Link from "next/link";

function LockIcon({ className = "h-12 w-12" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
      />
    </svg>
  );
}

type StageAccent = "cyan" | "purple" | "orange" | "green";

type TrajectoryStage = {
  stage: number;
  accent: StageAccent;
  title: string;
  range: string;
  description: string;
  milestones: number;
};

const STAGES: TrajectoryStage[] = [
  {
    stage: 1,
    accent: "cyan",
    title: "Foundation",
    range: "0-6 months",
    description:
      "Build leadership fundamentals, take on tech lead responsibilities",
    milestones: 3,
  },
  {
    stage: 2,
    accent: "purple",
    title: "Growth",
    range: "6-12 months",
    description: "Lead a small team, ship a major project, develop people management",
    milestones: 4,
  },
  {
    stage: 3,
    accent: "orange",
    title: "Acceleration",
    range: "12-20 months",
    description: "Scale team to 8+, own product roadmap, cross-functional leadership",
    milestones: 3,
  },
  {
    stage: 4,
    accent: "green",
    title: "Arrival",
    range: "20-30 months",
    description: "Transition to EM title, establish management style, build hiring",
    milestones: 2,
  },
];

function stageAccentClasses(accent: StageAccent): { border: string; label: string } {
  switch (accent) {
    case "cyan":
      return { border: "border-t-accent-cyan", label: "text-accent-cyan" };
    case "purple":
      return { border: "border-t-accent-purple", label: "text-accent-purple" };
    case "orange":
      return { border: "border-t-orange-400", label: "text-orange-400" };
    case "green":
      return { border: "border-t-accent-green", label: "text-accent-green" };
    default:
      return { border: "border-t-accent-cyan", label: "text-accent-cyan" };
  }
}

function StageCard({ item }: { item: TrajectoryStage }) {
  const { border, label } = stageAccentClasses(item.accent);
  return (
    <article
      className={`box-border flex h-[160px] w-[316px] max-w-full shrink-0 flex-col overflow-hidden rounded-[16px] border border-white/10 bg-[#2D2D30] p-3 pt-4 ${border} border-t-4`}
    >
      <p className={`font-[family-name:var(--font-body)] text-[10px] font-bold uppercase tracking-widest ${label}`}>
        Stage {item.stage}
      </p>
      <h3 className="mt-1 font-[family-name:var(--font-body)] text-[15px] font-semibold leading-tight text-[#FFFFFF]">
        {item.title}
      </h3>
      <p className="mt-0.5 font-[family-name:var(--font-body)] text-[11px] text-[#888888]">{item.range}</p>
      <p className="mt-1.5 line-clamp-2 min-h-0 flex-1 font-[family-name:var(--font-body)] text-[12px] leading-snug text-[#AAAAAA]">
        {item.description}
      </p>
      <p className="mt-auto pt-1 font-[family-name:var(--font-body)] text-[11px] text-[#888888]">
        {item.milestones} milestones
      </p>
    </article>
  );
}

export default function TrajectorySummaryPage() {
  return (
    <div className="min-h-screen bg-base px-4 py-8 pb-14 font-[family-name:var(--font-body)] sm:px-6 md:px-[70px]">
      <div className="relative mx-auto w-full max-w-[1344px] space-y-8">
        <div className="relative box-border h-[100px] w-full max-w-[1344px] rounded-[16px] border border-white/15 bg-[#2D2D30]">
          <span className="absolute left-4 top-4 inline-flex rounded-md bg-blue-500 px-2.5 py-1 font-[family-name:var(--font-body)] text-[11px] font-semibold text-white">
            W11
          </span>
        </div>

        <section
          aria-labelledby="trajectory-summary-heading"
          className="rounded-[16px] border border-white/15 bg-[#2D2D30] p-6 md:p-8"
        >
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between md:gap-10">
            <div className="flex shrink-0 flex-col items-start md:min-w-[120px]">
              <p className="font-[family-name:var(--font-body)] text-[42px] font-bold tabular-nums leading-none text-accent-cyan md:text-[48px]">
                94%
              </p>
              <p className="mt-2 font-[family-name:var(--font-body)] text-[13px] text-[#888888]">Match</p>
            </div>
            <div className="min-w-0 flex-1">
              <h1
                id="trajectory-summary-heading"
                className="font-[family-name:var(--font-body)] text-[22px] font-bold leading-tight text-[#FFFFFF] md:text-[26px]"
              >
                Engineering Manager (Product)
              </h1>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-[family-name:var(--font-body)] text-[13px] text-[#888888]">
                <span>
                  ROI: <span className="font-semibold text-accent-cyan">3.2x</span>
                </span>
                <span>Salary: Rs 35-50 LPA</span>
                <span>Timeline: 2-3 years</span>
                <span>Skill gaps: 4</span>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="trajectory-stages-heading" className="space-y-4">
          <h2
            id="trajectory-stages-heading"
            className="font-[family-name:var(--font-body)] text-[18px] font-semibold text-[#FFFFFF]"
          >
            Trajectory Stages
          </h2>
          <div className="flex flex-wrap gap-4">
            {STAGES.map((s) => (
              <StageCard key={s.stage} item={s} />
            ))}
          </div>
        </section>

        <section aria-labelledby="detailed-insights-heading" className="space-y-4">
          <h2
            id="detailed-insights-heading"
            className="font-[family-name:var(--font-body)] text-[18px] font-semibold text-[#FFFFFF]"
          >
            Detailed Insights
          </h2>
          <div className="relative overflow-hidden rounded-[16px] border border-white/10 bg-[#2D2D30]">
            <div
              className="pointer-events-none grid gap-8 p-6 opacity-40 blur-[0.9px] sm:grid-cols-2 md:p-8"
              aria-hidden
            >
              <div>
                <p className="mb-3 font-[family-name:var(--font-body)] text-[15px] font-semibold text-[#FFFFFF]">
                  Skill Gap Analysis
                </p>
                <ul className="space-y-2 font-[family-name:var(--font-body)] text-[13px] text-[#AAAAAA]">
                  <li>Stakeholder communication</li>
                  <li>Hiring &amp; performance reviews</li>
                  <li>Roadmap prioritization</li>
                </ul>
              </div>
              <div>
                <p className="mb-3 font-[family-name:var(--font-body)] text-[15px] font-semibold text-[#FFFFFF]">
                  Year-by-Year ROI
                </p>
                <ul className="space-y-2 font-[family-name:var(--font-body)] text-[13px] text-[#AAAAAA]">
                  <li>Year 1: baseline uplift</li>
                  <li>Year 2: leadership comp band</li>
                  <li>Year 3: EM-equivalent trajectory</li>
                </ul>
              </div>
            </div>
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/45 px-6 text-center backdrop-blur-[0.9px]"
              role="region"
              aria-label="Premium content locked"
            >
              <LockIcon className="h-11 w-11 text-accent-gold" />
              <p className="max-w-sm font-[family-name:var(--font-body)] text-[15px] font-medium leading-snug text-[#FFFFFF]">
                Upgrade to unlock detailed skill gaps and ROI projections
              </p>
            </div>
          </div>
        </section>

        <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row sm:flex-wrap">
          <Link
            href="/upgrade"
            className="inline-flex h-11 w-full min-w-[160px] items-center justify-center rounded-[8px] bg-accent-cyan px-6 font-[family-name:var(--font-body)] text-[14px] font-semibold text-[#1C1C1E] transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan/60 sm:w-auto"
          >
            View Plans
          </Link>
          <Link
            href="/"
            className="inline-flex h-11 w-full min-w-[200px] items-center justify-center rounded-[8px] border border-solid border-[#3A3A3D] bg-transparent px-5 font-[family-name:var(--font-body)] text-[14px] font-semibold text-[#FFFFFF] transition hover:bg-[#252528] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20 sm:w-auto"
          >
            Continue with Discover
          </Link>
          <Link
            href="/trajectory/options"
            className="inline-flex h-11 w-full min-w-[220px] items-center justify-center rounded-[8px] border border-solid border-[#3A3A3D] bg-transparent px-5 font-[family-name:var(--font-body)] text-[14px] font-semibold text-[#FFFFFF] transition hover:bg-[#252528] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20 sm:w-auto"
          >
            Choose Different Trajectory
          </Link>
        </div>
      </div>
    </div>
  );
}
