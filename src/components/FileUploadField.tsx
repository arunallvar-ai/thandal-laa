"use client";

import { useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";

interface Props {
  /** form field that receives the storage path */
  name: string;
  bucket: "borrower-photos" | "agency-logos" | "settlement-evidence";
  orgId: string;
  /** settlement evidence lives under {org}/{user}/... */
  perUser?: boolean;
  label: string;
  uploadedLabel: string;
  errorLabel: string;
  capture?: boolean;
  initialPath?: string;
}

/** Matches each bucket's server-side limit (borrower photos: 50 MB, migration 0018). */
const MAX_BYTES: Record<Props["bucket"], number> = { "borrower-photos": 50 * 1024 * 1024, "agency-logos": 2 * 1024 * 1024, "settlement-evidence": 5 * 1024 * 1024 };
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf" };

/** Uploads straight to a PRIVATE bucket with the user's own session; storage RLS decides who may write. */
export function FileUploadField({ name, bucket, orgId, perUser = false, label, uploadedLabel, errorLabel, capture = false, initialPath = "" }: Props) {
  const [path, setPath] = useState(initialPath);
  const [status, setStatus] = useState<"idle" | "busy" | "error">("idle");

  async function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = EXT[file.type];
    if (!ext || file.size > MAX_BYTES[bucket]) {
      setStatus("error");
      return;
    }
    setStatus("busy");
    const supabase = createClient();
    let folder = orgId;
    if (perUser) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setStatus("error");
        return;
      }
      folder = `${orgId}/${user.id}`;
    }
    const objectPath = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(objectPath, file, { contentType: file.type, upsert: false });
    if (error) {
      setStatus("error");
      return;
    }
    setPath(objectPath);
    setStatus("idle");
  }

  return (
    <div className="field">
      <label>
        {label}
        <input type="file" accept={bucket === "settlement-evidence" ? "image/*,application/pdf" : "image/*"} capture={capture ? "environment" : undefined} onChange={onChange} />
      </label>
      <input type="hidden" name={name} value={path} />
      {status === "busy" ? <p className="muted">…</p> : null}
      {status === "error" ? <p className="msg error">{errorLabel}</p> : null}
      {path && status === "idle" ? <p className="muted">✓ {uploadedLabel}</p> : null}
    </div>
  );
}
