"use client";

import { useState, type FormEvent } from "react";
import { call } from "@/lib/actions";
import { getBrowserClient } from "@/lib/supabase/client";

const FILES = [
  { name: "front", label: "Front of your passport, ID card or driving licence", required: true },
  { name: "back", label: "Back of it (not needed for a passport)", required: false },
  { name: "selfie", label: "A photo of you holding the document", required: true },
];
const TYPES = "image/jpeg,image/png,image/webp,application/pdf", MOST = 10 * 1024 * 1024;

/** Files go straight from the browser to private storage, never through our web server. */
export function IdentityForm({ trader }: { trader: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget), chosen = FILES.map((f) => ({ ...f, file: form.get(f.name) as File })).filter((f) => f.file.size > 0);
    const bad = chosen.find((f) => f.file.size > MOST || !TYPES.split(",").includes(f.file.type));
    if (bad) return setError(`“${bad.file.name}” cannot be used. Send a photo or a PDF of 10 MB or less.`);
    setBusy(true);
    setError("");
    try {
      const store = getBrowserClient().storage.from("identity"), sent = new FormData();
      await Promise.all(chosen.map(async (f) => {
        const path = `${trader}/${crypto.randomUUID()}`, { error } = await store.upload(path, f.file, { contentType: f.file.type });
        if (error) throw error;
        sent.set(`v:${f.name}`, path);
      }));
      const result = await call("send_identity", null, sent);
      if (result?.error) setError(result.error);
    } catch {
      setError("Your files did not arrive. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <form onSubmit={send} className="space-y-5">
      {FILES.map((f) => <label key={f.name} className="block"><span className="label">{f.label}</span><input type="file" name={f.name} required={f.required} accept={TYPES} className="field file:mr-3 file:cursor-pointer file:rounded-[7px] file:bg-hover file:px-3 file:py-1 file:font-semibold" /></label>)}
      <button disabled={busy} className="btn btn-primary">{busy ? "Sending…" : "Send documents"}</button>
      <p role="alert" className="text-[0.85rem] text-danger empty:hidden">{error}</p>
    </form>
  );
}
