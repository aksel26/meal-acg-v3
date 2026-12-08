"use client";

import { useCallback, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Popover, PopoverAnchor, PopoverContent } from "@repo/ui/src/popover";
import ClickSpark, {
  type ClickSparkHandle,
} from "@/components/ClickSpark/ClickSpark";
import { useUserStore } from "@/stores/userStore";
import {
  XMAS_TREE_STICKERS,
  xmasStickerSrc,
  type XmasOrnament,
  type XmasTreeSticker,
} from "@/lib/xmas-tree";
import type { PlaceHit } from "./XmasTreeScene";

// three.js는 이 화면에서만 쓰므로 따로 불러온다. WebGL은 브라우저에서만 돌아서 서버 렌더링을 끈다
const XmasTreeScene = dynamic(() => import("./XmasTreeScene"), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full rounded-[24px]" />,
});

/** 장식을 달 때 터지는 불꽃 색. 캔버스에 그려서 CSS 변수가 아니라 색 값을 쓴다 */
const SPARK_COLORS = ["#f2c14e", "#d3172f", "#ffffff"];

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
  const userName = useUserStore((state) => state.userName) ?? "나";
  // TODO(2단계): 지금은 화면 안에서만 들고 있다. DB에 저장해 모두가 같은 트리를 보게 바꾼다
  const [ornaments, setOrnaments] = useState<XmasOrnament[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPlace | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<ClickSparkHandle>(null);
  // 고른 장식이 처음 그려질 때 불꽃을 터뜨릴 자리. 그림을 받는 동안 불꽃이 먼저 끝나지 않게 미뤄 둔다
  const sparkSpotsRef = useRef(new Map<string, { x: number; y: number }>());

  const selected = ornaments.find((item) => item.id === selectedId) ?? null;
  const selectedLabel = selected
    ? XMAS_TREE_STICKERS.find((item) => item.key === selected.sticker)?.label
    : null;

  const handleTreeClick = useCallback(
    (hit: PlaceHit, clientX: number, clientY: number) => {
      const rect = areaRef.current?.getBoundingClientRect();
      if (!rect) return;
      setSelectedId(null);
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

  const handlePick = (place: PendingPlace, sticker: XmasTreeSticker) => {
    setOrnaments((prev) => [
      ...prev,
      { id: place.id, sticker, userName, ...place.hit },
    ]);
    sparkSpotsRef.current.set(place.id, { x: place.x, y: place.y });
    setPending(null);
  };

  const handleOrnamentShown = useCallback((id: string) => {
    const spot = sparkSpotsRef.current.get(id);
    if (!spot) return;
    sparkSpotsRef.current.delete(id);
    sparkRef.current?.spark(spot.x, spot.y);
  }, []);

  const handleRemove = (id: string) => {
    setOrnaments((prev) => prev.filter((item) => item.id !== id));
    setSelectedId(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-5 pt-5 text-center">
        <p className="text-sm font-medium text-[var(--ink-black)]">
          지금 열린 취합이 없어요
        </p>
        <p className="mt-1 text-xs text-[var(--slate-gray)]">
          그동안 트리를 눌러 장식을 달아 보세요.
        </p>
      </div>

      <div
        ref={areaRef}
        className="relative min-h-[240px] flex-1"
        // 트리를 다시 누르거나 돌리기 시작하면 열린 목록을 닫는다.
        // 목록은 포털로 body에 붙어서 DOM으로 걸러야 목록 안을 누른 것까지 닫지 않는다
        onPointerDown={(event) => {
          if (pending && areaRef.current?.contains(event.target as Node)) {
            setPending(null);
          }
        }}
      >
        <XmasTreeScene
          ornaments={ornaments}
          selectedId={selectedId}
          onTreeClick={handleTreeClick}
          onSelect={setSelectedId}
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
              className="w-52 p-1.5"
            >
              <ul className="max-h-64 overflow-y-auto overscroll-contain">
                {XMAS_TREE_STICKERS.map(({ key, label }) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => handlePick(pending, key)}
                      className="flex w-full items-center gap-2.5 rounded-[8px] px-2 py-1.5 text-left text-sm text-[var(--granite)] transition-colors hover:bg-[var(--xmas-green-light)] focus-visible:bg-[var(--xmas-green-light)] focus-visible:outline-none"
                    >
                      <Image
                        src={xmasStickerSrc(key)}
                        alt=""
                        width={28}
                        height={28}
                        className="pointer-events-none h-7 w-7 shrink-0 select-none"
                        draggable={false}
                      />
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        )}
      </div>

      <div
        className="flex min-h-9 items-center justify-center gap-2 px-5 pb-4 text-xs text-[var(--slate-gray)]"
        aria-live="polite"
      >
        {selected ? (
          <>
            <span>
              <strong className="font-medium text-[var(--ink-black)]">
                {selected.userName}
              </strong>
              님이 단 {selectedLabel}
            </span>
            {selected.userName === userName && (
              <button
                type="button"
                onClick={() => handleRemove(selected.id)}
                className="rounded-full bg-[var(--xmas-green-light)] px-3 py-1 font-medium text-[var(--xmas-green-text)] transition-colors hover:bg-[var(--xmas-green-light-hover)]"
              >
                떼기
              </button>
            )}
          </>
        ) : (
          <span>장식 {ornaments.length}개 · 끌면 트리가 돌아가요</span>
        )}
      </div>
    </div>
  );
}
