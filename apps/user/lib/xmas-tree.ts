/**
 * 크리스마스 트리 꾸미기에서 3D 장면(클라이언트)과 API(서버)가 같이 쓰는 값.
 * 트리 모델이나 배율·위치를 바꾸면 이미 저장된 장식 좌표가 트리 표면과 어긋난다.
 */

/** 한 사람이 달 수 있는 장식 수 */
export const XMAS_TREE_MAX_PER_MEMBER = 5;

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

export type Vec3 = [number, number, number];

export interface XmasOrnament {
  id: string;
  sticker: XmasTreeSticker;
  /** 트리 그룹 기준 좌표 */
  position: Vec3;
  /** 장식을 띄우는 방향. 줄기에서 바깥쪽을 향한다(트리 그룹 기준) */
  normal: Vec3;
  userName: string;
}
