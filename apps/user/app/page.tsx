"use client";

import { Alert, AlertDescription } from "@repo/ui/src/alert";
import { Button } from "@repo/ui/src/button";
import { Checkbox } from "@repo/ui/src/checkbox";
import { Input } from "@repo/ui/src/input";
import { Label } from "@repo/ui/src/label";
import { Loader2 } from "@repo/ui/icons";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import PWAInstallPrompt from "./components/PWAInstallPrompt";
import { useUserStore } from "@/stores/userStore";

// 크리스마스 장식은 위치가 무작위라 서버 렌더에서 뺀다
const ChristmasBackDecor = dynamic(
  () => import("@/components/ChristmasDecor").then((mod) => mod.ChristmasBackDecor),
  { ssr: false },
);
const ChristmasLoginTitleDecor = dynamic(
  () => import("@/components/ChristmasDecor").then((mod) => mod.ChristmasLoginTitleDecor),
  { ssr: false },
);
const ChristmasLoginHeroImage = dynamic(
  () => import("@/components/ChristmasDecor").then((mod) => mod.ChristmasLoginHeroImage),
  { ssr: false },
);

// 로그인 카드가 아래에서 올라오며 나타나는 움직임
const ENTRANCE_TRANSITION = {
  duration: 0.55,
  delay: 0.05,
  ease: [0.16, 1, 0.3, 1],
} as const;

const REMEMBER_LOGIN_KEY = "acg:user:remember-login";
const REMEMBERED_CREDENTIALS_KEY = "acg:user:remembered-credentials";

export default function HomePage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rememberCredentials, setRememberCredentials] = useState(false);
  const [formData, setFormData] = useState({
    id: "",
    password: "",
  });
  const router = useRouter();
  const login = useUserStore((state) => state.login);

  useEffect(() => {
    router.prefetch("/dashboard");
  }, [router]);

  useEffect(() => {
    const shouldRemember = localStorage.getItem(REMEMBER_LOGIN_KEY) === "true";
    const savedCredentials = localStorage.getItem(REMEMBERED_CREDENTIALS_KEY);

    setRememberCredentials(shouldRemember);

    if (shouldRemember && savedCredentials) {
      try {
        const parsed = JSON.parse(savedCredentials) as {
          id?: string;
          password?: string;
        };

        setFormData({
          id: parsed.id ?? "",
          password: parsed.password ?? "",
        });
      } catch {
        localStorage.removeItem(REMEMBERED_CREDENTIALS_KEY);
      }
    }
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          login_id: formData.id,
          password: formData.password,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "로그인에 실패했습니다.");
      }

      if (data.data.full_name) {
        if (rememberCredentials) {
          localStorage.setItem(REMEMBER_LOGIN_KEY, "true");
          localStorage.setItem(
            REMEMBERED_CREDENTIALS_KEY,
            JSON.stringify({
              id: formData.id,
              password: formData.password,
            }),
          );
        } else {
          localStorage.removeItem(REMEMBER_LOGIN_KEY);
          localStorage.removeItem(REMEMBERED_CREDENTIALS_KEY);
        }

        login(data.data.user_id, data.data.full_name, data.data.role);
        router.push("/dashboard");
      } else {
        throw new Error("사용자 이름을 받아올 수 없습니다.");
      }
    } catch (err) {
      console.error("로그인 오류:", err);
      setError(
        err instanceof Error ? err.message : "알 수 없는 오류가 발생했습니다.",
      );
      setLoading(false);
    }
  };

  return (
    <>
      <PWAInstallPrompt />

      {/* isolate: 흐린 장식(-z-10)이 body 배경에 가려지지 않고 이 흰 배경 위에 그려지게 한다 */}
      <div className="relative isolate min-h-dvh bg-white">
        <ChristmasBackDecor showOnMobile />
        <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-6 sm:px-8 lg:px-10">
          <header className="flex items-center justify-between">
            {/* 크리스마스 로고: 초록 글자 + 산타 모자. 모자 높이만큼 커져서 글자 크기를 전과 비슷하게 두려고 h-10으로 둔다 */}
            <Image
              src="/images/acg-logo-xmas.svg"
              alt="ACG"
              width={91}
              height={40}
              priority
              unoptimized
              className="h-10 w-auto"
            />
            <p className="text-xs font-medium text-[var(--slate-gray)]">
              ACG 복지관리
            </p>
          </header>

          <main className="flex flex-1 items-center justify-center py-10">
            {/*
              흰 유리 카드. PC(1024px 이상)는 왼쪽 로그인 폼과 오른쪽 소개 패널을 함께 감싸고, 그보다 좁으면 폼만 담는다.
              카드는 위치만 움직이고 투명도 변화는 안쪽 내용에만 준다.
              조상 요소의 opacity가 1보다 작으면 backdrop-filter가 뒤 장식을 보지 못해 흐림이 사라진다.
              맨 위 제목 장식과 오른쪽 큰 그림이 카드 위로 튀어나오도록 overflow-hidden은 주지 않는다.
              안쪽 여백은 화면 너비에 따라 32~48px. 반응형 클래스(sm:p-*)는 @repo/ui 스타일에 덮여서 clamp 하나로 정한다.
            */}
            <motion.div
              initial={{ y: 28 }}
              animate={{ y: 0 }}
              transition={ENTRANCE_TRANSITION}
              className="login-glass-card w-full max-w-[460px] rounded-[28px] p-[clamp(2rem,8vw,3rem)] lg:grid lg:max-w-[1040px] lg:grid-cols-2 lg:items-center lg:gap-16"
            >
              <motion.section
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={ENTRANCE_TRANSITION}
              >
                <div className="mb-10 space-y-3">
                  {/* 장식이 글자 끝을 기준으로 놓이도록 제목 너비만큼만 감싼다 */}
                  <div className="relative inline-block">
                    <h1 className="font-display text-4xl font-medium leading-tight text-[var(--ink-black)]">
                      ACG 복지를,
                      <br />더 똑똑하게
                    </h1>
                    <ChristmasLoginTitleDecor />
                  </div>
                </div>

                <form onSubmit={handleLogin} className="space-y-5">
                  <div className="space-y-2">
                    <Label
                      className="text-xs font-medium text-[var(--granite)]"
                      htmlFor="id"
                    >
                      아이디
                    </Label>
                    <Input
                      className="input-premium text-sm"
                      id="id"
                      name="id"
                      type="text"
                      value={formData.id}
                      onChange={handleInputChange}
                      placeholder="아이디를 입력하세요"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label
                      className="text-xs font-medium text-[var(--granite)]"
                      htmlFor="password"
                    >
                      비밀번호
                    </Label>
                    <Input
                      className="input-premium text-sm"
                      id="password"
                      name="password"
                      type="password"
                      value={formData.password}
                      onChange={handleInputChange}
                      placeholder="비밀번호를 입력하세요"
                      required
                    />
                  </div>

                  <div className="flex items-center gap-2.5">
                    <Checkbox
                      id="rememberCredentials"
                      checked={rememberCredentials}
                      onCheckedChange={(checked) =>
                        setRememberCredentials(checked === true)
                      }
                      className="border-[rgba(25,28,31,0.18)] data-[state=checked]:border-[var(--xmas-green)] data-[state=checked]:bg-[var(--xmas-green)]"
                    />
                    <label
                      htmlFor="rememberCredentials"
                      className="cursor-pointer select-none text-sm font-medium text-[var(--granite)]"
                    >
                      아이디/비밀번호 기억하기
                    </label>
                  </div>

                  {error && (
                    <Alert className="rounded-[16px] border-0 bg-[rgba(226,59,74,0.06)] text-[var(--danger-text)]">
                      <AlertDescription className="space-y-1 text-sm">
                        <p>{error}</p>
                        {error === "계정이 없습니다." && (
                          <p>계정을 추가하려면 P&amp;C팀에 문의해주세요.</p>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}

                  <Button
                    type="submit"
                    className="btn-primary btn-green h-[3.25rem] w-full"
                    disabled={loading}
                  >
                    {loading ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        로그인 중...
                      </span>
                    ) : (
                      "로그인"
                    )}
                  </Button>
                </form>
              </motion.section>

              <motion.section
                initial={{ opacity: 0, y: 28 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.55,
                  delay: 0.12,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="landing-hero-panel min-h-[360px] flex-col items-center justify-center text-center"
              >
                {/*
                  크리스마스 그림 하나를 열 때마다 무작위로 크게 보여 준다.
                  그림은 340px 자리보다 크게(최대 480px) 그려 아래쪽을 자리에 맞추고, 남는 만큼 카드 위로 튀어나오게 해서 입체감을 낸다.
                  자리 크기는 그대로라 카드 높이는 변하지 않는다. 그림이 늦게 떠도 자리가 흔들리지 않는다.
                  그림 크기 상한은 두 가지다.
                  화면 너비의 48%: 1024px 근처에서 왼쪽 폼을 덮지 않게 한다.
                  화면 높이의 50% + 60px: 낮은 화면에서도 튀어나온 그림이 헤더에 닿지 않게 한다. 카드는 세로 가운데라, 화면이 낮을수록 카드 위 여백이 줄어든다.
                */}
                <div className="relative h-[340px] w-[340px]">
                  <div className="absolute bottom-0 left-1/2 size-[min(480px,48vw,calc(50dvh_+_60px))] -translate-x-1/2">
                    <ChristmasLoginHeroImage />
                  </div>
                </div>

                <p className="mt-8 max-w-sm text-balance break-keep font-display text-3xl font-medium leading-tight text-[var(--ink-black)]">
                  복지포인트부터 음료취합까지 빠르게.
                </p>
              </motion.section>
            </motion.div>
          </main>
        </div>
      </div>

      {/* 유틸리티(hidden·lg:flex)는 @repo/ui 스타일에 덮여서 소개 패널 표시 여부는 여기서 정한다 */}
      <style>{`
        @media (max-width: 1023px) {
          .landing-hero-panel {
            display: none !important;
          }
        }

        @media (min-width: 1024px) {
          .landing-hero-panel {
            display: flex !important;
          }
        }
      `}</style>
    </>
  );
}
