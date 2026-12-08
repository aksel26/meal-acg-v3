/**
 * 크리스마스 트리 꾸미기에서 3D 장면(클라이언트)과 API(서버)가 같이 쓰는 값.
 * 트리 모델이나 배율·위치를 바꾸면 이미 저장된 장식 좌표가 트리 표면과 어긋난다.
 */

/**
 * 트리 모델(Tripo에서 만든 GLB). 높이 0.15인 모델을 트리 그룹 기준 약 4.05 높이로 키운다.
 * 경량화: 원본 15.7MB(삼각형 50만) → simplify 6만 + meshopt 압축 1.3MB (2026-12-08)
 */
export const XMAS_TREE_MODEL_SCALE = 27;
/** 모델 바닥(받침 밑면)의 트리 그룹 기준 높이 */
export const XMAS_TREE_MODEL_BASE_Y = -0.3;

/** 모델 단위 높이를 트리 그룹 기준 높이로 바꾼다 */
const modelY = (y: number) =>
  XMAS_TREE_MODEL_BASE_Y + y * XMAS_TREE_MODEL_SCALE;

/**
 * 잎이 있는 높이(트리 그룹 기준). 아래는 받침, 위는 별이라 장식을 달지 않는다.
 * 모델 정점 색으로 잰 값: 잎 0.023~0.131, 별 0.128~0.150(모델 단위)
 */
export const XMAS_TREE_FOLIAGE_MIN_Y = modelY(0.024);
export const XMAS_TREE_FOLIAGE_MAX_Y = modelY(0.128);

/** 장식을 오래 눌러 키울 수 있는 최대 배율(처음 크기 1 기준) */
export const XMAS_TREE_MAX_SCALE = 2.5;

/** 꼭대기 별의 가운데 높이(트리 그룹 기준) */
export const XMAS_TREE_STAR_Y = modelY(0.139);

/** 장식 그림. 팔레트에 이 순서대로 놓는다 (argyle-stocking은 이름표 글자가 있어 뺐다) */
export const XMAS_TREE_STICKERS = [
  { key: "star-ornament", label: "별 장식" },
  { key: "mistletoe-ball", label: "겨우살이 공" },
  { key: "candy-cane", label: "지팡이 사탕" },
  { key: "gift-box", label: "선물 상자" },
  { key: "stocking", label: "양말" },
  { key: "santa-hat", label: "산타 모자" },
  { key: "gingerbread", label: "진저브레드" },
  { key: "candle", label: "촛불" },
  { key: "wreath", label: "리스" },
  { key: "garland", label: "가랜드" },
  { key: "snowman", label: "눈사람" },
  { key: "snowman-hat", label: "모자 쓴 눈사람" },
  { key: "santa", label: "산타" },
  { key: "reindeer", label: "순록" },
  { key: "teddy-bear", label: "곰 인형" },
  { key: "nutcracker", label: "호두까기 인형" },
  { key: "elf-gift", label: "선물 든 요정" },
  { key: "elf-sitting", label: "앉아 있는 요정" },
  { key: "gift-stack", label: "선물 더미" },
  { key: "mistletoe", label: "겨우살이" },
  { key: "sleigh", label: "썰매" },
  { key: "snow-village", label: "눈 덮인 마을" },
  { key: "cocoa-mug", label: "코코아 잔" },
  { key: "eggnog", label: "에그노그" },
  { key: "antler-headband", label: "순록 머리띠" },
] as const;

export type XmasTreeSticker = (typeof XMAS_TREE_STICKERS)[number]["key"];

export const xmasStickerSrc = (key: XmasTreeSticker) =>
  `/images/christmas/${key}.webp`;

/**
 * GIPHY에서 고른 스티커. 모두가 같은 트리를 보도록 DB에 그대로 저장한다(2026-12-09 사용자 결정).
 * GIPHY 약관의 저장·캐시 제한 조항이 이 사용에 걸리는지는 확인 필요
 */
export interface XmasGiphySticker {
  id: string;
  title: string;
  /** API가 준 webp 주소. 약관상 고치지 않고 그대로 쓴다 */
  url: string;
  width: number;
  height: number;
}

/**
 * 직원이 올린 이미지. 서버가 Storage(xmas-tree-images 버킷)에 올리고 주소를 정한다.
 * 기본 장식처럼 3D 카드에 입혀 트리 위에도 단다. 화면에 먼저 그릴 때는 브라우저가 만든 blob: 주소를 쓴다
 */
export interface XmasImageSticker {
  kind: "image";
  title: string;
  url: string;
  width: number;
  height: number;
}

/** 이미지의 긴 변을 이 길이(px)로 줄여 올린다 */
export const XMAS_IMAGE_MAX_SIDE = 512;
/** 서버가 받는 이미지 파일 최대 크기. Storage 버킷 제한(마이그레이션)과 같게 둔다 */
export const XMAS_IMAGE_MAX_BYTES = 1024 * 1024;

/** 문자열이면 기본 장식, 객체면 GIPHY 스티커나 올린 이미지 */
export type XmasOrnamentArt =
  | XmasTreeSticker
  | XmasGiphySticker
  | XmasImageSticker;

/** 올린 이미지만 kind가 있다. DB의 GIPHY 정보에는 kind가 없다 */
export const isUploadedImage = (
  art: XmasOrnamentArt,
): art is XmasImageSticker => typeof art !== "string" && "kind" in art;

export const isGiphySticker = (art: XmasOrnamentArt): art is XmasGiphySticker =>
  typeof art !== "string" && !("kind" in art);

export const xmasOrnamentLabel = (art: XmasOrnamentArt) =>
  typeof art !== "string"
    ? art.title || "GIPHY 스티커"
    : (XMAS_TREE_STICKERS.find((item) => item.key === art)?.label ?? "장식");

export type Vec3 = [number, number, number];

export interface XmasOrnament {
  id: string;
  sticker: XmasOrnamentArt;
  /** 트리 그룹 기준 좌표 */
  position: Vec3;
  /** 장식을 띄우는 방향. 줄기에서 바깥쪽을 향한다(트리 그룹 기준) */
  normal: Vec3;
  /**
   * tree: 트리 잎에 붙어 트리와 같이 돈다.
   * screen: 트리 밖 빈 곳(공중·바닥)에 달아 트리를 돌려도 화면 그 자리에 남는다.
   * screen의 좌표와 방향은 카메라가 처음 자리(정면)에 있을 때 기준이다
   */
  anchor: "tree" | "screen";
  /** 크기 배율. 처음은 1이고, 단 사람이 오래 눌러 키운다(최대 XMAS_TREE_MAX_SCALE) */
  scale: number;
  /** 단 사람(members.id). 이 사람만 옮기고 키우고 지울 수 있다 */
  memberId: string;
  userName: string;
}

/** 장식이 바뀌면 서버가 이 채널로 신호를 보내고, 트리를 보고 있는 화면은 장식을 다시 불러온다 */
export const XMAS_TREE_CHANNEL = "xmas-tree";
export const XMAS_TREE_CHANGED_EVENT = "changed";

/**
 * 서버가 받는 좌표 범위(트리 그룹 기준, 각 축 절댓값). 엉뚱한 값만 거른다.
 * 공중 장식은 화면 폭만큼 옆으로 갈 수 있어 넉넉히 둔다
 */
export const XMAS_TREE_COORD_LIMIT = 10;
