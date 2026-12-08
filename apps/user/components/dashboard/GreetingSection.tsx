"use client";

import { motion } from "motion/react";
import dynamic from "next/dynamic";

// 장식 그림은 앱을 열 때 무작위로 고른다. 서버 렌더와 어긋나지 않게 브라우저에서만 그린다
const ChristmasTitleDecor = dynamic(
  () => import("@/components/ChristmasDecor").then((mod) => mod.ChristmasTitleDecor),
  { ssr: false },
);

interface GreetingSectionProps {
  userName: string;
}

export default function GreetingSection({ userName }: GreetingSectionProps) {
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "좋은 아침이에요";
    if (hour < 18) return "안녕하세요";
    return "좋은 저녁이에요";
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.45,
        delay: 0.05,
        ease: [0.16, 1, 0.3, 1],
      }}
      // 부모가 높이를 정하면(옆 알림 버튼과 같은 높이) 그 안에서 글자를 세로 가운데에 둔다
      className="flex items-center rounded-[20px] bg-white px-4 py-3 sm:px-5 lg:px-3 lg:py-2"
    >
      <div className="min-w-0">
        <h1 className="break-keep font-display text-lg font-medium leading-tight text-[var(--ink-black)]">
          {getGreeting()}, {userName}님{" "}
          <ChristmasTitleDecor size={24} />
        </h1>
      </div>
    </motion.section>
  );
}
