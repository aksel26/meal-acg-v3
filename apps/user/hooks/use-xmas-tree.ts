import { useCallback, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { toast } from "@repo/ui/src/sonner";
import { queryKeys } from "@/lib/query-keys";
import { getRealtimeClient } from "@/lib/supabase/realtime";
import {
  XMAS_TREE_CHANGED_EVENT,
  XMAS_TREE_CHANNEL,
  isUploadedImage,
  type XmasOrnament,
} from "@/lib/xmas-tree";
import type { PlaceHit } from "@/components/xmas-tree/XmasTreeScene";

const KEY = queryKeys.xmasTree.ornaments;
/** 신호가 몰려 와도 한 번만 다시 불러온다 */
const REFETCH_DEBOUNCE_MS = 400;
/** 트리 화면을 떠나고 이만큼 지나면 신호 채널을 닫는다. 바로 돌아오면 그대로 쓴다 */
const CHANNEL_CLOSE_DELAY_MS = 3000;

async function callApi<T>(method: string, body?: unknown): Promise<T> {
  // 이미지는 FormData로 보낸다. Content-Type(경계 문자열 포함)은 브라우저가 붙인다
  const isForm = body instanceof FormData;
  const response = await fetch("/api/xmas-tree", {
    method,
    headers:
      body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: string;
  } | null;
  if (!response.ok || !json?.success) {
    throw new Error(json?.error ?? "요청에 실패했습니다.");
  }
  return json.data as T;
}

// --- 장식이 바뀌었다는 신호 (Supabase Realtime Broadcast) ---
// 화면이 다시 붙을 때마다 채널을 새로 만들면, 같은 이름의 채널이 아직 나가는 중일 때
// client.channel()이 그 채널을 그대로 돌려줘 구독이 끊긴다. 그래서 채널 하나를 모듈에 두고
// 구독자가 없어진 뒤 잠시 기다렸다 닫고, 닫히는 중이면 다 닫힌 뒤 새로 연다

const listeners = new Set<() => void>();
let channel: RealtimeChannel | null = null;
let closing: Promise<unknown> | null = null;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

function openChannel() {
  if (channel || listeners.size === 0) return;
  const client = getRealtimeClient();
  if (!client) return;
  if (closing) {
    void closing.then(openChannel);
    return;
  }
  let joinedOnce = false;
  channel = client
    .channel(XMAS_TREE_CHANNEL)
    .on("broadcast", { event: XMAS_TREE_CHANGED_EVENT }, () => {
      listeners.forEach((listener) => listener());
    })
    .subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      // 연결이 끊겼다 다시 붙으면 그사이 놓친 신호가 있을 수 있어 한 번 다시 불러온다
      if (joinedOnce) listeners.forEach((listener) => listener());
      joinedOnce = true;
    });
}

function closeChannel() {
  const client = getRealtimeClient();
  if (!channel || !client || listeners.size > 0) return;
  const leaving = channel;
  channel = null;
  closing = client.removeChannel(leaving).finally(() => {
    closing = null;
  });
}

function listenTreeChanges(listener: () => void) {
  listeners.add(listener);
  clearTimeout(closeTimer);
  openChannel();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closeChannel, CHANNEL_CLOSE_DELAY_MS);
  };
}

/**
 * 전 직원이 같이 꾸미는 트리의 장식. 화면을 열 때 불러오고, 보고 있는 동안은
 * 다른 사람이 바꿨다는 신호를 받아 다시 불러온다. 내 변경은 화면에 먼저 그리고 서버에 저장한다.
 * 끄는 중이거나 저장 중에 다시 불러오면 화면이 저장 전 자리로 튀므로, 그동안 온 신호는 끝난 뒤에 처리한다
 */
export function useXmasTree(memberId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const fresh = await callApi<XmasOrnament[]>("GET");
      const prev = queryClient.getQueryData<XmasOrnament[]>(KEY);
      // 이 화면에서 올린 이미지는 blob: 주소를 계속 쓴다. 서버 주소로 바꾸면 그림을 다시 받는 동안 장식이 사라졌다 나타난다
      return fresh.map((item) => {
        const local = prev?.find((p) => p.id === item.id)?.sticker;
        return local && isUploadedImage(local) && local.url.startsWith("blob:")
          ? { ...item, sticker: local }
          : item;
      });
    },
    // 화면을 다시 열면 늘 새로 불러온다. 보고 있는 동안은 신호로만 다시 불러온다
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const pendingWrites = useRef(0);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const dragging = useRef(false);
  const refetchWanted = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const refetchWhenIdle = useCallback(() => {
    if (pendingWrites.current > 0 || dragging.current) {
      refetchWanted.current = true;
      return;
    }
    refetchWanted.current = false;
    void queryClient.invalidateQueries({ queryKey: KEY });
  }, [queryClient]);

  useEffect(() => {
    const stopListening = listenTreeChanges(() => {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(refetchWhenIdle, REFETCH_DEBOUNCE_MS);
    });
    // 휴대폰에서 다른 앱에 다녀오면 그사이 연결이 끊겨 신호를 놓쳤을 수 있다. 다시 보일 때 한 번 불러온다
    const handleVisible = () => {
      if (document.visibilityState === "visible") refetchWhenIdle();
    };
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      clearTimeout(debounceTimer.current);
      document.removeEventListener("visibilitychange", handleVisible);
      stopListening();
    };
  }, [refetchWhenIdle]);

  /** 화면에 먼저 그린다. 불러오는 중이던 목록은 취소하고, 끝난 뒤 다시 불러온다 */
  const updateLocal = async (
    update: (prev: XmasOrnament[]) => XmasOrnament[],
  ) => {
    if (queryClient.isFetching({ queryKey: KEY }) > 0) {
      refetchWanted.current = true;
      await queryClient.cancelQueries({ queryKey: KEY });
    }
    queryClient.setQueryData<XmasOrnament[]>(KEY, (prev) => update(prev ?? []));
  };

  const finishWrite = () => {
    pendingWrites.current -= 1;
    if (refetchWanted.current) refetchWhenIdle();
  };

  /**
   * 서버에 저장한다. 실패하면 알리고 서버 목록으로 되돌린다.
   * 달자마자 키우면 크기 저장이 달기 저장보다 먼저 닿을 수 있어, 이 화면의 저장은 하나씩 차례로 보낸다
   */
  const save = (method: string, body: unknown, failMessage: string) => {
    pendingWrites.current += 1;
    const run = () =>
      callApi(method, body).then(finishWrite, (error: unknown) => {
        console.error("[xmas-tree] save failed", error);
        toast.error(failMessage);
        refetchWanted.current = true;
        finishWrite();
      });
    writeQueue.current = writeQueue.current.then(run);
  };

  const find = (id: string) =>
    queryClient.getQueryData<XmasOrnament[]>(KEY)?.find((item) => item.id === id);

  /** image가 있으면 올린 이미지 장식이다. 화면에는 blob: 주소로 먼저 그리고, 파일은 서버가 Storage에 올린다 */
  const add = async (ornament: XmasOrnament, image?: Blob) => {
    await updateLocal((prev) => [...prev, ornament]);
    const fields = {
      id: ornament.id,
      memberId,
      sticker: ornament.sticker,
      position: ornament.position,
      normal: ornament.normal,
      anchor: ornament.anchor,
    };
    if (!image) {
      save("POST", fields, "장식을 달지 못했어요. 다시 달아 주세요.");
      return;
    }
    const form = new FormData();
    form.append("ornament", JSON.stringify(fields));
    form.append("image", image);
    save("POST", form, "이미지를 달지 못했어요. 다시 달아 주세요.");
  };

  /** 끄는 동안 계속 불린다. 화면만 옮기고 저장은 끌기를 마칠 때 한 번 한다 */
  const moveLocal = (id: string, hit: PlaceHit) => {
    dragging.current = true;
    void updateLocal((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...hit } : item)),
    );
  };

  const commitMove = (id: string) => {
    dragging.current = false;
    const ornament = find(id);
    if (ornament) {
      save(
        "PATCH",
        {
          id,
          memberId,
          position: ornament.position,
          normal: ornament.normal,
          anchor: ornament.anchor,
        },
        "장식을 옮기지 못했어요.",
      );
    } else if (refetchWanted.current) {
      refetchWhenIdle();
    }
  };

  const resize = async (id: string, scale: number) => {
    await updateLocal((prev) =>
      prev.map((item) => (item.id === id ? { ...item, scale } : item)),
    );
    save("PATCH", { id, memberId, scale }, "장식 크기를 바꾸지 못했어요.");
  };

  const remove = async (id: string) => {
    await updateLocal((prev) => prev.filter((item) => item.id !== id));
    save("DELETE", { id, memberId }, "장식을 떼지 못했어요.");
  };

  return {
    ornaments: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    add,
    moveLocal,
    commitMove,
    resize,
    remove,
  };
}
