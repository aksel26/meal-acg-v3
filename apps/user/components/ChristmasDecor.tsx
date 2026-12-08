"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { useState, type CSSProperties } from "react";
import TiltedCard from "./TiltedCard";

/** 장식 그림 묶음. 화면마다 이 가운데서 겹치지 않게 골라 쓴다 */
const DECOR_IMAGES = [
  "/images/christmas/gift-box.webp",
  "/images/christmas/gift-stack.webp",
  "/images/christmas/stocking.webp",
  "/images/christmas/argyle-stocking.webp",
  "/images/christmas/candy-cane.webp",
  "/images/christmas/gingerbread.webp",
  "/images/christmas/snowman.webp",
  "/images/christmas/snowman-hat.webp",
  "/images/christmas/santa.webp",
  "/images/christmas/santa-hat.webp",
  "/images/christmas/elf-gift.webp",
  "/images/christmas/elf-sitting.webp",
  "/images/christmas/nutcracker.webp",
  "/images/christmas/teddy-bear.webp",
  "/images/christmas/reindeer.webp",
  "/images/christmas/antler-headband.webp",
  "/images/christmas/sleigh.webp",
  "/images/christmas/star-ornament.webp",
  "/images/christmas/wreath.webp",
  "/images/christmas/garland.webp",
  "/images/christmas/mistletoe.webp",
  "/images/christmas/mistletoe-ball.webp",
  "/images/christmas/candle.webp",
  "/images/christmas/cocoa-mug.webp",
  "/images/christmas/eggnog.webp",
  "/images/christmas/snow-village.webp",
];

/** 제자리에서 오르내리는 움직임(globals.css의 .xmas-float). 장식마다 속도와 시작점을 달리해 함께 움직이지 않게 한다 */
type Float = { duration: number; delay: number; distance: number };

type BackDecor = {
  src: string;
  float: Float;
  /** 가로 위치(화면 너비 %) */
  x: number;
  /** 세로 위치(화면 높이 %) */
  y: number;
  size: number;
  rotate: number;
};

type FrontDecor = {
  src: string;
  float: Float;
  size: number;
  rotate: number;
  /** 부모 상자 기준 위치. 숫자는 px, 문자열은 %·calc */
  position: {
    top: number | string;
    left?: number | string;
    right?: number | string;
  };
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** Fisher–Yates. sort(() => random - 0.5)는 목록 앞쪽 그림이 두 배 가까이 자주 뽑혀서 쓰지 않는다 */
const shuffled = <T,>(items: T[]) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
};

/** 주기(초) 범위와 오르내리는 거리(px)를 받아 움직임을 정한다. 시작점은 주기 안 아무 데나 둔다 */
const makeFloat = (
  minSeconds: number,
  maxSeconds: number,
  distance: number,
): Float => {
  const duration = random(minSeconds, maxSeconds);
  return { duration, delay: -random(0, duration), distance };
};

const floatStyle = ({ duration, delay, distance }: Float) =>
  ({
    animationDuration: `${duration.toFixed(2)}s`,
    animationDelay: `${delay.toFixed(2)}s`,
    "--float-distance": `${distance}px`,
  }) as CSSProperties;

/**
 * 앱을 열 때 한 번 섞고 구간을 나눠 쓴다. 한 화면에서 흐린 뒤 장식과 앞 장식이 같은 그림이 되지 않고,
 * 로그인 제목과 로그인 뒤 제목도 서로 다른 그림을 쓴다.
 */
const DECK = shuffled(DECOR_IMAGES);
const BACK_IMAGES = DECK.slice(0, 9);
const TITLE_IMAGES = DECK.slice(9, 12);
/** 로그인 화면 그림(제목·소개 패널 장식, 큰 그림)에서 빼는 그림 */
const LOGIN_EXCLUDED_IMAGES = new Set([
  "/images/christmas/antler-headband.webp",
]);
const LOGIN_IMAGES = DECK.slice(12).filter(
  (src) => !LOGIN_EXCLUDED_IMAGES.has(src),
);
const LOGIN_TITLE_IMAGES = LOGIN_IMAGES.slice(0, 3);

/**
 * 로그인 PC 소개 패널의 큰 그림. 로그인 장식 세 장 다음 그림을 쓴다.
 * 512px 원본은 noprecache에 둬서 서비스 워커가 25장을 미리 받지 않고, 열 때 뽑힌 한 장만 받는다.
 */
const LOGIN_HERO_IMAGE = LOGIN_IMAGES[3]!.replace(
  "/images/christmas/",
  "/noprecache/christmas-hero/",
);

/**
 * 흐린 뒤 장식 크기 단계(px). 작은 것부터 아주 큰 것까지 한 화면에 고루 섞이게,
 * 단계를 하나씩 나눠 주고 순서만 섞는다. 단계마다 ±10% 흔들어 같은 크기가 되풀이되지 않게 한다.
 */
const BACK_SIZE_STEPS = [56, 72, 90, 110, 130, 150, 175, 200, 230];

function makeBackSizes(count: number) {
  const steps = shuffled(BACK_SIZE_STEPS);
  return Array.from({ length: count }, (_, index) =>
    Math.round(steps[index % steps.length]! * random(0.9, 1.1)),
  );
}

/** 화면을 3×3 칸으로 나누고 칸마다 하나씩 아무 데나 놓는다. 한쪽에 몰리지 않게 하려는 것이다 */
function makeBackDecors(): BackDecor[] {
  const sizes = makeBackSizes(BACK_IMAGES.length);
  return BACK_IMAGES.map((src, index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    return {
      src,
      // 흐린 장식은 크고 멀리 있는 느낌이 나도록 더 느리고 크게 움직인다
      float: makeFloat(6, 9, 12),
      x: random(column * 33 + 4, column * 33 + 29),
      y: random(row * 33 + 4, row * 33 + 29),
      size: sizes[index]!,
      rotate: random(-25, 25),
    };
  });
}

/**
 * 로그인 뒤 화면용. 가운데는 본문 카드가 덮으므로 양옆 가장자리 띠에 나눠 놓는다.
 * 왼쪽과 오른쪽에 번갈아 넣고, 쪽마다 위에서 아래로 칸을 나눠 칸마다 하나씩 놓아 고르게 퍼지게 한다.
 * 가로 위치는 화면 끝에서 조금 안쪽(4~15%, 85~96%)에 둔다. 화면 끝에 붙이면 너무 바깥에 몰려 보인다.
 */
function makeEdgeBackDecors(): BackDecor[] {
  const counts = [
    Math.ceil(BACK_IMAGES.length / 2),
    Math.floor(BACK_IMAGES.length / 2),
  ];
  const sizes = makeBackSizes(BACK_IMAGES.length);
  return BACK_IMAGES.map((src, index) => {
    const side = index % 2;
    const row = Math.floor(index / 2);
    const rowHeight = 100 / counts[side]!;
    return {
      src,
      float: makeFloat(6, 9, 12),
      x: side === 0 ? random(4, 15) : random(85, 96),
      y: random(row * rowHeight + 4, (row + 1) * rowHeight - 4),
      size: sizes[index]!,
      rotate: random(-25, 25),
    };
  });
}

/**
 * 세 장식을 화면 맨 위 제목 카드 둘레에 놓는다: 왼쪽 위 모서리, 위 가장자리, 오른쪽 아래 모서리.
 * 제목 카드는 본문 틀 위에서 약 16~24px 아래에서 시작하고 높이는 약 56px이다.
 * 어느 그림이 어느 자리에 갈지와 위치·기울기는 조금씩 무작위로 정한다.
 */
function makeFrontDecors(): FrontDecor[] {
  const [first, second, third] = shuffled(TITLE_IMAGES);
  const cornerSize = Math.round(random(42, 48));
  return [
    {
      // 제목 글자는 본문 틀 왼쪽에서 약 32px부터 시작한다. 오른쪽 끝이 30px을 넘지 않게 해서 글자를 덮지 않는다
      src: first!,
      float: makeFloat(3.6, 5, 6),
      size: cornerSize,
      rotate: random(-22, -8),
      position: {
        top: Math.round(random(-8, -2)),
        left: Math.round(30 - cornerSize - random(0, 6)),
      },
    },
    {
      src: second!,
      float: makeFloat(3.6, 5, 6),
      size: Math.round(random(36, 42)),
      rotate: random(-12, 12),
      position: {
        top: Math.round(random(-6, 0)),
        left: `${Math.round(random(58, 72))}%`,
      },
    },
    {
      src: third!,
      float: makeFloat(3.6, 5, 6),
      size: Math.round(random(46, 54)),
      rotate: random(8, 22),
      position: {
        top: Math.round(random(42, 50)),
        right: Math.round(random(-14, -8)),
      },
    },
  ];
}

/**
 * 로그인 화면 제목("ACG 복지를, 더 똑똑하게") 둘레의 세 자리: 위 왼쪽 위, 첫 줄 오른쪽 끝, 둘째 줄 오른쪽 끝.
 * 제목을 감싼 inline-block 상자 기준이라, 오른쪽 두 자리는 글자 끝 바깥(100% + px)에 놓여 글자를 덮지 않는다.
 */
function makeLoginTitleDecors(): FrontDecor[] {
  const [first, second, third] = shuffled(LOGIN_TITLE_IMAGES);
  return [
    {
      src: first!,
      float: makeFloat(3.6, 5, 6),
      size: Math.round(random(36, 42)),
      rotate: random(-20, -6),
      position: {
        top: Math.round(random(-54, -46)),
        left: Math.round(random(-6, 4)),
      },
    },
    {
      src: second!,
      float: makeFloat(3.6, 5, 6),
      size: Math.round(random(44, 50)),
      rotate: random(6, 20),
      position: {
        top: Math.round(random(-16, -8)),
        left: `calc(100% + ${Math.round(random(4, 12))}px)`,
      },
    },
    {
      src: third!,
      float: makeFloat(3.6, 5, 6),
      size: Math.round(random(38, 44)),
      rotate: random(-14, 14),
      position: {
        top: Math.round(random(46, 56)),
        left: `calc(100% + ${Math.round(random(22, 36))}px)`,
      },
    },
  ];
}

/**
 * 로그인 PC 소개 패널의 큰 그림 둘레에 띄우는 세 장식: 왼쪽 위, 오른쪽 가운데, 왼쪽 아래.
 * 패널(큰 그림 + 아래 문구) 상자 기준이다. 큰 그림 상자의 빈 모서리 쪽에 걸치게 두고, 아래 문구(패널 아래쪽 약 25%)는 덮지 않는다.
 * 제목 둘레 장식과 같은 그림 세 장을 더 크게 쓰고, 더 느리고 크게 떠다니게 한다. PC에서는 제목 둘레 장식을 숨긴다.
 */
function makeLoginPanelDecors(): FrontDecor[] {
  const [first, second, third] = shuffled(LOGIN_TITLE_IMAGES);
  const percent = (min: number, max: number) =>
    `${Math.round(random(min, max))}%`;
  return [
    {
      src: first!,
      float: makeFloat(4.5, 6.5, 14),
      size: Math.round(random(80, 88)),
      rotate: random(-18, -6),
      position: { top: percent(-4, 4), left: percent(-2, 4) },
    },
    {
      src: second!,
      float: makeFloat(4.5, 6.5, 14),
      size: Math.round(random(76, 84)),
      rotate: random(6, 18),
      position: { top: percent(28, 38), right: percent(-6, 0) },
    },
    {
      src: third!,
      float: makeFloat(4.5, 6.5, 14),
      size: Math.round(random(76, 84)),
      rotate: random(-14, 14),
      position: { top: percent(50, 56), left: percent(-4, 2) },
    },
  ];
}

const fadeIn = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
} as const;

/** 앞 장식 묶음. 그림자를 살짝 줘서 아래 요소 위에 얹힌 것처럼 보이게 한다 */
function FrontDecorLayer({
  decors,
  className,
  shadow = "drop-shadow(0 4px 6px rgba(25, 28, 31, 0.15))",
}: {
  decors: FrontDecor[];
  className: string;
  /** 그림이 클수록 그림자를 멀고 크게 줘야 떠 있어 보인다 */
  shadow?: string;
}) {
  return (
    <motion.div
      aria-hidden="true"
      {...fadeIn}
      transition={{ duration: 0.6, delay: 0.2, ease: "easeOut" }}
      className={`pointer-events-none ${className}`}
    >
      {decors.map((decor, index) => (
        <Image
          key={index}
          src={decor.src}
          alt=""
          width={decor.size}
          height={decor.size}
          unoptimized
          className="xmas-float absolute"
          style={{
            ...floatStyle(decor.float),
            ...decor.position,
            transform: `rotate(${decor.rotate}deg)`,
            filter: shadow,
          }}
        />
      ))}
    </motion.div>
  );
}

/**
 * 크리스마스 장식은 열 때마다 자리가 바뀐다.
 * 무작위 값이 서버 렌더와 어긋나지 않도록 아래 컴포넌트는 모두 ssr: false로 불러 쓴다.
 */

/**
 * 카드(z-10) 뒤에 흐리게 흩뿌리는 장식. 태블릿·데스크톱만 보인다.
 * 부모가 isolate여야 body 배경에 가려지지 않는다.
 */
export function ChristmasBackDecor({
  showOnMobile = false,
  placement = "grid",
}: {
  /** 모바일에서도 보일지. 로그인 화면은 유리 카드 뒤로 비쳐 보이도록 켠다 */
  showOnMobile?: boolean;
  /** grid: 화면 전체 3×3 칸에 하나씩(로그인). edges: 양옆 가장자리(로그인 뒤 화면) */
  placement?: "grid" | "edges";
}) {
  const [backDecors] = useState(
    placement === "edges" ? makeEdgeBackDecors : makeBackDecors,
  );

  return (
    <motion.div
      aria-hidden="true"
      {...fadeIn}
      transition={{ duration: 0.6, ease: "easeOut" }}
      // 모바일(767px 이하) 본문 화면은 카드가 화면 폭을 거의 다 채워 흐린 장식이 카드 가장자리에 얼룩처럼 비친다. 그래서 기본은 숨긴다
      className={`pointer-events-none fixed inset-0 -z-10 overflow-hidden ${showOnMobile ? "" : "max-md:hidden"}`}
    >
      {backDecors.map((decor, index) => (
        <Image
          key={index}
          src={decor.src}
          alt=""
          width={decor.size}
          height={decor.size}
          unoptimized
          className="xmas-float absolute"
          style={{
            ...floatStyle(decor.float),
            left: `${decor.x}%`,
            top: `${decor.y}%`,
            transform: `translate(-50%, -50%) rotate(${decor.rotate}deg)`,
            filter: "blur(4px)",
            opacity: 0.55,
          }}
        />
      ))}
    </motion.div>
  );
}

/** 로그인 화면 제목 둘레의 장식. 제목을 감싼 relative inline-block 상자 안에 둔다 */
export function ChristmasLoginTitleDecor() {
  const [decors] = useState(makeLoginTitleDecors);
  return <FrontDecorLayer decors={decors} className="absolute inset-0" />;
}

/** 로그인 PC 소개 패널의 큰 그림 둘레 장식. 패널(relative) 안에서 큰 그림보다 나중에 그려 큰 그림 위에 뜬다 */
export function ChristmasLoginPanelDecor() {
  const [decors] = useState(makeLoginPanelDecors);
  return (
    <FrontDecorLayer
      decors={decors}
      className="absolute inset-0"
      shadow="drop-shadow(0 12px 14px rgba(25, 28, 31, 0.18))"
    />
  );
}

/**
 * 로그인 PC 소개 패널의 큰 그림. 부모가 크기를 정하고, 그림은 그 상자를 채운다.
 * React Bits TiltedCard로 마우스를 따라 3D로 기울고(창 전체 추적), 올리면 커지며 반사광이 돈다. 가만히 있을 때는 둥실 떠 있다.
 * 값은 사용자가 고른 데모 설정(perspective 1100 · parallax 0.9 · shadow 0.95 · scale 1.08 · glare 0.75 · radius 18)이다.
 * 그림 배경이 투명해서 cutout으로 그림자·반사광을 그림 모양대로 그린다. 그래서 radius는 화면에 드러나지 않는다.
 * gyroscope는 끈다. 켜 두면 iPad 같은 터치 기기에서 로그인 화면을 누를 때 동작 센서 권한을 묻는다.
 */
export function ChristmasLoginHeroImage() {
  return (
    <TiltedCard
      imageSrc={LOGIN_HERO_IMAGE}
      altText=""
      cutout
      containerWidth="100%"
      containerHeight="100%"
      imageWidth="100%"
      imageHeight="100%"
      perspective={1100}
      parallax={0.9}
      shadow={0.95}
      scaleOnHover={1.08}
      glare={0.75}
      radius={18}
      floating
      trackWindow
      gyroscope={false}
      showTooltip={false}
    />
  );
}

/** 로그인 뒤 화면(레이아웃)용: 뒤 흐린 장식 + 제목 카드 둘레의 앞 장식 */
export default function ChristmasDecor() {
  const [frontDecors] = useState(makeFrontDecors);

  return (
    <>
      <ChristmasBackDecor placement="edges" />
      {/* 본문 틀(레이아웃 바깥 div) 맨 위에 붙는다. 페이지와 같이 스크롤되고, 제목 카드(헤더 z-40) 위에 걸친다 */}
      <FrontDecorLayer
        decors={frontDecors}
        className="absolute inset-x-0 top-0 z-[45]"
      />
    </>
  );
}
