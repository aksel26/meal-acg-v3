/**
 * 앱을 열 때 한 번 보여 주는 스플래시 영상 설정.
 * 영상은 apps/splash-video(Remotion)의 GiftDrop(세로 1080×1920)·GiftDropWide(가로 1920×1080) 시안을 렌더한 것이다.
 * 소스는 저장소에 넣지 않았다. 두 영상은 길이와 타임라인이 같다.
 *
 * 서버 컴포넌트(layout.tsx)와 클라이언트 컴포넌트(SplashIntro)가 같이 쓰므로 "use client" 파일에 두지 않는다.
 */
export const SPLASH_SEEN_KEY = "acg:user:splash-seen";

/**
 * 서비스 워커 precache에서 빠지도록 public/noprecache 아래에 둔다(next.config.ts publicExcludes).
 * 영상 런타임 캐시는 CacheFirst라서 영상을 바꿀 때는 파일 이름도 바꾼다.
 */
export const SPLASH_VIDEO_SRC = "/noprecache/splash/splash-20261203-6.mp4";
/** 영상 첫 프레임. 영상을 불러오는 동안 보인다 */
export const SPLASH_POSTER_SRC = "/noprecache/splash/splash-20261203-6-poster.jpg";
/** PC처럼 가로가 긴 화면(SPLASH_WIDE_QUERY)에서 쓰는 가로 영상과 첫 프레임 */
export const SPLASH_VIDEO_WIDE_SRC = "/noprecache/splash/splash-20261203-wide-4.mp4";
export const SPLASH_POSTER_WIDE_SRC = "/noprecache/splash/splash-20261203-wide-4-poster.jpg";
/** 이 조건이면 가로 영상을 쓴다. 가로가 세로보다 길거나 같은 화면이다 */
export const SPLASH_WIDE_QUERY = "(min-aspect-ratio: 1/1)";
/**
 * 세로 영상 끝의 원형 전환: 산타 자리에서 흰 원이 열린다(Remotion GiftDropScene의 iris, 102~120프레임).
 * 3:4~1:1 화면에서는 영상 양옆 배경에도 같은 원을 그려 영상과 맞춘다(SplashIntro, requestVideoFrameCallback).
 * 값은 세로 영상 px(1080×1920) 기준이다. 영상의 원 위치나 시점이 바뀌면 같이 고친다.
 */
export const SPLASH_IRIS = {
  cx: 553.68,
  cy: 765.88,
  r: 1340.06,
  startFrame: 102,
  frames: 18,
  fps: 30,
  videoW: 1080,
  videoH: 1920,
} as const;
/**
 * requestVideoFrameCallback이 없는 브라우저는 timeupdate로 시각을 보고 양옆 배경을 한꺼번에 흰색으로 바꾼다.
 * 원이 옆 가장자리에 닿는 때가 약 3.68초, 다 덮는 때가 약 3.87초다. timeupdate는 최대 약 0.25초 늦게 오므로 조금 일찍 시작한다.
 */
export const SPLASH_FADE_TO_WHITE_AT = 3.6;
export const SPLASH_BACKDROP_FADE_MS = 300;

/**
 * 첫 화면을 그리기 전에 스플래시를 보여 줄지 정해 <html data-splash="on|off">로 남긴다.
 * 이 브라우저 세션에서 이미 봤거나 동작 줄이기 설정이면 off다. 스크립트가 못 돌면 속성이 없어 스플래시가 숨는다.
 * on이면 화면 비율로 쓸 영상도 정해 <html data-splash-layout="wide|portrait">로 남긴다.
 * CSS와 SplashIntro가 모두 이 값을 읽으므로, 재생 중 창 크기가 바뀌어도 둘이 어긋나지 않는다.
 * 보여 주기로 정한 순간 본 것으로 기록하므로, 재생 중 새로고침해도 다시 나오지 않는다.
 */
export const SPLASH_DECIDE_SCRIPT = `(function(){var d=document.documentElement;try{if(sessionStorage.getItem("${SPLASH_SEEN_KEY}")||window.matchMedia("(prefers-reduced-motion: reduce)").matches){d.dataset.splash="off"}else{sessionStorage.setItem("${SPLASH_SEEN_KEY}","1");d.dataset.splash="on";d.dataset.splashLayout=window.matchMedia("${SPLASH_WIDE_QUERY}").matches?"wide":"portrait"}}catch(e){d.dataset.splash="off"}})();`;
