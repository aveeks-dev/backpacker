export function CourseRetry({ retry }: { retry: () => void }) {
  return (
    <section role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
      <h2 className="font-semibold">We couldn’t load the full schedule.</h2>
      <p className="mt-1">Your saved choices are unchanged. Check your connection and try again.</p>
      <button type="button" onClick={retry} className="mt-3 rounded-md bg-michigan px-4 py-3 font-medium text-white hover:bg-michigan-light">
        Retry course lookup
      </button>
    </section>
  );
}
