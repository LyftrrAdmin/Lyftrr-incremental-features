import Link from "next/link";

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

function stageAccentClasses(accent: StageAccent): { topBar: string; label: string } {
  switch (accent) {
    case "cyan":
      return { topBar: "bg-[#4ECDC4]", label: "text-[#4ECDC4]" };
    case "purple":
      return { topBar: "bg-[#a855f7]", label: "text-[#a855f7]" };
    case "orange":
      return { topBar: "bg-orange-400", label: "text-orange-400" };
    case "green":
      return { topBar: "bg-[#22c55e]", label: "text-[#22c55e]" };
    default:
      return { topBar: "bg-[#4ECDC4]", label: "text-[#4ECDC4]" };
  }
}

function StageCard({ item }: { item: TrajectoryStage }) {
  const { topBar, label } = stageAccentClasses(item.accent);
  return (
    <div className="box-border w-[316px] max-w-full shrink-0">
      <div
        className={`h-[3px] w-full opacity-100 ${topBar}`}
        role="presentation"
        aria-hidden
      />
      <article className="box-border flex h-[160px] w-full flex-col overflow-hidden rounded-[12px] border border-white/10 bg-[#2D2D30] px-4 pb-3 pt-4">
        <p
          className={`m-0 box-border flex h-[13px] w-[45px] shrink-0 items-center whitespace-nowrap font-[family-name:var(--font-body)] text-[11px] font-bold leading-[100%] tracking-normal opacity-100 ${label}`}
        >
          STAGE {item.stage}
        </p>
        <h3 className="m-0 mt-1.5 box-border flex h-[17px] max-w-full shrink-0 items-center overflow-hidden font-[family-name:var(--font-body)] text-[14px] font-semibold leading-[100%] tracking-normal text-[#FFFFFF] opacity-100">
          {item.title}
        </h3>
        <p className="m-0 mt-1 box-border flex h-[15px] max-w-full shrink-0 items-center font-[family-name:var(--font-body)] text-[12px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
          {item.range}
        </p>
        <p className="mt-1.5 line-clamp-2 min-h-0 flex-1 font-[family-name:var(--font-body)] text-[12px] leading-snug text-[#AAAAAA]">
          {item.description}
        </p>
        <p className="mt-auto pt-1 font-[family-name:var(--font-body)] text-[11px] text-[#888888]">
          {item.milestones} milestones
        </p>
      </article>
    </div>
  );
}

export default function TrajectorySummaryPage() {
  return (
    <div className="min-h-screen bg-base px-4 pb-6 pt-6 font-[family-name:var(--font-body)] sm:px-6 md:px-[48px] md:pt-[76px]">
      <div className="relative mx-auto w-full max-w-[1344px] space-y-4">
        <section
          aria-labelledby="trajectory-summary-heading"
          className="box-border flex h-[100px] w-full max-w-[1344px] flex-row items-center gap-4 overflow-hidden rounded-[12px] border border-solid border-[#4ECDC4] bg-[#2D2D30] px-4 opacity-100 sm:gap-8 sm:pr-6 md:pl-6 md:pr-8"
        >
          <div className="flex shrink-0 flex-col justify-center leading-none">
            <p className="m-0 box-border flex h-[58px] w-[106px] shrink-0 items-center overflow-hidden font-[family-name:var(--font-body)] text-[48px] font-bold leading-[100%] tracking-normal text-[#4ECDC4] opacity-100">
              94%
            </p>
            <p className="-mt-1 m-0 box-border flex h-[13px] w-[33px] shrink-0 items-center overflow-hidden font-[family-name:var(--font-body)] text-[11px] font-normal leading-[100%] tracking-normal text-[#888888] opacity-100">
              Match
            </p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
            <h1
              id="trajectory-summary-heading"
              className="truncate px-3 py-0.5 font-[family-name:var(--font-body)] text-[20px] font-bold leading-[100%] tracking-normal text-[#FFFFFF]"
            >
              Engineering Manager (Product)
            </h1>
            <div className="flex max-w-full flex-wrap items-center gap-x-4 gap-y-1 px-3 font-[family-name:var(--font-body)] text-[13px] font-normal leading-[100%] tracking-normal text-[#888888]">
              <span className="shrink-0">
                ROI: <span className="font-semibold text-accent-cyan">3.2x</span>
              </span>
              <span className="shrink-0">Salary: Rs 35-50 LPA</span>
              <span className="shrink-0">Timeline: 2-3 years</span>
              <span className="shrink-0">Skill gaps: 4</span>
            </div>
          </div>
        </section>

        <section aria-labelledby="trajectory-stages-heading" className="pt-3 md:pt-4">
          <h2
            id="trajectory-stages-heading"
            className="m-0 mb-1 box-border flex h-[22px] w-[155px] max-w-full shrink-0 items-center overflow-hidden font-[family-name:var(--font-body)] text-[18px] font-semibold leading-[100%] tracking-normal text-[#FFFFFF] opacity-100 md:mb-1.5"
          >
            Trajectory Stages
          </h2>
          <div className="flex flex-wrap gap-4">
            {STAGES.map((s) => (
              <StageCard key={s.stage} item={s} />
            ))}
          </div>
        </section>

        <section aria-labelledby="detailed-insights-heading" className="pt-2 pb-0 md:pt-3">
          <h2
            id="detailed-insights-heading"
            className="m-0 mb-3 box-border flex h-[22px] w-[147px] max-w-full shrink-0 items-center overflow-hidden font-[family-name:var(--font-body)] text-[18px] font-semibold leading-[100%] tracking-normal text-[#FFFFFF] opacity-100 md:mb-4"
          >
            Detailed Insights
          </h2>
          <div className="relative min-h-[180px] w-full max-w-[1344px] pt-0 pb-0">
            <div
              className="pointer-events-none absolute left-4 top-4 z-0 box-border flex h-[130px] w-[calc(50%-1.5rem)] flex-col overflow-hidden rounded-[12px] border border-white/10 bg-[#2D2D30] px-4 pb-4 pt-4 opacity-50 max-[639px]:inset-x-4 max-[639px]:w-auto"
              aria-hidden
            >
              <p className="mb-2 font-[family-name:var(--font-body)] text-[15px] font-semibold text-[#FFFFFF]">
                Skill Gap Analysis
              </p>
              <ul className="space-y-0.5 font-[family-name:var(--font-body)] text-[13px] leading-snug text-[#AAAAAA]">
                <li>People Management - Critical</li>
                <li>Product Thinking - Important</li>
                <li>Stakeholder Communication - Important</li>
                <li>Budgeting and Planning - Nice to have</li>
              </ul>
            </div>
            <div
              className="pointer-events-none absolute right-4 top-4 z-0 box-border flex h-[130px] w-[calc(50%-1.5rem)] flex-col overflow-hidden rounded-[12px] border border-white/10 bg-[#2D2D30] px-4 pb-4 pt-4 opacity-50 max-[639px]:inset-x-4 max-[639px]:top-[146px] max-[639px]:w-auto"
              aria-hidden
            >
              <p className="mb-2 font-[family-name:var(--font-body)] text-[15px] font-semibold text-[#FFFFFF]">
                Year-by-Year ROI
              </p>
              <ul className="space-y-0.5 font-[family-name:var(--font-body)] text-[13px] leading-snug text-[#AAAAAA]">
                <li>Year 1: Rs 22-28 LPA (+15%)</li>
                <li>Year 2: Rs 30-40 LPA (+40%)</li>
                <li>Year 3: Rs 40-55 LPA (+80%)</li>
              </ul>
            </div>
            <div
              className="z-10 flex min-h-[160px] flex-col items-center justify-center gap-5 rounded-[12px] bg-[#2D2D30] px-6 pb-4 pt-10 text-center opacity-50 backdrop-blur-[0.9px]"
              role="region"
              aria-label="Premium content locked"
            >
              <p
                className="m-0 box-border flex h-8 w-8 shrink-0 items-center justify-center font-[family-name:var(--font-body)] text-[32px] font-normal leading-[100%] tracking-normal text-[#F59E0B] opacity-100"
                aria-hidden
              >
                🔒
              </p>
              <p className="m-0 box-border flex min-h-[17px] w-full max-w-[1344px] items-center justify-center px-4 text-center font-[family-name:var(--font-body)] text-[14px] font-semibold leading-[100%] tracking-normal text-[#CCCCCC] opacity-100">
                Upgrade to unlock detailed skill gaps and ROI projections
              </p>
            </div>
          </div>
        </section>

        <div className="mt-3 flex flex-col items-center justify-center gap-2 sm:mt-6 sm:flex-row sm:flex-wrap">
          <Link
            href="/upgrade"
            className="inline-flex box-border h-[40px] w-[180px] shrink-0 items-center justify-center rounded-[8px] bg-[#4ECDC4] opacity-100 transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4ECDC4]/60"
          >
            <span className="-ml-4 box-border flex h-4 w-[69px] items-center justify-center font-[family-name:var(--font-body)] text-[13px] font-semibold leading-[100%] tracking-normal text-[#1C1C1E]">
              View Plans
            </span>
          </Link>
          <Link
            href="/"
            className="inline-flex box-border h-[40px] w-[220px] shrink-0 items-center justify-center rounded-[8px] border border-solid border-[#3A3A3D] bg-[#1C1C1E] opacity-100 transition hover:bg-[#252528] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20"
          >
            <span className="-ml-6 box-border flex h-4 w-[147px] items-center justify-center whitespace-nowrap font-[family-name:var(--font-body)] text-[13px] font-semibold leading-[100%] tracking-normal text-[#FFFFFF]">
              Continue with Discover
            </span>
          </Link>
          <Link
            href="/trajectory/options"
            className="inline-flex box-border h-[40px] w-[220px] shrink-0 items-center justify-center rounded-[8px] border border-solid border-[#3A3A3D] bg-[#1C1C1E] opacity-100 transition hover:bg-[#252528] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20"
          >
            <span className="-ml-8 box-border flex h-4 w-[175px] items-center  whitespace-nowrap font-[family-name:var(--font-body)] text-[13px] font-semibold leading-[100%] tracking-normal text-[#FFFFFF]">
              Choose Different Trajectory
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
