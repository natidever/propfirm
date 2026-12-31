"use client";

export default function ErrorPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div className="space-y-4">
        <h1 className="text-[1.35rem] font-semibold">This page could not load</h1>
        <p className="text-muted">Nothing was changed. Try again in a moment.</p>
        <button onClick={() => location.reload()} className="btn btn-primary">Try again</button>
      </div>
    </main>
  );
}
