import type { TopicKind, TopicOnly } from "~/types/requests";

export const TOPIC_KINDS: { id: TopicKind; label: string }[] = [
  { id: "feature", label: "Features" },
  { id: "bug", label: "Bugs" },
  { id: "question", label: "Questions" },
];

/** What the address narrows Requests to: a type, the website chat, both or neither. */
export function useTopicOnly() {
  const route = useRoute();
  return computed<TopicOnly>(() => {
    const kind = TOPIC_KINDS.find((k) => k.id === route.query.kind)?.id;
    return { ...(kind && { kind }), ...(route.query.from === "chat" && { from: "chat" as const }) };
  });
}
