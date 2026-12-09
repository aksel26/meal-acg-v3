"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
  DialogTrigger,
} from "@repo/ui/src/dialog";
import { Button } from "@repo/ui/src/button";
import { HelpCircle } from "@repo/ui/icons";

const guideItems: Array<{
  title: string;
  steps: string[];
}> = [
  {
    title: "본인 카드로 결제한 경우",
    steps: [
      "결제자 → 본인 선택",
      "혼자 결제 → 동반 결제자는 빈칸으로 두고 진행",
      "같이 결제 → 동반 결제자에서 본인 제외 인원 선택",
    ],
  },
  {
    title: "타인 카드로 결제한 경우",
    steps: [
      "결제자 → 카드 명의자(결제해 준 사람) 선택",
    ],
  },
];

/** 복지포인트 사용 내역 추가 화면 제목 옆 물음표. 누르면 결제자 입력 안내를 띄운다 */
export function PointsEntryGuideDialog() {
  return (
    <Dialog>
      <DialogTrigger
        aria-label="복지포인트 입력 안내 보기"
        className="rounded-full p-0.5 text-[var(--slate-gray)] transition-colors hover:text-[var(--ink-black)]"
      >
        <HelpCircle className="h-5 w-5" strokeWidth={1.75} />
      </DialogTrigger>
      <DialogContent className="max-w-sm mx-auto max-h-[85vh] flex flex-col rounded-[24px] border-0 bg-white">
        <DialogHeader className="text-center shrink-0">
          <DialogTitle className="text-lg sm:text-xl text-center font-medium text-[var(--ink-black)]">
            복지포인트 입력 안내
          </DialogTitle>
        </DialogHeader>

        <div className="py-3 space-y-3 overflow-y-auto overscroll-contain flex-1 min-h-0">
          {guideItems.map((item, index) => (
            <div key={index} className="p-3 bg-[var(--whisper-cream)] rounded-[18px]">
              <h4 className="mb-2 text-base font-medium text-[var(--ink-black)]">{item.title}</h4>
              <ol className="space-y-1.5 pl-6">
                {item.steps.map((step, stepIndex) => (
                  <li key={stepIndex} className="text-sm text-[var(--granite)] leading-relaxed list-decimal">
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>

        <div className="px-3 py-3 bg-[var(--whisper-cream)] rounded-[18px] shrink-0 space-y-1">
          <p className="text-sm text-[var(--ink-black)] leading-relaxed">
            · 동반 결제자도 <span className="font-semibold">각자 별도로</span> 내역을 입력해야 합니다.
          </p>
          <p className="text-sm text-[var(--ink-black)] leading-relaxed">
            · 동반 결제자에게는 <span className="font-semibold">입력 안내 푸시 알림</span>이 자동 전송됩니다.
          </p>
        </div>

        <div className="px-1 pb-2 shrink-0">
          <p className="text-sm text-[var(--slate-gray)] text-center">
            입력이 어려우시거나 궁금한 점이 있으시면
            <br />
            <span className="font-semibold">P&C팀</span> 또는 <span className="font-semibold">HR Tech팀 김현민 선임</span>에게 문의해 주세요.
          </p>
        </div>

        <DialogFooter className="flex flex-col sm:flex-col gap-2 shrink-0">
          <DialogClose asChild>
            <Button className="btn-primary w-full">확인</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
