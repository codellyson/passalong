// What every superadmin page and its frame share: who is signed in, whether they have given the code
// from their authenticator app, and the numbers the rail and the overview both show.
import { useQuery } from "@tanstack/vue-query";
import type { Overview, SecondFactor } from "~/types/superadmin";

export function useSuperadmin() {
  const { api, json, signedIn, data } = useHub();
  const isAdmin = computed(() => data.value.me?.role === "super");
  const second = useQuery({
    queryKey: [SUPERADMIN_KEY, "second"],
    queryFn: () => api<SecondFactor>("/v1/admin/second"),
    enabled: computed(() => signedIn.value && isAdmin.value),
    // A code lasts a sign-in half a day. Asked again now and then, so a tab left open notices.
    refetchInterval: 5 * 60_000,
  });
  /**
   * Recovery codes are on screen, and shown this once: nothing takes the page away until they are kept,
   * not even coming back to the tab from a password manager.
   */
  const keeping = useState("superadmin:keeping", () => false);
  /** Nothing else answers before this, so nothing else is asked. */
  const ready = computed(
    () => signedIn.value && second.data.value?.passed === true && !keeping.value,
  );
  const overview = useQuery({
    queryKey: [SUPERADMIN_KEY, "overview"],
    queryFn: () => api<Overview>("/v1/admin/overview"),
    enabled: ready,
    staleTime: 60_000,
  });
  return { api, json, isAdmin, second, keeping, ready, overview };
}
