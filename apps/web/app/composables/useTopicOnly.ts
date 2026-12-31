import type { TopicKind, TopicOnly } from "~/types/requests";

/** What a request can be. A question waits in the Inbox instead: it wants an answer, not a decision. */
export const TOPIC_KINDS: { id: TopicKind; label: string }[] = [
  { id: "feature", label: "Features" },
  { id: "bug", label: "Bugs" },
];

/** The type the address narrows Requests to, if it does. */
export function useTopicOnly() {
  const route = useRoute();
  return computed<TopicOnly>(() => {
    const kind = TOPIC_KINDS.find((k) => k.id === route.query.kind)?.id;
    return kind ? { kind } : {};
  });
}
