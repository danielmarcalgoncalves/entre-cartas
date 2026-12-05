"use client";

import type { Notebook } from "@/lib/journal-storage";

export interface UserUploadedPhoto {
  id: string;
  objectKey: string;
  url: string;
  label: string;
  uploadedAt?: string;
  pendingFile?: File | null;
}

export interface ApiMediaItem {
  objectKey: string;
  url: string;
  fileName?: string;
  lastModified?: string;
  size?: number;
}

function deriveUserPhotoLabel(source: string, fallback = "Uploaded Photo"): string {
  const segment = source.split("/").pop() || "";
  if (!segment) return fallback;
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {}
  const cleaned = decoded.replace(/^\d+-[0-9a-f-]{8,}-/i, "");
  if (!cleaned) return fallback;
  return cleaned.length > 34 ? `${cleaned.slice(0, 30)}…` : cleaned;
}

function isUserOwnedMediaKey(objectKey: string | undefined | null): boolean {
  if (!objectKey || typeof objectKey !== "string") return false;
  return objectKey.startsWith("journal/") || objectKey.startsWith("pending-upload:");
}

export function extractUserPhotosFromNotebooks(
  notebooks: Notebook[]
): UserUploadedPhoto[] {
  const results: UserUploadedPhoto[] = [];
  const seen = new Set<string>();

  for (const nb of notebooks) {
    if (Array.isArray(nb.paginas)) {
      for (const page of nb.paginas) {
        if (!Array.isArray(page.attachments)) continue;
        for (const att of page.attachments) {
          if (!att || !att.url || !isUserOwnedMediaKey(att.objectKey)) continue;
          const dedupKey = att.objectKey || att.url;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);
          results.push({
            id: att.id || dedupKey,
            objectKey: att.objectKey,
            url: att.url,
            label:
              att.caption?.trim() ||
              deriveUserPhotoLabel(att.objectKey || att.url),
            uploadedAt: page.atualizadoEm || page.criadoEm,
          });
        }
      }
    }

    if (nb.capa && Array.isArray(nb.capa.elements)) {
      for (const el of nb.capa.elements) {
        if (!el || el.kind !== "image" || !el.url || !isUserOwnedMediaKey(el.objectKey)) {
          continue;
        }
        const dedupKey = el.objectKey || el.url;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        results.push({
          id: el.id || dedupKey,
          objectKey: el.objectKey,
          url: el.url,
          label:
            el.caption?.trim() ||
            deriveUserPhotoLabel(el.objectKey || el.url),
          uploadedAt: nb.atualizadoEm || nb.criadoEm,
        });
      }
    }
  }

  return results;
}

export function mergeUserUploadedPhotos(
  apiItems: ApiMediaItem[],
  notebooks: Notebook[],
  sessionItems: UserUploadedPhoto[] = []
): UserUploadedPhoto[] {
  const merged: UserUploadedPhoto[] = [];
  const seenKeys = new Set<string>();
  const seenUrls = new Set<string>();

  const pushUnique = (item: UserUploadedPhoto) => {
    if (!item.url) return;
    if (item.objectKey && seenKeys.has(item.objectKey)) return;
    if (seenUrls.has(item.url)) return;
    if (item.objectKey) seenKeys.add(item.objectKey);
    seenUrls.add(item.url);
    merged.push(item);
  };

  for (const s of sessionItems) {
    pushUnique(s);
  }

  for (const apiItem of apiItems) {
    if (!apiItem?.url || !isUserOwnedMediaKey(apiItem.objectKey)) continue;
    pushUnique({
      id: apiItem.objectKey,
      objectKey: apiItem.objectKey,
      url: apiItem.url,
      label: deriveUserPhotoLabel(
        apiItem.fileName || apiItem.objectKey || apiItem.url
      ),
      uploadedAt: apiItem.lastModified,
    });
  }

  for (const nbItem of extractUserPhotosFromNotebooks(notebooks)) {
    pushUnique(nbItem);
  }

  return merged;
}
