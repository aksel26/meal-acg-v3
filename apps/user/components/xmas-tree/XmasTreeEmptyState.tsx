"use client";

import {
  type ChangeEvent,
  type UIEvent,
  useCallback,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Popover, PopoverAnchor, PopoverContent } from "@repo/ui/src/popover";
import { toast } from "@repo/ui/src/sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/src/tabs";
import ClickSpark, {
  type ClickSparkHandle,
} from "@/components/ClickSpark/ClickSpark";
import { useXmasTree } from "@/hooks/use-xmas-tree";
import { useUserStore } from "@/stores/userStore";
import {
  XMAS_IMAGE_MAX_SIDE,
  XMAS_TREE_STICKERS,
  xmasOrnamentLabel,
  xmasStickerSrc,
  type XmasGiphySticker,
  type XmasOrnamentArt,
} from "@/lib/xmas-tree";
import GiphyStickerPicker, { isGiphyEnabled } from "./GiphyStickerPicker";
import type { PlaceHit } from "./XmasTreeScene";

// three.js는 이 화면에서만 쓰므로 따로 불러온다. WebGL은 브라우저에서만 돌아서 서버 렌더링을 끈다
const XmasTreeScene = dynamic(() => import("./XmasTreeScene"), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full rounded-[24px]" />,
});

/** 장식을 달 때 터지는 불꽃 색. 캔버스에 그려서 CSS 변수가 아니라 색 값을 쓴다 */
const SPARK_COLORS = ["#f2c14e", "#d3172f", "#ffffff"];

/** 장식 하나를 달 때 이스터에그 기록에 남기는 값 */
const DECORATE_DELTA = 10;

/**
 * 누가 장식을 달았는지 이스터에그 기록(easter_egg_clicks)에 숭이 클릭과 같은 방식으로 남긴다.
 * 기록이 실패해도 장식 달기는 그대로 둔다
 */
function recordDecoration(userName: string | null) {
  void fetch("/api/easter-egg", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ delta: DECORATE_DELTA, userName }),
  }).catch((error) => console.error("[xmas-tree] record failed", error));
}

/** Safari 일부는 webp로 만들지 못하고 png를 준다. png는 이미지가 커서 1MB 제한에 걸릴 수 있다 */
function canEncodeWebp() {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  return canvas.toDataURL("image/webp").startsWith("data:image/webp");
}

/**
 * 고른 이미지의 긴 변을 XMAS_IMAGE_MAX_SIDE로 줄인다.
 * webp로 만들고, 그러지 못하는 브라우저는 jpeg로 만든다. 서버는 둘 다 받는다
 */
async function shrinkImage(file: File) {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(
    1,
    XMAS_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  const type = canEncodeWebp() ? "image/webp" : "image/jpeg";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context && type === "image/jpeg") {
    // jpeg는 투명한 곳이 검게 나와 흰 바탕을 먼저 깐다
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }
  context?.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, 0.85),
  );
  if (!blob) throw new Error("이미지를 줄이지 못했습니다.");
  return { blob, width, height };
}

/** 트리에서 누른 자리. 장식 목록에서 고르면 여기에 단다 */
interface PendingPlace {
  id: string;
  hit: PlaceHit;
  /** 트리 영역 왼쪽 위에서 잰 좌표(px). 목록과 불꽃을 이 자리에 띄운다 */
  x: number;
  y: number;
}

/** 열린 음료취합이 없을 때 보여 주는 트리 꾸미기 */
export default function XmasTreeEmptyState() {
  const storedUserName = useUserStore((state) => state.userName);
  // 로그인 때 받은 members.id. 장식을 단 사람을 이 값으로 가린다
  const memberId = useUserStore((state) => state.userId);
  const { ornaments, isError, add, moveLocal, commitMove, resize, remove } =
    useXmasTree(memberId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPlace | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<ClickSparkHandle>(null);
  const scrollEndTimerRef = useRef<number | undefined>(undefined);
  // 목록이 열렸거나 장식을 고른 채로 누르기 시작한 클릭은 그것만 닫고 새 목록은 열지 않는다
  const dismissOnlyRef = useRef(false);
  // 고른 장식이 처음 그려질 때 불꽃을 터뜨릴 자리. 그림을 받는 동안 불꽃이 먼저 끝나지 않게 미뤄 둔다
  const sparkSpotsRef = useRef(new Map<string, { x: number; y: number }>());
  // 이미지 파일 선택 창은 목록(팝오버) 밖에 둔다. 선택 창이 열린 사이 목록이 닫혀도 고른 파일을 받는다
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imagePlaceRef = useRef<PendingPlace | null>(null);

  const selected = ornaments.find((item) => item.id === selectedId) ?? null;
  // 내가 단 장식만 지울 수 있다
  const removable =
    selected && memberId && selected.memberId === memberId
      ? { id: selected.id, label: xmasOrnamentLabel(selected.sticker) }
      : null;

  const handleSpotClick = useCallback(
    (hit: PlaceHit, clientX: number, clientY: number) => {
      if (dismissOnlyRef.current) {
        setSelectedId(null);
        return;
      }
      const rect = areaRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPending({
        id: crypto.randomUUID(),
        hit,
        x: clientX - rect.left,
        y: clientY - rect.top,
      });
    },
    [],
  );

  // 닫힘 알림이 늦게 와도 그사이 새로 누른 자리의 목록은 닫지 않는다
  const closePending = (id: string) =>
    setPending((prev) => (prev?.id === id ? null : prev));

  const handlePick = (
    place: PendingPlace,
    sticker: XmasOrnamentArt,
    image?: Blob,
  ) => {
    if (!memberId) {
      closePending(place.id);
      toast.error("로그인 정보를 찾지 못했어요. 다시 로그인해 주세요.");
      return;
    }
    void add(
      {
        id: place.id,
        sticker,
        memberId,
        userName: storedUserName ?? "",
        scale: 1,
        ...place.hit,
      },
      image,
    );
    sparkSpotsRef.current.set(place.id, { x: place.x, y: place.y });
    // GIPHY 그림을 받는 사이 새로 연 목록은 닫지 않는다
    closePending(place.id);
    // 대신 쓰는 이름 "나"는 기록하지 않는다
    recordDecoration(storedUserName);
  };

  // GIPHY 그림은 받는 데 시간이 걸린다. 다 받은 뒤에 달아야 튀어나오는 모습과 불꽃이 그림과 같이 보인다
  const handlePickGiphy = (place: PendingPlace, sticker: XmasGiphySticker) => {
    closePending(place.id);
    const image = new window.Image();
    image.src = sticker.url;
    image.decode().then(
      () => handlePick(place, sticker),
      () => toast.error("스티커 그림을 받지 못했어요. 다시 골라 주세요."),
    );
  };

  const openImagePicker = (place: PendingPlace) => {
    imagePlaceRef.current = place;
    fileInputRef.current?.click();
  };

  const handleImageFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // 같은 이미지를 다시 골라도 change가 오게 비운다
    input.value = "";
    const place = imagePlaceRef.current;
    imagePlaceRef.current = null;
    if (!file || !place) return;
    closePending(place.id);
    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 올릴 수 있어요.");
      return;
    }
    try {
      const { blob, width, height } = await shrinkImage(file);
      handlePick(
        place,
        {
          kind: "image",
          title: "이미지",
          url: URL.createObjectURL(blob),
          width,
          height,
        },
        blob,
      );
    } catch (error) {
      console.error("[xmas-tree] image read failed", error);
      toast.error("이 이미지는 열 수 없어요. 다른 이미지를 골라 주세요.");
    }
  };

  // 스크롤하는 동안만 막대를 보이고, 멈추고 잠시 뒤 다시 숨긴다
  const handleListScroll = (event: UIEvent<HTMLElement>) => {
    const list = event.currentTarget;
    list.dataset.scrolling = "";
    window.clearTimeout(scrollEndTimerRef.current);
    scrollEndTimerRef.current = window.setTimeout(() => {
      delete list.dataset.scrolling;
    }, 800);
  };

  // 트리 밖 빈 곳을 눌렀을 때만 GIPHY 스티커를 고를 수 있다. 올린 이미지는 트리 위에도 단다
  const hasGiphyTab = isGiphyEnabled && pending?.hit.anchor === "screen";

  const handleOrnamentShown = useCallback((id: string) => {
    const spot = sparkSpotsRef.current.get(id);
    if (!spot) return;
    sparkSpotsRef.current.delete(id);
    sparkRef.current?.spark(spot.x, spot.y);
  }, []);

  const handleRemove = (id: string) => {
    void remove(id);
    setSelectedId(null);
  };

  // 이름 없이 그림만 격자로 보인다. 이름은 화면 읽기 프로그램과 마우스 풍선 도움말로만 남긴다
  const renderStickerList = (place: PendingPlace) => (
    <ul
      className="scrollbar-on-scroll grid max-h-64 grid-cols-5 gap-1 overflow-y-auto overscroll-contain"
      onScroll={handleListScroll}
    >
      {XMAS_TREE_STICKERS.map(({ key, label }) => (
        <li key={key}>
          <button
            type="button"
            onClick={() => handlePick(place, key)}
            aria-label={label}
            title={label}
            className="flex aspect-square w-full items-center justify-center rounded-[10px] p-1 transition-colors hover:bg-[var(--xmas-green-light)] focus-visible:bg-[var(--xmas-green-light)] focus-visible:shadow-none! focus-visible:outline-none"
          >
            <Image
              src={xmasStickerSrc(key)}
              alt=""
              width={40}
              height={40}
              className="pointer-events-none size-full select-none object-contain"
              draggable={false}
            />
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    // 모바일에서 장식을 꾹 눌러 키울 때 브라우저가 글자 선택(영역 전체 파란 블록)이나 길게 누르기 메뉴를 띄우지 않게 막는다
    // 장식 목록은 포털로 body에 붙어 이 글자 선택 막기를 물려받지 않는다. 길게 누르기 메뉴도 DOM으로 걸러 목록 안(GIPHY 검색칸)은 그대로 둔다
    <div
      className="flex h-full min-h-0 select-none flex-col [-webkit-touch-callout:none]"
      onContextMenu={(event) => {
        if (event.currentTarget.contains(event.target as Node)) {
          event.preventDefault();
        }
      }}
    >
      <div className="px-5 pt-5 text-center">
        <p className="text-sm font-medium text-[var(--ink-black)]">
          지금 열린 취합이 없어요
        </p>
        <p className="mt-1 text-xs text-[var(--slate-gray)]">
          그동안 트리나 빈 곳을 눌러 장식을 달아 보세요.
        </p>
      </div>

      <div
        ref={areaRef}
        className="relative min-h-[240px] flex-1"
        // 트리를 다시 누르거나 돌리기 시작하면 열린 목록을 닫는다.
        // 목록은 포털로 body에 붙어서 DOM으로 걸러야 목록 안을 누른 것까지 닫지 않는다
        onPointerDown={(event) => {
          if (!areaRef.current?.contains(event.target as Node)) return;
          dismissOnlyRef.current = pending !== null || selectedId !== null;
          if (pending) setPending(null);
        }}
      >
        <XmasTreeScene
          ornaments={ornaments}
          selectedId={selectedId}
          onSpotClick={handleSpotClick}
          onSelect={setSelectedId}
          removable={removable}
          onRemove={handleRemove}
          myMemberId={memberId}
          onResize={resize}
          onMove={moveLocal}
          onMoveEnd={commitMove}
          onOrnamentShown={handleOrnamentShown}
        />

        <div className="pointer-events-none absolute inset-0">
          <ClickSpark
            ref={sparkRef}
            sparkColor={SPARK_COLORS}
            sparkCount={10}
            sparkSize={12}
            sparkRadius={34}
            duration={520}
          />
        </div>

        {pending && (
          <Popover
            key={pending.id}
            open
            onOpenChange={(open) => {
              if (!open) closePending(pending.id);
            }}
          >
            <PopoverAnchor asChild>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--xmas-green)] shadow"
                style={{ left: pending.x, top: pending.y }}
              />
            </PopoverAnchor>
            <PopoverContent
              side="bottom"
              sideOffset={10}
              collisionPadding={12}
              aria-label="달 장식 고르기"
              className={hasGiphyTab ? "w-60 p-1.5" : "w-56 p-1.5"}
            >
              <Tabs defaultValue="stickers" className="gap-1.5">
                {/* 목록을 열면 첫 탭에 초점이 간다. 목록 항목처럼 초점 그림자는 빼고 흰 배경으로 고른 탭을 보인다 */}
                <TabsList
                  className={`grid w-full ${hasGiphyTab ? "grid-cols-3" : "grid-cols-2"}`}
                >
                  <TabsTrigger
                    value="stickers"
                    className="text-xs focus-visible:shadow-none! focus-visible:ring-0 data-[state=active]:bg-white data-[state=active]:text-[var(--ink-black)]"
                  >
                    장식
                  </TabsTrigger>
                  {hasGiphyTab && (
                    <TabsTrigger
                      value="giphy"
                      className="text-xs focus-visible:shadow-none! focus-visible:ring-0 data-[state=active]:bg-white data-[state=active]:text-[var(--ink-black)]"
                    >
                      GIPHY
                    </TabsTrigger>
                  )}
                  <TabsTrigger
                    value="image"
                    className="text-xs focus-visible:shadow-none! focus-visible:ring-0 data-[state=active]:bg-white data-[state=active]:text-[var(--ink-black)]"
                  >
                    이미지
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="stickers">
                  {renderStickerList(pending)}
                </TabsContent>
                {hasGiphyTab && (
                  <TabsContent value="giphy">
                    <GiphyStickerPicker
                      onPick={(sticker) => handlePickGiphy(pending, sticker)}
                      onListScroll={handleListScroll}
                    />
                  </TabsContent>
                )}
                <TabsContent value="image">
                  <div className="flex flex-col items-center gap-2 px-2 py-5 text-center">
                    <button
                      type="button"
                      onClick={() => openImagePicker(pending)}
                      className="h-8 rounded-[8px] bg-[var(--xmas-green)] px-3 text-xs font-medium text-white"
                    >
                      이미지 고르기
                    </button>
                    <p className="text-xs leading-relaxed text-[var(--slate-gray)]">
                      올린 이미지는 모든 직원이 함께 봐요.
                    </p>
                  </div>
                </TabsContent>
              </Tabs>
            </PopoverContent>
          </Popover>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => void handleImageFile(event)}
      />

      <div
        className="flex min-h-9 items-center justify-center gap-2 px-5 pb-4 text-xs text-[var(--slate-gray)]"
        aria-live="polite"
      >
        <span>
          {isError
            ? "장식을 불러오지 못했어요"
            : `장식 ${ornaments.length}개 · 끌면 트리가 돌아가요`}
        </span>
      </div>
    </div>
  );
}
