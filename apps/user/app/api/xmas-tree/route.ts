export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/client";
import {
  XMAS_TREE_CHANGED_EVENT,
  XMAS_TREE_CHANNEL,
  XMAS_TREE_COORD_LIMIT,
  XMAS_IMAGE_MAX_BYTES,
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
  "id, member_id, sticker_key, giphy, image, position, normal, anchor, scale, member:members(full_name)";
/** 직원이 올린 이미지를 두는 공개 버킷(20261209_xmas_tree_images.sql) */
const IMAGE_BUCKET = "xmas-tree-images";

/** 이미지 요청 본문 최대 크기. 이미지 파일에 장식 JSON·multipart 경계 문자열 여유를 더한다 */
const MAX_IMAGE_REQUEST_BYTES = XMAS_IMAGE_MAX_BYTES + 64 * 1024;

/** DB에 남기는 이미지 정보. 주소는 저장하지 않고 응답할 때 path로 만든다 */
interface ImageColumn {
  path: string;
  width: number;
  height: number;
}

interface OrnamentRow {
  id: string;
  member_id: string;
  sticker_key: string | null;
  giphy: XmasGiphySticker | null;
  image: ImageColumn | null;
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

const toArt = (supabase: UntypedClient, row: OrnamentRow): XmasOrnamentArt =>
  row.image
    ? {
        kind: "image",
        title: "이미지",
        url: supabase.storage.from(IMAGE_BUCKET).getPublicUrl(row.image.path)
          .data.publicUrl,
        width: row.image.width,
        height: row.image.height,
      }
    : ((row.giphy ?? row.sticker_key) as XmasOrnamentArt);

const toOrnament = (
  supabase: UntypedClient,
  row: OrnamentRow,
): XmasOrnament => ({
  id: row.id,
  sticker: toArt(supabase, row),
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

/** 파일 앞부분 바이트로 그림 종류를 가린다. 브라우저가 보낸 type은 믿지 않는다 */
function detectImageType(
  bytes: Uint8Array,
): { ext: string; contentType: string } | null {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return { ext: "webp", contentType: "image/webp" };
  }
  if (
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (byte, index) => bytes[index] === byte,
    )
  ) {
    return { ext: "png", contentType: "image/png" };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  return null;
}

/**
 * 올린 이미지 파일과 장식 정보의 크기(sticker.width·height)를 확인한다.
 * 크기는 화면에서 가로세로 비율로만 쓰여 범위만 본다
 */
async function parseImage(
  file: Blob,
  sticker: unknown,
): Promise<{
  bytes: Uint8Array;
  ext: string;
  contentType: string;
  width: number;
  height: number;
} | null> {
  if (file.size === 0 || file.size > XMAS_IMAGE_MAX_BYTES) return null;
  const { width, height } = (sticker ?? {}) as Record<string, unknown>;
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0 && w <= 4096 && h > 0 && h <= 4096)) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  return type ? { bytes, ...type, width: w, height: h } : null;
}

/**
 * 장식 달기 요청을 읽는다. 이미지는 multipart로 ornament(JSON 글자)와 image(파일)를 같이 보낸다
 */
async function readPostBody(
  request: NextRequest,
): Promise<{ body: Record<string, unknown>; imageFile: Blob | null } | null> {
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    return body ? { body, imageFile: null } : null;
  }
  // formData()는 본문을 끝까지 메모리에 읽으므로 크기부터 본다.
  // 브라우저 fetch(FormData)는 Content-Length를 붙이고, 길이를 밝히지 않은(chunked) 요청은 받지 않는다
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= MAX_IMAGE_REQUEST_BYTES)) return null;
  const form = await request.formData().catch(() => null);
  const ornament = form?.get("ornament");
  const image = form?.get("image");
  if (typeof ornament !== "string" || !image || typeof image === "string") {
    return null;
  }
  try {
    return {
      body: JSON.parse(ornament) as Record<string, unknown>,
      imageFile: image,
    };
  } catch {
    return null;
  }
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
    data: ((data ?? []) as unknown as OrnamentRow[]).map((row) =>
      toOrnament(supabase, row),
    ),
  });
}

// POST /api/xmas-tree { id, memberId, sticker, position, normal, anchor } → 장식 달기
// 이미지는 multipart: ornament(위 JSON, sticker에는 width·height) + image(파일)
export async function POST(request: NextRequest) {
  const parsed = await readPostBody(request);
  if (!parsed) return fail(400, "요청 본문이 올바르지 않습니다.");
  const { body, imageFile } = parsed;

  const { id, memberId, anchor } = body;
  const image = imageFile ? await parseImage(imageFile, body.sticker) : null;
  if (imageFile && !image) {
    return fail(400, "1MB 이하의 webp·png·jpg 이미지만 올릴 수 있습니다.");
  }
  const art = image
    ? { sticker_key: null, giphy: null }
    : parseSticker(body.sticker);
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

  // 이미지는 파일을 먼저 올리고, 장식 저장이 실패하면 올린 파일을 지운다
  const imagePath = image ? `${id}.${image.ext}` : null;
  if (image && imagePath) {
    const { error: uploadError } = await supabase.storage
      .from(IMAGE_BUCKET)
      .upload(imagePath, image.bytes, {
        contentType: image.contentType,
        cacheControl: "31536000",
        upsert: false,
      });
    if (uploadError) {
      console.error("[xmas-tree] image upload error", uploadError);
      return fail(500, "이미지를 올리지 못했습니다.");
    }
  }

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      id,
      member_id: memberId,
      ...art,
      ...(image && imagePath
        ? {
            image: {
              path: imagePath,
              width: image.width,
              height: image.height,
            },
          }
        : {}),
      position,
      normal,
      anchor,
      scale: 1,
    })
    .select(SELECT_COLUMNS)
    .single();

  if (error) {
    console.error("[xmas-tree] POST error", error);
    if (imagePath) {
      await supabase.storage.from(IMAGE_BUCKET).remove([imagePath]);
    }
    return error.code === "23505"
      ? fail(409, "이미 있는 장식입니다.")
      : fail(500, error.message);
  }

  await notifyChanged(supabase);
  return NextResponse.json({
    success: true,
    data: toOrnament(supabase, data as unknown as OrnamentRow),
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
    .select("id, image");

  if (error) {
    console.error("[xmas-tree] DELETE error", error);
    return fail(500, error.message);
  }
  if (!data?.length) return fail(404, "내가 단 장식만 지울 수 있습니다.");

  // 이미지 장식이면 파일도 지운다. 실패해도 장식은 이미 지웠으니 기록만 남긴다
  const imagePath = (data[0] as { image: ImageColumn | null }).image?.path;
  if (imagePath) {
    const { error: removeError } = await supabase.storage
      .from(IMAGE_BUCKET)
      .remove([imagePath]);
    if (removeError) {
      console.error("[xmas-tree] image remove error", removeError);
    }
  }

  await notifyChanged(supabase);
  return NextResponse.json({ success: true });
}
