"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import { useHeaderVisibility } from "@/hooks/useHeaderVisibility";

// 장식 그림은 앱을 열 때 무작위로 고른다. 서버 렌더와 어긋나지 않게 브라우저에서만 그린다
const ChristmasTitleDecor = dynamic(
  () => import("@/components/ChristmasDecor").then((mod) => mod.ChristmasTitleDecor),
  { ssr: false },
);

const sectionLabels = [
  {
    matcher: (pathname: string) => pathname.startsWith("/points-dashboard"),
    label: "전체 포인트 현황",
  },
  {
    matcher: (pathname: string) => pathname.startsWith("/points"),
    label: "복지포인트",
  },
  {
    matcher: (pathname: string) => pathname.startsWith("/monthly"),
    label: "음료취합",
  },
  {
    matcher: (pathname: string) => pathname.startsWith("/lunch"),
    label: "점심조",
  },
  {
    matcher: (pathname: string) => pathname.startsWith("/dashboard"),
    label: "Dashboard",
  },
];

const Header = () => {
  const pathname = usePathname();
  const { isHeaderVisible } = useHeaderVisibility({
    threshold: 50,
    scrollDifference: 5,
  });

  const currentLabel =
    sectionLabels.find(({ matcher }) => matcher(pathname))?.label ?? "User App";

  return (
    <motion.header
      initial={{ y: 0 }}
      animate={{ y: isHeaderVisible ? 0 : -110 }}
      transition={{
        duration: 0.3,
        ease: [0.16, 1, 0.3, 1],
      }}
      className="sticky top-0 z-40 pt-2"
    >
      <div className="glass-card-elevated flex items-center justify-between gap-4 px-5 py-4">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate font-display text-[1.375rem] leading-none tracking-normal text-[var(--ink-black)]">
            {currentLabel}
          </p>
          <ChristmasTitleDecor size={28} />
        </div>
      </div>
    </motion.header>
  );
};

export default Header;
