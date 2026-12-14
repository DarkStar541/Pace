import type { LinkOptions } from "@tanstack/react-router";

type Destination = Required<Pick<LinkOptions, "to">> & Pick<LinkOptions, "hash">;
type Feature = {
  name: string;
  description: string;
  destination: Destination;
};

export const features = {
  dashboard: {
    name: "Dashboard",
    description:
      "See today’s plan, upcoming deadlines, and progress. Use Customize to rearrange your widgets.",
    destination: { to: "/dashboard" },
  },
  quickAdd: {
    name: "AI Quick Add",
    description:
      "Describe several tasks at once and review their drafts. You can also find existing tasks with commands like “edit physics lab.”",
    destination: { to: "/dashboard", hash: "quick-add" },
  },
  captures: {
    name: "Saved captures",
    description: "Keep unfinished Quick Add text to pick up later when capture storage is enabled.",
    destination: { to: "/dashboard", hash: "quick-add" },
  },
  tasks: {
    name: "Tasks",
    description:
      "Organize your work in List, Board, or Calendar. Filter by course and open a task to set its deadline, work date, priority, subtasks, or repeat schedule.",
    destination: { to: "/tasks" },
  },
  calendar: {
    name: "Planner calendar",
    description:
      "See due dates and planned work in Day, Week, and Month views, including upcoming repeats.",
    destination: { to: "/calendar" },
  },
  calendarFiles: {
    name: "Calendar files",
    description:
      "Open an .ics file to view events and choose which to save as tasks. Export a copy of your Pace planner.",
    destination: { to: "/calendar", hash: "calendar-files" },
  },
  study: {
    name: "Study plan",
    description:
      "Enter your available minutes and get suggestions for today. See the estimated workload for each day this week.",
    destination: { to: "/study" },
  },
  canvas: {
    name: "Canvas import",
    description:
      "Preview active Canvas courses and choose which assignments to add. Where automatic refresh is configured, Pace updates the saved preview while the app is closed.",
    destination: { to: "/canvas" },
  },
  courses: {
    name: "Courses",
    description:
      "Group assignments by class, keep course notes and meeting times, and archive finished classes.",
    destination: { to: "/courses" },
  },
  projects: {
    name: "Projects and milestones",
    description: "Break bigger projects into milestones and keep the related tasks together.",
    destination: { to: "/projects" },
  },
  spaces: {
    name: "Study spaces",
    description: "Invite classmates to a space to share assignments and resource links.",
    destination: { to: "/spaces" },
  },
  focus: {
    name: "Focus timer",
    description:
      "Time a study session or break, optionally link it to a task, and see your recent sessions.",
    destination: { to: "/focus" },
  },
  insights: {
    name: "Insights",
    description:
      "Explore focus time and completed work over 7, 30, or 90 days. See where your time went by task or course.",
    destination: { to: "/insights" },
  },
  appearance: {
    name: "Appearance",
    description:
      "Try a preset, edit colors, or change corners, cards, spacing, and contrast. Preview changes live across Pace.",
    destination: { to: "/settings", hash: "appearance" },
  },
  settings: {
    name: "Profile and defaults",
    description:
      "Set your time zone, the first day of your week, and your usual task and timer options. Changes save when you leave Settings.",
    destination: { to: "/settings" },
  },
  notifications: {
    name: "Browser notifications",
    description:
      "Get deadline summaries and focus alerts. Enable daily reminders while Pace is closed if background delivery is available.",
    destination: { to: "/settings", hash: "browser-notifications" },
  },
  install: {
    name: "Install Pace",
    description: "Add Pace to your phone’s home screen and use the same account as on the web.",
    destination: { to: "/settings", hash: "install-pace" },
  },
  feedback: {
    name: "Feedback",
    description: "Report a bug, request a feature, or suggest a change from your account.",
    destination: { to: "/feedback" },
  },
} as const satisfies Record<string, Feature>;

type FeatureId = keyof typeof features;

export const featureGroups: { name: string; features: FeatureId[] }[] = [
  {
    name: "Plan your work",
    features: ["dashboard", "quickAdd", "captures", "tasks", "calendar", "calendarFiles", "study"],
  },
  {
    name: "Study and collaborate",
    features: ["canvas", "courses", "projects", "spaces", "focus", "insights"],
  },
  {
    name: "Make Pace yours",
    features: ["appearance", "settings", "notifications", "install", "feedback"],
  },
];

export const releases: {
  date: string;
  title: string;
  changes: { text: string; feature?: FeatureId }[];
}[] = [
  {
    date: "2026-12-14",
    title: "Open a window for your Focus timer",
    changes: [
      {
        text: "Set what you’re working on and choose the sites you need for each timer. The Pace Focus browser extension filters other sites inside that session’s window.",
        feature: "focus",
      },
    ],
  },
  {
    date: "2026-12-13",
    title: "Explore Pace and get help in place",
    changes: [
      { text: "Updates brings release notes and links to Pace features together." },
      {
        text: "Hover, focus, or tap the info icon to learn what appearance controls and other settings do.",
        feature: "appearance",
      },
      {
        text: "Pace keeps your saved colors when you return to the app. Reset to defaults now saves from Settings in one step.",
        feature: "settings",
      },
      {
        text: "Preview card styles and spacing in Appearance. Compact and Spacious now show a bigger difference in the dashboard and task rows.",
        feature: "appearance",
      },
      {
        text: "Space owners see members’ Pace display names in Manage members.",
        feature: "spaces",
      },
    ],
  },
  {
    date: "2026-12-12",
    title: "Save your look and capture from one place",
    changes: [
      {
        text: "Settings save automatically when you leave. You can preview custom colors, restore your last save, or return to the defaults.",
        feature: "settings",
      },
      { text: "Dropdowns now use the same Pace controls throughout the app." },
      {
        text: "Saved captures moved into Quick Add alongside task drafting and task commands.",
        feature: "quickAdd",
      },
      { text: "Send bug reports and feature requests directly from Pace.", feature: "feedback" },
    ],
  },
  {
    date: "2026-12-09",
    title: "Bring Canvas assignments into Pace",
    changes: [
      {
        text: "Connect Canvas to preview unsubmitted assignments and choose what to import. A configured background schedule keeps the preview fresh after closing Pace.",
        feature: "canvas",
      },
      {
        text: "Quick Add can draft tasks using Chrome’s on-device AI on supported devices.",
        feature: "quickAdd",
      },
    ],
  },
];
