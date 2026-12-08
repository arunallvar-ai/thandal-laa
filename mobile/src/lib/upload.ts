import * as ImagePicker from "expo-image-picker";
import { supabase } from "./supabase";
import { uuid } from "./format";

export type PickResult = { path: string; uri: string } | { error: "denied" | "cancelled" | "upload" };

/**
 * Take a photo (or pick one) and upload it to a PRIVATE storage bucket with the user's own session.
 * Storage rules decide who may write: borrower photos under <agency>/, settlement receipts under <agency>/<user>/.
 */
export async function pickAndUpload(opts: { bucket: "borrower-photos" | "settlement-evidence" | "agency-logos"; folder: string; camera: boolean; crop?: boolean }): Promise<PickResult> {
  const perm = opts.camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { error: "denied" };
  // Square crop for faces and logos; documents (ID proof, receipts) keep their full frame and a little more detail.
  const crop = opts.crop ?? opts.bucket !== "settlement-evidence";
  const options: ImagePicker.ImagePickerOptions = crop
    ? { mediaTypes: ["images"], quality: 0.6, allowsEditing: true, aspect: [1, 1] }
    : { mediaTypes: ["images"], quality: 0.75, allowsEditing: false };
  const res = opts.camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (res.canceled || !res.assets[0]) return { error: "cancelled" };
  return uploadAsset(res.assets[0], opts.bucket, opts.folder);
}

/**
 * Pick any number of photos at once (gallery, multi-select) or take one with the camera, and upload each.
 * Documents keep their full frame. Returns the uploaded ones and how many failed.
 */
export async function pickAndUploadMany(opts: { folder: string; camera: boolean }): Promise<{ done: { path: string; uri: string }[]; failed: number } | { error: "denied" | "cancelled" }> {
  const perm = opts.camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { error: "denied" };
  const res = opts.camera
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.75, allowsEditing: false })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.75, allowsEditing: false, allowsMultipleSelection: true, selectionLimit: 0, orderedSelection: true });
  if (res.canceled || res.assets.length === 0) return { error: "cancelled" };
  const done: { path: string; uri: string }[] = [];
  let failed = 0;
  for (const a of res.assets) {
    const r = await uploadAsset(a, "borrower-photos", opts.folder);
    if ("error" in r) failed++;
    else done.push(r);
  }
  return { done, failed };
}

async function uploadAsset(asset: ImagePicker.ImagePickerAsset, bucket: string, folder: string): Promise<PickResult> {
  const type = asset.mimeType ?? "image/jpeg";
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : type === "image/heic" ? "heic" : type === "image/heif" ? "heif" : "jpg";
  const path = `${folder}/${uuid()}.${ext}`;
  try {
    const body = await (await fetch(asset.uri)).arrayBuffer();
    const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: type, upsert: false });
    if (error) return { error: "upload" };
  } catch {
    return { error: "upload" };
  }
  return { path, uri: asset.uri };
}

/** Signed links for many files in one call (path -> url). Missing or failed ones are left out. */
export async function signedUrls(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (paths.length === 0) return out;
  try {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) out[s.path] = s.signedUrl;
  } catch {
    /* offline: no previews */
  }
  return out;
}

export async function signedUrl(bucket: string, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
