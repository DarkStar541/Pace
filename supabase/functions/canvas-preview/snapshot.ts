import {
  CanvasError,
  loadCanvasPreview,
  type CanvasAssignment,
  type CanvasCourse,
} from "./canvas.ts";

export type CanvasSnapshot = {
  source: string;
  truncated: boolean;
  courses: (CanvasCourse & {
    assignments: CanvasAssignment[];
    assignmentsTruncated: boolean;
    assignmentsUnavailable?: true;
  })[];
};
export type CanvasConnection = {
  state: "connected" | "retrying" | "reconnect";
  fetchedAt: string;
  nextRefreshAt?: string;
  snapshot: CanvasSnapshot;
};
const encoder = new TextEncoder();
const encodeBytes = (values: Uint8Array) => btoa(String.fromCharCode(...values));
const decodeBytes = (encoded: string) =>
  Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
const bindToken = (userId: string, origin: string) => encoder.encode(`${userId}\n${origin}`);

export async function importCanvasKey(base64: string) {
  try {
    const bytes = decodeBytes(base64);
    if (bytes.byteLength !== 32) throw new Error("Invalid size");
    return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  } catch {
    throw new CanvasError("Ask your Pace admin to set up Canvas token encryption.", 503);
  }
}

export async function sealCanvasToken(
  key: CryptoKey,
  token: string,
  userId: string,
  origin: string,
) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: bindToken(userId, origin) },
    key,
    encoder.encode(token),
  );
  return `${encodeBytes(iv)}.${encodeBytes(new Uint8Array(sealed))}`;
}

export async function unsealCanvasToken(
  key: CryptoKey,
  sealed: string,
  userId: string,
  origin: string,
) {
  const [iv, ciphertext] = sealed.split(".", 2);
  if (!iv || !ciphertext) throw new Error("Invalid encrypted credential.");
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBytes(iv), additionalData: bindToken(userId, origin) },
    key,
    decodeBytes(ciphertext),
  );
  return new TextDecoder().decode(clear);
}

export async function captureCanvasSnapshot(
  origin: string,
  token: string,
  request = fetch,
): Promise<CanvasSnapshot> {
  const catalog = await loadCanvasPreview(origin, token, null, request);
  if (!("courses" in catalog)) throw new CanvasError("Canvas returned no course list.", 502);
  const active = catalog.courses.slice(0, 12);
  const courses: CanvasSnapshot["courses"] = [];
  for (let offset = 0; offset < active.length; offset += 4) {
    const group = await Promise.all(
      active.slice(offset, offset + 4).map(async (course) => {
        try {
          const list = await loadCanvasPreview(origin, token, course.id, request);
          if (!("assignments" in list))
            throw new CanvasError("Canvas returned no assignment list.", 502);
          return { ...course, assignments: list.assignments, assignmentsTruncated: list.truncated };
        } catch (error) {
          if (!(error instanceof CanvasError) || (error.status !== 403 && error.status !== 404))
            throw error;
          return {
            ...course,
            assignments: [],
            assignmentsTruncated: false,
            assignmentsUnavailable: true as const,
          };
        }
      }),
    );
    courses.push(...group);
  }
  return {
    source: catalog.source,
    truncated: catalog.truncated || active.length < catalog.courses.length,
    courses,
  };
}
