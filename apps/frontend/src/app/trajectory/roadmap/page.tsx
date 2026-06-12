"use client";

import Link from "next/link";
import { useState } from "react";

function CheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ChevronRightIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function CircleOutlineIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden>
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

type ToggleProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  id: string;
};

function Toggle({ checked, onChange, id }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      id={id}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-[36px] shrink-0 cursor-pointer rounded-[10px] border border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan/60 ${
        checked ? "bg-accent-cyan" : "bg-[rgb(58,58,61)] hover:bg-[rgb(70,70,73)]"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 translate-y-0.5 rounded-full bg-white shadow transition ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function stageChevronClass(stageId: number): string {
  if (stageId === 1) return "text-accent-cyan";
  if (stageId === 2) return "text-[rgb(168,85,247)]";
  if (stageId === 3) return "text-orange-400";
  return "text-emerald-400";
}

const STAGES = [
  {
    id: 1,
    badge: "STAGE 1",
    badgeClass:
      "text-[10px] font-bold uppercase tracking-widest bg-accent-cyan/10 text-accent-cyan border border-accent-cyan/30",
    title: "Foundation",
    range: "0-6 months",
    accent: "bg-accent-cyan",
  },
  {
    id: 2,
    badge: "STAGE 2",
    badgeClass:
      "inline-flex h-6 w-[70px] shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] bg-[rgb(25,13,37)] font-[family-name:var(--font-body)] text-[11px] font-bold uppercase leading-[100%] tracking-normal text-[rgb(168,85,247)]",
    title: "Growth",
    range: "6-12 months",
    accent: "bg-accent-purple",
  },
  {
    id: 3,
    badge: "STAGE 3",
    badgeClass:
      "inline-flex h-6 w-[70px] shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] bg-[rgb(37,24,2)] font-[family-name:var(--font-body)] text-[11px] font-bold uppercase leading-[100%] tracking-normal text-[rgb(245,158,11)]",
    title: "Acceleration",
    range: "12-20 months",
    accent: "bg-orange-500",
  },
  {
    id: 4,
    badge: "STAGE 4",
    badgeClass:
      "inline-flex h-6 w-[70px] shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] bg-[rgb(5,30,14)] font-[family-name:var(--font-body)] text-[11px] font-bold uppercase leading-[100%] tracking-normal text-[rgb(34,197,94)]",
    title: "Arrival",
    range: "20-30 months",
    accent: "bg-emerald-500",
  },
];

type MilestoneToggleKey = keyof typeof MILESTONE_TOGGLE_INITIAL;

const MILESTONE_TOGGLE_INITIAL = {
  m2_alreadyKnow: false,
  m3_notRelevant: false,
};

export default function TrajectoryRoadmapPage() {
  const [openStageId, setOpenStageId] = useState<number | null>(1);
  const [milestoneToggles, setMilestoneToggles] = useState(MILESTONE_TOGGLE_INITIAL);
  const toggleMilestone = (key: MilestoneToggleKey) =>
    setMilestoneToggles((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="min-h-screen bg-base flex flex-col">
      <div className="relative mx-auto w-full max-w-[1360px] flex-1 px-6 pb-10 pt-4 sm:px-10 md:px-[40px] md:pt-8">
        <header className="mb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <div className="min-w-0">
              <h1 className="mb-2 box-border flex h-[27px] w-[339px] max-w-full shrink-0 items-center overflow-hidden text-ellipsis whitespace-nowrap font-[family-name:var(--font-body)] text-[22px] font-bold leading-[100%] tracking-normal text-white opacity-100">
                Engineering Manager (Product)
              </h1>
              <p className="flex flex-wrap items-center gap-x-10 gap-y-1 text-sm text-zinc-400">
                <span>
                  Match: <span className="font-medium text-accent-cyan">94%</span>
                </span>

                <span className="inline-flex h-[16px] shrink-0 items-center gap-2 text-sm leading-[16px]">
                  <span>Timeline:</span>
                  <span className="font-[family-name:var(--font-body)] text-[13px] font-semibold leading-[100%] tracking-normal text-white">
                    2-3 years
                  </span>
                </span>

                <span className="inline-flex h-[16px] w-[135px] shrink-0 rotate-0 items-center truncate text-sm leading-[16px] text-zinc-400 opacity-100">
                  Created: April 2026
                </span>
              </p>
            </div>
            <Link
              href=""
              className="inline-flex box-border h-[36px] w-[160px] shrink-0 items-center justify-center rounded-[8px] border border-solid border-accent-cyan bg-transparent text-center font-[family-name:var(--font-body)] text-[13px] font-semibold not-italic leading-[100%] tracking-normal text-accent-cyan opacity-100 transition hover:bg-accent-cyan/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-cyan/50"
            >
              Refine Trajectory
            </Link>
          </div>
        </header>

        <div className="mb-6 flex h-16 w-full max-w-[1360px] flex-nowrap items-center justify-between gap-4 overflow-x-auto rounded-[10px] border border-zinc-800 bg-[rgb(45,45,48)] px-6 text-sm text-zinc-400 sm:px-10">
          <span className="flex shrink-0 flex-col items-center gap-0.5 text-center leading-tight">
            <span className="font-sans text-[18px] font-bold leading-[100%] tracking-normal text-white">12</span>
            <span className="font-sans text-[11px] font-normal leading-[100%] tracking-normal text-muted">Total Skills</span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-0.5 text-center leading-tight">
            <span className="font-sans text-[18px] font-bold leading-[100%] tracking-normal text-accent-green">6</span>
            <span className="font-sans text-[11px] font-normal leading-[100%] tracking-normal text-muted">Skills Acquired</span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-0.5 text-center leading-tight">
            <span className="font-sans text-[18px] font-bold leading-[100%] tracking-normal text-white">12</span>
            <span className="font-sans text-[11px] font-normal leading-[100%] tracking-normal text-muted">Milestones</span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-0.5 text-center leading-tight">
            <span className="font-sans text-[18px] font-bold leading-[100%] tracking-normal text-accent-green">2</span>
            <span className="font-sans text-[11px] font-normal leading-[100%] tracking-normal text-muted">Milestones Done</span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-0.5 text-center leading-tight">
            <span className="font-sans text-[18px] font-bold leading-[100%] tracking-normal text-accent-gold">~26 mo</span>
            <span className="font-sans text-[11px] font-normal leading-[100%] tracking-normal text-muted">Est. Completion</span>
          </span>
        </div>

        <section className="mb-6 w-full max-w-[1360px] min-h-[110px] rounded-[12px] border border-solid border-accent-cyan bg-[rgb(32,42,43)] px-6 py-6 sm:px-10">
          <h2 className="mb-4 font-[family-name:var(--font-body)] text-[16px] font-bold leading-[100%] tracking-normal text-accent-cyan">
            🎯&nbsp;&nbsp;This Month&apos;s Focus
          </h2>
          <div className="grid w-full max-w-[1360px] gap-4 bg-[rgb(32,42,43)] md:grid-cols-3">
            {[
              { title: "Take on tech lead role", sub: "Stage 1 - Foundation" },
              { title: "Start 1-on-1s with 2 juniors", sub: "Stage 1 - Foundation" },
              { title: "Complete leadership course", sub: "Skill: People Management" },
            ].map((card) => (
              <div
                key={card.title}
                className="flex h-[50px] w-full min-w-0 flex-col justify-center gap-1.5 overflow-hidden rounded-[8px] border border-[rgb(58,58,61)] bg-[rgb(32,42,43)] px-3 py-2"
              >
                <p className="line-clamp-1 font-[family-name:var(--font-body)] text-[13px] font-semibold leading-[100%] tracking-normal text-white">{card.title}</p>
                <p className="line-clamp-1 text-[11px] leading-tight text-zinc-500">{card.sub}</p>
              </div>
            ))}
          </div>
        </section>

        <div className="mx-auto w-full max-w-[1360px] space-y-3">
          {STAGES.map((stage) => {
            const isOpen = openStageId === stage.id;

            if (!isOpen) {
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setOpenStageId(stage.id)}
                  className={
                    stage.id === 1
                      ? "box-border flex h-[52px] w-full max-w-[1360px] items-stretch rounded-[12px] border border-zinc-800 bg-[rgb(45,45,48)] text-left transition-all hover:border-accent-cyan/60 hover:bg-white/5 active:scale-[0.99]"
                      : "box-border flex h-[52px] w-full max-w-[1360px] items-stretch rounded-xl border border-zinc-800 bg-[rgb(45,45,48)] text-left transition-all hover:border-accent-cyan/60 hover:bg-white/5 active:scale-[0.99]"
                  }
                >
                  <span
                    className={`w-1 shrink-0 self-stretch rounded-none ${stage.accent}`}
                    aria-hidden
                  />
                  <div
                    className={`flex min-w-0 flex-1 items-center justify-between gap-4 overflow-hidden px-6 py-0 sm:px-10 ${
                      stage.id === 1 ? "rounded-r-[12px]" : "rounded-r-xl"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={
                          stage.id === 2 || stage.id === 3 || stage.id === 4
                            ? stage.badgeClass
                            : `rounded px-2 py-0.5 font-sans font-bold uppercase ${stage.badgeClass}`
                        }
                      >
                        {stage.badge}
                      </span>
                      <span className="font-semibold text-white">{stage.title}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-zinc-500">{stage.range}</span>
                      <ChevronRightIcon className={`h-5 w-5 ${stageChevronClass(stage.id)}`} />
                    </div>
                  </div>
                </button>
              );
            }

            return (
              <div
                key={stage.id}
                className={
                  stage.id === 1
                    ? "flex w-full max-w-[1360px] min-h-0 rounded-[12px] border border-zinc-800 bg-[rgb(45,45,48)]"
                    : "flex w-full max-w-[1360px] min-h-[280px] rounded-xl border border-zinc-800 bg-[rgb(45,45,48)]"
                }
              >
                <span
                  className={`w-1 shrink-0 self-stretch rounded-none ${stage.accent}`}
                  aria-hidden
                />
                <div
                  className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${
                    stage.id === 1 ? "rounded-r-[12px]" : "rounded-r-xl"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenStageId(null)}
                    className={`box-border flex w-full items-center justify-between gap-4 bg-[rgb(45,45,48)] px-6 py-0 text-left transition hover:bg-white/5 active:scale-[0.99] sm:px-10 ${
                      stage.id === 1 ? "h-11" : "h-[52px]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={
                          stage.id === 2 || stage.id === 3 || stage.id === 4
                            ? stage.badgeClass
                            : `rounded px-2 py-0.5 font-sans font-bold uppercase ${stage.badgeClass}`
                        }
                      >
                        {stage.badge}
                      </span>
                      <span className="font-semibold text-white">{stage.title}</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-zinc-500">{stage.range}</span>
                      <span
                        className={`inline-flex h-[16px] w-[14px] shrink-0 items-center justify-center font-[family-name:var(--font-body)] text-[13px] font-normal leading-[100%] tracking-normal ${stageChevronClass(stage.id)}`}
                        aria-hidden
                      >
                        ▼
                      </span>
                    </div>
                  </button>

                  <div className="flex min-h-0 flex-1 flex-col bg-[rgb(45,45,48)] px-6 pt-2 pb-6 sm:px-10">
                    <div className="min-h-0 flex-1 space-y-4">
                    {stage.id === 1 ? (
                      <>
                        <div>
                          <p className="mb-1.5 font-[family-name:var(--font-body)] text-xs font-semibold leading-[100%] tracking-normal text-[rgb(170,170,170)]">
                            Skills
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {["JavaScript", "React", "System Design"].map((s) => (
                              <span
                                key={s}
                                className={
                                  s === "JavaScript"
                                    ? "inline-flex h-7 w-[100px] shrink-0 items-center gap-1 rounded-[6px] bg-[rgb(5,30,14)] px-2 font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-[rgb(34,197,94)] whitespace-normal"
                                    : s === "React"
                                      ? "inline-flex h-7 w-[65px] shrink-0 items-center gap-1 rounded-[6px] bg-[rgb(5,30,14)] px-2 font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-[rgb(34,197,94)] whitespace-nowrap"
                                      : s === "System Design"
                                        ? "inline-flex h-7 w-[121px] shrink-0 items-center gap-1 rounded-[6px] bg-[rgb(5,30,14)] px-2 font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-[rgb(34,197,94)] whitespace-nowrap"
                                        : "inline-flex min-w-0 max-w-full items-center gap-1 rounded-md bg-accent-green px-2 py-0.5 text-left font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-white whitespace-normal"
                                }
                              >
                                <CheckIcon
                                  className={
                                    s === "JavaScript" || s === "React" || s === "System Design"
                                      ? "h-3 w-3 shrink-0 text-[rgb(34,197,94)]"
                                      : "h-3 w-3 shrink-0 text-white"
                                  }
                                />
                                {s}
                              </span>
                            ))}
                            {["People Management", "1-on-1 Coaching"].map((s) => (
                              <span
                                key={s}
                                className={
                                  s === "People Management"
                                    ? "inline-flex h-7 w-[135px] shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-[rgb(12,31,29)] px-2 font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-[rgb(78,205,196)] whitespace-nowrap"
                                    : s === "1-on-1 Coaching"
                                      ? "inline-flex h-7 w-[121px] shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-[rgb(12,31,29)] px-2 font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-[rgb(78,205,196)] whitespace-nowrap"
                                      : "rounded-full border border-accent-cyan/50 bg-zinc-900/80 px-3 py-1 text-xs font-medium text-zinc-200"
                                }
                              >
                                <span className="min-w-0 truncate">{s}</span>
                              </span>
                            ))}
                          </div>
                        </div>

                        <div>
                          <p className="mb-2 font-[family-name:var(--font-body)] text-xs font-semibold leading-[100%] tracking-normal text-[rgb(170,170,170)]">
                            Milestones
                          </p>
                          <ul className="space-y-1">
                            <li className="flex items-start justify-between gap-2 rounded-xl px-2 py-1.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className="inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full bg-[rgb(34,197,94)] font-[family-name:var(--font-body)] text-[12px] font-bold leading-[100%] tracking-normal text-white"
                                  aria-hidden
                                >
                                  ✓
                                </span>
                                <p className="h-[16px] w-[236px] min-w-0 shrink truncate font-[family-name:var(--font-body)] text-[13px] font-normal leading-[100%] tracking-normal text-[rgb(255,255,255)]">
                                  Volunteer for tech lead on next project
                                </p>
                              </div>
                              <span className="inline-flex h-[13px] min-w-[28px] shrink-0 items-center justify-center whitespace-nowrap font-[family-name:var(--font-body)] text-[11px] font-semibold leading-[100%] tracking-normal text-[rgb(34,197,94)]">
                                Done
                              </span>
                            </li>
                            <li className="flex items-start justify-between gap-2 rounded-xl px-2 py-1.5">
                              <div className="flex items-center gap-2">
                                <span className="text-zinc-500">
                                  <CircleOutlineIcon className="h-5 w-5" />
                                </span>
                                <p className="h-[16px] w-[295px] min-w-0 shrink truncate font-[family-name:var(--font-body)] text-[13px] font-normal leading-[100%] tracking-normal text-[rgb(255,255,255)]">
                                  Conduct weekly 1-on-1s with 2+ team members
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5 pl-2 sm:pl-0">
                                <Toggle
                                  id="m2"
                                  checked={milestoneToggles.m2_alreadyKnow}
                                  onChange={() => toggleMilestone("m2_alreadyKnow")}
                                />
                                <label htmlFor="m2" className="text-xs text-zinc-500">
                                  Already know this
                                </label>
                              </div>
                            </li>
                            <li className="flex items-start justify-between gap-2 rounded-xl px-2 py-1.5">
                              <div className="flex gap-2">
                                <span className="mt-0.5 text-zinc-500">
                                  <CircleOutlineIcon className="h-5 w-5" />
                                </span>
                                <p className="text-sm text-white">Complete engineering management course</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5 pl-2 sm:pl-0">
                                <Toggle
                                  id="m3"
                                  checked={milestoneToggles.m3_notRelevant}
                                  onChange={() => toggleMilestone("m3_notRelevant")}
                                />
                                <label htmlFor="m3" className="text-xs text-zinc-500">
                                  Not relevant
                                </label>
                              </div>
                            </li>
                          </ul>
                        </div>
                      </>
                    ) : null}
                    </div>
                    
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mx-auto mt-6 box-border flex h-[48px] w-full max-w-[1360px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-surface px-4 opacity-100">
                      <p className="h-[16px] min-w-0 w-full max-w-[527px] truncate text-center font-[family-name:var(--font-body)] text-[13px] font-normal not-italic leading-[100%] tracking-normal text-text-muted opacity-100">
                        This roadmap evolves as you progress. Detailed tracking comes in the Rise Page (P2).
                      </p>
                    </div>
      </div>
    </div>
  );
}
