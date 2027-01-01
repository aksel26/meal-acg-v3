"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/src/select";
import { NumberTicker } from "@repo/ui/src/number-ticker";
import { Button } from "@repo/ui/src/button";
import { ChevronRight, ListFilter, Loader2, Plus } from "@repo/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/src/popover";
import { Tooltip, TooltipTrigger, TooltipContent } from "@repo/ui/src/tooltip";
import { motion } from "motion/react";
import React, { useState, useEffect, useMemo, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import NoDataIcon from "@/public/none.png";
import Image from "next/image";
import StateBlock from "@/components/StateBlock";
import QuickActionsSection from "@/components/dashboard/QuickActionsSection";
import { EditPointDialog } from "@/components/points/EditPointDialog";
import { ActivityViewDialog } from "../../../components/points/ActivityViewDialog";
import { PointsGuideDialog } from "@/components/points/PointsGuideDialog";
import {
  useMemberIdLookup,
  usePointsWelfare,
  usePointsActivity,
  usePointsMembers,
  usePointsVendors,
  type UsageRecord,
} from "@/hooks/use-points-data";
import {
  useAddUsageRecord,
  useUpdateUsageRecord,
  useDeleteUsageRecord,
} from "@/hooks/use-points-mutations";
import {
  useAllUsageRecords,
  useAllUsageRecordsSummary,
  type AllRecordItem,
} from "@/hooks/use-all-usage-records";
import { useUserStore } from "@/stores/userStore";
import { toast } from "@repo/ui/src/sonner";
import dayjs from "dayjs";
import { isPointsClosed, POINTS_CLOSED_MESSAGE } from "@/lib/points-closing";

interface WelfarePoint {
  id: string;
  date: string;
  type: "activity" | "welfare";
  vendor: string;
  amount: number;
  used: boolean;
  confirmed: boolean;
  notes?: string;
  delay_reason?: string;
  proxy_payer?: string; // 대표 결제자 이름 (단일). undefined = 본인
  companion_names?: string[]; // 동반 결제자 이름들 (UI 전용, DB 저장 안함)
}

function BudgetRow({
  label,
  remaining,
  used,
  total,
  showProgressBar = false,
}: {
  label: string;
  remaining: number;
  used: number;
  total: number;
  showProgressBar?: boolean;
}) {
  const isOver = remaining < 0;
  const isLow = remaining >= 0 && total > 0 && remaining <= total * 0.2;
  const percent =
    total === 0 ? 0 : Math.min(100, Math.round((used / total) * 100));

  return (
    <div>
      <div className="flex items-end justify-between mb-1.5">
        <div>
          <p className="text-xs text-[var(--slate-gray)] mb-0.5">
            {label} 잔액
          </p>
          <div className="flex items-baseline gap-1">
            {isOver && (
              <span className="text-xl font-bold text-[var(--danger-text)]">-</span>
            )}
            <NumberTicker
              value={Math.abs(remaining)}
              className={`text-xl font-bold tracking-tight ${
                isOver
                  ? "text-[var(--danger-text)]"
                  : isLow
                    ? "text-[var(--warning-text)]"
                    : "text-[var(--ink-black)]"
              }`}
            />
            <span
              className={`text-xs font-medium ${
                isOver
                  ? "text-[var(--danger-text)]"
                  : isLow
                    ? "text-[var(--warning-text)]"
                    : "text-[var(--slate-gray)]"
              }`}
            >
              원
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--slate-gray)]">
          <span className="tabular-nums">
            {used.toLocaleString()} / {total.toLocaleString()}원
          </span>
          <div
            className={`badge ${
              isOver
                ? "badge-danger"
                : isLow
                  ? "badge-warning"
                  : "badge-success"
            }`}
          >
            {isOver ? "초과" : isLow ? "주의" : "양호"}
          </div>
        </div>
      </div>
      {showProgressBar && (
        <div className="h-2 bg-[var(--whisper-cream)] rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: `${percent}%`, opacity: 1 }}
            transition={{
              width: { duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.2 },
              opacity: { duration: 0.3 },
            }}
            className={`h-full rounded-full ${
              isOver
                ? "bg-[var(--danger)]"
                : isLow
                  ? "bg-[var(--warning)]"
                  : "bg-[var(--ink-black)]"
            }`}
          />
        </div>
      )}
    </div>
  );
}

function AllUsageRecordsInline({
  records,
  totalCount,
  totalAmount,
  summaryError,
  isLoading,
  error,
  selectedMonth,
  months,
  onMonthChange,
  page,
  hasMore,
  isFetching,
  onPageChange,
  onRetry,
}: {
  records: AllRecordItem[];
  totalCount: number;
  totalAmount?: number;
  summaryError: boolean;
  isLoading: boolean;
  error: Error | null;
  selectedMonth: string;
  months: Array<{ value: string; label: string }>;
  onMonthChange: (value: string) => void;
  page: number;
  hasMore: boolean;
  isFetching: boolean;
  onPageChange: (page: number) => void;
  onRetry: () => void;
}) {
  const tickerItems = records.length > 0 ? [...records, ...records] : [];
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startScrollTop: number;
  } | null>(null);
  const wheelIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isInteracting, setIsInteracting] = useState(false);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrollRef.current || records.length <= 1) return;

    dragStateRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: scrollRef.current.scrollTop,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsInteracting(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrollRef.current || !dragStateRef.current) return;

    const deltaY = event.clientY - dragStateRef.current.startY;
    scrollRef.current.scrollTop = dragStateRef.current.startScrollTop - deltaY;
  };

  const stopDragging = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId === event.pointerId) {
      dragStateRef.current = null;
      setIsInteracting(false);
    }
  };

  const handleWheel = () => {
    setIsInteracting(true);

    if (wheelIdleTimerRef.current) {
      clearTimeout(wheelIdleTimerRef.current);
    }

    wheelIdleTimerRef.current = setTimeout(() => {
      setIsInteracting(false);
      wheelIdleTimerRef.current = null;
    }, 500);
  };

  useEffect(() => {
    return () => {
      if (wheelIdleTimerRef.current) {
        clearTimeout(wheelIdleTimerRef.current);
      }
    };
  }, []);

  return (
    <div className="mt-3 flex min-h-0 flex-col rounded-[24px] bg-white px-4 py-4 lg:flex-1">
      {/* 좁은 화면에서는 오른쪽 칩 묶음이 다음 줄로 내려가 제목이 잘리지 않게 한다 */}
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-keep text-base font-medium text-[var(--ink-black)]">
            전체 사용 내역
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {summaryError ? (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-full bg-[var(--whisper-cream)] px-2.5 py-1 text-xs text-[var(--granite)]"
            >
              합계 다시 시도
            </button>
          ) : (
            <span className="rounded-full bg-[var(--whisper-cream)] px-2.5 py-1 text-xs tabular-nums text-[var(--granite)]">
              {totalAmount === undefined
                ? "합계 집계 중"
                : `${totalAmount.toLocaleString()}원`}
            </span>
          )}
          <span className="rounded-full bg-[var(--whisper-cream)] px-2.5 py-1 text-xs tabular-nums text-[var(--granite)]">
            총 {totalCount}건
          </span>
          <Select value={selectedMonth} onValueChange={onMonthChange}>
            <SelectTrigger className="h-8 w-[76px] border-0 bg-[var(--whisper-cream)] px-3 text-xs shadow-none">
              <SelectValue placeholder="월" />
            </SelectTrigger>
            <SelectContent>
              {months.map((month) => (
                <SelectItem key={month.value} value={month.value}>
                  {month.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <StateBlock
          className="flex-1"
          title="전체 사용내역을 불러오지 못했어요"
          description="연결을 확인하고 다시 시도해 주세요."
          action={{ label: "다시 시도", onClick: onRetry }}
        />
      ) : (
        <div
          ref={scrollRef}
          className="relative max-h-[150px] flex-1 cursor-grab overflow-y-auto px-1 py-2 [mask-image:linear-gradient(to_bottom,transparent_0,black_1.1rem,black_calc(100%-2rem),transparent_100%)] active:cursor-grabbing lg:max-h-none lg:min-h-0"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
        >
          {isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-[var(--slate-gray)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              불러오는 중
            </div>
          ) : records.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-[var(--slate-gray)]">
              조회 결과가 없습니다
            </div>
          ) : (
            <motion.div
              className="space-y-1.5"
              animate={
                records.length > 1 && !isInteracting
                  ? { y: ["0%", "-50%"] }
                  : { y: 0 }
              }
              transition={
                records.length > 1 && !isInteracting
                  ? {
                      duration: Math.max(8, records.length * 1.1),
                      repeat: Infinity,
                      ease: "linear",
                    }
                  : undefined
              }
            >
              {tickerItems.map((record, index) => (
                <div
                  key={`${record.id}-${index}`}
                  className="flex min-h-9 items-center justify-between gap-3 rounded-[12px] bg-[rgba(244,244,244,0.42)] px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="max-w-[4.75rem] truncate text-[var(--ink-black)]">
                      {record.member_name}
                    </span>
                    <span className="min-w-0 text-[var(--granite)]">
                      {record.description}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="w-[4rem] text-right text-xs font-semibold tabular-nums text-[var(--ink-black)]">
                      {record.amount.toLocaleString()}원
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                        record.type === "활동비"
                          ? "bg-[rgba(255,209,26,0.15)] text-[var(--warning-text)]"
                          : "bg-[rgba(56,200,255,0.12)] text-[#0f4c75]"
                      }`}
                    >
                      {record.type === "활동비" ? "활동" : "복지"}
                    </span>
                    <span className="text-xs tabular-nums text-[var(--slate-gray)]">
                      {dayjs(record.used_at).format("M.DD")}
                    </span>
                  </div>
                </div>
              ))}
            </motion.div>
          )}
        </div>
      )}
      {(totalCount > 50 || page > 1) && (
        <div
          className="mt-3 flex shrink-0 items-center justify-end gap-2"
          aria-label="전체인원 사용내역 페이지"
        >
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1 || isFetching}
            onClick={() => onPageChange(page - 1)}
          >
            이전
          </Button>
          <span
            className="text-xs tabular-nums text-[var(--slate-gray)]"
            aria-live="polite"
          >
            {page}페이지
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasMore || isFetching}
            onClick={() => onPageChange(page + 1)}
          >
            다음
          </Button>
        </div>
      )}
    </div>
  );
}

export default function Points() {
  const [usageMonth, setUsageMonth] = useState<string>(
    dayjs().format("YYYY-MM"),
  );
  const [allRecordsMonth, setAllRecordsMonth] = useState<string>(
    dayjs().format("YYYY-MM"),
  );
  const [allRecordsPage, setAllRecordsPage] = useState(1);
  const [editingPoint, setEditingPoint] = useState<WelfarePoint | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isNewPoint, setIsNewPoint] = useState(false);
  const [sortOrder, setSortOrder] = useState<
    "newest" | "oldest" | "amount-high" | "amount-low"
  >("newest");
  const [typeFilter, setTypeFilter] = useState<"all" | "welfare" | "activity">(
    "all",
  );
  const [isActivityViewOpen, setIsActivityViewOpen] = useState(false);

  // Zustand store에서 사용자 정보 가져오기
  const { userName, memberId, memberRole, setMemberInfo } = useUserStore();

  // 항상 lookup 호출 — DB에서 최신 member_role을 반영
  const { data: memberLookup } = useMemberIdLookup(userName);

  // member_id와 member_role을 최신 값으로 store에 저장
  useEffect(() => {
    if (memberLookup) {
      setMemberInfo(memberLookup.id, memberLookup.member_role);
    }
  }, [memberLookup, setMemberInfo]);

  const currentMemberId = memberId || memberLookup?.id || null;
  const currentMemberRole = memberRole || memberLookup?.member_role || null;

  // 매니저 여부 (팀장/본부장만 활동비 탭 접근 가능)
  const isManager =
    currentMemberRole === "팀장" || currentMemberRole === "본부장";

  // Supabase 기반 데이터 조회
  const {
    data: welfareData,
    isLoading: isWelfareLoading,
    error: welfareError,
    refetch: refetchWelfare,
  } = usePointsWelfare(currentMemberId, usageMonth);

  const { data: activityData, isLoading: isActivityLoading } =
    usePointsActivity(isManager ? currentMemberId : null, usageMonth);

  const { data: membersData } = usePointsMembers(currentMemberId);
  const { data: vendorSuggestions } = usePointsVendors(currentMemberId);

  // Mutation hooks
  const addMutation = useAddUsageRecord();
  const updateMutation = useUpdateUsageRecord();
  const deleteMutation = useDeleteUsageRecord();
  const isSaving = addMutation.isPending || updateMutation.isPending;

  // 복지포인트 금액 데이터
  const welfareTotalAmount = welfareData?.summary?.total_amount ?? 0;
  const welfareUsedAmount = welfareData?.summary?.used_amount ?? 0;
  const welfareRemainingAmount = welfareData?.summary?.remaining_amount ?? 0;

  // 활동비 금액 데이터
  const activityTotalAmount = activityData?.summary?.total_amount ?? 0;
  const activityUsedAmount = activityData?.summary?.used_amount ?? 0;
  const activityRemainingAmount = activityData?.summary?.remaining_amount ?? 0;

  // 필터에 따른 records (복지포인트 + 활동비 통합)
  const currentRecords = useMemo(() => {
    const welfareRecords = welfareData?.records ?? [];
    const activityRecords = isManager ? (activityData?.records ?? []) : [];

    if (typeFilter === "welfare") return welfareRecords;
    if (typeFilter === "activity") return activityRecords;
    return [...welfareRecords, ...activityRecords];
  }, [typeFilter, welfareData, activityData, isManager]);

  // 정렬된 records
  const sortedRecords = useMemo(() => {
    const records = [...currentRecords];
    return records.sort((a, b) => {
      switch (sortOrder) {
        case "newest":
          return new Date(b.used_at).getTime() - new Date(a.used_at).getTime();
        case "oldest":
          return new Date(a.used_at).getTime() - new Date(b.used_at).getTime();
        case "amount-high":
          return b.amount - a.amount;
        case "amount-low":
          return a.amount - b.amount;
        default:
          return 0;
      }
    });
  }, [currentRecords, sortOrder]);

  // 올해 월 목록
  const currentDate = dayjs();
  const currentYear = currentDate.year();

  const months = Array.from({ length: 12 }, (_, i) => {
    const monthNum = i + 1;
    const date = dayjs()
      .year(currentYear)
      .month(monthNum - 1)
      .date(1);
    return {
      value: date.format("YYYY-MM"),
      label: `${monthNum}월`,
    };
  });
  const usageMonthLabel =
    months.find((month) => month.value === usageMonth)?.label ??
    dayjs(usageMonth).format("M월");

  const isLoading = isWelfareLoading || (isManager && isActivityLoading);
  const {
    data: allUsageRecordsData,
    isLoading: isAllUsageRecordsLoading,
    isFetching: isAllUsageRecordsFetching,
    error: allUsageRecordsError,
    refetch: refetchAllUsageRecords,
  } = useAllUsageRecords(
    currentMemberId
      ? {
          memberId: currentMemberId,
          period: allRecordsMonth,
          limit: 50,
          offset: (allRecordsPage - 1) * 50,
        }
      : null,
    !!currentMemberId,
  );
  const {
    data: allUsageSummary,
    isError: isAllUsageSummaryError,
    refetch: refetchAllUsageSummary,
  } = useAllUsageRecordsSummary(
    currentMemberId ? { memberId: currentMemberId, period: allRecordsMonth } : null,
  );

  useEffect(() => {
    if (allUsageRecordsData) {
      const lastPage = Math.max(1, Math.ceil(allUsageRecordsData.total_count / 50));
      if (allRecordsPage > lastPage) setAllRecordsPage(lastPage);
    }
  }, [allUsageRecordsData, allRecordsPage]);

  // UsageRecord → WelfarePoint 변환 (EditPointDrawer 호환)
  const toEditablePoint = (record: UsageRecord): WelfarePoint => ({
    id: record.id,
    date: record.used_at,
    type: record.type === "활동비" ? "activity" : "welfare",
    vendor: record.description,
    amount: record.amount,
    used: true,
    confirmed: (record.review_status ?? 0) >= 1,
    delay_reason: record.delay_reason || "",
    proxy_payer: record.companions?.[0]
      ? membersData?.find((m) => m.id === record.companions[0])?.full_name ||
        record.companions[0]
      : undefined,
    companion_names: (record.co_payers || []).map(
      (id) => membersData?.find((m) => m.id === id)?.full_name || id,
    ),
  });

  const handleEditPoint = (record: UsageRecord) => {
    const reviewStatus = record.review_status ?? 0;
    if (reviewStatus >= 1) {
      toast(
        reviewStatus >= 2
          ? "최종 확인을 마쳐 수정할 수 없어요. 수정은 P&C팀에 요청해 주세요."
          : "P&C 확인을 마쳐 수정할 수 없어요. 수정은 P&C팀에 요청해 주세요.",
      );
      return;
    }
    if (isPointsClosed(record.used_at)) {
      toast(POINTS_CLOSED_MESSAGE);
      return;
    }
    setEditingPoint(toEditablePoint(record));
    setIsNewPoint(false);
    setIsEditDialogOpen(true);
  };

  const handleSavePoint = async () => {
    if (!editingPoint || !currentMemberId) return;
    if (isSaving) return;
    if (isPointsClosed(editingPoint.date)) {
      toast.error(POINTS_CLOSED_MESSAGE);
      return;
    }

    const pointType = editingPoint.type === "welfare" ? "welfare" : "activity";

    // 대표 결제자: 이름 → UUID (본인이면 빈 배열)
    const proxyPayerName = editingPoint.proxy_payer;
    const proxyPayerId = proxyPayerName
      ? membersData?.find((m) => m.full_name === proxyPayerName)?.id
      : undefined;
    const companionIds = proxyPayerId ? [proxyPayerId] : [];

    // 동반 결제자: DB 저장 + 알림
    const coPayerIds = (editingPoint.companion_names || [])
      .map((name) => membersData?.find((m) => m.full_name === name)?.id)
      .filter(Boolean) as string[];

    if (isNewPoint) {
      const allocId =
        pointType === "welfare"
          ? welfareData?.summary?.allocation_id
          : activityData?.summary?.allocation_id;

      if (!allocId) {
        toast.error("할당 정보가 없습니다. P&C팀에 예산 할당을 요청하세요.");
        return;
      }

      await addMutation.mutateAsync({
        type: pointType,
        allocation_id: allocId,
        member_id: currentMemberId,
        amount: editingPoint.amount,
        description: editingPoint.vendor,
        used_at: editingPoint.date,
        companions: companionIds,
        co_payers: coPayerIds,
        delay_reason: editingPoint.delay_reason || "",
      });
    } else {
      await updateMutation.mutateAsync({
        type: pointType,
        id: editingPoint.id,
        member_id: currentMemberId,
        amount: editingPoint.amount,
        description: editingPoint.vendor,
        used_at: editingPoint.date,
        delay_reason: editingPoint.delay_reason || "",
        companions: companionIds,
        co_payers: coPayerIds,
      });
    }

    // Fire-and-forget: 동반 결제자 푸시 알림
    if (coPayerIds.length > 0 && currentMemberId) {
      const payer = editingPoint.proxy_payer ?? userName ?? "누군가";
      const vendor = editingPoint.vendor || "어딘가";
      fetch("/api/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderId: currentMemberId,
          memberIds: coPayerIds,
          title: "복지포인트 동반결제 알림",
          body: `${payer}님이 ${vendor}에서 결제했습니다. 본인 사용분을 입력해주세요.`,
          url: "/points",
          tag: `proxy-payment-${Date.now()}`,
        }),
      }).catch(console.error);
    }

    toast.success(
      isNewPoint ? "내역이 추가되었습니다." : "내역이 수정되었습니다.",
    );
    setEditingPoint(null);
    setIsEditDialogOpen(false);
  };

  const handleDeletePoint = async (point: WelfarePoint) => {
    if (!point.id || !currentMemberId) return;
    if (deleteMutation.isPending) return;

    try {
      const pointType = point.type === "welfare" ? "welfare" : "activity";
      await deleteMutation.mutateAsync({
        type: pointType,
        id: point.id,
        member_id: currentMemberId,
      });

      toast.success("내역이 삭제되었습니다.");
      setEditingPoint(null);
      setIsEditDialogOpen(false);
    } catch (error) {
      console.error(error);
      toast.error("내역을 삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.");
    }
  };

  const handleAddNewPoint = () => {
    const newPoint: WelfarePoint = {
      id: "",
      date: dayjs().format("YYYY-MM-DD"),
      type: typeFilter === "activity" ? "activity" : "welfare",
      vendor: "",
      amount: 0,
      used: false,
      confirmed: false,
      notes: userName || "",
      proxy_payer: undefined,
      companion_names: [],
    };
    setEditingPoint(newPoint);
    setIsNewPoint(true);
    setIsEditDialogOpen(true);
  };

  return (
    <React.Fragment>
      <div className="grid gap-4 pb-24 lg:h-[calc(100dvh-10rem)] lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:overflow-hidden lg:pb-0">
        {/* Points Summary */}
        <div className="flex min-w-0 flex-col lg:h-full lg:min-h-0 lg:gap-4 lg:overflow-hidden">
          {isLoading ? (
            <div className="card-premium relative overflow-hidden">
              <div className="px-4 pt-4 pb-3 space-y-3">
                <div className="flex justify-between items-start">
                  <div className="space-y-1.5">
                    <div className="skeleton rounded-[6px] h-3 w-20" />
                    <div className="skeleton rounded-[6px] h-6 w-32" />
                  </div>
                  <div className="skeleton rounded-[6px] h-3 w-28" />
                </div>
                <div className="skeleton rounded-full h-2 w-full" />
              </div>
            </div>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <div
                className="card-premium relative overflow-hidden cursor-pointer active:scale-[0.99] transition-transform"
                onClick={() => setIsActivityViewOpen(true)}
              >
                <div className="relative px-4 pt-4 pb-5">
                  {/* Header */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <h1 className="text-lg text-[var(--ink-black)]">
                        복지포인트{isManager ? " · 활동비" : ""}
                      </h1>
                      <span onClick={(e) => e.stopPropagation()}>
                        <PointsGuideDialog />
                      </span>
                    </div>
                    <span className="flex items-center gap-0.5 text-sm text-[var(--ink-black)]">
                      활동비 현황
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>

                  {/* 매니저: 활동비 + 복지포인트 동시 표시 */}
                  {welfareError ? (
                    <div onClick={(e) => e.stopPropagation()}>
                      <StateBlock
                        title="포인트 잔액을 불러오지 못했어요"
                        description="연결을 확인하고 다시 시도해 주세요."
                        action={{ label: "다시 시도", onClick: () => refetchWelfare() }}
                      />
                    </div>
                  ) : isManager ? (
                    <div className="space-y-3">
                      <BudgetRow
                        label="활동비"
                        remaining={activityRemainingAmount}
                        used={activityUsedAmount}
                        total={activityTotalAmount}
                        showProgressBar
                      />
                      <BudgetRow
                        label="복지포인트"
                        remaining={welfareRemainingAmount}
                        used={welfareUsedAmount}
                        total={welfareTotalAmount}
                        showProgressBar
                      />
                    </div>
                  ) : (
                    <BudgetRow
                      label="복지포인트"
                      remaining={welfareRemainingAmount}
                      used={welfareUsedAmount}
                      total={welfareTotalAmount}
                      showProgressBar
                    />
                  )}
                </div>
              </div>
              <ActivityViewDialog
                memberId={currentMemberId}
                period={usageMonth}
                open={isActivityViewOpen}
                onOpenChange={setIsActivityViewOpen}
              />
            </motion.div>
          )}
          <AllUsageRecordsInline
            records={allUsageRecordsData?.records ?? []}
            totalCount={allUsageRecordsData?.total_count ?? 0}
            totalAmount={allUsageSummary?.total_amount}
            summaryError={isAllUsageSummaryError}
            isLoading={isAllUsageRecordsLoading}
            error={allUsageRecordsError}
            selectedMonth={allRecordsMonth}
            months={months}
            onMonthChange={(month) => {
              setAllRecordsMonth(month);
              setAllRecordsPage(1);
            }}
            page={allRecordsPage}
            hasMore={allUsageRecordsData?.has_more ?? false}
            isFetching={isAllUsageRecordsFetching}
            onPageChange={setAllRecordsPage}
            onRetry={() => {
              refetchAllUsageRecords();
              refetchAllUsageSummary();
            }}
          />
        </div>

        {/* Points List */}
        <div className="flex min-w-0 flex-col gap-3 lg:h-full lg:min-h-0 lg:overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base text-[var(--ink-black)]">
                사용 내역
              </h2>
              <span className="rounded-full bg-[var(--whisper-cream)] px-2.5 py-1 text-xs font-medium text-[var(--granite)]">
                {usageMonthLabel}
              </span>
            </div>
            <div className="flex gap-2">
              <Select
                value={sortOrder}
                onValueChange={(
                  value: "newest" | "oldest" | "amount-high" | "amount-low",
                ) => setSortOrder(value)}
              >
                <SelectTrigger className="w-auto min-w-[100px] h-11 border-0 bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">최신순</SelectItem>
                  <SelectItem value="oldest">오래된순</SelectItem>
                  <SelectItem value="amount-high">금액 높은순</SelectItem>
                  <SelectItem value="amount-low">금액 낮은순</SelectItem>
                </SelectContent>
              </Select>
              <Select value={usageMonth} onValueChange={setUsageMonth}>
                <SelectTrigger className="w-auto min-w-[80px] h-11 border-0 bg-white">
                  <SelectValue placeholder="월을 선택하세요" />
                </SelectTrigger>
                <SelectContent>
                  {months.map((month) => (
                    <SelectItem key={month.value} value={month.value}>
                      {month.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isManager && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="relative h-11 w-11 flex items-center justify-center rounded-md bg-white">
                      <ListFilter className="w-4 h-4 text-[var(--granite)]" />
                      {typeFilter !== "all" && (
                        <span className="absolute top-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-[var(--signal-orange)]" />
                      )}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-40 p-1">
                    {(
                      [
                        { value: "all", label: "전체" },
                        { value: "welfare", label: "복지포인트" },
                        { value: "activity", label: "활동비" },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.value}
                        onClick={() => setTypeFilter(option.value)}
                        className={`w-full text-left px-3 py-2 text-sm rounded-[8px] transition-colors ${
                          typeFilter === option.value
                            ? "bg-[var(--whisper-cream)] font-medium text-[var(--ink-black)]"
                            : "text-[var(--granite)] hover:bg-[var(--soft-bone)]"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
            {/* Add New Point */}
            <button
              className="w-full py-3 bg-white rounded-[24px] text-sm font-medium text-[var(--ink-black)] flex items-center justify-center gap-2 border border-dashed border-[rgba(25,28,31,0.2)] hover:border-[var(--ink-black)] hover:bg-[var(--whisper-cream)] active:bg-[var(--soft-bone)] transition-colors"
              onClick={handleAddNewPoint}
            >
              <Plus className="w-4 h-4" />새 내역 추가
            </button>

            {isLoading ? (
              <div className="card-premium min-h-0 flex-1 divide-y divide-[rgba(25,28,31,0.05)]">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="px-4 py-4">
                    <div>
                      <div className="flex justify-between mb-2">
                        <div className="skeleton rounded-[6px] h-[15px] w-32" />
                        <div className="skeleton rounded-[6px] h-[15px] w-16" />
                      </div>
                      <div className="flex justify-between">
                        <div className="skeleton rounded-[6px] h-3 w-24" />
                        <div className="skeleton rounded-[6px] h-3 w-10" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : sortedRecords.length === 0 && welfareError ? (
              <StateBlock
                className="card-premium min-h-0 flex-1"
                title="사용 내역을 불러오지 못했어요"
                description="연결을 확인하고 다시 시도해 주세요."
                action={{ label: "다시 시도", onClick: () => refetchWelfare() }}
              />
            ) : sortedRecords.length === 0 ? (
              <div className="card-premium flex min-h-0 flex-1 flex-col items-center justify-center py-12 text-center">
                <div className="empty-icon-waddle mx-auto mb-3 h-[54px] w-[54px] opacity-80">
                  <Image
                    src={NoDataIcon}
                    alt="No Data"
                    width={54}
                    height={54}
                  />
                </div>
                <p className="text-sm text-[var(--slate-gray)]">
                  이 달 사용 내역이 없습니다.
                </p>
              </div>
            ) : (
              <div className="card-premium min-h-0 flex-1 overflow-y-auto divide-y divide-[rgba(25,28,31,0.08)]">
                {sortedRecords.map((record) => {
                  const d = dayjs(record.used_at);
                  const dow = ["일", "월", "화", "수", "목", "금", "토"][
                    d.day()
                  ];
                  const isActivity = record.type === "활동비";

                  const reviewStatus = record.review_status ?? 0;
                  const isLocked = reviewStatus >= 1;
                  const statusBadge =
                    reviewStatus >= 2
                      ? {
                          label: "최종 확인",
                          className: "bg-[rgba(0,168,126,0.1)] text-[var(--success-text)]",
                        }
                      : reviewStatus >= 1
                        ? {
                            label: "P&C 확인",
                            className:
                              "bg-[rgba(236,126,0,0.14)] text-[#9a4f00]",
                          }
                        : {
                            label: "확인 전",
                            className:
                              "bg-[rgba(105,96,82,0.1)] text-[var(--granite)]",
                          };

                  const recordContent = (
                    <div
                      className={`px-4 py-3.5 ${
                        reviewStatus === 2
                          ? "opacity-55"
                          : isLocked
                            ? "opacity-75"
                            : "cursor-pointer active:bg-[var(--soft-bone)]"
                      } transition-colors`}
                      onClick={() => handleEditPoint(record)}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <p className="text-sm font-medium text-[var(--ink-black)] flex-1 min-w-0">
                          {record.description}
                        </p>
                        <p className="text-sm font-semibold text-[var(--ink-black)] tabular-nums shrink-0">
                          {record.amount.toLocaleString()}원
                        </p>
                      </div>
                      <div className="flex items-center justify-between mt-1.5">
                        <div className="flex items-center gap-2 text-xs text-[var(--slate-gray)]">
                          <span>
                            {d.month() + 1}.{String(d.date()).padStart(2, "0")}{" "}
                            ({dow})
                          </span>
                          <span
                            className={`px-1.5 py-px rounded text-xs font-medium ${
                              isActivity
                                ? "bg-[rgba(255,209,26,0.15)] text-[var(--warning-text)]"
                                : "bg-[rgba(56,200,255,0.12)] text-[#0f4c75]"
                            }`}
                          >
                            {record.type}
                          </span>
                        </div>
                        <div className="flex items-center">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>
                      </div>
                      {record.companions?.length > 0 && (
                        <p className="text-xs text-[var(--slate-gray)] mt-1">
                          카드 주인:{" "}
                          {record.companions
                            .map(
                              (id: string) =>
                                membersData?.find((m) => m.id === id)
                                  ?.full_name || id,
                            )
                            .join(", ")}
                        </p>
                      )}
                      {record.co_payers?.length > 0 && (
                        <p className="text-xs text-[var(--slate-gray)] mt-0.5">
                          동반 결제자:{" "}
                          {record.co_payers
                            .map(
                              (id: string) =>
                                membersData?.find((m) => m.id === id)
                                  ?.full_name || id,
                            )
                            .join(", ")}
                        </p>
                      )}
                      {isLocked && (
                        <p className="text-xs text-[var(--slate-gray)] mt-1">
                          수정하려면 P&C팀에 요청
                        </p>
                      )}
                    </div>
                  );

                  return isLocked ? (
                    <Tooltip key={record.id}>
                      <TooltipTrigger asChild>
                        <div>{recordContent}</div>
                      </TooltipTrigger>
                      <TooltipContent
                        side="top"
                        className="bg-[var(--ink-black)] text-[var(--canvas-cream)] max-w-60"
                      >
                        {reviewStatus === 2
                          ? "최종 확인을 마쳐 수정할 수 없어요. 수정은 P&C팀에 요청해 주세요."
                          : "P&C 확인을 마쳐 수정할 수 없어요. 수정은 P&C팀에 요청해 주세요."}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <div key={record.id}>{recordContent}</div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="h-[4.25rem] w-full shrink-0 max-lg:hidden">
            <QuickActionsSection />
          </div>
        </div>
      </div>


      {/* Edit Drawer */}
      <EditPointDialog
        isOpen={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        editingPoint={editingPoint}
        onSave={handleSavePoint}
        onDelete={handleDeletePoint}
        onPointChange={setEditingPoint}
        isNewPoint={isNewPoint}
        isDeleting={deleteMutation.isPending}
        isSaving={isSaving}
        isManager={isManager}
        vendorSuggestions={vendorSuggestions}
      />
    </React.Fragment>
  );
}
