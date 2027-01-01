"use client";

import { useState } from "react";

export function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[220px] flex-1"><span className="label">Your link</span><input readOnly value={link} className="field" onFocus={(e) => e.target.select()} /></label>
      <button type="button" className="btn btn-primary" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy link"}</button>
      <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
    </div>
  );
}
