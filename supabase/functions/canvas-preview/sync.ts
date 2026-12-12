import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CanvasError } from "./canvas.ts";
import {
  captureCanvasSnapshot,
  sealCanvasToken,
  unsealCanvasToken,
  type CanvasConnection,
  type CanvasSnapshot,
} from "./snapshot.ts";

type Lease = { user_id: string; encrypted_token: string; lease_id: string };

const hours = (count: number) => new Date(Date.now() + count * 3_600_000).toISOString();
export async function readCanvasConnection(
  admin: SupabaseClient,
  userId: string,
  origin: string,
): Promise<CanvasConnection | null> {
  const { data, error } = await admin
    .from("canvas_connections")
    .select("origin,state,snapshot,fetched_at,next_refresh_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new CanvasError("Canvas automatic refresh needs its database migration.", 503);
  if (!data) return null;
  return {
    state: data.origin === origin ? data.state : "reconnect",
    fetchedAt: data.fetched_at,
    nextRefreshAt: data.next_refresh_at,
    snapshot: data.snapshot,
  };
}

export async function connectCanvas(
  admin: SupabaseClient,
  key: CryptoKey,
  userId: string,
  origin: string,
  token: string,
): Promise<CanvasConnection> {
  const snapshot = await captureCanvasSnapshot(origin, token);
  const encryptedToken = await sealCanvasToken(key, token, userId, origin);
  const fetchedAt = hours(0);
  const nextRefreshAt = hours(6);
  const { error } = await admin.from("canvas_connections").upsert({
    user_id: userId,
    origin,
    encrypted_token: encryptedToken,
    snapshot,
    fetched_at: fetchedAt,
    attempted_at: fetchedAt,
    next_refresh_at: nextRefreshAt,
    lease_id: null,
    lease_until: null,
    state: "connected",
  });
  if (error) throw new CanvasError("Couldn’t save the Canvas connection.", 503);
  return { snapshot, fetchedAt, nextRefreshAt, state: "connected" };
}

export async function disconnectCanvas(admin: SupabaseClient, userId: string) {
  const { error } = await admin.from("canvas_connections").delete().eq("user_id", userId);
  if (error) throw new CanvasError("Couldn’t remove the Canvas connection. Try again.", 503);
}

export async function claimCanvasRefresh(admin: SupabaseClient, origin: string, userId?: string) {
  const { data, error } = await admin.rpc("pace_claim_canvas_refresh", {
    p_origin: origin,
    ...(userId ? { p_user_id: userId } : {}),
  });
  if (error) throw new CanvasError("Canvas automatic refresh needs its database migration.", 503);
  return (data ?? []) as Lease[];
}

export async function runCanvasRefresh(
  admin: SupabaseClient,
  key: CryptoKey,
  origin: string,
  claim: Lease,
) {
  let snapshot: CanvasSnapshot | undefined;
  let state: CanvasConnection["state"] = "connected";
  let token: string | undefined;
  try {
    token = await unsealCanvasToken(key, claim.encrypted_token, claim.user_id, origin);
  } catch {
    state = "reconnect";
  }
  if (token) {
    try {
      snapshot = await captureCanvasSnapshot(origin, token);
    } catch (error) {
      // A disconnected or expired credential should no longer be stored.
      state = error instanceof CanvasError && error.status === 403 ? "reconnect" : "retrying";
    }
  }
  const update = {
    state,
    lease_id: null,
    lease_until: null,
    next_refresh_at: hours(state === "retrying" ? 1 : 6),
    ...(snapshot ? { snapshot, fetched_at: hours(0) } : {}),
    ...(state === "reconnect" ? { encrypted_token: null } : {}),
  };
  const { error } = await admin
    .from("canvas_connections")
    .update(update)
    .eq("user_id", claim.user_id)
    .eq("lease_id", claim.lease_id);
  if (error) throw new CanvasError("Couldn’t save the refreshed Canvas assignments.", 503);
}
