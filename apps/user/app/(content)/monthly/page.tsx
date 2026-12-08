"use client";
import { Button } from "@repo/ui/src/button";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  useMonthlyData,
  useCollections,
  type DrinkCollectionItem,
} from "@/hooks/useMonthlyData";
import { useAssignDrink } from "@/hooks/useAssignDrink";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/src/dialog";
import QuickActionsSection from "@/components/dashboard/QuickActionsSection";
import { AllHistoryDialog } from "@/components/monthly/AllHistoryDialog";
import { DRINKS } from "@/lib/const/const";
import {
  motion,
  AnimatePresence,
  animate,
  useAnimationControls,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import { Check, ChevronRight } from "@repo/ui/icons";
import { toast } from "@repo/ui/src/sonner";
import Image from "next/image";
import ClickSpark, { type ClickSparkHandle } from "@/components/ClickSpark/ClickSpark";
import StateBlock from "@/components/StateBlock";
import XmasTreeEmptyState from "@/components/xmas-tree/XmasTreeEmptyState";

// 3일 이내 생성된 취합 건은 NEW 표시
function isNewCollection(createdAt: string) {
  const created = new Date(createdAt);
  const now = new Date();
  const diffMs = now.getTime() - created.getTime();
  return diffMs < 3 * 24 * 60 * 60 * 1000;
}

const EASTER_EGG_INCREMENT = 10;
const EMOJI_THROW_DURATION_MS = 1600;
const FOOD_EMOJIS = [
  "🍕",
  "🍔",
  "🍟",
  "🌭",
  "🍣",
  "🍜",
  "🍱",
  "🍙",
  "🍤",
  "🥟",
  "🥖",
  "🥐",
  "🧇",
  "🥞",
  "🍞",
  "🍰",
  "🧁",
  "🍩",
  "🍪",
  "🍫",
  "🍿",
  "🍎",
  "🍇",
  "🍓",
  "🍑",
  "🍌",
  "🥑",
  "🥗",
  "🍖",
  "🍗",
];

interface ThrownEmoji {
  id: number;
  emoji: string;
  startX: number;
  endX: number;
  endY: number;
  rotate: number;
}

function spawnThrownEmoji(id: number): ThrownEmoji {
  const direction = Math.random() < 0.5 ? -1 : 1;
  return {
    id,
    emoji: FOOD_EMOJIS[Math.floor(Math.random() * FOOD_EMOJIS.length)] ?? "🍕",
    startX: direction * (110 + Math.random() * 40),
    endX: (Math.random() - 0.5) * 90,
    endY: (Math.random() - 0.5) * 90,
    rotate: (Math.random() - 0.5) * 720,
  };
}

function TickerDigit({ digit }: { digit: number }) {
  const y = useMotionValue(`-${digit}em`);
  const prevRef = useRef(digit);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const prev = prevRef.current;
    if (digit === prev) return;

    // 동작 줄이기 설정이면 굴리지 않고 바로 새 숫자를 보여 준다
    if (reduceMotion) {
      y.set(`-${digit}em`);
      prevRef.current = digit;
      return;
    }

    const wraps = digit < prev;
    if (wraps) {
      const controls = animate(y, "-10em", {
        duration: 0.5,
        ease: [0.22, 1, 0.36, 1],
        onComplete: () => y.set("0em"),
      });
      prevRef.current = digit;
      return () => controls.stop();
    }

    const controls = animate(y, `-${digit}em`, {
      duration: 0.5,
      ease: [0.22, 1, 0.36, 1],
    });
    prevRef.current = digit;
    return () => controls.stop();
  }, [digit, reduceMotion, y]);

  return (
    <span
      className="relative inline-block overflow-hidden align-baseline"
      style={{ height: "1em", width: "0.62em" }}
    >
      <span aria-hidden className="invisible">
        0
      </span>
      <motion.span
        className="absolute left-0 top-0 flex flex-col items-center"
        style={{ y }}
      >
        {Array.from({ length: 11 }, (_, n) => (
          <span
            key={n}
            className="block w-full text-center"
            style={{ height: "1em", lineHeight: 1 }}
          >
            {n % 10}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

function NumberTicker({ value }: { value: number }) {
  const formatted = value.toLocaleString("ko-KR");
  const chars = formatted.split("");
  return (
    <span className="inline-flex items-baseline text-lg font-bold leading-none text-[var(--ink-black)] tabular-nums">
      {chars.map((char, i) => {
        const fromRight = chars.length - i;
        if (/\d/.test(char)) {
          return (
            <TickerDigit key={`d-${fromRight}`} digit={parseInt(char, 10)} />
          );
        }
        return <span key={`s-${fromRight}-${char}`}>{char}</span>;
      })}
    </span>
  );
}

function CounterLoading() {
  return (
    <span className="flex h-[1.125rem] w-16 items-end gap-1">
      {[0, 1, 2].map((item) => (
        <motion.span
          key={item}
          className="block h-3 flex-1 rounded-full bg-[var(--ink-black)]/20"
          animate={{ opacity: [0.35, 0.85, 0.35], scaleY: [0.75, 1, 0.75] }}
          transition={{
            duration: 0.9,
            delay: item * 0.12,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}
    </span>
  );
}

const EASTER_EGG_POLL_INTERVAL_MS = 30_000;
let easterEggTotalRequest: Promise<number> | null = null;

function fetchEasterEggTotal(): Promise<number> {
  easterEggTotalRequest ??= fetch("/api/easter-egg", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`fetch failed (${res.status})`);
      const json = (await res.json()) as {
        success: boolean;
        data?: { total: number };
      };
      return json.success ? Number(json.data?.total ?? 0) : 0;
    })
    .finally(() => {
      easterEggTotalRequest = null;
    });

  return easterEggTotalRequest;
}

async function postEasterEggClick(
  delta: number,
  signal?: AbortSignal,
): Promise<number | null> {
  try {
    // 누가 눌렀는지 기록용. 로그인 시 저장된 이름을 같이 보낸다.
    const userName = localStorage.getItem("name");
    const res = await fetch("/api/easter-egg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta, userName }),
      signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      success: boolean;
      data?: { total: number };
    };
    return json.success ? Number(json.data?.total ?? 0) : null;
  } catch {
    return null;
  }
}

function EmptyCollectionsState() {
  const controls = useAnimationControls();
  const [total, setTotal] = useState(0);
  const [isTotalLoading, setIsTotalLoading] = useState(true);
  const [thrownEmojis, setThrownEmojis] = useState<ThrownEmoji[]>([]);
  const throwIdRef = useRef(0);
  const pendingDeltaRef = useRef(0);
  const hasLoadedTotalRef = useRef(false);
  const heartSparkRef = useRef<ClickSparkHandle>(null);

  useEffect(() => {
    const hintTimerId = window.setTimeout(() => {
      void controls.start({
        rotate: [0, -2.5, 2.5, -1.5, 1.5, 0],
        x: [0, -1, 1, -0.5, 0.5, 0],
        scale: [1, 1.015, 1],
        transition: { duration: 0.7, ease: "easeInOut" },
      });
    }, 900);

    return () => window.clearTimeout(hintTimerId);
  }, [controls]);

  // 최초 마운트 시 서버 누적 금액 가져오기 + 주기 폴링 + 포커스 시 재조회
  useEffect(() => {
    let active = true;

    const sync = async () => {
      try {
        const serverTotal = await fetchEasterEggTotal();
        if (!active) return;
        // 폴링 중 다른 사용자 클릭을 반영하면서 내 미반영분은 보존
        setTotal(serverTotal + pendingDeltaRef.current);
      } catch {
        /* 무시 — 다음 폴링에서 재시도 */
      } finally {
        if (active && !hasLoadedTotalRef.current) {
          hasLoadedTotalRef.current = true;
          setIsTotalLoading(false);
        }
      }
    };

    void sync();

    const intervalId = window.setInterval(sync, EASTER_EGG_POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void sync();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const handleEasterEggClick = () => {
    setIsTotalLoading(false);
    setTotal((prev) => prev + EASTER_EGG_INCREMENT);
    pendingDeltaRef.current += EASTER_EGG_INCREMENT;
    // 이미지를 누르면 누적 금액 옆 하트에서 스파크가 터진다
    heartSparkRef.current?.spark();
    controls.start({
      rotate: [0, -4, 4, -3, 3, -2, 2, 0],
      x: [0, -2, 2, -1, 1, 0],
      transition: { duration: 0.45, ease: "easeOut" },
    });

    const id = throwIdRef.current++;
    setThrownEmojis((prev) => [...prev, spawnThrownEmoji(id)]);
    window.setTimeout(() => {
      setThrownEmojis((prev) => prev.filter((item) => item.id !== id));
    }, EMOJI_THROW_DURATION_MS);

    void postEasterEggClick(EASTER_EGG_INCREMENT).then((serverTotal) => {
      pendingDeltaRef.current = Math.max(
        0,
        pendingDeltaRef.current - EASTER_EGG_INCREMENT,
      );
      if (serverTotal === null) return;
      setTotal((prev) => Math.max(prev, serverTotal));
    });
  };

  return (
    <div className="flex h-full flex-col items-center justify-center py-12 text-center">
      <div className="relative mb-4">
        <motion.button
          type="button"
          onClick={handleEasterEggClick}
          animate={controls}
          whileTap={{ scale: 0.96 }}
          aria-label="배고픈 숭이에게 용돈 주기"
          className="relative h-[212px] w-40 overflow-hidden rounded-[18px] cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink-black)]"
        >
          <Image
            src="/images/배고픈 숭이.jpeg"
            alt=""
            fill
            sizes="160px"
            className="object-cover pointer-events-none"
            priority={false}
            draggable={false}
          />
          <span className="pointer-events-none absolute inset-0 rounded-[18px] outline outline-1 -outline-offset-1 outline-black/10" />
        </motion.button>
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-1/2">
            <AnimatePresence>
              {thrownEmojis.map((item) => (
                <motion.span
                  key={item.id}
                  initial={{
                    opacity: 0,
                    x: item.startX,
                    y: 140,
                    scale: 1.4,
                    rotate: 0,
                  }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    x: item.endX,
                    y: item.endY,
                    scale: [1.4, 1.15, 0.9],
                    rotate: item.rotate,
                  }}
                  transition={{
                    duration: EMOJI_THROW_DURATION_MS / 1000,
                    ease: [0.4, 0, 0.2, 1],
                    opacity: {
                      duration: EMOJI_THROW_DURATION_MS / 1000,
                      times: [0, 0.1, 0.55, 0.95],
                      ease: "linear",
                    },
                  }}
                  className="absolute -ml-4 -mt-4 text-3xl select-none"
                >
                  {item.emoji}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>
        </div>
        <div className="pointer-events-none absolute left-1/2 top-[-28px] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap">
          <ClickSpark
            ref={heartSparkRef}
            sparkColor="#a30203"
            shape="streak"
            sparkCount={12}
            sparkSize={16}
            sparkRadius={44}
            duration={650}
            style={{ width: 40, height: 40, flexShrink: 0 }}
          >
            <Image
              src="/images/heart_1.png"
              alt=""
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 select-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]"
              priority={false}
              draggable={false}
            />
          </ClickSpark>
          <AnimatePresence mode="wait" initial={false}>
            {isTotalLoading ? (
              <motion.span
                key="loading"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <CounterLoading />
              </motion.span>
            ) : (
              <motion.span
                key="total"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <NumberTicker value={total} />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
      <p className="text-sm font-medium text-[var(--ink-black)]">
        지금 열린 취합이 없어요
      </p>
      <p className="mt-1 text-xs text-[var(--slate-gray)]">
        새 취합이 열리면 여기에 표시돼요.
      </p>
    </div>
  );
}

// 크리스마스 기간에는 숭이 대신 트리 꾸미기를 보여 준다. 테마를 걷을 때 false로 되돌린다
const XMAS_TREE_ENABLED = true;

function NoCollectionsState() {
  return XMAS_TREE_ENABLED ? <XmasTreeEmptyState /> : <EmptyCollectionsState />;
}

// ─── 취합 건 리스트 (1단계) ───────────────────────────────────
function CollectionListView({
  collections,
  isLoading,
  onSelect,
  selectedCollectionId,
}: {
  collections: DrinkCollectionItem[];
  isLoading: boolean;
  onSelect: (collection: DrinkCollectionItem) => void;
  selectedCollectionId?: string | null;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="card-premium monthly-collection-card flex h-full min-h-0 flex-col overflow-hidden"
    >
      <div className="monthly-collection-scroll h-full overflow-y-auto px-5 py-5">
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="skeleton h-16 rounded-[18px]" />
            ))}
          </div>
        ) : collections.length === 0 ? (
          <NoCollectionsState />
        ) : (
          <div className="space-y-2">
            {collections.map((col, index) => (
              <motion.button
                key={col.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
                onClick={() => onSelect(col)}
                className={`group w-full rounded-[18px] px-4 py-3 text-left transition-colors hover:bg-[var(--xmas-green)] hover:text-white active:scale-[0.96] ${
                  selectedCollectionId === col.id
                    ? "bg-[var(--xmas-green)] text-white"
                    : "bg-[rgba(244,244,244,0.58)]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {isNewCollection(col.created_at) && (
                      <span className="w-2 h-2 rounded-full bg-[#d03238] shrink-0" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          selectedCollectionId === col.id
                            ? "text-white"
                            : "text-[var(--ink-black)] group-hover:text-white"
                        }`}
                      >
                        {col.title}
                      </p>
                      <p
                        className={`mt-0.5 text-xs ${
                          selectedCollectionId === col.id
                            ? "text-white/68"
                            : "text-[var(--slate-gray)] group-hover:text-white/68"
                        }`}
                      >
                        {col.is_one_time
                          ? "일회성"
                          : `${col.year}년 ${col.month}월`}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 ${
                      selectedCollectionId === col.id
                        ? "text-white/58"
                        : "text-[rgba(25,28,31,0.24)] group-hover:text-white/58"
                    }`}
                  />
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ─── 음료 선택 (2단계) ────────────────────────────────────────
function DrinkSelectionView({
  collection,
}: {
  collection: DrinkCollectionItem;
}) {
  const [selectedDrink, setSelectedDrink] = useState<string>("");
  const [customDrink, setCustomDrink] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAllHistoryDialogOpen, setIsAllHistoryDialogOpen] = useState(false);

  const { data, isLoading } = useMonthlyData(collection.id);
  const { mutateAsync: assignDrink, isPending: isAssigning } = useAssignDrink();

  const drinkOptions = data?.drinkOptions || [];
  const pickupPersons = data?.pickupPersons || [];
  const collectionDrinkOptions = collection.drink_options || [];
  const availableDrinks = drinkOptions
    .filter((option) => option.available)
    .map((option) => option.name);
  const allDrinks =
    availableDrinks.length > 0
      ? availableDrinks
      : collectionDrinkOptions.length > 0
        ? collectionDrinkOptions
        : DRINKS;
  const displayDrinks = collection.is_one_time
    ? allDrinks
    : allDrinks.filter((d) => d !== "기타");
  const isOptionsLoading = isLoading && collectionDrinkOptions.length === 0;

  const [currentUserName, setCurrentUserName] = useState("");
  const myDrink =
    data?.applications.find((app) => app.name === currentUserName)?.drink ||
    null;

  useEffect(() => {
    const storedName = localStorage.getItem("name");
    if (storedName) setCurrentUserName(storedName);
  }, []);

  const handleDrinkAssign = async () => {
    if (!currentUserName) {
      toast.error("사용자 정보를 확인하지 못했어요. 다시 로그인해 주세요.");
      return;
    }

    const drinkValue =
      selectedDrink === "기타" ? customDrink.trim() || "기타" : selectedDrink;

    if (!drinkValue) {
      toast.error("음료를 선택해 주세요.");
      return;
    }

    try {
      await assignDrink({
        name: currentUserName,
        drink: drinkValue,
        collectionId: collection.id,
      });
      setIsDialogOpen(false);
      setSelectedDrink("");
      setCustomDrink("");
    } catch (error) {
      console.error(error);
      toast.error("음료를 신청하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  };

  const applications = data?.applications || [];
  const completedCount = applications.filter((app) => app.drink).length || 0;
  const totalCount = data?.totalMembers || 0;
  const pickupText = pickupPersons.map((p) => p.name).join(", ");
  const drinkButtonGridClass = "grid grid-cols-2 gap-2";

  const renderDrinkOptions = (gridClass = "space-y-2") => (
    <div className={gridClass}>
      {isOptionsLoading
        ? Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="skeleton h-11 rounded-[18px]" />
          ))
        : displayDrinks.map((drink) => {
            const isMyDrink = myDrink === drink;
            const isNoSelection = drink === "선택안함";
            const isCustom = drink === "기타";
            const isMyCustomDrink =
              isCustom &&
              myDrink &&
              !displayDrinks.includes(myDrink) &&
              myDrink !== "기타";

            return (
              <button
                key={drink}
                onClick={() => {
                  setSelectedDrink(drink);
                  setCustomDrink("");
                  setIsDialogOpen(true);
                }}
                className={`flex min-h-11 w-full items-center justify-between rounded-[18px] px-4 py-3 text-sm font-medium transition-colors ${
                  isMyDrink || isMyCustomDrink
                    ? "bg-[var(--xmas-green-light)] text-[var(--xmas-green-text)]"
                    : isNoSelection
                      ? "bg-[rgba(244,244,244,0.58)] text-[var(--slate-gray)]"
                      : "bg-[rgba(244,244,244,0.58)] text-[var(--granite)] hover:bg-[var(--whisper-cream)]"
                }`}
              >
                <span className="min-w-0 truncate text-left">
                  {drink}
                  {isMyCustomDrink && (
                    <span className="ml-1.5 text-xs text-[var(--slate-gray)]">
                      ({myDrink})
                    </span>
                  )}
                </span>
                {(isMyDrink || isMyCustomDrink) && (
                  <Check
                    className="h-4 w-4 shrink-0 text-[var(--xmas-green-text)]"
                    strokeWidth={3}
                  />
                )}
              </button>
            );
          })}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="card-premium monthly-drink-card flex h-full min-h-0 flex-col overflow-hidden"
    >
      <div className="flex min-h-0 flex-1 flex-col px-5 py-4 lg:py-5">
        <div className="mb-4 flex shrink-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg text-[var(--ink-black)]">
              {collection.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--slate-gray)]">
              <span>{pickupText ? `픽업 ${pickupText}` : "픽업 미정"}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsAllHistoryDialogOpen(true)}
            className="shrink-0 rounded-[18px] bg-[rgba(244,244,244,0.72)] px-3 py-2 text-right transition-colors hover:bg-[var(--whisper-cream)] active:scale-[0.96]"
          >
            <span className="block text-xs font-medium text-[var(--slate-gray)]">
              신청 현황
            </span>
            <span className="mt-0.5 block text-sm font-bold tabular-nums text-[var(--ink-black)]">
              {isLoading ? (
                <span className="skeleton inline-block h-4 w-9" />
              ) : (
                <>
                  {completedCount}
                  <span className="text-xs font-medium text-[var(--slate-gray)]">
                    /{totalCount}
                  </span>
                </>
              )}
            </span>
          </button>
        </div>

        {currentUserName && (
          <div className="mb-4 shrink-0">
            {isLoading ? (
              <div className="rounded-[18px] bg-[rgba(244,244,244,0.58)] p-3">
                <div className="skeleton mb-2 h-4 w-16" />
                <div className="skeleton h-5 w-32" />
              </div>
            ) : myDrink ? (
              <div className="rounded-[18px] bg-[var(--xmas-green-light)] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-[var(--xmas-green-text)]">
                      내 선택
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--ink-black)]">
                      {myDrink}
                    </p>
                  </div>
                  <div className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
                    <Check
                      className="h-3 w-3 text-[var(--xmas-green-text)]"
                      strokeWidth={3}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-[18px] border border-dashed border-[rgba(25,28,31,0.08)] p-3">
                <p className="text-xs font-medium text-[var(--slate-gray)]">
                  내 선택
                </p>
                <p className="mt-0.5 text-sm text-[var(--slate-gray)]">
                  아직 고르지 않았어요
                </p>
              </div>
            )}
          </div>
        )}

        <div className="monthly-drink-options min-h-0 flex-1 overflow-y-auto pb-1">
          {renderDrinkOptions(drinkButtonGridClass)}
        </div>
      </div>

      {/* Confirm Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-xs mx-auto bg-white rounded-[24px] border-0 p-5">
          <DialogHeader className="text-center sm:text-center mb-4">
            <DialogTitle className="text-lg text-[var(--ink-black)]">
              {selectedDrink === "기타" ? "기타 음료 입력" : selectedDrink}
            </DialogTitle>
            <DialogDescription className="text-[var(--granite)] text-sm mt-1">
              {selectedDrink === "기타"
                ? "원하시는 음료를 입력해주세요"
                : "이 음료로 신청할까요?"}
            </DialogDescription>
          </DialogHeader>
          {selectedDrink === "기타" && (
            <div className="mb-4">
              <input
                type="text"
                value={customDrink}
                onChange={(e) => setCustomDrink(e.target.value)}
                placeholder="예: 카페라떼"
                className="w-full px-4 py-3 rounded-xl border border-[rgba(25,28,31,0.08)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ink-black)] focus:border-transparent"
                autoFocus
              />
            </div>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="ghost"
              onClick={() => {
                setIsDialogOpen(false);
                setSelectedDrink("");
                setCustomDrink("");
              }}
              className="h-11 sm:flex-1 text-[var(--granite)] hover:text-[var(--granite)] hover:bg-[var(--whisper-cream)] font-medium rounded-full"
            >
              취소
            </Button>
            <Button
              onClick={handleDrinkAssign}
              disabled={
                isAssigning || (selectedDrink === "기타" && !customDrink.trim())
              }
              className="h-11 sm:flex-1 bg-[var(--xmas-red)] hover:bg-[var(--xmas-red-hover)] text-white font-semibold rounded-full disabled:opacity-40"
            >
              {isAssigning ? "저장 중..." : "이 음료로 신청"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AllHistoryDialog
        isOpen={isAllHistoryDialogOpen}
        onClose={() => setIsAllHistoryDialogOpen(false)}
        collectionId={collection.id}
      />
    </motion.div>
  );
}

// ─── 메인 페이지 ──────────────────────────────────────────────
// TODO(임시 미리보기): 열린 취합이 없을 때 화면을 보려고 목록을 비움. 확인 후 되돌릴 것
const PREVIEW_EMPTY = true;

const MonthlyDrink = () => {
  const {
    data: collections,
    isLoading: collectionsLoading,
    isError: collectionsError,
    refetch: refetchCollections,
  } = useCollections();
  const [selectedCollection, setSelectedCollection] =
    useState<DrinkCollectionItem | null>(null);
  const visibleCollections = useMemo<DrinkCollectionItem[]>(
    () => (PREVIEW_EMPTY ? [] : collections || []),
    [collections],
  );
  const hasCollections = visibleCollections.length > 0;
  const showsTwoColumns = collectionsLoading || hasCollections;

  useEffect(() => {
    const firstCollection = visibleCollections[0];

    if (!firstCollection) {
      setSelectedCollection(null);
      return;
    }

    const selectedExists = visibleCollections.some(
      (collection) => collection.id === selectedCollection?.id,
    );

    if (!selectedCollection || !selectedExists) {
      setSelectedCollection(firstCollection);
    }
  }, [selectedCollection, visibleCollections]);

  if (!showsTwoColumns) {
    return (
      <div className="monthly-empty-layout grid h-full min-h-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-4 gap-y-0 overflow-hidden">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="card-premium col-span-full min-h-0 overflow-hidden rounded-t-none rounded-bl-none"
        >
          {collectionsError ? (
            <StateBlock
              title="취합 목록을 불러오지 못했어요"
              description="연결을 확인하고 다시 시도해 주세요."
              action={{
                label: "다시 시도",
                onClick: () => void refetchCollections(),
              }}
              className="h-full"
            />
          ) : (
            <NoCollectionsState />
          )}
        </motion.div>

        <div
          className="monthly-empty-footer-card card-premium relative h-[4.25rem] overflow-visible rounded-t-none"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 20 34"
            className="absolute left-full top-0 h-1/2 w-5"
            preserveAspectRatio="none"
          >
            <path
              d="M0 0H20C4.778 0 0 15.222 0 34V0Z"
              fill="white"
            />
          </svg>
        </div>

        <div className="monthly-quick-actions col-start-2 h-[4.25rem] w-full shrink-0 max-lg:hidden">
          <QuickActionsSection />
        </div>
      </div>
    );
  }

  return (
    <div className="monthly-content-layout grid h-full min-h-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] grid-rows-[minmax(0,1fr)_auto] gap-4 overflow-hidden">
      <div className="monthly-collection-pane row-span-2 min-h-0 overflow-hidden">
        <CollectionListView
          collections={visibleCollections}
          isLoading={collectionsLoading}
          onSelect={setSelectedCollection}
          selectedCollectionId={selectedCollection?.id}
        />
      </div>

      <div className="monthly-drink-pane col-start-2 row-start-1 min-h-0 overflow-hidden">
        {selectedCollection && (
          <DrinkSelectionView collection={selectedCollection} />
        )}
      </div>

      <div className="monthly-quick-actions col-start-2 row-start-2 h-[4.25rem] w-full shrink-0 max-lg:hidden">
        <QuickActionsSection />
      </div>
    </div>
  );
};

export default MonthlyDrink;
