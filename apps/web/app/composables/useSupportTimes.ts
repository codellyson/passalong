// How long support waits before a reminder, closing, and emailing the team, in words. An admin can
// change them (superadmin's Support times), so the hub never writes one down itself.
import { useQuery } from "@tanstack/vue-query";
import { type SupportTimes, span, USUAL } from "#api/support-times";

export function useSupportTimes() {
  const { api, ready } = useHub();
  const timesQ = useQuery({
    queryKey: ["support-times"],
    queryFn: async () => (await api<SupportTimes>("/v1/support-times")) ?? USUAL,
    enabled: ready,
    staleTime: 5 * 60_000,
  });
  return computed(() => {
    const t = timesQ.data.value ?? USUAL;
    return {
      remind: span(t.remind),
      again: span(t.again),
      close: span(t.close),
      alert: span(t.alert),
    };
  });
}
