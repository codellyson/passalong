// The guides /learn lists. Whether one is live is shared/pages.ts's call, not the file's own
// `draft`, as on the guide itself.
import { isPublic } from "#shared/pages";

export default defineEventHandler(async () => ({
  guides: (await allPosts("learn"))
    .filter((p) => isPublic(`/learn/${p.slug}`))
    .map(({ slug, title, description, minutes }) => ({ slug, title, description, minutes })),
}));
