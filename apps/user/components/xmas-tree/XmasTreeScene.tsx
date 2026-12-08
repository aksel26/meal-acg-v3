"use client";
/* eslint-disable react/no-unknown-property -- args·position 같은 three.js 요소 속성은 R3F가 처리한다 */

import {
  Component,
  Suspense,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Canvas,
  useFrame,
  useLoader,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import * as THREE from "three";
import { motion } from "motion/react";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  XMAS_TREE_FOLIAGE_MAX_Y,
  XMAS_TREE_FOLIAGE_MIN_Y,
  XMAS_TREE_MODEL_BASE_Y,
  XMAS_TREE_MODEL_SCALE,
  XMAS_TREE_MAX_SCALE,
  XMAS_TREE_STAR_Y,
  isGiphySticker,
  isUploadedImage,
  xmasStickerSrc,
  type Vec3,
  type XmasOrnament,
} from "@/lib/xmas-tree";

/** 사전 캐시(PWA)에서 빠지도록 noprecache 아래에 둔다. 이 화면을 열 때만 받는다 */
const TREE_MODEL_URL = "/noprecache/models/xmas-tree.glb";

/** 누른 곳과 뗀 곳이 이만큼(px) 넘게 떨어지면 클릭이 아니라 회전으로 본다 */
const DRAG_THRESHOLD_PX = 6;
/** 트리 가운데가 화면 가운데에 오도록 트리 그룹을 내린다 */
const TREE_OFFSET_Y = -1.75;

const STICKER_SIZE = 0.5;
/** 스티커를 트리 표면에서 바깥으로 띄우는 거리 */
const STICKER_OFFSET = 0.16;
/** 스티커를 띄우는 방향을 트리 옆선 기울기만큼 위로 든다 */
const STICKER_NORMAL_LIFT = 0.4;
/** 새 스티커가 튀어나오는 시간 */
const STICKER_POP_MS = 320;
/** 마우스를 올린 스티커를 키우는 배율 */
const STICKER_HOVER_SCALE = 1.15;
/** 마우스를 올리고 뗄 때 커지고 줄어드는 빠르기(클수록 빠르다) */
const STICKER_HOVER_SPEED = 16;
/** 마우스를 올린 스티커 뒤에 까는 그림자 크기(스티커 대비) */
const STICKER_SHADOW_SCALE = 1.3;
/** 그림자를 스티커 바로 뒤(트리 쪽)에 두고 살짝 아래로 내린다(스티커 기준 좌표) */
const STICKER_SHADOW_POSITION: Vec3 = [0, -0.04, -0.03];

/**
 * 트리 밖 빈 곳을 누르면, 트리 축에서 카메라 쪽으로 이만큼 나온 세로면에 장식을 놓는다.
 * 잎의 가장 큰 반지름(약 1.53)보다 커서 트리를 돌려도 장식이 잎 속에 묻히지 않는다
 */
const AIR_PLANE_RADIUS = 1.7;
/** 바닥을 누를 때 트리 축에서 이보다 먼 곳에는 달지 않는다 */
const FLOOR_MAX_RADIUS = 3.2;
/** 이보다 오래 누르면 장식을 키우기 시작한다. 짧게 누르면 그냥 고르기다 */
const HOLD_DELAY_MS = 200;
/** 누르고 있는 동안 1초에 늘어나는 배율. 키우기 시작하고 약 0.75초면 가장 커진다 */
const HOLD_GROW_PER_SEC = 2;
/** 크기 스프링. 감쇠비가 약 0.4라 한두 번 살짝 출렁이고 멈춘다 */
const SCALE_SPRING_STIFFNESS = 300;
const SCALE_SPRING_DAMPING = 14;
/** 손을 뗄 때 실어 주는 속도(지금 배율 대비, 1초당). 약 7% 넘쳤다가 돌아온다 */
const SCALE_RELEASE_BOUNCE = 2;
/** 키우는 동안 배율이 이만큼 늘 때마다 짧게 진동한다. 1초에 2배씩 크니 0.15초 간격이다 */
const HOLD_HAPTIC_STEP = 0.3;
/** 키우는 동안 한 번씩 주는 짧은 진동(ms) */
const HOLD_HAPTIC_TICK_MS = 15;
/** 가장 커졌을 때 주는 조금 긴 진동(ms) */
const HOLD_HAPTIC_MAX_MS = 40;
/**
 * 끌어 옮길 때 장식이 달리는 점을 캔버스 가장자리에서 이만큼(px) 안쪽으로 붙잡아 둔다.
 * 회전 컨트롤이 포인터를 잡고 있어 캔버스 밖에서도 움직임이 오는데, 그대로 두면 장식이 화면 밖에 떨어져 다시 잡을 수 없다
 */
const DRAG_EDGE_PX = 24;
/** 삭제 버튼을 장식 위쪽 끝에서 띄우는 간격(px) */
const REMOVE_BUTTON_GAP_PX = 6;

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();

export type PlaceHit = Pick<XmasOrnament, "position" | "normal" | "anchor">;

interface XmasTreeSceneProps {
  ornaments: XmasOrnament[];
  selectedId: string | null;
  /** 트리 잎이나 빈 곳을 누르면 장식을 달 자리와 화면 좌표(clientX·clientY)를 알린다 */
  onSpotClick: (hit: PlaceHit, clientX: number, clientY: number) => void;
  onSelect: (id: string | null) => void;
  /** 내가 단 장식을 골랐을 때 그 장식. 장식 위에 삭제 버튼을 띄운다 */
  removable: { id: string; label: string } | null;
  onRemove: (id: string) => void;
  /** 지금 사용자(members.id). 자기가 단 장식만 오래 눌러 키우거나 끌어 옮길 수 있다 */
  myMemberId: string | null;
  /** 오래 눌러 키운 장식의 새 배율을 알린다 */
  onResize: (id: string, scale: number) => void;
  /** 끌어 옮기는 장식의 새 자리를 알린다. 끄는 동안 계속 부른다 */
  onMove: (id: string, hit: PlaceHit) => void;
  /** 끌기를 마쳤을 때 한 번 알린다. 브라우저가 누름을 가져가 처음 자리로 돌린 경우도 포함한다 */
  onMoveEnd: (id: string) => void;
  /** 스티커가 처음 그려질 때 알린다. 그림을 받는 동안에는 아직 보이지 않는다 */
  onOrnamentShown: (id: string) => void;
}

const round3 = (v: THREE.Vector3): Vec3 => [
  Math.round(v.x * 1000) / 1000,
  Math.round(v.y * 1000) / 1000,
  Math.round(v.z * 1000) / 1000,
];

/**
 * 잎에 단 장식이 뜨는 방향(트리 그룹 기준). 처진 가지의 면 방향은 옆이나 아래를 향할 때가 많다.
 * 스티커가 엉뚱한 쪽으로 뜨거나 돌릴 때 깜빡이지 않도록 줄기에서 바깥으로 향하는 방향을 쓴다
 */
function treeNormal(
  localPoint: THREE.Vector3,
  face: THREE.Face,
  object: THREE.Object3D,
  group: THREE.Object3D,
) {
  const radial = Math.hypot(localPoint.x, localPoint.z);
  return radial > 0.05
    ? new THREE.Vector3(
        localPoint.x / radial,
        STICKER_NORMAL_LIFT,
        localPoint.z / radial,
      ).normalize()
    : face.normal
        .clone()
        .transformDirection(object.matrixWorld)
        .transformDirection(group.matrixWorld.clone().invert());
}

/**
 * 휴대폰 진동. 안드로이드 Chrome만 울린다.
 * iOS Safari는 Vibration API가 없고, 데스크톱은 진동 장치가 없어 아무 일도 없다
 */
const vibrate = (ms: number) => {
  if ("vibrate" in navigator) navigator.vibrate(ms);
};

const easeOutBack = (x: number) =>
  1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2;

/** 가운데에서 바깥으로 옅어지는 원. 별 빛무리와 바닥·스티커 그림자에 쓴다 */
function createRadialTexture(stops: [number, string][]) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2,
    );
    stops.forEach(([offset, value]) => gradient.addColorStop(offset, value));
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 별과 화분에 비칠 실내 반사광. 이 화면을 떠나면 텍스처를 정리한다 */
function SceneEnvironment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const envMap = generator.fromScene(room, 0.04).texture;
    room.dispose();
    generator.dispose();

    scene.environment = envMap;
    scene.environmentIntensity = 0.55;
    invalidate();

    return () => {
      scene.environment = null;
      envMap.dispose();
    };
  }, [gl, scene, invalidate]);

  return null;
}

/** 좌우로만 돌린다. 확대·이동·위아래 회전은 막는다 */
function TreeControls() {
  const camera = useThree((state) => state.camera);
  const domElement = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const set = useThree((state) => state.set);

  useEffect(() => {
    const controls = new OrbitControls(camera, domElement);
    controls.enablePan = false;
    controls.enableZoom = false;
    const polar = controls.getPolarAngle();
    controls.minPolarAngle = polar;
    controls.maxPolarAngle = polar;
    controls.rotateSpeed = 0.7;
    // frameloop="demand"라서 돌릴 때마다 다시 그리라고 알려야 한다
    const onChange = () => invalidate();
    controls.addEventListener("change", onChange);
    // 장식을 끄는 동안 트리가 같이 돌지 않게 장식에서 회전을 잠시 끈다
    set({ controls });
    return () => {
      set({ controls: null });
      controls.removeEventListener("change", onChange);
      controls.dispose();
    };
  }, [camera, domElement, invalidate, set]);

  return null;
}

/** 어느 쪽으로 돌려도 밝기와 그림자 방향이 같도록 조명과 반사광이 카메라를 따라 돈다 */
function CameraLight() {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const offset = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, scene }) => {
    lightRef.current?.position.copy(camera.localToWorld(offset.set(3, 5, 0)));
    scene.environmentRotation.y = Math.atan2(
      camera.position.x,
      camera.position.z,
    );
  });

  return (
    <directionalLight
      ref={lightRef}
      intensity={2.3}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-camera-left={-2.4}
      shadow-camera-right={2.4}
      shadow-camera-top={2.4}
      shadow-camera-bottom={-2.4}
      shadow-camera-near={1}
      shadow-camera-far={20}
      shadow-bias={-0.0004}
      shadow-normalBias={0.03}
      shadow-radius={5}
    />
  );
}

interface StickerProps {
  ornament: XmasOrnament;
  shadowTexture: THREE.Texture;
  /** 고른 장식에만 넘긴다. 매 프레임 이 버튼을 장식 위로 옮긴다 */
  removeButtonRef?: RefObject<HTMLDivElement | null>;
  onSelect: (id: string) => void;
  onShown: (id: string) => void;
  /** 자기 장식이면 오래 눌러 키우거나 끌어 옮길 수 있다 */
  canEdit: boolean;
  onResize: (id: string, scale: number) => void;
  onMove: (id: string, hit: PlaceHit) => void;
  onMoveEnd: (id: string) => void;
  /** 화면 좌표에 장식을 놓을 자리. allowTree가 거짓이면 잎에는 두지 않는다 */
  placeAt: (
    clientX: number,
    clientY: number,
    allowTree: boolean,
  ) => PlaceHit | null;
}

/** 기본 장식과 직원이 올린 이미지. 그림을 받아 카드에 입힌다 */
function TexturedSticker({
  src,
  aspect,
  ...props
}: StickerProps & { src: string; aspect: number }) {
  const texture = useLoader(THREE.TextureLoader, src);

  useLayoutEffect(() => {
    if (texture.colorSpace === THREE.SRGBColorSpace) return;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }, [texture]);

  return <Sticker {...props} texture={texture} aspect={aspect} />;
}

/**
 * 트리 표면에 붙인 카드. 붙은 쪽(normal)을 바라보며 트리 옆선을 따라 눕는다.
 * 트리와 같이 돌고, 앞을 가리는 가지에 가려지고, 조명을 받아 트리에 그림자를 드리운다.
 * GIPHY 스티커는 텍스처로 올리면 첫 프레임에 멈춰서, 카드는 보이지 않는 누름 영역으로만 두고
 * 움직이는 그림은 캔버스 위 <img>(overlays)를 매 프레임 카드 자리에 맞춰 보인다
 */
function Sticker({
  ornament,
  shadowTexture,
  removeButtonRef,
  onSelect,
  onShown,
  canEdit,
  onResize,
  onMove,
  onMoveEnd,
  placeAt,
  texture,
  aspect,
  overlays,
}: StickerProps & {
  /** null이면 카드를 그리지 않는다(GIPHY) */
  texture: THREE.Texture | null;
  /** 그림의 가로 / 세로. 긴 쪽을 STICKER_SIZE에 맞춘다 */
  aspect: number;
  /** 장식 id별 <img>. 있으면 이 장식의 그림을 카드 자리에 맞춘다 */
  overlays?: RefObject<Map<string, HTMLElement>>;
}) {
  const cardRef = useRef<THREE.Mesh>(null);
  const shadowRef =
    useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null);
  const anchorGroupRef = useRef<THREE.Group>(null);
  const domElement = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const getState = useThree((state) => state.get);
  const normal = useMemo(
    () => new THREE.Vector3(...ornament.normal).normalize(),
    [ornament.normal],
  );
  // 카드 앞면(+Z)이 붙은 쪽을 보게 하고, 위쪽은 하늘을 향하게 해서 그림이 옆으로 기울지 않게 한다
  const quaternion = useMemo(
    () =>
      new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(normal, ORIGIN, WORLD_UP),
      ),
    [normal],
  );
  const cardTop = useMemo(() => new THREE.Vector3(), []);
  const cardCenter = useMemo(() => new THREE.Vector3(), []);
  const cardRight = useMemo(() => new THREE.Vector3(), []);
  const toCamera = useMemo(() => new THREE.Vector3(), []);
  const worldNormal = useMemo(() => new THREE.Vector3(), []);
  const reduceMotion = useMemo(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const bornAt = useRef<number | null>(null);
  const isHovered = useRef(false);
  /** 0이면 평소 모양, 1이면 마우스를 다 올린 모양 */
  const hoverProgress = useRef(0);
  /** 보이는 배율과 그 속도. target으로 스프링처럼 다가간다 */
  const scaleSpring = useRef({
    value: ornament.scale,
    velocity: 0,
    target: ornament.scale,
  });
  /** 오래 누르는 중이면 누르기 시작한 때와 그때 배율, 지금까지 울린 진동 횟수 */
  const press = useRef<{
    startedAt: number;
    from: number;
    haptics: number;
    reachedMax: boolean;
  } | null>(null);
  /** 오래 눌러 키운 뒤 따라오는 클릭은 고르기로 치지 않는다 */
  const skipNextClick = useRef(false);
  const stopPressListening = useRef<(() => void) | null>(null);
  /** 끌어 옮기는 중 */
  const isDragging = useRef(false);

  const setHovered = useCallback(
    (value: boolean) => {
      if (isHovered.current === value) return;
      isHovered.current = value;
      if (!isDragging.current) domElement.style.cursor = value ? "pointer" : "";
      invalidate();
    },
    [domElement, invalidate],
  );

  // 마우스를 올린 채로 스티커를 떼면 손가락 커서가 남지 않게 되돌린다
  useEffect(() => () => setHovered(false), [setHovered]);

  // 배율이 밖에서 바뀌면(저장된 값 등) 그 크기로 다가간다
  useEffect(() => {
    if (press.current) return;
    scaleSpring.current.target = ornament.scale;
    invalidate();
  }, [ornament.scale, invalidate]);

  // 누르는 중에 장식이 사라지면 window에 단 리스너를 떼어 낸다
  useEffect(() => () => stopPressListening.current?.(), []);

  useFrame(({ camera, size: viewport }, delta) => {
    const card = cardRef.current;
    const shadow = shadowRef.current;
    const anchorGroup = anchorGroupRef.current;
    if (!card || !shadow || !anchorGroup) return;

    // 트리 밖 장식은 카메라를 따라 트리 축을 돌아서 화면에서 늘 같은 자리에 있다.
    // 끌어서 트리와 밖을 오가도 다시 그리지 않도록 부모를 나누지 않고 여기서 돌린다
    anchorGroup.rotation.y =
      ornament.anchor === "screen"
        ? Math.atan2(camera.position.x, camera.position.z)
        : 0;

    const now = performance.now();
    if (bornAt.current === null) {
      bornAt.current = now;
      onShown(ornament.id);
    }
    const progress = reduceMotion
      ? 1
      : Math.min(1, (now - bornAt.current) / STICKER_POP_MS);

    // 끄는 동안 카드가 손가락을 한 박자 늦게 따라와 마우스가 잠깐 벗어나도 올린 모양을 유지한다
    const target = isHovered.current || isDragging.current ? 1 : 0;
    // demand 모드에서는 쉬었다가 그리는 첫 프레임의 delta가 크다. 한 번에 건너뛰지 않게 막는다
    const step = reduceMotion
      ? 1
      : Math.min(1, Math.min(delta, 1 / 30) * STICKER_HOVER_SPEED);
    hoverProgress.current += (target - hoverProgress.current) * step;
    if (Math.abs(target - hoverProgress.current) < 0.01) {
      hoverProgress.current = target;
    }
    const hover = hoverProgress.current;

    // 누르는 동안은 시간에 따라 키우고, 뗀 뒤에는 스프링으로 목표 배율에 다가간다
    const spring = scaleSpring.current;
    const pressing = press.current;
    if (pressing) {
      const heldSec =
        Math.max(0, now - pressing.startedAt - HOLD_DELAY_MS) / 1000;
      const grown = Math.min(
        XMAS_TREE_MAX_SCALE,
        pressing.from + heldSec * HOLD_GROW_PER_SEC,
      );
      spring.velocity =
        heldSec > 0 && grown < XMAS_TREE_MAX_SCALE ? HOLD_GROW_PER_SEC : 0;
      spring.value = grown;
      spring.target = grown;

      // 커지는 동안 일정 크기마다 두두둑 울리고, 가장 커지면 한 번 길게 울린다
      if (grown > pressing.from) {
        if (grown >= XMAS_TREE_MAX_SCALE) {
          if (!pressing.reachedMax) {
            pressing.reachedMax = true;
            vibrate(HOLD_HAPTIC_MAX_MS);
          }
        } else {
          const haptics = Math.floor(
            (grown - pressing.from) / HOLD_HAPTIC_STEP,
          );
          if (haptics > pressing.haptics) {
            pressing.haptics = haptics;
            vibrate(HOLD_HAPTIC_TICK_MS);
          }
        }
      }
    } else if (reduceMotion) {
      spring.value = spring.target;
      spring.velocity = 0;
    } else if (spring.value !== spring.target || spring.velocity !== 0) {
      const dt = Math.min(delta, 1 / 30);
      spring.velocity +=
        (SCALE_SPRING_STIFFNESS * (spring.target - spring.value) -
          SCALE_SPRING_DAMPING * spring.velocity) *
        dt;
      spring.value += spring.velocity * dt;
      if (
        Math.abs(spring.target - spring.value) < 0.001 &&
        Math.abs(spring.velocity) < 0.01
      ) {
        spring.value = spring.target;
        spring.velocity = 0;
      }
    }
    const isScaleMoving =
      pressing !== null ||
      spring.value !== spring.target ||
      spring.velocity !== 0;

    const size =
      STICKER_SIZE *
      spring.value *
      easeOutBack(progress) *
      (1 + (STICKER_HOVER_SCALE - 1) * hover);
    // 크기가 0이면 행렬을 뒤집을 수 없어 광선 검사가 깨진다
    const safeSize = Math.max(size, 0.001);
    // 긴 쪽을 safeSize에 맞추고 짧은 쪽은 그림 비율대로 줄인다
    const width = safeSize * Math.min(1, aspect);
    const height = safeSize * Math.min(1, 1 / aspect);
    card.scale.set(width, height, 1);
    shadow.visible = hover > 0;
    shadow.scale.set(
      width * STICKER_SHADOW_SCALE,
      height * STICKER_SHADOW_SCALE,
      1,
    );
    shadow.material.opacity = hover;

    const button = removeButtonRef?.current;
    const overlay = overlays?.current.get(ornament.id);
    if (button || overlay) {
      // 부모(화면 고정 그룹)도 이번 프레임에 돌았을 수 있어 위로 거슬러 행렬을 맞춘다.
      // 렌더 전이라 카메라 행렬도 아직 지난 프레임 값이다. 돌릴 때 한 박자 늦지 않게 먼저 맞춘다
      card.updateWorldMatrix(true, false);
      camera.updateMatrixWorld();
      card.localToWorld(cardTop.set(0, 0.5, 0));
      toCamera.subVectors(camera.position, cardTop);
      // 화면에 고정한 장식은 그룹째 돌아서 저장한 방향과 월드 방향이 다르다. 카드의 실제 앞면 방향으로 본다
      const isFacing = card.getWorldDirection(worldNormal).dot(toCamera) > 0;
      const toScreen = (point: THREE.Vector3) => {
        point.project(camera);
        return {
          x: ((point.x + 1) / 2) * viewport.width,
          y: ((1 - point.y) / 2) * viewport.height,
        };
      };
      const top = toScreen(cardTop);

      // 카드 위쪽 끝 위에 삭제 버튼을 둔다. 카드가 등을 돌리면 숨긴다
      if (button) {
        button.style.transform = `translate(${top.x}px, ${top.y - REMOVE_BUTTON_GAP_PX}px) translate(-50%, -100%)`;
        button.style.visibility = isFacing ? "visible" : "hidden";
      }

      // 카드 가운데와 크기를 화면 px로 바꿔 그림을 그 자리에 둔다
      if (overlay) {
        const center = toScreen(card.localToWorld(cardCenter.set(0, 0, 0)));
        const right = toScreen(card.localToWorld(cardRight.set(0.5, 0, 0)));
        const overlayWidth =
          2 * Math.hypot(right.x - center.x, right.y - center.y);
        const overlayHeight =
          2 * Math.hypot(top.x - center.x, top.y - center.y);
        overlay.style.width = `${overlayWidth}px`;
        overlay.style.height = `${overlayHeight}px`;
        overlay.style.transform = `translate(${center.x}px, ${center.y}px) translate(-50%, -50%)`;
        overlay.style.visibility = isFacing ? "visible" : "hidden";
      }
    }

    if (progress < 1 || hover !== target || isScaleMoving) invalidate();
  });

  // 가지나 다른 장식에 가려진 곳에서는 올린 것으로 치지 않는다.
  // 가려진 카드도 광선에는 걸리므로 맨 앞에 걸린 것이 이 카드인지 본다
  const updateHover = (event: ThreeEvent<PointerEvent>) => {
    const isFront = event.intersections[0]?.object === event.object;
    if (isFront) event.stopPropagation();
    setHovered(isFront);
  };

  // 자기 장식을 누르고 가만히 있으면 점점 키우고, 끌면 옮긴다. 누르는 동안 트리는 돌지 않는다
  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    skipNextClick.current = false;
    if (!canEdit || event.nativeEvent.button !== 0) return;
    if (event.intersections[0]?.object !== event.object) return;
    stopPressListening.current?.();

    // 회전은 캔버스가 먼저 받아 시작했다. 꺼 두면 움직임을 무시하고, 손을 뗄 때 다시 켠다
    const controls = getState().controls as { enabled: boolean } | null;
    if (controls) controls.enabled = false;

    const startX = event.nativeEvent.clientX;
    const startY = event.nativeEvent.clientY;
    const from = scaleSpring.current.value;
    const startHit: PlaceHit = {
      position: ornament.position,
      normal: ornament.normal,
      anchor: ornament.anchor,
    };
    // GIPHY 그림은 가지에 가려지지 않아 트리 밖에만 둔다
    const allowTree = !isGiphySticker(ornament.sticker);
    // 누른 곳과 장식이 달린 점의 화면 거리. 옮길 때 빼서 장식이 손가락 쪽으로 튀지 않게 한다
    const grabOffset = { x: 0, y: 0 };
    press.current = {
      startedAt: performance.now(),
      from,
      haptics: 0,
      reachedMax: false,
    };

    const startDrag = () => {
      // 키우던 중이었으면 키우기는 그만두고 원래 크기로 돌린다
      press.current = null;
      scaleSpring.current.target = from;
      isDragging.current = true;
      domElement.style.cursor = "grabbing";

      const anchorGroup = anchorGroupRef.current;
      if (anchorGroup) {
        const { camera } = getState();
        const rect = domElement.getBoundingClientRect();
        anchorGroup.updateWorldMatrix(true, false);
        const point = anchorGroup
          .localToWorld(new THREE.Vector3(...ornament.position))
          .project(camera);
        grabOffset.x = startX - (rect.left + ((point.x + 1) / 2) * rect.width);
        grabOffset.y = startY - (rect.top + ((1 - point.y) / 2) * rect.height);
      }
    };
    const handleWindowMove = (moveEvent: PointerEvent) => {
      if (!isDragging.current) {
        if (
          Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <=
          DRAG_THRESHOLD_PX
        ) {
          return;
        }
        startDrag();
      }
      const rect = domElement.getBoundingClientRect();
      const hit = placeAt(
        THREE.MathUtils.clamp(
          moveEvent.clientX - grabOffset.x,
          rect.left + DRAG_EDGE_PX,
          rect.right - DRAG_EDGE_PX,
        ),
        THREE.MathUtils.clamp(
          moveEvent.clientY - grabOffset.y,
          rect.top + DRAG_EDGE_PX,
          rect.bottom - DRAG_EDGE_PX,
        ),
        allowTree,
      );
      if (hit) onMove(ornament.id, hit);
      invalidate();
    };
    const handleWindowUp = () => {
      const wasDragging = isDragging.current;
      stop();
      press.current = null;
      // 끌었다가 처음 자리 근처에서 놓아도 고르기로 치지 않는다
      if (wasDragging) {
        skipNextClick.current = true;
        onMoveEnd(ornament.id);
        invalidate();
        return;
      }
      const spring = scaleSpring.current;
      // 키우기 전에 뗐으면 짧은 클릭이다. 고르기는 onClick이 맡는다
      if (spring.value <= from) return;
      // 뗀 크기로 정하고, 바깥으로 속도를 실어 살짝 넘쳤다가 돌아오게 한다.
      // 최대 크기에 닿아 멈춰 있었어도 똑같이 출렁인다
      skipNextClick.current = true;
      const next = Math.round(spring.value * 100) / 100;
      spring.target = next;
      spring.velocity = next * SCALE_RELEASE_BOUNCE;
      onResize(ornament.id, next);
      invalidate();
    };
    // 브라우저가 누름을 가져가면(스크롤 등) 크기와 자리를 처음대로 돌린다
    const handleWindowCancel = () => {
      const wasDragging = isDragging.current;
      stop();
      press.current = null;
      scaleSpring.current.target = from;
      if (wasDragging) {
        onMove(ornament.id, startHit);
        onMoveEnd(ornament.id);
      }
      invalidate();
    };
    const stop = () => {
      window.removeEventListener("pointermove", handleWindowMove);
      window.removeEventListener("pointerup", handleWindowUp);
      window.removeEventListener("pointercancel", handleWindowCancel);
      if (controls) controls.enabled = true;
      isDragging.current = false;
      domElement.style.cursor = isHovered.current ? "pointer" : "";
      stopPressListening.current = null;
    };
    window.addEventListener("pointermove", handleWindowMove);
    window.addEventListener("pointerup", handleWindowUp);
    window.addEventListener("pointercancel", handleWindowCancel);
    stopPressListening.current = stop;
    invalidate();
  };

  const [x, y, z] = ornament.position;
  const [nx, ny, nz] = ornament.normal;

  return (
    // 이 그룹 기준 좌표가 ornament.position이다. 트리 밖 장식이면 useFrame이 카메라 쪽으로 돌린다
    <group ref={anchorGroupRef}>
      <group
        position={[
          x + nx * STICKER_OFFSET,
          y + ny * STICKER_OFFSET,
          z + nz * STICKER_OFFSET,
        ]}
        quaternion={quaternion}
      >
        {/* 마우스를 올리면 카드 뒤에 옅은 그림자를 깐다 */}
        <mesh ref={shadowRef} position={STICKER_SHADOW_POSITION}>
          <planeGeometry />
          <meshBasicMaterial
            map={shadowTexture}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh
          ref={cardRef}
          castShadow={texture !== null}
          receiveShadow={texture !== null}
          onClick={(event) => {
            // 카드 뒤의 트리에 새 장식이 달리지 않게 여기서 멈춘다
            event.stopPropagation();
            if (event.delta > DRAG_THRESHOLD_PX) return;
            if (skipNextClick.current) {
              skipNextClick.current = false;
              return;
            }
            onSelect(ornament.id);
          }}
          onPointerDown={handlePointerDown}
          onPointerOver={updateHover}
          onPointerMove={updateHover}
          onPointerOut={() => setHovered(false)}
        >
          <planeGeometry />
          {texture ? (
            // 투명한 곳은 그리지 않아 그림 모양대로 가려지고 그림자도 그림 모양으로 진다.
            // alphaToCoverage는 잘린 가장자리를 안티에일리어싱으로 부드럽게 한다
            <meshStandardMaterial
              map={texture}
              alphaTest={0.5}
              alphaToCoverage
              shadowSide={THREE.DoubleSide}
              roughness={0.7}
            />
          ) : (
            // 그리지는 않고 누름·마우스 올림만 받는다. 광선 검사는 재질이 숨어 있어도 걸린다
            <meshBasicMaterial visible={false} />
          )}
        </mesh>
      </group>
    </group>
  );
}

/** 잎·별·받침이 한 덩어리인 트리 모델. 다 받을 때까지 Suspense로 멈춘다 */
function TreeModel({
  modelRef,
  onClick,
  onReady,
}: {
  /** 끌어 옮길 때 잎에 닿는지 보려고 모델을 넘긴다 */
  modelRef: RefObject<THREE.Object3D | null>;
  onClick: (event: ThreeEvent<MouseEvent>) => void;
  onReady: () => void;
}) {
  // meshopt로 압축한 모델이라 디코더를 먼저 붙여야 읽힌다
  const gltf = useLoader(GLTFLoader, TREE_MODEL_URL, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder);
  });

  useLayoutEffect(() => {
    gltf.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
  }, [gltf]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  return (
    <primitive
      ref={modelRef}
      object={gltf.scene}
      position={[0, XMAS_TREE_MODEL_BASE_Y, 0]}
      scale={XMAS_TREE_MODEL_SCALE}
      onClick={onClick}
    />
  );
}

function Tree({
  ornaments,
  selectedId,
  onSpotClick,
  onSelect,
  onOrnamentShown,
  myMemberId,
  onResize,
  onMove,
  onMoveEnd,
  onReady,
  emptyClickRef,
  removeButtonRef,
  overlaysRef,
}: XmasTreeSceneProps & {
  onReady: () => void;
  /** 트리와 장식 밖을 누른 클릭을 받을 함수를 여기에 넣는다(Canvas의 onPointerMissed가 부른다) */
  emptyClickRef: RefObject<((event: MouseEvent) => void) | null>;
  removeButtonRef: RefObject<HTMLDivElement | null>;
  overlaysRef: RefObject<Map<string, HTMLElement>>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const modelRef = useRef<THREE.Object3D>(null);
  const invalidate = useThree((state) => state.invalidate);
  const camera = useThree((state) => state.camera);
  const domElement = useThree((state) => state.gl.domElement);

  const glowTexture = useMemo(
    () =>
      createRadialTexture([
        [0, "rgba(255, 222, 140, 0.75)"],
        [0.35, "rgba(255, 210, 110, 0.28)"],
        [1, "rgba(255, 200, 90, 0)"],
      ]),
    [],
  );
  const groundTexture = useMemo(
    () =>
      createRadialTexture([
        [0, "rgba(60, 30, 20, 0.32)"],
        [0.55, "rgba(60, 30, 20, 0.12)"],
        [1, "rgba(60, 30, 20, 0)"],
      ]),
    [],
  );
  const stickerShadowTexture = useMemo(
    () =>
      createRadialTexture([
        // 마우스를 올렸을 때만 깔리는 그림자라 아주 옅게 둔다
        [0, "rgba(30, 15, 5, 0.16)"],
        [0.55, "rgba(30, 15, 5, 0.06)"],
        [1, "rgba(40, 20, 10, 0)"],
      ]),
    [],
  );

  // 모델은 useLoader 캐시에 남겨 다시 열 때 바로 쓴다. 여기서 만든 텍스처만 정리한다
  useEffect(
    () => () => {
      glowTexture.dispose();
      groundTexture.dispose();
      stickerShadowTexture.dispose();
    },
    [glowTexture, groundTexture, stickerShadowTexture],
  );

  // 장식이 늘거나 고른 장식이 바뀌면 다시 그린다
  useEffect(() => {
    invalidate();
  }, [ornaments, selectedId, invalidate]);

  const handleTreeClick = (event: ThreeEvent<MouseEvent>) => {
    // 가장 가까운 면에만 단다. 멈추지 않으면 뒤에 겹친 면에도 같이 달린다
    event.stopPropagation();
    const group = groupRef.current;
    if (event.delta > DRAG_THRESHOLD_PX || !event.face || !group) return;

    const localPoint = group.worldToLocal(event.point.clone());
    // 모델은 잎·별·받침이 한 덩어리라 높이로 거른다. 별과 받침에는 달지 않는다
    if (
      localPoint.y < XMAS_TREE_FOLIAGE_MIN_Y ||
      localPoint.y > XMAS_TREE_FOLIAGE_MAX_Y
    ) {
      return;
    }
    const normal = treeNormal(localPoint, event.face, event.object, group);
    onSpotClick(
      { position: round3(localPoint), normal: round3(normal), anchor: "tree" },
      event.nativeEvent.clientX,
      event.nativeEvent.clientY,
    );
  };

  // 화면 좌표(clientX·clientY)에 장식을 놓을 자리. 빈 곳 클릭과 끌어 옮기기가 같이 쓴다.
  // allowTree면 잎을 먼저 본다. 잎이 아니면 트리 앞쪽 바닥이나 공중에 두고 카메라 쪽을 보게 한다.
  // 트리 밖 자리는 장식이 카메라 방위각만큼 돌아 있으므로 그만큼 되돌려 저장해서, 트리를 돌려도 화면 그 자리에 남는다
  const placeAt = (
    clientX: number,
    clientY: number,
    allowTree: boolean,
  ): PlaceHit | null => {
    const group = groupRef.current;
    if (!group) return null;
    const rect = domElement.getBoundingClientRect();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(
      new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      ),
      camera,
    );

    // 잎: 모델만 검사한다(장식·별 빛무리·바닥 그림자는 빼고). 별과 받침에 닿으면 트리 밖으로 친다
    const model = modelRef.current;
    if (allowTree && model) {
      const [treeHit] = raycaster.intersectObject(model, true);
      if (treeHit?.face) {
        const localPoint = group.worldToLocal(treeHit.point.clone());
        if (
          localPoint.y >= XMAS_TREE_FOLIAGE_MIN_Y &&
          localPoint.y <= XMAS_TREE_FOLIAGE_MAX_Y
        ) {
          return {
            position: round3(localPoint),
            normal: round3(
              treeNormal(localPoint, treeHit.face, treeHit.object, group),
            ),
            anchor: "tree",
          };
        }
      }
    }

    // 트리 그룹은 돌지 않고 아래로만 내려가 있어서 방향은 월드와 같다
    const cameraPoint = group.worldToLocal(camera.position.clone());
    const normal = new THREE.Vector3(
      cameraPoint.x,
      0,
      cameraPoint.z,
    ).normalize();
    const floorY = XMAS_TREE_MODEL_BASE_Y;
    const azimuth = Math.atan2(normal.x, normal.z);
    const toScreenHit = (point: THREE.Vector3): PlaceHit => ({
      position: round3(point.applyAxisAngle(WORLD_UP, -azimuth)),
      normal: [0, 0, 1],
      anchor: "screen",
    });

    // 트리 앞쪽 바닥이면 그 자리에 세운다. 트리 뒤쪽 바닥은 잎에 가려 안 보이니 공중으로 친다
    const floorWorldY = group.localToWorld(new THREE.Vector3(0, floorY, 0)).y;
    const floorHit = raycaster.ray.intersectPlane(
      new THREE.Plane(WORLD_UP, -floorWorldY),
      new THREE.Vector3(),
    );
    if (floorHit) {
      const floorPoint = group.worldToLocal(floorHit);
      if (
        floorPoint.dot(normal) >= 0 &&
        Math.hypot(floorPoint.x, floorPoint.z) <= FLOOR_MAX_RADIUS
      ) {
        floorPoint.y = floorY + STICKER_SIZE / 2;
        return toScreenHit(floorPoint);
      }
    }

    // 공중: 트리 앞쪽 세로면에서 그 자리에 띄운다
    const airPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      group.localToWorld(normal.clone().multiplyScalar(AIR_PLANE_RADIUS)),
    );
    const airHit = raycaster.ray.intersectPlane(airPlane, new THREE.Vector3());
    if (!airHit) return null;
    const airPoint = group.worldToLocal(airHit);
    airPoint.y = Math.max(airPoint.y, floorY + STICKER_SIZE / 2);
    return toScreenHit(airPoint);
  };

  // 트리와 장식 밖 빈 곳을 누르면 트리 앞쪽 바닥이나 공중에 단다
  const handleEmptyClick = (event: MouseEvent) => {
    const hit = placeAt(event.clientX, event.clientY, false);
    if (hit) onSpotClick(hit, event.clientX, event.clientY);
  };

  useLayoutEffect(() => {
    emptyClickRef.current = handleEmptyClick;
  });

  const renderSticker = (ornament: XmasOrnament) => {
    const props: StickerProps = {
      ornament,
      shadowTexture: stickerShadowTexture,
      removeButtonRef: ornament.id === selectedId ? removeButtonRef : undefined,
      onSelect,
      onShown: onOrnamentShown,
      canEdit: myMemberId !== null && ornament.memberId === myMemberId,
      onResize,
      onMove,
      onMoveEnd,
      placeAt,
    };
    const art = ornament.sticker;
    if (isGiphySticker(art)) {
      return (
        <Sticker
          key={ornament.id}
          {...props}
          texture={null}
          aspect={art.width / art.height}
          overlays={overlaysRef}
        />
      );
    }
    if (isUploadedImage(art)) {
      return (
        <ImageErrorBoundary key={ornament.id}>
          <Suspense fallback={null}>
            <TexturedSticker
              {...props}
              src={art.url}
              aspect={art.width / art.height}
            />
          </Suspense>
        </ImageErrorBoundary>
      );
    }
    return (
      <Suspense key={ornament.id} fallback={null}>
        <TexturedSticker {...props} src={xmasStickerSrc(art)} aspect={1} />
      </Suspense>
    );
  };

  return (
    <group ref={groupRef} position={[0, TREE_OFFSET_Y, 0]}>
      <Suspense fallback={null}>
        <TreeModel
          modelRef={modelRef}
          onClick={handleTreeClick}
          onReady={onReady}
        />
      </Suspense>

      <sprite
        position={[0, XMAS_TREE_STAR_Y, 0]}
        scale={[1.5, 1.5, 1]}
        renderOrder={-1}
      >
        <spriteMaterial
          map={glowTexture}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      <mesh position={[0, -0.315, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.4, 2.4]} />
        <meshBasicMaterial
          map={groundTexture}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 트리 밖 장식도 같은 부모에 둔다. 끌어서 트리와 밖을 오가도 장식을 다시 만들지 않는다 */}
      {ornaments.map(renderSticker)}
    </group>
  );
}

/**
 * 다른 사람이 올린 이미지를 받지 못하면(지워진 파일, 네트워크 오류) 그 장식만 빼고 그린다.
 * 받지 않으면 SceneErrorBoundary까지 올라가 트리 전체가 오류 화면이 된다
 */
class ImageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[xmas-tree] image load failed", error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const SCENE_MESSAGE_CLASS =
  "flex h-full items-center justify-center px-6 text-center text-sm text-[var(--slate-gray)]";

/**
 * 모델이나 스티커 그림을 받지 못하면 useLoader가 오류를 던진다.
 * 여기서 받지 않으면 음료취합 화면 전체가 오류 화면으로 바뀐다
 */
class SceneErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className={SCENE_MESSAGE_CLASS}>
          트리를 불러오지 못했어요. 화면을 새로 고쳐 주세요.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function XmasTreeScene(props: XmasTreeSceneProps) {
  const { ornaments, onSelect, removable, onRemove } = props;
  // 모델(1.3MB)을 받는 동안 빈 화면 대신 자리표시를 덮어 둔다
  const [isModelReady, setIsModelReady] = useState(false);
  const handleModelReady = useCallback(() => setIsModelReady(true), []);
  const emptyClickRef = useRef<((event: MouseEvent) => void) | null>(null);
  const removeButtonRef = useRef<HTMLDivElement>(null);
  const overlaysRef = useRef(new Map<string, HTMLElement>());

  return (
    <SceneErrorBoundary>
      <Canvas
        frameloop="demand"
        // R3F의 기본값(soft)은 three 0.187에서 없어진 PCFSoftShadowMap이라 경고가 뜬다
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ position: [0, 0.6, 8], fov: 34 }}
        // 테마 초록과 빨강이 덜 바래도록 색을 지키는 Neutral 톤 매핑을 쓴다
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.NeutralToneMapping,
        }}
        onPointerMissed={(event) => {
          onSelect(null);
          emptyClickRef.current?.(event);
        }}
        fallback={
          <div className={SCENE_MESSAGE_CLASS}>
            이 브라우저에서는 3D 트리를 보여 줄 수 없어요.
          </div>
        }
      >
        <hemisphereLight args={["#fff4e6", "#3d2a1e", 0.7]} />
        <SceneEnvironment />
        <CameraLight />
        <TreeControls />
        <Tree
          {...props}
          onReady={handleModelReady}
          emptyClickRef={emptyClickRef}
          removeButtonRef={removeButtonRef}
          overlaysRef={overlaysRef}
        />
      </Canvas>
      {/* GIPHY 스티커 그림. 자리와 크기는 장식의 useFrame이 매 프레임 정하고, 누름은 아래 캔버스가 받는다 */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {ornaments.map(({ id, sticker }) =>
          isGiphySticker(sticker) ? (
            // next/image는 그림을 우리 서버로 거쳐 받는데, GIPHY는 그림 중계를 금지한다
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={id}
              ref={(element) => {
                if (!element) return;
                overlaysRef.current.set(id, element);
                return () => {
                  overlaysRef.current.delete(id);
                };
              }}
              src={sticker.url}
              alt={sticker.title}
              // 다른 사람이 단 GIPHY 그림을 받지 못하면 깨진 그림 대신 아무것도 보이지 않게 한다
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
              draggable={false}
              className="absolute left-0 top-0 max-w-none select-none object-contain"
              style={{ visibility: "hidden" }}
            />
          ) : null,
        )}
      </div>
      {removable && (
        // 자리는 고른 장식의 useFrame이 매 프레임 정한다. 자리를 잡기 전에는 숨겨 둔다
        <div
          key={removable.id}
          ref={removeButtonRef}
          className="pointer-events-none absolute left-0 top-0"
          style={{ visibility: "hidden" }}
        >
          {/* 장식 크기는 그대로 두고 버튼만 아래 끝을 축으로 튀어나오게 한다 */}
          <motion.button
            type="button"
            initial={{ opacity: 0, scale: 0.5, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 520, damping: 24 }}
            style={{ transformOrigin: "50% 100%" }}
            onClick={() => onRemove(removable.id)}
            aria-label={`${removable.label} 삭제`}
            className="pointer-events-auto rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] shadow-[0_2px_8px_rgba(0,0,0,0.18)] transition-colors hover:bg-[var(--soft-bone)]"
          >
            삭제
          </motion.button>
        </div>
      )}
      {!isModelReady && (
        <div className="skeleton pointer-events-none absolute inset-0 rounded-[24px]" />
      )}
    </SceneErrorBoundary>
  );
}
