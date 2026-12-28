// The guides at /learn, in the order a reader would want them.
//
// The list is written by hand because the order is the point: what somebody searches for first,
// the setup pages last. test/guides.test.mjs fails when a live guide is missing here, so one can
// not go out with nothing linking to it.
export interface GuideGroup {
  title: string;
  slugs: string[];
}

export const GUIDE_GROUPS: GuideGroup[] = [
  {
    title: "Customer requests and planning",
    slugs: [
      "track-customer-feature-requests",
      "project-management-with-ai-agents",
      "passalong-vs-issue-tracker",
    ],
  },
  {
    title: "Handing work to agents",
    slugs: [
      "handoff-md",
      "bug-report-template-for-ai-agents",
      "file-issues-from-the-terminal",
      "claude-code-sentry",
      "claude-code-task-management",
      "run-multiple-ai-coding-agents",
    ],
  },
  {
    title: "Setting up your tools",
    slugs: ["setup-claude-code", "setup-codex", "setup-chatgpt", "setup-claude"],
  },
];
