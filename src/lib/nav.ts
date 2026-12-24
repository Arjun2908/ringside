export type NavItem = { href: string; label: string; blurb: string; area: string };

export const BODY: NavItem[] = [
  { href: "/sleep", label: "Sleep", blurb: "Stages, timing, debt and your best bedtime", area: "sleep" },
  { href: "/recovery", label: "Recovery", blurb: "HRV, resting heart rate, temperature, readiness", area: "recovery" },
  { href: "/stress", label: "Stress", blurb: "Stressed against restored time, resilience, moments", area: "stress" },
  { href: "/activity", label: "Activity", blurb: "Steps, effort through the day, load, workouts", area: "activity" },
  { href: "/heart", label: "Heart", blurb: "Heart rate around the clock, cardio fitness", area: "heart" },
];
export const INSIGHTS: NavItem[] = [
  { href: "/trends", label: "Trends", blurb: "Any metric over any period, with seasons and shifts", area: "insight" },
  { href: "/lab", label: "Lab", blurb: "What moves with what, tested properly", area: "insight" },
  { href: "/experiments", label: "Experiments", blurb: "Before and after a change; what each tag does", area: "insight" },
  { href: "/journal", label: "Journal", blurb: "Tags, workouts, moments and rest days in one timeline", area: "insight" },
  { href: "/records", label: "Records", blurb: "Bests, streaks and the year so far", area: "insight" },
];
export const YOU: NavItem[] = [
  { href: "/ring", label: "Ring", blurb: "Battery, charging habits and hardware", area: "you" },
  { href: "/settings", label: "Settings", blurb: "Connection, units, appearance, export, delete", area: "you" },
];

export const TABS = [
  { href: "/", label: "Today", match: ["/"] },
  { href: "/body", label: "Body", match: ["/body", ...BODY.map((n) => n.href)] },
  { href: "/insights", label: "Insights", match: ["/insights", ...INSIGHTS.map((n) => n.href)] },
  { href: "/together", label: "Together", match: ["/together"] },
  { href: "/you", label: "You", match: ["/you", ...YOU.map((n) => n.href)] },
] as const;
