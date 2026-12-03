"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SPLASH_BACKDROP_FADE_MS,
  SPLASH_FADE_TO_WHITE_AT,
  SPLASH_IRIS,
  SPLASH_POSTER_SRC,
  SPLASH_POSTER_WIDE_SRC,
  SPLASH_VIDEO_SRC,
  SPLASH_VIDEO_WIDE_SRC,
} from "@/lib/splash";

/** 이 시간 안에 재생이 시작되지 않으면 걷는다(느린 네트워크) */
const START_TIMEOUT_MS = 2500;
/** 어떤 경우에도 이 시간이 지나면 걷는다. 영상 길이는 4.1초다 */
const MAX_MS = 8000;
/** 걷힐 때 투명해지는 시간 */
const LEAVE_MS = 250;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2);

/**
 * 영상 끝 원형 전환과 같은 흰 원을 양옆 배경에 그린다.
 * 영상 px를 화면 px로 옮길 때는 object-fit: contain(가운데 정렬) 기준으로 계산한다. 양옆 배경은 contain일 때만 보인다
 */
function drawBackdropIris(video: HTMLVideoElement, circle: HTMLDivElement | null, mediaTime: number) {
  if (!circle) return;
  const p = Math.min(1, Math.max(0, (mediaTime * SPLASH_IRIS.fps - SPLASH_IRIS.startFrame) / SPLASH_IRIS.frames));
  if (p <= 0) return;
  const box = video.getBoundingClientRect();
  const k = Math.min(box.width / SPLASH_IRIS.videoW, box.height / SPLASH_IRIS.videoH);
  const cx = box.left + (box.width - SPLASH_IRIS.videoW * k) / 2 + SPLASH_IRIS.cx * k;
  const cy = box.top + (box.height - SPLASH_IRIS.videoH * k) / 2 + SPLASH_IRIS.cy * k;
  const r = SPLASH_IRIS.r * k * easeInOutCubic(p);
  // 영상의 원 가장자리처럼 금빛으로 잠깐 빛나다가 다 열리면 사라진다
  const glow = 4 * p * (1 - p) * 0.85;
  Object.assign(circle.style, {
    left: `${cx - r}px`,
    top: `${cy - r}px`,
    width: `${2 * r}px`,
    height: `${2 * r}px`,
    boxShadow: `0 0 ${24 * k}px ${10 * k}px rgba(255, 217, 138, ${glow})`,
  });
}

/**
 * 앱을 열 때 한 번 전체 화면으로 재생하는 스플래시 영상.
 * 보여 줄지와 세로·가로 영상 중 무엇을 쓸지는 layout.tsx <head>의 SPLASH_DECIDE_SCRIPT가 정하고, 숨길 때는 globals.css가 첫 화면부터 가린다.
 * 화면을 누르거나 키를 누르면 건너뛴다. 자동 재생이 막히거나 영상을 못 불러오면 바로 걷힌다.
 */
export default function SplashIntro() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const irisRef = useRef<HTMLDivElement>(null);
  /** 프레임마다 양옆 배경의 원을 그리는 중이면 true. 이때는 timeupdate로 배경을 한꺼번에 바꾸지 않는다 */
  const frameSynced = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const [toWhite, setToWhite] = useState(false);

  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    if (document.documentElement.dataset.splash !== "on") {
      setGone(true);
      return;
    }
    const video = videoRef.current;
    if (!video) return;

    // 새로고침처럼 스플래시를 안 보여 줄 때는 영상을 받지 않도록, 보여 줄 때만 src를 넣는다
    if (!video.src) {
      if (document.documentElement.dataset.splashLayout === "wide") {
        // 서버가 그린 poster는 세로용이라 가로 영상의 첫 프레임으로 바꾼다. globals.css가 src 전까지 영상을 가린다
        video.poster = SPLASH_POSTER_WIDE_SRC;
        video.src = SPLASH_VIDEO_WIDE_SRC;
      } else {
        video.src = SPLASH_VIDEO_SRC;
      }
    }
    let started = false;
    const onPlaying = () => {
      started = true;
    };
    video.addEventListener("playing", onPlaying);
    // 영상 끝 원형 전환에 맞춰 양옆 배경에도 같은 원을 프레임마다 그린다. timeupdate는 최대 약 0.25초 늦게 와서 어긋난다.
    // requestVideoFrameCallback이 없는 브라우저는 <video onTimeUpdate>로 배경을 한꺼번에 바꾼다
    let frameRequest = 0;
    const onFrame: VideoFrameRequestCallback = (_now, meta) => {
      drawBackdropIris(video, irisRef.current, meta.mediaTime);
      if (meta.mediaTime * SPLASH_IRIS.fps < SPLASH_IRIS.startFrame + SPLASH_IRIS.frames) {
        frameRequest = video.requestVideoFrameCallback(onFrame);
      } else {
        // 원은 영상 모서리까지만 덮어 화면 아래 모서리에 눈 언덕 색이 조금 남는다. 다 열리면 배경을 걷는다
        setToWhite(true);
      }
    };
    if ("requestVideoFrameCallback" in video) {
      frameSynced.current = true;
      frameRequest = video.requestVideoFrameCallback(onFrame);
    }
    video.play().catch((error: unknown) => {
      // StrictMode 재실행 등으로 재생 요청이 중단된 경우(AbortError)는 시작 대기 시간에 맡긴다
      if (!(error instanceof DOMException && error.name === "AbortError")) leave();
    });
    const startTimer = window.setTimeout(() => {
      if (!started) leave();
    }, START_TIMEOUT_MS);
    const maxTimer = window.setTimeout(leave, MAX_MS);
    window.addEventListener("keydown", leave);

    return () => {
      video.removeEventListener("playing", onPlaying);
      if (frameRequest && "cancelVideoFrameCallback" in video) video.cancelVideoFrameCallback(frameRequest);
      window.clearTimeout(startTimer);
      window.clearTimeout(maxTimer);
      window.removeEventListener("keydown", leave);
    };
  }, [leave]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setGone(true), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  if (gone) return null;

  return (
    <div
      aria-hidden
      onClick={leave}
      className="splash-intro fixed inset-0 z-[1000] bg-white"
      style={{
        // 가로 영상일 때 영상이 뜨기 전까지 보이는 첫 프레임(globals.css에서 쓴다)
        ["--splash-poster-wide" as string]: `url(${SPLASH_POSTER_WIDE_SRC})`,
        opacity: leaving ? 0 : 1,
        pointerEvents: leaving ? "none" : "auto",
        transition: `opacity ${LEAVE_MS}ms ease-out`,
      }}
    >
      {/* 가로가 넓은 화면에서 영상 양옆을 채우는 배경. 영상 가장자리 색(Chrome에서 잰 값)과 눈 언덕 경계(81.8%·84.1%)에 맞췄다. 영상 끝 원형 전환 때 같은 흰 원이 열린다 */}
      <div
        className="splash-intro-backdrop absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, #FDDFE1 0%, #FEE4E5 17%, #FFE7E9 33%, #FEE8E9 50%, #FFE7E9 67%, #FEE4E5 78%, #FEE4E5 81.8%, #E1EAF4 81.8%, #E1EAF4 84.1%, #FEFEFE 84.1%, #F8F9FC 100%)",
          opacity: toWhite ? 0 : 1,
          transition: `opacity ${SPLASH_BACKDROP_FADE_MS}ms linear`,
        }}
      >
        <div ref={irisRef} className="absolute rounded-full bg-white" />
      </div>
      <video
        ref={videoRef}
        className="splash-intro-video absolute inset-0 h-full w-full object-cover"
        poster={SPLASH_POSTER_SRC}
        muted
        playsInline
        preload="none"
        onTimeUpdate={(event) => {
          if (!frameSynced.current && !toWhite && event.currentTarget.currentTime >= SPLASH_FADE_TO_WHITE_AT) {
            setToWhite(true);
          }
        }}
        onEnded={leave}
        onError={leave}
      />
    </div>
  );
}
