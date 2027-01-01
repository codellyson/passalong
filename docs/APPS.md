# Apps and projects: two things, not one

**Status:** 2026-12-31. The author agreed the split. All three steps are built. It replaces the "Projects" idea in [LOOP.md §0](LOOP.md).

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
person moves them to an app. General is neither: its work is work with no app.

## Pages

- **Menu.** Customers: Inbox, Requests, Channels. Projects: the open ones, by name. Apps stays a group of its own,
  because it has a team filter and lists the open app's pages.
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
- The old names keep answering, about apps. `find_projects` and `save_project` are never used for the
  new thing: its tools are `read_project` and `write_project`, so neither has to wait for the other.
- The customer API does not change. A key is already for one app, and never says project.

## Order

Each step ships alone and leaves nothing half named.

1. **Apps.** The word, in the hub, the docs and the agents' tools. No behaviour changes.
2. **Projects.** The new item, its two pages, the filter on Work, and the choice on Build this.
3. **The sorting question**, for the few that are jobs, and General.

**The code, the database and the routes keep `project` for an app.** Renaming them was planned and dropped
(2026-12-31). `app` already means five other things in the code: the web server, a customer's webhook, a
kind of team channel, a flag on a chat and the assistants people connect. The live site also could not read
its tables for about ten seconds during the change, and rolling the code back would not undo it. So the new
thing is a `job` in the code and a project to everybody else.

## What step 2 settled

- One piece of work is for one project at most. Adding it to another moves it.
- A project holds work from its own space only. Work sent to another team stops showing in it.
- Finishing asks first while work is open, and never changes that work. A finished project takes no new work
  until somebody reopens it.
- Anyone in the team can change a project. Only its maker or a team owner can delete it, and its work stays.
- Archived work counts towards neither side of the progress.
- The agents' tools learned about projects on 2027-01-01 (below).

## What step 3 settled

- **Who is asked, and about what.** Whoever made an item, or an owner of its team, about each one that has no
  repo, key, chat, customer email or request and was there before the two words were told apart. The list is on
  Apps, with one line on Home that leads to it. Nothing waits on the answer: unanswered, it stays an app.
- **"App"** changes nothing and is not asked again. One added in the hub or by an agent since is an app already.
- **"Project"** makes a project of the same name with the item's work, and archives the item. Its documents stay
  there, the project's page leads to them, and agents who take that work still get them. Work that was already
  in another project stays in that one. Unarchive makes the item an app again.
- An item with others inside it is not asked about until they have moved, because a project holds no apps.
- **General** is in no list of apps and is never made again. Work with no repo is in no app. A General somebody
  wrote documents in, or gave a chat or a key, is being used as an app, so it stays listed.

## What agents can do with projects (2027-01-01)

- **See them.** `read_project` lists the open ones, or opens one with its work. `take` says which project the
  work is part of, what done means and how far it is, before the app's README.
- **Put work in one.** `create_work` with `project` writes all its items into it, in the project's own space.
  `update_work` with `project` moves work in, and `""` takes it out. An app's id, a finished project or work
  addressed to another team is refused before anything is written.
- **Work through one.** `take` with `project` and no id is the next ready work in it, for the repo the agent is
  in: one project can change several apps, and an agent in one repo cannot do another's work.
- **Start, reword and finish one**, when the person wants it. An agent cannot finish a project while work is
  open. It is told to tell the person, who can finish it anyway in the hub. No tool deletes one.
- **`project` on `take` and `update_work` may still be an app's id**, from an older note or client. No id is both,
  so the server and the tools look it up instead of guessing.

## Not decided

- Whether an app inside an app is still wanted. Suggested: keep it, and look at how many teams use it.
- A due date on a project. Suggested: not in the first version.
