"use client";

import { type UIEvent, useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Popover, PopoverAnchor, PopoverContent } from "@repo/ui/src/popover";
import { toast } from "@repo/ui/src/sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/src/tabs";
import ClickSpark, {
  type ClickSparkHandle,
} from "@/components/ClickSpark/ClickSpark";
import { useUserStore } from "@/stores/userStore";
import {
  XMAS_TREE_STICKERS,
  xmasOrnamentLabel,
  xmasStickerSrc,
  type XmasGiphySticker,
  type XmasOrnament,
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
  const userName = storedUserName ?? "나";
  // TODO(2단계): 지금은 화면 안에서만 들고 있다. DB에 저장해 모두가 같은 트리를 보게 바꾼다
  const [ornaments, setOrnaments] = useState<XmasOrnament[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPlace | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<ClickSparkHandle>(null);
  const scrollEndTimerRef = useRef<number | undefined>(undefined);
  // 목록이 열렸거나 장식을 고른 채로 누르기 시작한 클릭은 그것만 닫고 새 목록은 열지 않는다
  const dismissOnlyRef = useRef(false);
  // 고른 장식이 처음 그려질 때 불꽃을 터뜨릴 자리. 그림을 받는 동안 불꽃이 먼저 끝나지 않게 미뤄 둔다
  const sparkSpotsRef = useRef(new Map<string, { x: number; y: number }>());

  const selected = ornaments.find((item) => item.id === selectedId) ?? null;
  // 내가 단 장식만 지울 수 있다
  const removable =
    selected && selected.userName === userName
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

  const handlePick = (place: PendingPlace, sticker: XmasOrnamentArt) => {
    setOrnaments((prev) => [
      ...prev,
      { id: place.id, sticker, userName, scale: 1, ...place.hit },
    ]);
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

  // 스크롤하는 동안만 막대를 보이고, 멈추고 잠시 뒤 다시 숨긴다
  const handleListScroll = (event: UIEvent<HTMLElement>) => {
    const list = event.currentTarget;
    list.dataset.scrolling = "";
    window.clearTimeout(scrollEndTimerRef.current);
    scrollEndTimerRef.current = window.setTimeout(() => {
      delete list.dataset.scrolling;
    }, 800);
  };

  // 트리 밖 빈 곳을 눌렀을 때만 GIPHY 스티커를 고를 수 있다
  const hasGiphyTab = isGiphyEnabled && pending?.hit.anchor === "screen";

  const handleOrnamentShown = useCallback((id: string) => {
    const spot = sparkSpotsRef.current.get(id);
    if (!spot) return;
    sparkSpotsRef.current.delete(id);
    sparkRef.current?.spark(spot.x, spot.y);
  }, []);

  const handleResize = (id: string, scale: number) =>
    setOrnaments((prev) =>
      prev.map((item) => (item.id === id ? { ...item, scale } : item)),
    );

  // 끄는 동안 계속 불린다. 2단계에서 DB에 저장할 때는 놓을 때 한 번만 저장한다
  const handleMove = (id: string, hit: PlaceHit) =>
    setOrnaments((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...hit } : item)),
    );

  const handleRemove = (id: string) => {
    setOrnaments((prev) => prev.filter((item) => item.id !== id));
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
          myName={userName}
          onResize={handleResize}
          onMove={handleMove}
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
              {hasGiphyTab ? (
                <Tabs defaultValue="stickers" className="gap-1.5">
                  {/* 목록을 열면 첫 탭에 초점이 간다. 목록 항목처럼 초점 그림자는 빼고 흰 배경으로 고른 탭을 보인다 */}
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger
                      value="stickers"
                      className="text-xs focus-visible:shadow-none! focus-visible:ring-0 data-[state=active]:bg-white data-[state=active]:text-[var(--ink-black)]"
                    >
                      장식
                    </TabsTrigger>
                    <TabsTrigger
                      value="giphy"
                      className="text-xs focus-visible:shadow-none! focus-visible:ring-0 data-[state=active]:bg-white data-[state=active]:text-[var(--ink-black)]"
                    >
                      GIPHY
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="stickers">
                    {renderStickerList(pending)}
                  </TabsContent>
                  <TabsContent value="giphy">
                    <GiphyStickerPicker
                      onPick={(sticker) => handlePickGiphy(pending, sticker)}
                      onListScroll={handleListScroll}
                    />
                  </TabsContent>
                </Tabs>
              ) : (
                renderStickerList(pending)
              )}
            </PopoverContent>
          </Popover>
        )}
      </div>

      <div
        className="flex min-h-9 items-center justify-center gap-2 px-5 pb-4 text-xs text-[var(--slate-gray)]"
        aria-live="polite"
      >
        <span>장식 {ornaments.length}개 · 끌면 트리가 돌아가요</span>
      </div>
    </div>
  );
}
