// Keep partial datasets out of React state, including on concurrent changes.
export async function completePages(
  a: any,
  fetchPage: (url: string) => Promise<any>,
) {
  const queue = Object.entries<string>(a.next || {});
  const workers = Array.from(
    { length: Math.min(3, queue.length) },
    async () => {
      while (queue.length) {
        const [kind, first] = queue.shift()!;
        const rows =
          a.data && Object.hasOwn(a.data, kind) ? a.data[kind] : a[kind];
        let after: string | null = first;
        const seen = new Set<string>();
        while (after) {
          if (seen.has(after)) throw Error("Repeated cursor");
          seen.add(after);
          const query = new URLSearchParams({
            page: kind,
            after,
            revision: String(a.revision),
          });
          const p = await fetchPage("/api/farm?" + query.toString());
          if (
            p.revision !== a.revision ||
            p.actor !== a.user.id ||
            p.role !== a.user.role
          )
            throw Error(
              "Records or permissions changed. Refresh to try again.",
            );
          rows.push(...p.rows);
          after = p.next;
        }
      }
    },
  );
  await Promise.all(workers);
  delete a.next;
  return a;
}
