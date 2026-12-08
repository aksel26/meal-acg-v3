"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { toast } from "@repo/ui/src/sonner";
import { useUserStore } from "@/stores/userStore";
import {
  XMAS_TREE_MAX_PER_MEMBER,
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

const DEFAULT_STICKER: XmasTreeSticker = XMAS_TREE_STICKERS[0].key;

/** 열린 음료취합이 없을 때 보여 주는 트리 꾸미기 */
export default function XmasTreeEmptyState() {
  const userName = useUserStore((state) => state.userName) ?? "나";
  // TODO(2단계): 지금은 화면 안에서만 들고 있다. DB에 저장해 모두가 같은 트리를 보게 바꾼다
  const [ornaments, setOrnaments] = useState<XmasOrnament[]>([]);
  const [sticker, setSticker] = useState<XmasTreeSticker>(DEFAULT_STICKER);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const myCount = ornaments.filter((item) => item.userName === userName).length;
  const remaining = Math.max(0, XMAS_TREE_MAX_PER_MEMBER - myCount);
  const selected = ornaments.find((item) => item.id === selectedId) ?? null;
  const selectedLabel = selected
    ? XMAS_TREE_STICKERS.find((item) => item.key === selected.sticker)?.label
    : null;

  const handlePlace = useCallback(
    (hit: PlaceHit) => {
      if (remaining <= 0) {
        toast(`장식은 한 사람당 ${XMAS_TREE_MAX_PER_MEMBER}개까지 달 수 있어요`);
        return;
      }
      setSelectedId(null);
      setOrnaments((prev) => [
        ...prev,
        { id: crypto.randomUUID(), sticker, userName, ...hit },
      ]);
    },
    [remaining, sticker, userName],
  );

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
          그동안 장식을 골라 트리를 눌러 달아 보세요.
        </p>
      </div>

      <div className="relative min-h-[240px] flex-1">
        <XmasTreeScene
          ornaments={ornaments}
          selectedId={selectedId}
          onPlace={handlePlace}
          onSelect={setSelectedId}
        />
      </div>

      <div
        className="flex min-h-9 items-center justify-center gap-2 px-5 text-xs text-[var(--slate-gray)]"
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
          <span>
            남은 장식 {remaining}개 · 끌면 트리가 돌아가요
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="달 장식 고르기"
        className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-4 pt-1 lg:flex-wrap lg:justify-center lg:overflow-visible"
      >
        {XMAS_TREE_STICKERS.map(({ key, label }) => {
          const isActive = key === sticker;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-label={label}
              title={label}
              onClick={() => setSticker(key)}
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--xmas-green)] ${
                isActive
                  ? "bg-[var(--xmas-green-light)] ring-2 ring-[var(--xmas-green)]"
                  : "bg-[var(--whisper-cream)] hover:bg-[var(--xmas-green-light)]"
              }`}
            >
              <Image
                src={xmasStickerSrc(key)}
                alt=""
                width={36}
                height={36}
                className="pointer-events-none h-9 w-9 select-none"
                draggable={false}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
