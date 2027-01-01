import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/client";
import { isPointsClosed, POINTS_CLOSED_MESSAGE } from "@/lib/points-closing";

// "YYYY-MM" → "YYYY-H1" or "YYYY-H2" 변환
function toHalfYearPeriod(monthlyPeriod: string): string {
  const parts = monthlyPeriod.split("-");
  const half = parseInt(parts[1] ?? "1", 10) <= 6 ? "H1" : "H2";
  return `${parts[0]}-${half}`;
}

// 사용날짜(used_at)가 속한 반기의 예산 할당 조회
async function findAllocationByUsedAt(
  supabase: NonNullable<ReturnType<typeof createServiceClient>>,
  memberId: string,
  type: "복지포인트" | "활동비",
  usedAt: string
) {
  const period = toHalfYearPeriod(usedAt);
  const { data, error } = await supabase
    .from("budget_allocations")
    .select("id")
    .eq("member_id", memberId)
    .eq("type", type)
    .eq("period", period)
    .maybeSingle();
  return { allocation: data, period, error };
}

/**
 * 활동비 권한 확인: 팀장 또는 본부장만 허용
 * 팀원은 403 반환
 */
async function verifyActivityPermission(
  supabase: ReturnType<typeof createServiceClient>,
  memberId: string
): Promise<{ allowed: boolean; error?: NextResponse }> {
  if (!supabase) {
    return {
      allowed: false,
      error: NextResponse.json({ error: "DB not configured" }, { status: 500 }),
    };
  }

  const { data: member, error } = await supabase
    .from("members")
    .select("id, member_role")
    .eq("id", memberId)
    .single();

  if (error || !member) {
    return {
      allowed: false,
      error: NextResponse.json(
        { error: "멤버 정보를 찾을 수 없습니다." },
        { status: 404 }
      ),
    };
  }

  if (member.member_role === "팀원") {
    return {
      allowed: false,
      error: NextResponse.json(
        { error: "활동비는 팀장 이상만 이용할 수 있습니다." },
        { status: 403 }
      ),
    };
  }

  return { allowed: true };
}

// GET: 활동비 데이터 조회
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const memberId = searchParams.get("member_id");
    const period = searchParams.get("period");

    if (!memberId) {
      return NextResponse.json(
        { error: "member_id는 필수입니다." },
        { status: 400 }
      );
    }

    if (!period) {
      return NextResponse.json(
        { error: "period는 필수입니다." },
        { status: 400 }
      );
    }

    const supabase = createServiceClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "DB not configured" },
        { status: 500 }
      );
    }

    // 권한 확인 + 요약 조회 병렬 실행
    const halfYearPeriod = toHalfYearPeriod(period);
    const [permission, summaryResult] = await Promise.all([
      verifyActivityPermission(supabase, memberId),
      supabase
        .from("budget_summary")
        .select("*")
        .eq("member_id", memberId)
        .eq("type", "활동비")
        .eq("period", halfYearPeriod)
        .maybeSingle(),
    ]);

    if (!permission.allowed) {
      return permission.error!;
    }

    const { data: summary, error: summaryError } = summaryResult;
    if (summaryError) {
      console.error("활동비 요약 조회 오류:", summaryError);
      return NextResponse.json(
        { error: "활동비 요약 조회에 실패했습니다." },
        { status: 500 }
      );
    }

    // 해당 allocation의 사용내역 조회 (선택 월 기준 필터)
    const monthStart = `${period}-01`;
    const nextMonth = new Date(`${period}-01T00:00:00`);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const monthEnd = nextMonth.toISOString().slice(0, 10);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let records: Record<string, any>[] = [];
    if (summary?.allocation_id) {
      const { data: usageRecords, error: recordsError } = await supabase
        .from("usage_records")
        .select(
          `
          *,
          member:members!usage_records_member_id_fkey (
            id, full_name, member_role
          )
        `
        )
        .eq("allocation_id", summary.allocation_id)
        .gte("used_at", monthStart)
        .lt("used_at", monthEnd)
        .order("used_at", { ascending: false });

      if (recordsError) {
        console.error("사용내역 조회 오류:", recordsError);
        return NextResponse.json(
          { error: "사용내역 조회에 실패했습니다." },
          { status: 500 }
        );
      }

      records = usageRecords || [];
    }

    return NextResponse.json({ summary, records });
  } catch (error) {
    console.error("활동비 조회 오류:", error);
    return NextResponse.json(
      { error: "활동비 조회 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

// POST: 활동비 사용내역 등록
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      allocation_id,
      member_id,
      amount,
      description,
      used_at,
      companions,
      co_payers,
      receipt_url,
      notes,
      delay_reason,
    } = body;

    // 필수 필드 검증
    if (!allocation_id || !member_id || !amount || !description || !used_at) {
      return NextResponse.json(
        {
          error:
            "필수 필드가 누락되었습니다. (allocation_id, member_id, amount, description, used_at)",
        },
        { status: 400 }
      );
    }

    if (isPointsClosed(used_at)) {
      return NextResponse.json({ error: POINTS_CLOSED_MESSAGE }, { status: 403 });
    }

    const supabase = createServiceClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "DB not configured" },
        { status: 500 }
      );
    }

    // 활동비 권한 확인
    const permission = await verifyActivityPermission(supabase, member_id);
    if (!permission.allowed) {
      return permission.error!;
    }

    // 사용날짜가 속한 반기의 예산에서 차감되도록 allocation을 서버에서 결정
    const { allocation, period, error: allocationError } =
      await findAllocationByUsedAt(supabase, member_id, "활동비", used_at);

    if (allocationError) {
      console.error("예산 할당 조회 오류:", allocationError);
      return NextResponse.json(
        { error: "예산 할당 조회에 실패했습니다." },
        { status: 500 }
      );
    }

    if (!allocation) {
      return NextResponse.json(
        { error: `${period} 기간의 활동비 예산 할당이 없습니다.` },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("usage_records")
      .insert({
        allocation_id: allocation.id,
        member_id,
        type: "활동비" as const,
        amount,
        description,
        used_at,
        companions: companions || [],
        co_payers: co_payers || [],
        receipt_url: receipt_url || null,
        notes: notes || null,
        delay_reason: delay_reason || null,
      })
      .select()
      .single();

    if (error) {
      console.error("활동비 사용내역 등록 오류:", error);
      return NextResponse.json(
        { error: "사용내역 등록에 실패했습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    console.error("활동비 등록 오류:", error);
    return NextResponse.json(
      { error: "사용내역 등록 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

// PUT: 활동비 사용내역 수정
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const { id, member_id, amount, description, used_at, companions, co_payers, receipt_url, notes, delay_reason } =
      body;

    if (!id) {
      return NextResponse.json(
        { error: "id는 필수입니다." },
        { status: 400 }
      );
    }

    if (!member_id) {
      return NextResponse.json(
        { error: "member_id는 필수입니다." },
        { status: 400 }
      );
    }

    const supabase = createServiceClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "DB not configured" },
        { status: 500 }
      );
    }

    // 활동비 권한 확인
    const permission = await verifyActivityPermission(supabase, member_id);
    if (!permission.allowed) {
      return permission.error!;
    }

    // 검토 완료 여부 확인
    const { data: existing, error: fetchError } = await supabase
      .from("usage_records")
      .select("id, is_reviewed, review_status, used_at")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json(
        { error: "해당 사용내역을 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    if ((existing.review_status ?? 0) >= 1) {
      return NextResponse.json(
        { error: "P&C 확인된 내역은 수정할 수 없습니다. P&C에 문의 바랍니다." },
        { status: 403 }
      );
    }

    // 마감된 내역을 고치거나, 날짜를 마감된 기간으로 옮기는 것을 막는다
    if (
      isPointsClosed(existing.used_at) ||
      (used_at !== undefined && isPointsClosed(used_at))
    ) {
      return NextResponse.json({ error: POINTS_CLOSED_MESSAGE }, { status: 403 });
    }

    // 수정할 필드만 업데이트 객체에 포함
    const updateData: Record<string, unknown> = {};
    if (amount !== undefined) updateData.amount = amount;
    if (description !== undefined) updateData.description = description;
    if (used_at !== undefined) {
      updateData.used_at = used_at;

      // 사용날짜 변경 시 해당 반기 예산으로 재연결
      const { allocation, period, error: allocationError } =
        await findAllocationByUsedAt(supabase, member_id, "활동비", used_at);

      if (allocationError) {
        console.error("예산 할당 조회 오류:", allocationError);
        return NextResponse.json(
          { error: "예산 할당 조회에 실패했습니다." },
          { status: 500 }
        );
      }

      if (!allocation) {
        return NextResponse.json(
          { error: `${period} 기간의 활동비 예산 할당이 없습니다.` },
          { status: 400 }
        );
      }

      updateData.allocation_id = allocation.id;
    }
    if (companions !== undefined) updateData.companions = companions;
    if (co_payers !== undefined) updateData.co_payers = co_payers;
    if (receipt_url !== undefined) updateData.receipt_url = receipt_url;
    if (notes !== undefined) updateData.notes = notes;
    if (delay_reason !== undefined) updateData.delay_reason = delay_reason;

    const { data, error } = await supabase
      .from("usage_records")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("활동비 수정 오류:", error);
      return NextResponse.json(
        { error: "사용내역 수정에 실패했습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("활동비 수정 오류:", error);
    return NextResponse.json(
      { error: "사용내역 수정 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}

// DELETE: 활동비 사용내역 삭제
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const memberId = searchParams.get("member_id");

    if (!id) {
      return NextResponse.json(
        { error: "id는 필수입니다." },
        { status: 400 }
      );
    }

    if (!memberId) {
      return NextResponse.json(
        { error: "member_id는 필수입니다." },
        { status: 400 }
      );
    }

    const supabase = createServiceClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "DB not configured" },
        { status: 500 }
      );
    }

    // 활동비 권한 확인
    const permission = await verifyActivityPermission(supabase, memberId);
    if (!permission.allowed) {
      return permission.error!;
    }

    // 검토 완료 여부 확인
    const { data: existing, error: fetchError } = await supabase
      .from("usage_records")
      .select("id, is_reviewed, review_status, member_id, used_at")
      .eq("id", id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json(
        { error: "해당 사용내역을 찾을 수 없습니다." },
        { status: 404 }
      );
    }

    if ((existing.review_status ?? 0) >= 1) {
      return NextResponse.json(
        { error: "P&C 확인된 내역은 삭제할 수 없습니다. P&C에 문의 바랍니다." },
        { status: 403 }
      );
    }

    if (isPointsClosed(existing.used_at)) {
      return NextResponse.json({ error: POINTS_CLOSED_MESSAGE }, { status: 403 });
    }

    if (existing.member_id !== memberId) {
      return NextResponse.json(
        { error: "본인의 사용내역만 삭제할 수 있습니다." },
        { status: 403 }
      );
    }

    const { error } = await supabase
      .from("usage_records")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("활동비 삭제 오류:", error);
      return NextResponse.json(
        { error: "사용내역 삭제에 실패했습니다." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("활동비 삭제 오류:", error);
    return NextResponse.json(
      { error: "사용내역 삭제 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
