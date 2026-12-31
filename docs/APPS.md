# Apps and projects: two things, not one

**Status:** 2026-12-31. The author agreed the split. Step 1a (the word, for people and agents) is built;
1b, 2 and 3 are not. It replaces the "Projects" idea in [LOOP.md §0](LOOP.md).

## The problem

One item, `project`, is used for two things. In the Inbox, Requests and Channels it is the app a customer
writes from. On the board and the Projects page it is a job the team is doing. Setting up a website chat
means choosing or making a "project", and **Build this** on a request files the work into the place the
customer wrote from, as if the app were the job. Renaming the one item does not fix that.

## The two things

| | **App** | **Project** |
|---|---|---|
| What it is | Something customers use: an app, a website, an API | A job the team is doing |
| Example | Fieldnote web app | Launch invoicing |
| Holds | Repos, documents, chats, keys, conversations, requests | Work, and one page saying what done means |
| Ends | No. It can be archived | Yes. Somebody finishes it |
| How it is made | By a person, or by Passalong for a repo it has not seen | By a person or an agent, on purpose |

**Work can have both, either or neither.**

- Its **app** says what it changes. This is what `project` does today, repo by repo, without anybody
  choosing, and it is how an agent gets the right README. It stays automatic.
- Its **project** says what it is for. It is optional, and nobody is asked for one when writing work down.

A project's apps are read from its work and never set by hand. A project may have none, like hiring.

**A request belongs to an app, always.** Build this makes work for that app and offers a project, with "No
project" chosen. The customer hears when it ships either way, because that follows the work.

## What today's projects become

Today's `project` is an app already: it has the repos, the README handed over on take, the chats, the keys, the
customer email and the requests. So **every project becomes an app and keeps its id**, and nothing moves:
no work, document, chat, key, share link or address customers use.

A few are really jobs, such as a marketing campaign. One with no repo, chat, key or request is a
candidate, and its owner is asked once: "Is this an app or a project?" Passalong never decides it alone.
Answering "project" makes a project with its work. Its documents stay readable where they are until a
person moves them to an app. General is neither: its work becomes work with no app.

## Pages

- **Menu.** Customers: Inbox, Requests, Channels, Apps. Projects: the open ones, by name.
- **Projects.** One row each: name, how much is done, who is on it, which apps it touches, what is waiting
  on a person. Finished ones fold away under the list.
- **A project.** Its page saying what done means, its work, and **Finish**, which asks first when work is open.
- **Apps.** The folders, since what is in one is documents. The front says who is waiting for a reply and
  what is to decide.
- **An app.** Documents, requests, channels, the work that changes it, and history.
- **Work.** Two filters, App and Project.

## What a project is not

No sprints, estimates, dependencies, Gantt charts or percentages typed in by hand. Progress is work done out of
work in it. A project has no status besides open and finished.

## Agents and the API

The word is the risk: `find_projects` means apps today and would mean the new thing tomorrow.

- The document and app tools take `app` names first (`find_apps`, `save_app`), before projects exist.
- The old names keep answering, about apps, until installed CLIs have moved (`MIN_CLIENT`). Only then is
  `project` used for the new thing.
- The customer API does not change. A key is already for one app, and never says project.

## Order

Each step ships alone and leaves nothing half named.

1. **Apps.** No behaviour changes, in two releases.
   - **1a, the word:** the hub, the docs and the agents' tools. `/hub/projects/:id` redirects to `/hub/apps/:id`.
   - **1b, the names inside:** the code, the database and the routes, which frees `project` for step 2.
2. **Projects.** The new item, its two pages, the filter on Work, and the choice on Build this.
3. **The sorting question**, for the few that are jobs, and General.

1b renames database tables, as migration 0068 did for folders. The live site cannot read them between the
migration and the new Worker, about ten seconds on past releases, and rolling the code back does not undo it. So
it ships alone, at a quiet hour, after a restore point.

## Not decided

- Whether a finished project can be reopened, or only copied. Suggested: reopened, as work can.
- Whether an app inside an app is still wanted. Suggested: keep it, and look at how many teams use it.
- A due date on a project. Suggested: not in the first version.
