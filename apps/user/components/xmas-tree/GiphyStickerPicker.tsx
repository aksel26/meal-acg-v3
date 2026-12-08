"use client";

import { type UIEvent, useEffect, useRef, useState } from "react";
import type { XmasGiphySticker } from "@/lib/xmas-tree";

/**
 * GIPHY beta 키. 키 하나에 시간당 100회까지 부를 수 있다.
 * GIPHY는 브라우저에서 바로 부르라고 정해 두어서(서버 중계 금지) NEXT_PUBLIC으로 둔다
 */
const GIPHY_API_KEY = process.env.NEXT_PUBLIC_GIPHY_API_KEY;

/** 키가 없으면 GIPHY 탭을 보이지 않는다 */
export const isGiphyEnabled = Boolean(GIPHY_API_KEY);

const SEARCH_URL = "https://api.giphy.com/v1/stickers/search";
/** 한 번 검색에 받는 개수(beta 키는 최대 50) */
const SEARCH_LIMIT = 24;
/** GIPHY가 받는 검색어 최대 길이 */
const QUERY_MAX_LENGTH = 50;
/** 누르면 그 낱말 그대로 검색한다 */
const SUGGESTIONS = ["christmas", "santa", "snowman", "gift"];

interface GiphyRendition {
  width?: string;
  height?: string;
  webp?: string;
}

interface GiphySearchResponse {
  data: {
    id: string;
    title?: string;
    images: Partial<
      Record<"fixed_width" | "fixed_width_small", GiphyRendition>
    >;
  }[];
}

interface GiphyResult {
  sticker: XmasGiphySticker;
  /** 목록에 보일 작은 그림 */
  previewUrl: string;
}

type SearchState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; results: GiphyResult[] }
  | { kind: "error"; message: string };

const toResults = (response: GiphySearchResponse): GiphyResult[] =>
  response.data.flatMap((item) => {
    const display = item.images.fixed_width;
    const width = Number(display?.width);
    const height = Number(display?.height);
    if (!display?.webp || !(width > 0) || !(height > 0)) return [];
    return [
      {
        sticker: {
          id: item.id,
          title: item.title?.trim() || "GIPHY 스티커",
          url: display.webp,
          width,
          height,
        },
        previewUrl: item.images.fixed_width_small?.webp ?? display.webp,
      },
    ];
  });

/** 트리 밖 빈 곳에 달 GIPHY 스티커를 검색해 고른다 */
export default function GiphyStickerPicker({
  onPick,
  onListScroll,
}: {
  onPick: (sticker: XmasGiphySticker) => void;
  onListScroll: (event: UIEvent<HTMLElement>) => void;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  // 목록을 닫으면 아직 오지 않은 응답은 버린다
  useEffect(() => () => abortRef.current?.abort(), []);

  // 호출 한도가 작아서 글자를 칠 때마다 부르지 않고, 검색을 눌렀을 때만 부른다.
  // GIPHY 약관에 따라 검색어는 고치지 않고 입력한 그대로 보낸다
  const search = async (term: string) => {
    if (!GIPHY_API_KEY || !term.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ kind: "loading" });

    const params = new URLSearchParams({
      api_key: GIPHY_API_KEY,
      q: term,
      limit: String(SEARCH_LIMIT),
      rating: "g",
      lang: "ko",
    });
    try {
      const response = await fetch(`${SEARCH_URL}?${params}`, {
        signal: controller.signal,
      });
      if (response.status === 429) {
        setState({
          kind: "error",
          message: "검색이 몰려 잠시 쉬어요. 조금 뒤에 다시 찾아 주세요.",
        });
        return;
      }
      if (!response.ok) throw new Error(`GIPHY ${response.status}`);
      const body = (await response.json()) as GiphySearchResponse;
      setState({ kind: "done", results: toResults(body) });
    } catch {
      if (controller.signal.aborted) return;
      setState({ kind: "error", message: "GIPHY에서 스티커를 받지 못했어요." });
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <form
        className="flex gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          void search(query);
        }}
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={QUERY_MAX_LENGTH}
          enterKeyHint="search"
          placeholder="스티커 검색"
          aria-label="GIPHY 스티커 검색어"
          className="h-8 min-w-0 flex-1 rounded-[8px] border border-gray-200 bg-white px-2.5 text-sm text-[var(--ink-black)] outline-none placeholder:text-[var(--slate-gray)] focus-visible:border-[var(--xmas-green)] focus-visible:shadow-none!"
        />
        <button
          type="submit"
          disabled={!query.trim() || state.kind === "loading"}
          className="h-8 shrink-0 rounded-[8px] bg-[var(--xmas-green)] px-2.5 text-xs font-medium text-white transition-opacity disabled:opacity-40"
        >
          검색
        </button>
      </form>

      {state.kind === "idle" && (
        <div className="flex flex-wrap gap-1 px-0.5 py-1">
          {SUGGESTIONS.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => {
                setQuery(word);
                void search(word);
              }}
              className="rounded-full bg-[var(--soft-bone)] px-2.5 py-1 text-xs text-[var(--granite)] transition-colors hover:bg-[var(--xmas-green-light)]"
            >
              {word}
            </button>
          ))}
        </div>
      )}

      {state.kind === "loading" && (
        <div className="grid grid-cols-3 gap-1" aria-label="검색 중">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="skeleton aspect-square rounded-[8px]" />
          ))}
        </div>
      )}

      {state.kind === "error" && (
        <p className="px-1 py-3 text-center text-xs text-[var(--slate-gray)]">
          {state.message}
        </p>
      )}

      {state.kind === "done" &&
        (state.results.length === 0 ? (
          <p className="px-1 py-3 text-center text-xs text-[var(--slate-gray)]">
            찾은 스티커가 없어요.
          </p>
        ) : (
          <ul
            className="scrollbar-on-scroll grid max-h-56 grid-cols-3 gap-1 overflow-y-auto overscroll-contain"
            onScroll={onListScroll}
          >
            {state.results.map(({ sticker, previewUrl }) => (
              <li key={sticker.id}>
                <button
                  type="button"
                  onClick={() => onPick(sticker)}
                  aria-label={sticker.title}
                  className="flex aspect-square w-full items-center justify-center rounded-[8px] p-1 transition-colors hover:bg-[var(--xmas-green-light)] focus-visible:bg-[var(--xmas-green-light)] focus-visible:shadow-none! focus-visible:outline-none"
                >
                  {/* next/image는 그림을 우리 서버로 거쳐 받는데, GIPHY는 그림 중계를 금지한다 */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className="pointer-events-none h-full w-full select-none object-contain"
                  />
                </button>
              </li>
            ))}
          </ul>
        ))}

      <p className="px-1 text-right text-[10px] font-medium tracking-wide text-[var(--slate-gray)]">
        Powered By GIPHY
      </p>
    </div>
  );
}
