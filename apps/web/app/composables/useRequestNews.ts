/**
 * Marks what customers sent as read once you are where its notification leads: on the conversation or
 * request itself, whichever page shows it, or on the list `covers` says holds it.
 */
export function useRequestNews(covers: (page: string) => boolean) {
  const { notificationsQ, markRead } = useHub();
  const route = useRoute();
  const idIn = (page: string) => new URLSearchParams(page.split("?")[1]).get("id");
  watch(
    () =>
      (notificationsQ.data.value?.notifications ?? []).filter(
        (n) =>
          (n.kind === "requested" || n.kind === "request_reply") &&
          !n.read &&
          (route.query.id ? idIn(n.page) === route.query.id : covers(n.page)),
      ),
    (news) => {
      if (news.length && document.visibilityState === "visible")
        void markRead(news.map((n) => n.id));
    },
    { immediate: import.meta.client },
  );
}
