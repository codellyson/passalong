// Counts moving between pages inside the app. The first page is counted by the server that sent it
// (server/plugins/page-views.ts), and a change of tab, filter or search is the same page.
export default defineNuxtPlugin(() => {
  const seen = useSeen();
  useRouter().afterEach((to, from, failure) => {
    if (failure || !from.matched.length || to.path === from.path) return;
    seen(to.path);
  });
});
