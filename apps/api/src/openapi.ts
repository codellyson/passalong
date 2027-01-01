/**
 * The API, described for an agent that does not speak MCP.
 *
 * `passalong mcp` is stdio, so it reaches anything that can run a local process — an editor, a
 * terminal agent — and nothing that can only call an HTTP endpoint. ChatGPT actions and Gemini
 * function calling are the second kind, and they already have everything they need: `/v1/*` takes
 * a bearer token and a share link is plain markdown. What was missing was a description, so
 * pointing one of them at Passalong meant hand-writing schemas.
 *
 * WHAT IS AND IS NOT IN HERE. This describes the surface the MCP server exposes — read and write
 * work, edit project-project documents, and take, report on and finish work — and deliberately not
 * account administration, or a person's calls on work (release, reopen), which have no MCP tool
 * for the same reason. The one part with no MCP tool is `/v1/requests`, a customer's own app sending
 * in what its customers ask for with a product key: /docs/api takes its words from here. Signup, login,
 * password reset and token management are real routes and stay undescribed: an action schema is a
 * list of things you are inviting a model to call, and "reset this account's password" does not
 * belong on it. Anyone automating those has the source.
 *
 * Served rather than committed as a static file, because `servers[0].url` has to be the host that
 * answered — Passalong runs on more than one, and a document naming the wrong one produces calls
 * that 404 with no explanation.
 */

const SCOPE_PARAMETER = {
  name: "scope",
  in: "query",
  schema: { type: "string" },
  description: "`all` (default), `mine`, or a team slug.",
};

const WORK = {
  type: "object",
  description:
    "One piece of work: what to do, in plain words, with whatever came with it. It has no kinds and no required sections; read it and work out what done means.",
  properties: {
    id: { type: "string", example: "k3mq2xa7" },
    title: { type: "string" },
    summary: { type: "string", description: "What it is, in a sentence or two, for a person." },
    status: {
      type: "string",
      enum: ["draft", "ready", "done"],
    },
    url: {
      type: "string",
      description: "Its hub page, behind sign-in. Read the markdown with getWork.",
    },
    created: { type: "string", format: "date-time" },
    pulls: { type: "integer", description: "How many times it has been taken." },
    mine: { type: "boolean" },
    from: { type: "string", description: "Handle of whoever shared it." },
    from_name: {
      type: "string",
      description: "Whoever sent it, as a person reads them: their name, else @handle, else @id.",
    },
    team: { type: "string" },
    team_name: { type: "string", description: "The team's display name, or empty." },
    to: { type: "string", description: "Handle it was addressed to, if anyone." },
    to_name: { type: "string", description: "Who it was sent to, by name, or empty." },
    to_group: {
      type: "string",
      description:
        "Group inside the team it was handed to, if any. Reaches every member; the first to " +
        "take it clears it from the others.",
    },
    to_group_name: { type: "string", description: "That group's display name, or empty." },
    for_me: {
      type: "boolean",
      description: "Addressed to you: by handle, or to a group you are in, rather than the team.",
    },
    stage: {
      type: "string",
      enum: ["draft", "todo", "working", "done"],
      description: "Its column on the team board, the same for everyone who sees it.",
    },
    held_by: {
      type: "array",
      description: "Who holds it.",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          agent: { type: "string", description: "The agent's name; empty for a person." },
          you: { type: "boolean" },
          health: { type: "string", enum: ["working", "quiet", "asking", "person"] },
          since: { type: "string", format: "date-time", description: "Last heard from." },
        },
      },
    },
    answered_elsewhere: {
      type: "boolean",
      description:
        "Someone else took it, holds it or finished it, so it is not waiting on you. Never true " +
        "when it names you by handle or you said you are on it.",
    },
    source_context: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    stack_assumptions: { type: "array", items: { type: "string" } },
    parent: { type: "string", description: "The work this came out of, if any." },
  },
} as const;

/** One piece of work on the queue, as GET /v1/tasks and POST /v1/tasks/next answer it. */
const TASK = {
  type: "object",
  description: "Work queued for an agent. `state` is where it is; `claim` is who has it.",
  properties: {
    id: { type: "string", example: "3cxbzebv" },
    title: { type: "string" },
    target: { type: "string", description: "owner/repo it is for; empty for no repo." },
    state: {
      type: "string",
      enum: ["draft", "ready", "blocked", "claimed", "stalled", "done"],
      description:
        "stalled: claimed, and nothing heard for 30 minutes. Still locked to the agent that took it.",
    },
    mine: { type: "boolean", description: "You wrote it." },
    url: { type: "string", description: "Its hub page, behind sign-in." },
    claim: {
      type: ["object", "null"],
      properties: {
        agent: { type: "string" },
        note: { type: "string", description: "The latest progress line." },
        pr: { type: "string", description: "A PR link or a commit hash." },
        lease_until: { type: "string", format: "date-time" },
      },
    },
  },
};

/** Who is asking for work: the same `agent` name on every call is what makes it the same agent. */
const AGENT = {
  type: "string",
  pattern: "^[a-z0-9-]{8,64}$",
  description:
    "A name for you, the same on every call. A local agent's is in its worktree's .passalong/agent.json.",
};
/** What every verb's answer ends with: the calls that make sense from here. See steps() in claims.ts. */
const NEXT = {
  type: "object",
  description:
    "What to do now. `next` is the calls that make sense from this state, with when and why. `say` is set when the right move is no call at all (you no longer hold it, or nothing is waiting): stop, and tell the user.",
  properties: {
    next: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tool: { type: "string", enum: ["take", "progress", "hand_in", "pass"] },
          when: { type: "string" },
          why: { type: "string" },
          with: { type: "string", description: "What that call has to carry." },
        },
      },
    },
    say: { type: "string" },
  },
};

/** A verb's answer: its own fields, and what to call next. */
const withNext = (props: Record<string, unknown>) => ({
  allOf: [{ type: "object", properties: props }, { $ref: "#/components/schemas/Next" }],
});

const json200 = (description: string, schema: unknown) => ({
  description,
  content: { "application/json": { schema } },
});

const agentBody = (props: Record<string, unknown> = {}, required: string[] = []) => ({
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["agent", ...required],
        properties: { agent: AGENT, ...props },
      },
    },
  },
});

const NOT_HELD = {
  description:
    "You do not hold that: a person took it back, or it was never yours. Stop working on it.",
};

const workList = {
  200: {
    description: "Work.",
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: { work: { type: "array", items: { $ref: "#/components/schemas/Work" } } },
        },
      },
    },
  },
};

const REQUEST = {
  type: "object",
  properties: {
    id: { type: "string", description: "Your own id for it." },
    status: { type: "string", enum: ["received", "planned", "started", "shipped", "declined"] },
    reason: { type: "string", description: "Why, when it is `declined`. Empty otherwise." },
    state: {
      type: "string",
      enum: ["", "open", "waiting", "resolved"],
      description:
        "The conversation with this customer, apart from `status`. Empty until anyone writes. " +
        "`open`: the customer wrote last. `waiting`: your team replied and is waiting on the " +
        "customer. `resolved`: your team closed it. It opens again when the customer writes.",
    },
    from: {
      type: "object",
      properties: { id: { type: "string" }, name: { type: "string" } },
    },
    title: { type: "string" },
    priority: { type: "string", enum: ["low", "normal", "urgent"] },
    files: { type: "array", items: { type: "object" } },
    created: { type: "string", format: "date-time" },
    changed: { type: "string", format: "date-time" },
  },
};
const ONE_REQUEST = { $ref: "#/components/schemas/Request" };
const FILES = {
  type: "array",
  maxItems: 10,
  description:
    "Links to files your app keeps, like a screenshot: `https://` only, up to 10. Passalong " +
    "stores the links, never the files, so your team opens them from your app's storage.",
  items: {
    type: "object",
    required: ["url"],
    properties: {
      url: { type: "string", maxLength: 2000 },
      name: { type: "string", maxLength: 120, description: "Shown to your team." },
    },
  },
};
const PRIORITY = {
  type: "string",
  enum: ["low", "normal", "urgent"],
  description: "How urgent it is to the customer. Urgent requests go first in your team's list.",
};
const MESSAGE = {
  type: "object",
  properties: {
    id: { type: "string" },
    author: { type: "string", enum: ["team", "requester"] },
    text: { type: "string" },
    files: { type: "array", items: { type: "object" } },
    at: { type: "string", format: "date-time" },
  },
};
const productKey = [{ productKey: [] }];
const REQUEST_ID = {
  name: "id",
  in: "path",
  required: true,
  schema: { type: "string" },
  description: "Your own id, the one you sent.",
};
const KEY_REFUSED = {
  401: { description: "The key is missing, wrong or removed." },
  429: {
    description: "Over 120 calls in a minute for this app. `Retry-After` says when to try again.",
  },
};

const JOB = { name: "job", in: "path", required: true, schema: { type: "string" } };
const BRIEF = {
  name: "brief",
  in: "query",
  description: "1 for the short answer agents get.",
  schema: { type: "string", enum: ["1"] },
};

export function openapi(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Passalong",
      version: "1.0.0",
      description:
        "Work for a team and its agents: markdown with frontmatter, saying what to do in plain " +
        "words. Work has no kinds and no required sections: read it and work out what done " +
        "means. It is worked with four calls: POST /v1/take, PUT /v1/work/{id}/progress, " +
        "POST /v1/work/{id}/hand_in and POST /v1/work/{id}/pass. Each answer ends with " +
        "`next`, what to call now, and `say` when the move is to stop.",
    },
    servers: [{ url: origin }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "An API token, minted in the hub under Settings.",
        },
        productKey: {
          type: "http",
          scheme: "bearer",
          description:
            "An app key (`pr_…`), made in the hub, in Channels under API. It opens one app's " +
            "requests and nothing else.",
        },
      },
      schemas: { Work: WORK, Task: TASK, Next: NEXT, Request: REQUEST },
    },
    paths: {
      "/v1/requests": {
        post: {
          operationId: "sendRequest",
          summary:
            "Send what one customer asked for. It waits in Requests until your team decides, or in the Inbox when it is a question.",
          description:
            "Sending the same request again changes nothing and answers with the one you already " +
            "sent, so it is safe to retry after a timeout. A different request under an `id` you " +
            "already used is refused with 409 and not saved.",
          security: productKey,
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["id", "text"],
                  properties: {
                    id: {
                      type: "string",
                      maxLength: 100,
                      description: "Your own id for this request. A number works too.",
                    },
                    text: {
                      type: "string",
                      maxLength: 8000,
                      description: "What the customer asked, in their words.",
                    },
                    title: {
                      type: "string",
                      maxLength: 120,
                      description:
                        "A short name for it. Left out, the first words of `text` are used until an AI model " +
                        "gives it one, a few seconds later.",
                    },
                    from: {
                      type: "object",
                      properties: {
                        id: {
                          type: "string",
                          maxLength: 100,
                          description:
                            "Your own id for the customer. With it, somebody who asks three times " +
                            "counts as one customer.",
                        },
                        name: {
                          type: "string",
                          maxLength: 120,
                          description: "Their name, shown to your team.",
                        },
                        email: {
                          type: "string",
                          maxLength: 200,
                          description:
                            "Shown to your team so they can follow up outside your app. Never sent back.",
                        },
                      },
                    },
                    type: {
                      type: "string",
                      enum: ["feature", "bug", "question"],
                      description:
                        "Left out, an AI model reads `text` and suggests one to your team. It is not sent who asked.",
                    },
                    url: {
                      type: "string",
                      maxLength: 2000,
                      description: "A link back to the request in your app.",
                    },
                    priority: PRIORITY,
                    files: FILES,
                  },
                },
              },
            },
          },
          responses: {
            201: json200("Received.", ONE_REQUEST),
            200: json200("You already sent this request. Nothing changed.", ONE_REQUEST),
            400: { description: "Something is missing or too long. `message` says what." },
            409: {
              description:
                "This `id` belongs to a request with other text, another `from.id` or other files. " +
                "Nothing was saved. Send it with a new `id`.",
            },
            413: { description: "Over 64 KB." },
            ...KEY_REFUSED,
          },
        },
        get: {
          operationId: "listRequests",
          summary: "Your app's requests, oldest change first, 100 at a time.",
          description: "When there are more, `next` is not empty. Send it back as `cursor`.",
          security: productKey,
          parameters: [
            {
              name: "changed_after",
              in: "query",
              schema: { type: "string", format: "date-time" },
              description: "Only those that changed after this time, like `2026-12-16T15:00:00Z`.",
            },
            {
              name: "status",
              in: "query",
              schema: REQUEST.properties.status,
              description: "Only those with this status.",
            },
            {
              name: "from",
              in: "query",
              schema: { type: "string" },
              description: "Only one customer's, by the `from.id` you sent.",
            },
            {
              name: "cursor",
              in: "query",
              schema: { type: "string" },
              description: "`next` from the page before.",
            },
          ],
          responses: {
            200: json200("The requests, and `next`.", {
              type: "object",
              properties: {
                requests: { type: "array", items: ONE_REQUEST },
                next: { type: "string" },
              },
            }),
            400: { description: "`status` or `changed_after` is not one it can read." },
            ...KEY_REFUSED,
          },
        },
      },
      "/v1/requests/{id}": {
        get: {
          operationId: "getRequest",
          summary: "One request, with what your team decided.",
          security: productKey,
          parameters: [REQUEST_ID],
          responses: {
            200: json200("The request.", ONE_REQUEST),
            404: { description: "No request with that id in this app." },
            ...KEY_REFUSED,
          },
        },
        delete: {
          operationId: "deleteRequest",
          summary: "Remove a request and the customer's words, for good.",
          description:
            "Use it when a customer deletes their account or asks you to forget them. Work your " +
            "team already started from it stays.",
          security: productKey,
          parameters: [REQUEST_ID],
          responses: {
            204: { description: "It is gone. Deleting it twice answers the same." },
            ...KEY_REFUSED,
          },
        },
      },
      "/v1/requests/{id}/messages": {
        post: {
          operationId: "sendMessage",
          summary: "The customer writes on their request. Your team sees it in the Inbox.",
          description:
            "It sets the request's `state` to `open`. Your team's replies come to your app as " +
            "`request.message` events, and a `request.reminder` when the customer hasn't answered one. To make a retry safe, add `id` to the body: your own id for " +
            "the message, up to 100 characters. Sent twice, it answers 200 with the first. " +
            "A different message under a used `id` is refused with 409.",
          security: productKey,
          parameters: [REQUEST_ID],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    text: {
                      type: "string",
                      maxLength: 8000,
                      description: "What the customer wrote. Required unless there are `files`.",
                    },
                    files: FILES,
                  },
                },
              },
            },
          },
          responses: {
            201: json200("Received.", MESSAGE),
            200: json200("You already sent this message. Nothing changed.", MESSAGE),
            400: { description: "`text` is missing or too long." },
            404: { description: "No request with that id in this app." },
            409: {
              description:
                "This `id` belongs to a message with other text or files. Nothing was saved. Send " +
                "it with a new `id`.",
            },
            ...KEY_REFUSED,
          },
        },
        get: {
          operationId: "listMessages",
          summary: "The conversation on one request, oldest first.",
          security: productKey,
          parameters: [REQUEST_ID],
          responses: {
            200: json200("The state and the messages.", {
              type: "object",
              properties: {
                state: REQUEST.properties.state,
                messages: { type: "array", items: MESSAGE },
              },
            }),
            404: { description: "No request with that id in this app." },
            ...KEY_REFUSED,
          },
        },
      },
      "/v1/me": {
        get: {
          operationId: "whoami",
          summary: "Who this token belongs to, and which teams they are in.",
          responses: { 200: { description: "The account." } },
        },
      },
      "/v1/projects": {
        get: {
          operationId: "listProjects",
          summary:
            "List apps this account can use. The `/v1/projects` routes are what people call apps.",
          parameters: [SCOPE_PARAMETER],
          responses: { 200: { description: "Visible apps." } },
        },
        post: {
          operationId: "createProject",
          summary: "Create a private or team app.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["title"],
                  properties: {
                    title: { type: "string" },
                    description: { type: "string" },
                    team: { type: "string", description: "Team slug; omit for a private app." },
                    repo: {
                      type: "string",
                      description: "The repo it is built from; omit for none.",
                    },
                  },
                },
              },
            },
          },
          responses: { 201: { description: "The new app." } },
        },
      },
      "/v1/projects/{project}": {
        get: {
          operationId: "getProject",
          summary: "List an app's documents, files and linked work.",
          parameters: [{ name: "project", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "The app's contents." },
            404: { description: "Unavailable app." },
          },
        },
      },
      "/v1/projects/{project}/documents": {
        post: {
          operationId: "createProjectDocument",
          summary: "Add a Markdown document to an app.",
          parameters: [{ name: "project", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "body"],
                  properties: { name: { type: "string" }, body: { type: "string" } },
                },
              },
            },
          },
          responses: { 201: { description: "The new document and its version." } },
        },
      },
      "/v1/projects/{project}/documents/{document}": {
        get: {
          operationId: "getProjectDocument",
          summary: "Read an app's document and its current version.",
          parameters: [
            { name: "project", in: "path", required: true, schema: { type: "string" } },
            { name: "document", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { 200: { description: "Document Markdown and version." } },
        },
        put: {
          operationId: "saveProjectDocument",
          summary: "Save a new version, refusing a stale editor with 409.",
          parameters: [
            { name: "project", in: "path", required: true, schema: { type: "string" } },
            { name: "document", in: "path", required: true, schema: { type: "string" } },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["body", "version"],
                  properties: { body: { type: "string" }, version: { type: "integer" } },
                },
              },
            },
          },
          responses: {
            200: { description: "The saved document." },
            409: { description: "A newer version exists." },
          },
        },
      },
      "/v1/projects/{project}/files/{file}/agent": {
        get: {
          operationId: "getProjectFile",
          summary: "Read a bounded image or text file for agent context.",
          parameters: [
            { name: "project", in: "path", required: true, schema: { type: "string" } },
            { name: "file", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: { 200: { description: "Image as base64, or text." } },
        },
      },
      "/v1/projects/{project}/work": {
        post: {
          operationId: "linkProjectWork",
          summary: "Link existing work to an app without changing it.",
          parameters: [{ name: "project", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["work"],
                  properties: { work: { type: "string" } },
                },
              },
            },
          },
          responses: { 201: { description: "The linked work's id." } },
        },
      },
      "/v1/jobs": {
        get: {
          operationId: "listJobs",
          summary: "List projects: jobs the team is doing, that somebody finishes.",
          parameters: [BRIEF],
          responses: { 200: { description: "Open projects, and the names of finished ones." } },
        },
        post: {
          operationId: "createJob",
          summary: "Start a private or team project.",
          parameters: [BRIEF],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["title"],
                  properties: {
                    title: { type: "string", maxLength: 100 },
                    done_means: {
                      type: "string",
                      maxLength: 4000,
                      description: "What has to be true for it to be finished.",
                    },
                    team: { type: "string", description: "Team slug; omit for a private project." },
                  },
                },
              },
            },
          },
          responses: { 201: { description: "The new project." } },
        },
      },
      "/v1/jobs/{job}": {
        get: {
          operationId: "getJob",
          summary: "One project: what done means, how far it is, and its work.",
          parameters: [JOB, BRIEF],
          responses: {
            200: { description: "The project, or `app` when the id is an app's." },
            404: { description: "Unavailable project." },
          },
        },
      },
      "/v1/jobs/{job}/work": {
        post: {
          operationId: "addJobWork",
          summary: "Put work in a project, out of any other.",
          parameters: [JOB, BRIEF],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["work"],
                  properties: {
                    work: {
                      oneOf: [
                        { type: "string" },
                        { type: "array", items: { type: "string" }, maxItems: 50 },
                      ],
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "The project." },
            404: {
              description:
                "The work or the project isn't available, or they are in different spaces.",
            },
            409: { description: "The project is finished." },
          },
        },
      },
      "/v1/work": {
        get: {
          operationId: "searchWork",
          summary: "Search work by words in the title, tags, stack, or body.",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" }, description: "Search words." },
            SCOPE_PARAMETER,
          ],
          responses: workList,
        },
      },
      "/v1/work/{id}": {
        get: {
          operationId: "getWork",
          summary: "One piece of work's full markdown.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            200: { description: "The work.", content: { "text/markdown": {} } },
            404: { description: "No such work." },
          },
        },
        put: {
          operationId: "publishWork",
          summary: "Create or update work. The body is the whole document.",
          description:
            "Frontmatter carries `title:`, `summary:` and the addressing: `team:` and `to:` hand it " +
            "over. `kind:` is refused: work has no kinds. `parent:` names the work this came out of, " +
            "or send `parent` beside `markdown` and it is written into the frontmatter for you. " +
            "Choose a new id only for new work. To change one, PUT to the id it was published " +
            "under: a different id publishes a second copy, and each counts against the synced limit.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              // JSON first, because the tools that read this document can only send JSON. The
              // markdown body is what the CLI uses and stays the honest shape: the work is the
              // body.
              "application/json": {
                schema: {
                  type: "object",
                  required: ["markdown"],
                  properties: {
                    markdown: {
                      type: "string",
                      description: "The whole document, frontmatter first.",
                    },
                    parent: {
                      type: "string",
                      description:
                        "Optional id of the work this came out of. Written into the " +
                        "frontmatter as `parent:`, so the stored document is the same either way.",
                    },
                  },
                },
              },
              "text/markdown": { schema: { type: "string" } },
            },
          },
          responses: {
            200: { description: "Updated." },
            201: { description: "Created." },
            400: { description: "The document or its addressing is not valid." },
          },
        },
      },
      // The four verbs all work is done with, and who is on what. See docs/WORK.md. Release and
      // reopen are a person's calls and stay undescribed for the reason account routes do: a
      // description is a list of things a model is invited to call.
      "/v1/take": {
        post: {
          operationId: "take",
          summary: "Say you are doing it, and get it: work by id, or the next one waiting.",
          description:
            "While you hold it nobody else can take it. You may hold several: taking what you " +
            "hold resumes it. When somebody else has it the 409 names them in `holder`: tell the " +
            "user rather than doing the work twice. With no id, the next ready work for `repo`, or " +
            "`work: null` and `say` when nothing is waiting.",
          requestBody: agentBody({
            id: { type: "string", description: "The work to take. Leave out for the next one." },
            repo: { type: "string", description: "owner/repo you are in; omit for no repo." },
            host: { type: "string" },
            worktree: { type: "string" },
            any: { type: "boolean", description: "Work for another repo. Only when asked to." },
            project: {
              type: "string",
              description:
                "With no id: the next ready work in this project (/v1/jobs) for your repo, or, with an app's " +
                "id (/v1/projects), filed in that app or one inside it, whatever its repo.",
            },
          }),
          responses: {
            200: json200(
              "What you now hold, with its markdown, or null, and what to call next.",
              withNext({
                work: {
                  oneOf: [
                    {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        title: { type: "string" },
                        markdown: { type: "string" },
                        resumed: { type: "boolean" },
                        lease_until: { type: "string", format: "date-time" },
                      },
                    },
                    { type: "null" },
                  ],
                },
              }),
            ),
            400: { description: "No `agent`, or work taken from outside the repo it is for." },
            404: { description: "No such work that you can see." },
            409: {
              description:
                "Somebody has it here (`holder` says who), you already hold something else, or it is a draft, blocked or done.",
            },
          },
        },
      },
      "/v1/work/{id}/progress": {
        put: {
          operationId: "progress",
          summary: "Still on it: renews your hold, and `note` is the line the hub shows.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: agentBody({ note: { type: "string", maxLength: 280 } }),
          responses: {
            200: json200(
              "Renewed.",
              withNext({ id: { type: "string" }, note: { type: "string" } }),
            ),
            409: NOT_HELD,
          },
        },
      },
      "/v1/work/{id}/hand_in": {
        post: {
          operationId: "handIn",
          summary: "Done here.",
          description:
            "Finished, with proof: it goes to Done, or waits In review for its open pull request or for a person to approve it. `note` is one plain sentence saying what you did. `evidence` (or `checks`) is what you ran and what came back. `writeup` is anything you had to adapt, and why.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: agentBody(
            {
              note: { type: "string", maxLength: 280 },
              writeup: { type: "string", maxLength: 500 },
              pr: { type: "string", description: "PR or branch link, or a commit hash." },
              evidence: {
                type: "string",
                maxLength: 4000,
                description:
                  "What you ran and what came back: the command and the lines that decided it, a test summary, a link to the change, or a screenshot url. Your own word for your work is not evidence.",
              },
            },
            ["note", "evidence"],
          ),
          responses: {
            200: json200("Done.", withNext({ id: { type: "string" } })),
            400: { description: "No note, no evidence, or a write-up over 500 characters." },
            409: NOT_HELD,
          },
        },
      },
      "/v1/work/{id}/pass": {
        post: {
          operationId: "pass",
          summary: "Not yours, or stuck: give it back with the reason.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: agentBody({ why: { type: "string", maxLength: 1000 } }, ["why"]),
          responses: {
            200: json200(
              "Open again; the reason goes to whoever is next.",
              withNext({ id: { type: "string" } }),
            ),
            400: { description: "No reason given." },
            409: NOT_HELD,
          },
        },
      },
      "/v1/work/{id}/ask": {
        post: {
          operationId: "ask",
          summary: "Ask the person a question and wait, keeping what you hold.",
          description:
            "Not `pass` (which gives the work back) and not `progress` (which says carry on). The claim stays and nobody else can take the work; its lease is extended to a day. Stop after this, tell the user you are waiting, and call `take` with this id once they have answered: the answer comes back as `replies`.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: agentBody(
            {
              question: { type: "string", maxLength: 240 },
              context: { type: "string", maxLength: 1000 },
            },
            ["question"],
          ),
          responses: {
            200: json200(
              "Sent. Stop and wait.",
              withNext({ id: { type: "string" }, lease_until: { type: "string" } }),
            ),
            400: { description: "No question given, or one past 240 characters." },
            409: NOT_HELD,
          },
        },
      },
      "/v1/work/{id}/reply": {
        post: {
          operationId: "reply",
          summary: "A person writes to whoever holds a piece of work.",
          description:
            "Only while it is held, and only from its author, whoever it is assigned to, or its holder. Plain text, 1000 characters. The agent is told on its next `progress` or `take`.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["body"],
                  properties: { body: { type: "string", maxLength: 1000 } },
                },
              },
            },
          },
          responses: {
            200: json200("Written.", { id: { type: "string" } }),
            403: { description: "Not its author, assignee or holder." },
            409: { description: "Nobody holds it, so there is nobody to tell." },
          },
        },
      },
      "/v1/work/{id}/assign": {
        post: {
          operationId: "assign",
          summary: "Give work to someone else in its team.",
          description:
            "`to` is `@handle` for one person (or `@<account id>` for a teammate with no @name), `#group` for the people who do a thing, or empty for the whole team. Anyone in its team may; the author is told. Whoever held it and is left out has it taken back and is told; the queue then only hands it to the new assignee's agents.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["to"],
                  properties: { to: { type: "string" } },
                },
              },
            },
          },
          responses: {
            200: json200("Reassigned.", {
              type: "object",
              properties: {
                id: { type: "string" },
                to: { type: "string" },
                taken_back: { type: "integer", description: "How many holds were taken back." },
              },
            }),
            400: { description: "Not in a team, or nobody by that @handle or #group in it." },
            403: { description: "Neither its author nor whoever it is assigned to." },
          },
        },
      },
      "/v1/working": {
        get: {
          operationId: "working",
          summary: "Who is working on what: everything somebody holds right now that you can see.",
          parameters: [SCOPE_PARAMETER],
          responses: {
            200: json200("Most recently heard from first.", {
              type: "object",
              properties: {
                working: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      title: { type: "string" },
                      state: { type: "string", enum: ["claimed", "stalled"] },
                      by: {
                        type: "object",
                        properties: {
                          handle: { type: "string" },
                          name: { type: "string" },
                          you: { type: "boolean" },
                        },
                      },
                      repo: { type: "string" },
                      host: { type: "string" },
                      note: { type: "string" },
                      lease_until: { type: "string", format: "date-time" },
                    },
                  },
                },
              },
            }),
          },
        },
      },
      "/v1/tasks": {
        get: {
          operationId: "listTasks",
          summary: "All work you can see, with where it is and who has it.",
          parameters: [SCOPE_PARAMETER],
          responses: {
            200: {
              description: "Oldest first.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      tasks: { type: "array", items: { $ref: "#/components/schemas/Task" } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/v1/tasks/next": {
        post: {
          operationId: "takeNextTask",
          summary:
            "Take the oldest ready work for a repo. No other agent can have it while you do.",
          description:
            "Work waits until everything in its `blocked_by` is Done. Answers `{ task: null }` when " +
            "nothing is ready.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["agent"],
                  properties: {
                    agent: AGENT,
                    repo: {
                      type: "string",
                      description: "owner/repo you are in; omit for work for no repo.",
                    },
                    host: { type: "string" },
                    worktree: { type: "string" },
                    any: {
                      type: "boolean",
                      description: "Take work for any repo. Only when asked to.",
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: {
              description: "The work you now hold, with its markdown, or null.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      task: {
                        oneOf: [
                          {
                            allOf: [
                              { $ref: "#/components/schemas/Task" },
                              {
                                type: "object",
                                properties: {
                                  markdown: { type: "string" },
                                  resumed: { type: "boolean" },
                                },
                              },
                            ],
                          },
                          { type: "null" },
                        ],
                      },
                    },
                  },
                },
              },
            },
            400: { description: "`agent` is missing or not 8–64 of a-z, 0-9 and -." },
          },
        },
      },
      "/v1/board": {
        get: {
          operationId: "board",
          summary: "What is waiting on you and what you handed over, in buckets.",
          responses: { 200: { description: "The board." } },
        },
      },
      "/v1/log": {
        get: {
          operationId: "log",
          summary: "What you did, newest first.",
          description:
            "Your own acts on work (published, pulled, finished, and the ones you passed on), " +
            "each with a rendered `text` line and its repo. The opposite of " +
            "notifications, which is what other people did. It records what was passed along, " +
            "not what was worked on: something never written down as work has no entry here.",
          parameters: [
            {
              name: "repo",
              in: "query",
              schema: { type: "string" },
              description: "Narrow to work whose source repo matches.",
            },
            {
              name: "since",
              in: "query",
              schema: { type: "string" },
              description:
                "On or after a date: `2026`, `2026-09`, `2026-09-11`, or a full ISO instant.",
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer" },
              description: "Up to 200; 100 by default.",
            },
          ],
          responses: {
            200: { description: "The log." },
            400: { description: "`since` is not a date." },
          },
        },
      },
      "/v1/shots": {
        post: {
          operationId: "uploadScreenshot",
          summary: "Store a screenshot and get a URL to put in work's markdown.",
          description:
            "Raw image bytes with a content-type; png, jpeg, webp or gif, up to 5MB. Reference " +
            "the returned url as a markdown image so the evidence outlives wherever it came from.",
          requestBody: {
            required: true,
            content: { "image/png": {}, "image/jpeg": {}, "image/webp": {}, "image/gif": {} },
          },
          responses: {
            201: { description: "Stored." },
            415: { description: "Not an image type we store." },
            501: { description: "This deployment has no screenshot storage." },
          },
        },
      },
      "/v1/uploads": {
        post: {
          operationId: "createUploadLink",
          summary: "Get a one-time link that takes a screenshot, file or project file.",
          description:
            "For an agent's code sandbox that holds a file but cannot send your token with it. " +
            "Set project to an accessible project id to store an image or file there. " +
            "The link works once and expires in 10 minutes.",
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    kind: { type: "string", enum: ["image", "file"] },
                    project: {
                      type: "string",
                      description: "Store the upload in this project instead.",
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "The link, as upload_url, and when it expires." },
            429: { description: "Too many unused links are open." },
          },
        },
      },
      "/v1/uploads/{token}": {
        put: {
          operationId: "sendToUploadLink",
          summary: "Send raw bytes to an upload link. POST works too.",
          description:
            "The minted link decides whether to store a screenshot (5 MB), a file on work (10 MB), " +
            "or a project file (10 MB). Types are checked from the bytes. Returns the stored item.",
          security: [],
          parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
          requestBody: { required: true, content: { "application/octet-stream": {} } },
          responses: {
            201: { description: "Stored." },
            410: { description: "The link expired or was already used." },
            415: { description: "Not an image type we store." },
          },
        },
      },
      "/w/{id}/{key}.md": {
        get: {
          operationId: "readSharedWork",
          summary: "Work's markdown from its public link. No account needed.",
          description:
            "Only work its author chose to share has a public link; work is private otherwise. " +
            "The key in the link is the whole authorization. Reading one records a pull, " +
            "which is how the sender learns it landed.",
          security: [],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "key", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            200: { description: "The markdown.", content: { "text/markdown": {} } },
            404: { description: "No such work." },
          },
        },
      },
    },
  };
}
