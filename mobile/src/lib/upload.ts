import * as ImagePicker from "expo-image-picker";
import { supabase } from "./supabase";
import { uuid } from "./format";

export type PickResult = { path: string; uri: string } | { error: "denied" | "cancelled" | "upload" };

/**
 * Take a photo (or pick one) and upload it to a PRIVATE storage bucket with the user's own session.
 * Storage rules decide who may write: borrower photos under <agency>/, settlement receipts under <agency>/<user>/.
 */
export async function pickAndUpload(opts: { bucket: "borrower-photos" | "settlement-evidence" | "agency-logos"; folder: string; camera: boolean }): Promise<PickResult> {
  const perm = opts.camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { error: "denied" };
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.6, allowsEditing: opts.bucket !== "settlement-evidence", aspect: [1, 1] };
  const res = opts.camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (res.canceled || !res.assets[0]) return { error: "cancelled" };
  const asset = res.assets[0];
  const type = asset.mimeType ?? "image/jpeg";
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const path = `${opts.folder}/${uuid()}.${ext}`;
  try {
    const body = await (await fetch(asset.uri)).arrayBuffer();
    const { error } = await supabase.storage.from(opts.bucket).upload(path, body, { contentType: type, upsert: false });
    if (error) return { error: "upload" };
  } catch {
    return { error: "upload" };
  }
  return { path, uri: asset.uri };
}

export async function signedUrl(bucket: string, path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
