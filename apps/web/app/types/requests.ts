/** What a team's customers ask for, as `/v1/topics` gives it (apps/api/src/requests.ts). */
export type TopicStatus = "received" | "planned" | "started" | "shipped" | "declined";
/** The tabs: what is being built is one of them, taken or not. */
export type TopicTab = Exclude<TopicStatus, "started">;

export interface Topic {
  id: string;
  title: string;
  status: TopicStatus;
  reason: string;
  project: { id: string; title: string; color: string };
  team: string;
  customers: number;
  asked: number;
  first: string;
  latest: string;
  decided: { at: string; by: string } | null;
  work: {
    id: string;
    title: string;
    status: string;
    outcome: string;
    held_by: string[];
    stage: string;
    to: string;
  } | null;
}
export interface TopicRow extends Topic {
  said: string;
  names: string[];
}
export interface TopicList {
  counts: Record<TopicTab, number>;
  products: { id: string; title: string; color: string }[];
  topics: TopicRow[];
}
export interface TopicWhole extends Topic {
  requests: {
    id: string;
    name: string;
    text: string;
    type: string;
    url: string;
    created: string;
  }[];
}
