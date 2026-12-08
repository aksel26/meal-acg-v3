export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/client";
import {
  XMAS_TREE_CHANGED_EVENT,
  XMAS_TREE_CHANNEL,
  XMAS_TREE_COORD_LIMIT,
  XMAS_TREE_MAX_SCALE,
  XMAS_TREE_STICKERS,
  type Vec3,
  type XmasGiphySticker,
  type XmasOrnament,
  type XmasOrnamentArt,
} from "@/lib/xmas-tree";

// xmas_tree_ornaments 테이블은 자동 생성된 types.ts에 아직 없어 타입 없는 클라이언트로 쓴다.
// 타입이 없으면 member 묶음을 배열로 짐작하지만, 장식→멤버는 다대일이라 실제로는 객체 하나가 온다
type UntypedClient = SupabaseClient;

const TABLE = "xmas_tree_ornaments";
const SELECT_COLUMNS =
  "id, member_id, sticker_key, giphy, position, normal, anchor, scale, member:members(full_name)";

interface OrnamentRow {
  id: string;
  member_id: string;
  sticker_key: string | null;
  giphy: XmasGiphySticker | null;
  position: number[];
  normal: number[];
  anchor: "tree" | "screen";
  scale: number;
  member: { full_name: string | null } | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STICKER_KEYS = new Set<string>(XMAS_TREE_STICKERS.map(({ key }) => key));

const fail = (status: number, error: string) =>
  NextResponse.json({ success: false, error }, { status });

const getClient = () =>
  createServiceClient() as unknown as UntypedClient | null;

const toOrnament = (row: OrnamentRow): XmasOrnament => ({
  id: row.id,
  sticker: (row.giphy ?? row.sticker_key) as XmasOrnamentArt,
  position: row.position as Vec3,
  normal: row.normal as Vec3,
  anchor: row.anchor,
  scale: Number(row.scale),
  memberId: row.member_id,
  userName: row.member?.full_name ?? "",
});

const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID_PATTERN.test(value);

/** 숫자 3개이고 각 값이 limit 안쪽인지 본다 */
function parseVec3(value: unknown, limit: number): Vec3 | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const numbers = value.map(Number);
  if (numbers.some((n) => !Number.isFinite(n) || Math.abs(n) > limit)) {
    return null;
  }
  return numbers as Vec3;
}

/** 방향은 길이가 1 근처여야 한다 */
function parseNormal(value: unknown): Vec3 | null {
  const normal = parseVec3(value, 1.01);
  if (!normal) return null;
  const length = Math.hypot(...normal);
  return length > 0.5 && length < 1.5 ? normal : null;
}

/**
 * 기본 장식 이름이나 GIPHY 스티커만 받는다.
 * GIPHY 주소는 모두의 화면에 그림으로 뜨므로 https의 giphy.com 주소만 받는다
 */
function parseSticker(
  value: unknown,
): { sticker_key: string; giphy: null } | { sticker_key: null; giphy: XmasGiphySticker } | null {
  if (typeof value === "string") {
    return STICKER_KEYS.has(value) ? { sticker_key: value, giphy: null } : null;
  }
  if (!value || typeof value !== "object") return null;
  const { id, title, url, width, height } = value as Record<string, unknown>;
  if (typeof id !== "string" || !id || id.length > 64) return null;
  if (typeof title !== "string" || title.length > 200) return null;
  if (typeof url !== "string" || url.length > 1000) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".giphy.com")) {
      return null;
    }
  } catch {
    return null;
  }
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0 && w <= 4096 && h > 0 && h <= 4096)) return null;
  return {
    sticker_key: null,
    giphy: { id, title, url, width: w, height: h },
  };
}

/**
 * 트리를 보고 있는 화면에 장식이 바뀌었다고 알린다. 화면은 신호를 받으면 목록을 다시 불러온다.
 * 신호가 실패해도 저장은 이미 끝났으니 응답은 그대로 성공으로 둔다
 */
async function notifyChanged(supabase: UntypedClient) {
  const channel = supabase.channel(XMAS_TREE_CHANNEL);
  try {
    const result = await channel.httpSend(
      XMAS_TREE_CHANGED_EVENT,
      { at: Date.now() },
      { timeout: 3000 },
    );
    if (!result.success) {
      console.error("[xmas-tree] broadcast failed", result.status, result.error);
    }
  } catch (error) {
    console.error("[xmas-tree] broadcast error", error);
  } finally {
    await supabase.removeChannel(channel);
  }
}

// GET /api/xmas-tree → 트리에 달린 장식 전부(단 순서)
export async function GET() {
  const supabase = getClient();
  if (!supabase) {
    return fail(500, "Supabase 클라이언트를 초기화할 수 없습니다.");
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select(SELECT_COLUMNS)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[xmas-tree] GET error", error);
    return fail(500, error.message);
  }

  return NextResponse.json({
    success: true,
    data: ((data ?? []) as unknown as OrnamentRow[]).map(toOrnament),
  });
}

// POST /api/xmas-tree { id, memberId, sticker, position, normal, anchor } → 장식 달기
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) return fail(400, "요청 본문이 올바르지 않습니다.");

  const { id, memberId, anchor } = body;
  const art = parseSticker(body.sticker);
  const position = parseVec3(body.position, XMAS_TREE_COORD_LIMIT);
  const normal = parseNormal(body.normal);
  if (
    !isUuid(id) ||
    !isUuid(memberId) ||
    !art ||
    !position ||
    !normal ||
    (anchor !== "tree" && anchor !== "screen")
  ) {
    return fail(400, "장식 정보가 올바르지 않습니다.");
  }

  const supabase = getClient();
  if (!supabase) {
    return fail(500, "Supabase 클라이언트를 초기화할 수 없습니다.");
  }

  const { data: member } = await supabase
    .from("members")
    .select("id")
    .eq("id", memberId)
    .maybeSingle();
  if (!member) return fail(403, "사용자 정보를 찾을 수 없습니다.");

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      id,
      member_id: memberId,
      ...art,
      position,
      normal,
      anchor,
      scale: 1,
    })
    .select(SELECT_COLUMNS)
    .single();

  if (error) {
    console.error("[xmas-tree] POST error", error);
    return error.code === "23505"
      ? fail(409, "이미 있는 장식입니다.")
      : fail(500, error.message);
  }

  await notifyChanged(supabase);
  return NextResponse.json({
    success: true,
    data: toOrnament(data as unknown as OrnamentRow),
  });
}

// PATCH /api/xmas-tree { id, memberId, position?, normal?, anchor?, scale? } → 내가 단 장식 옮기기·키우기
export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || !isUuid(body.id) || !isUuid(body.memberId)) {
    return fail(400, "장식 정보가 올바르지 않습니다.");
  }

  const changes: Record<string, unknown> = {};
  // 자리는 좌표·방향·anchor를 한꺼번에 바꾼다
  if (body.position !== undefined) {
    const position = parseVec3(body.position, XMAS_TREE_COORD_LIMIT);
    const normal = parseNormal(body.normal);
    const { anchor } = body;
    if (!position || !normal || (anchor !== "tree" && anchor !== "screen")) {
      return fail(400, "장식 자리가 올바르지 않습니다.");
    }
    Object.assign(changes, { position, normal, anchor });
  }
  if (body.scale !== undefined) {
    const scale = Number(body.scale);
    if (!(scale >= 1 && scale <= XMAS_TREE_MAX_SCALE)) {
      return fail(400, "장식 크기가 올바르지 않습니다.");
    }
    changes.scale = scale;
  }
  if (Object.keys(changes).length === 0) {
    return fail(400, "바꿀 내용이 없습니다.");
  }

  const supabase = getClient();
  if (!supabase) {
    return fail(500, "Supabase 클라이언트를 초기화할 수 없습니다.");
  }

  // 단 사람이 아니면 걸리는 행이 없다
  const { data, error } = await supabase
    .from(TABLE)
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", body.id)
    .eq("member_id", body.memberId)
    .select("id");

  if (error) {
    console.error("[xmas-tree] PATCH error", error);
    return fail(500, error.message);
  }
  if (!data?.length) return fail(404, "내가 단 장식만 바꿀 수 있습니다.");

  await notifyChanged(supabase);
  return NextResponse.json({ success: true });
}

// DELETE /api/xmas-tree { id, memberId } → 내가 단 장식 지우기
export async function DELETE(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || !isUuid(body.id) || !isUuid(body.memberId)) {
    return fail(400, "장식 정보가 올바르지 않습니다.");
  }

  const supabase = getClient();
  if (!supabase) {
    return fail(500, "Supabase 클라이언트를 초기화할 수 없습니다.");
  }

  const { data, error } = await supabase
    .from(TABLE)
    .delete()
    .eq("id", body.id)
    .eq("member_id", body.memberId)
    .select("id");

  if (error) {
    console.error("[xmas-tree] DELETE error", error);
    return fail(500, error.message);
  }
  if (!data?.length) return fail(404, "내가 단 장식만 지울 수 있습니다.");

  await notifyChanged(supabase);
  return NextResponse.json({ success: true });
}
