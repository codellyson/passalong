// The calls on /docs/api, the ones a customer's own app is meant to build on. Their words are read
// from the API's description (apps/api/src/openapi.ts), so nothing is written twice.

/**
 * What we promise to people outside, in the page's order. The description holds far more, for
 * agents: add a call here only when it is one we will not change under somebody's app.
 */
export const PUBLIC_CALLS = [
  "sendRequest",
  "listRequests",
  "getRequest",
  "sendMessage",
  "listMessages",
  "deleteRequest",
];

export interface ApiField {
  name: string;
  type: string;
  note: string;
  required: boolean;
}
export interface ApiCall {
  id: string;
  name: string;
  method: string;
  path: string;
  summary: string;
  note: string;
  /** What it takes, by where it goes. A part of the path is listed only when there is more to say. */
  takes: { where: string; fields: ApiField[] }[];
  answers: { code: string; note: string }[];
  /** What an example sends, and what the page lets somebody change before trying it. */
  inputs: ApiInput[];
}
export interface ApiInput {
  name: string;
  where: "path" | "query" | "body";
  required: boolean;
  value: string;
}

interface Schema {
  type?: string | string[];
  enum?: string[];
  maxLength?: number;
  description?: string;
  required?: string[];
  properties?: Record<string, Schema>;
}
interface Operation {
  operationId: string;
  summary: string;
  description?: string;
  parameters?: {
    name: string;
    in: string;
    required?: boolean;
    description?: string;
    schema?: Schema;
  }[];
  requestBody?: { content: Record<string, { schema?: Schema }> };
  responses: Record<string, { description: string }>;
}

/** What an example sends for each name. One missing here shows as "…", and the test says so. */
const SAMPLES: Record<string, string> = {
  id: "81",
  text: "Can I get a dark mode? The page is bright at night.",
  "from.id": "cus_42",
  "from.name": "Maya Lindqvist",
  "from.email": "maya@example.com",
  changed_after: "2026-12-16T15:00:00Z",
};
const sample = (name: string) => SAMPLES[name] ?? "…";

/** Optional, and still worth showing: what most people calling it would send. */
const SHOWN: Record<string, string[]> = {
  sendRequest: ["from.id", "from.name"],
  listRequests: ["changed_after"],
};

const typeOf = (s?: Schema) => [s?.type ?? "string"].flat().join(" or ");
const noteOf = (s?: Schema) =>
  [
    s?.description,
    s?.maxLength && `${s.maxLength.toLocaleString("en")} characters at most.`,
    s?.enum && `One of ${s.enum.map((v) => `\`${v}\``).join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");

const NAMES: Record<string, string> = {
  sendRequest: "Send a request",
  listRequests: "List requests",
  getRequest: "Get a request",
  sendMessage: "Send a customer's message",
  listMessages: "Read the conversation",
  deleteRequest: "Delete a request",
};

/** A body's fields by name, with one inside another as `from.id`. */
const fieldsOf = (s?: Schema, under = ""): ApiField[] =>
  Object.entries(s?.properties ?? {}).flatMap(([name, f]) =>
    f.properties
      ? fieldsOf(f, `${under}${name}.`)
      : {
          name: under + name,
          type: typeOf(f),
          note: noteOf(f),
          required: Boolean(s?.required?.includes(name)),
        },
  );

/** A call with these values in it. An optional one left empty is not sent. */
export function requestOf(call: ApiCall, values: Record<string, string>) {
  const at = (where: ApiInput["where"]) =>
    call.inputs.filter((i) => i.where === where && (i.required || values[i.name]));
  const path = at("path").reduce(
    (p, i) => p.replace(`{${i.name}}`, encodeURIComponent(values[i.name] ?? "")),
    call.path,
  );
  const query = at("query")
    .map((i) => `${i.name}=${encodeURIComponent(values[i.name] ?? "")}`)
    .join("&");
  const body: Record<string, unknown> = {};
  for (const i of at("body")) {
    const [name, inner] = i.name.split(".") as [string, string?];
    const value = values[i.name] ?? "";
    body[name] = inner ? { ...(body[name] as object), [inner]: value } : value;
  }
  return {
    url: query ? `${path}?${query}` : path,
    body: at("body").length ? JSON.stringify(body, null, 2) : undefined,
  };
}

/** The same call, to paste into a terminal. */
export function curlOf(call: ApiCall, values: Record<string, string>, origin: string) {
  const { url, body } = requestOf(call, values);
  const lines = [`curl ${call.method === "GET" ? "" : `-X ${call.method} `}"${origin}${url}"`];
  lines.push(`-H "Authorization: Bearer $PASSALONG_KEY"`);
  // A quote would end the shell's string, so it is closed, escaped and opened again.
  if (body)
    lines.push(
      "-H 'content-type: application/json'",
      `-d '${body.replaceAll("\n", "\n  ").replaceAll("'", "'\\''")}'`,
    );
  return lines.join(" \\\n  ");
}

/** An example's own values. */
export const samplesOf = (call: ApiCall) =>
  Object.fromEntries(call.inputs.map((i) => [i.name, i.value]));

export function apiCalls(doc: { paths: object }): ApiCall[] {
  const calls = Object.entries(doc.paths).flatMap(([path, methods]) =>
    Object.entries(methods as Record<string, Operation>).map(([method, op]) => ({
      path,
      method: method.toUpperCase(),
      op,
    })),
  );
  return PUBLIC_CALLS.map((id) => {
    const { path, method, op } = calls.find((c) => c.op.operationId === id)!;
    const body = op.requestBody?.content["application/json"]?.schema;
    const at = (where: string) =>
      (op.parameters ?? [])
        .filter((p) => p.in === where)
        .map((p) => ({
          name: p.name,
          type: typeOf(p.schema),
          note: noteOf({ ...p.schema, description: p.description }),
          required: Boolean(p.required),
        }));
    return {
      id,
      name: NAMES[id]!,
      method,
      path,
      summary: op.summary,
      note: op.description ?? "",
      takes: [
        { where: "Path", fields: at("path").filter((f) => f.note) },
        { where: "Query", fields: at("query") },
        {
          where: "Body",
          fields: fieldsOf(body),
        },
      ].filter((t) => t.fields.length),
      answers: Object.entries(op.responses).map(([code, r]) => ({ code, note: r.description })),
      inputs: [
        ...(op.parameters ?? []).map((p) => ({
          name: p.name,
          where: p.in as "path" | "query",
          required: Boolean(p.required),
          value: sample(p.name),
        })),
        ...fieldsOf(body).map((f) => ({
          name: f.name,
          where: "body" as const,
          required: f.required,
          value: sample(f.name),
        })),
      ].map((i) => (i.required || SHOWN[id]?.includes(i.name) ? i : { ...i, value: "" })),
    };
  });
}

/** Code cut into what a reader tells apart: comments, strings and everything else. */
export function tinted(code: string): { kind: "note" | "text" | ""; s: string }[] {
  return code
    .split(/(^\s*(?:#|\/\/).*$|"(?:[^"\\\n]|\\.)*"|`[^`]*`)/m)
    .filter(Boolean)
    .map((s) => ({
      kind: /^\s*(#|\/\/)/.test(s) ? "note" : /^["`]/.test(s) ? "text" : "",
      s,
    }));
}

/** What a receiver checks, shown on both docs pages with events. */
export const VERIFY = `// Node: check a Passalong event before trusting it
import { createHmac, timingSafeEqual } from "node:crypto";

function fromPassalong(rawBody, header, secret) {
  const t = Number(/t=(\\d+)/.exec(header)?.[1]);
  const v1 = /v1=([0-9a-f]{64})/.exec(header)?.[1];
  if (!t || !v1 || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const want = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  return timingSafeEqual(Buffer.from(want), Buffer.from(v1));
}`;
