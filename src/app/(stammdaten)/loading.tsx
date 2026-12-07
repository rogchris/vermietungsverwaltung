// Platzhalter in der Form einer Seite, solange der Server Daten lädt. Die Navigation bleibt bedienbar.
export default function Loading() {
  return <div aria-busy="true" className="grid gap-5">
    <span className="sr-only">Seite wird geladen …</span>
    <div aria-hidden="true" className="grid animate-pulse gap-5 motion-reduce:animate-none">
      <div className="grid gap-2">
        <div className="h-8 w-48 rounded-md bg-card" />
        <div className="h-4 w-72 max-w-full rounded-md bg-card" />
      </div>
      {[0, 1].map((item) => <div key={item} className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:p-6">
        <div className="h-5 w-40 rounded-md bg-border" />
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((line) => <div key={line} className="h-10 rounded-md bg-border/60" />)}
        </div>
      </div>)}
    </div>
  </div>;
}
