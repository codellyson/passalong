/**
 * What to say to your agent, for everything a person used to type into a form here.
 *
 * Passalong is agent first: work is written down by the agent that has the context, over MCP or the
 * CLI, or by Passalong's own agent from the box in the hub. So where the hub once offered a form, it
 * offers the sentence to paste into Claude Code (or any agent with the Passalong tools), and the
 * agent does the writing.
 *
 * Imports nothing, so it runs under `node --test` without Nuxt.
 */

/** A project's work, named by id as well as title, and addressed to its team when it has one. */
export const projectAsk = (project: { id: string; title: string; team?: string }) => {
  const team = project.team ? ` for the team ${project.team}` : "";
  return `Add this to Passalong${team}: <what needs doing>. It belongs in the Passalong app "${project.title}" (${project.id}).`;
};

/**
 * Work through a project's ready work, one piece at a time: `take` with the project hands out the
 * next untaken piece filed in it (claims.next), over MCP or the CLI.
 */
export const projectWorkAsk = (project: { id: string; title: string }) =>
  `Work through the ready work in the Passalong app "${project.title}" (${project.id}): take the next piece with take app=${project.id} (or \`passalong take --app ${project.id}\`; an older Passalong says project instead of app), do it and hand it in, then take the next, until nothing is left. Each piece says which repo it is for, so work there, and ask me when what done means is unclear.`;

/** A new project, made and written up by the agent that knows the product. */
export const newProjectAsk = (team?: string) =>
  `Add <the app or repo> to Passalong as an app${team ? ` for the team ${team}` : ""}, and write its README: what it is, who uses it, the words we use for things and how it is built.`;

/**
 * A project (a job somebody finishes, not an app), started and planned by the agent, from what the
 * person has typed so far; it asks for the rest. Its work comes as drafts, for them to check first.
 */
export const startProjectAsk = (o: {
  title: string;
  means: string;
  team?: { slug: string; name?: string };
}) => {
  const fold = (s: string) => s.replace(/\s+/g, " ").trim();
  const [title, means] = [fold(o.title), fold(o.means)];
  const { slug, name } = o.team ?? { slug: "" };
  const team = name && name !== slug ? `${name} (${slug})` : slug;
  const ask = [!title && "what it is for", !means && "how to tell it is done"].filter(Boolean);
  return [
    `Start a project in Passalong${title ? ` called "${title}"` : ""}, ${team ? `for the team ${team}` : "private to me"}.`,
    means && `It is done when: ${means}${/[.!?]$/.test(means) ? "" : "."}`,
    ask.length && `Ask me ${ask.join(" and ")}.`,
    "Then break it into pieces of work and save them in the project as drafts, so I can check them first.",
  ]
    .filter(Boolean)
    .join(" ");
};

/**
 * A project's first documents, written by an agent that can read the product: from its repo when it
 * has one (`project.repo`), which the agent is told to read first.
 */
export const readmeAsk = (project: { id: string; title: string; repo?: string }) =>
  `${project.repo ? `Read the repo ${project.repo} and write` : "Write"} the README for the Passalong app "${project.title}" (${project.id}): what the app is, who uses it, the words we use for things and how it is built. Then add a page for each area someone working on it needs to know, and a Log page of what changed.`;
