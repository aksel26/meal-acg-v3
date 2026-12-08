"use client";
/* eslint-disable react/no-unknown-property -- args·position 같은 three.js 요소 속성은 R3F가 처리한다 */

import {
  Component,
  Suspense,
  type ReactNode,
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
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  XMAS_TREE_FOLIAGE_MAX_Y,
  XMAS_TREE_FOLIAGE_MIN_Y,
  XMAS_TREE_MODEL_BASE_Y,
  XMAS_TREE_MODEL_SCALE,
  XMAS_TREE_STAR_Y,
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

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();

export interface PlaceHit {
  position: Vec3;
  normal: Vec3;
}

interface XmasTreeSceneProps {
  ornaments: XmasOrnament[];
  selectedId: string | null;
  /** 트리 잎을 누르면 그 자리와 화면 좌표(clientX·clientY)를 알린다 */
  onTreeClick: (hit: PlaceHit, clientX: number, clientY: number) => void;
  onSelect: (id: string | null) => void;
  /** 스티커가 처음 그려질 때 알린다. 그림을 받는 동안에는 아직 보이지 않는다 */
  onOrnamentShown: (id: string) => void;
}

const round3 = (v: THREE.Vector3): Vec3 => [
  Math.round(v.x * 1000) / 1000,
  Math.round(v.y * 1000) / 1000,
  Math.round(v.z * 1000) / 1000,
];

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
    return () => {
      controls.removeEventListener("change", onChange);
      controls.dispose();
    };
  }, [camera, domElement, invalidate]);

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

/**
 * 트리 표면에 붙인 카드. 붙은 쪽(normal)을 바라보며 트리 옆선을 따라 눕는다.
 * 트리와 같이 돌고, 앞을 가리는 가지에 가려지고, 조명을 받아 트리에 그림자를 드리운다
 */
function Sticker({
  ornament,
  isSelected,
  shadowTexture,
  onSelect,
  onShown,
}: {
  ornament: XmasOrnament;
  isSelected: boolean;
  shadowTexture: THREE.Texture;
  onSelect: (id: string) => void;
  onShown: (id: string) => void;
}) {
  const cardRef = useRef<THREE.Mesh>(null);
  const shadowRef =
    useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null);
  const domElement = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const texture = useLoader(
    THREE.TextureLoader,
    xmasStickerSrc(ornament.sticker),
  );
  // 카드 앞면(+Z)이 붙은 쪽을 보게 하고, 위쪽은 하늘을 향하게 해서 그림이 옆으로 기울지 않게 한다
  const quaternion = useMemo(() => {
    const normal = new THREE.Vector3(...ornament.normal).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(normal, ORIGIN, WORLD_UP),
    );
  }, [ornament.normal]);
  const reduceMotion = useMemo(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const bornAt = useRef<number | null>(null);
  const isHovered = useRef(false);
  /** 0이면 평소 모양, 1이면 마우스를 다 올린 모양 */
  const hoverProgress = useRef(0);

  const setHovered = useCallback(
    (value: boolean) => {
      if (isHovered.current === value) return;
      isHovered.current = value;
      domElement.style.cursor = value ? "pointer" : "";
      invalidate();
    },
    [domElement, invalidate],
  );

  // 마우스를 올린 채로 스티커를 떼면 손가락 커서가 남지 않게 되돌린다
  useEffect(() => () => setHovered(false), [setHovered]);

  useFrame((_, delta) => {
    const card = cardRef.current;
    const shadow = shadowRef.current;
    if (!card || !shadow) return;

    const now = performance.now();
    if (bornAt.current === null) {
      bornAt.current = now;
      onShown(ornament.id);
    }
    const progress = reduceMotion
      ? 1
      : Math.min(1, (now - bornAt.current) / STICKER_POP_MS);

    const target = isHovered.current ? 1 : 0;
    // demand 모드에서는 쉬었다가 그리는 첫 프레임의 delta가 크다. 한 번에 건너뛰지 않게 막는다
    const step = reduceMotion
      ? 1
      : Math.min(1, Math.min(delta, 1 / 30) * STICKER_HOVER_SPEED);
    hoverProgress.current += (target - hoverProgress.current) * step;
    if (Math.abs(target - hoverProgress.current) < 0.01) {
      hoverProgress.current = target;
    }
    const hover = hoverProgress.current;

    const size =
      (isSelected ? STICKER_SIZE * 1.3 : STICKER_SIZE) *
      easeOutBack(progress) *
      (1 + (STICKER_HOVER_SCALE - 1) * hover);
    // 크기가 0이면 행렬을 뒤집을 수 없어 광선 검사가 깨진다
    const safeSize = Math.max(size, 0.001);
    card.scale.set(safeSize, safeSize, 1);
    shadow.visible = hover > 0;
    shadow.scale.set(
      safeSize * STICKER_SHADOW_SCALE,
      safeSize * STICKER_SHADOW_SCALE,
      1,
    );
    shadow.material.opacity = hover;
    if (progress < 1 || hover !== target) invalidate();
  });

  useLayoutEffect(() => {
    if (texture.colorSpace === THREE.SRGBColorSpace) return;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }, [texture]);

  // 가지나 다른 장식에 가려진 곳에서는 올린 것으로 치지 않는다.
  // 가려진 카드도 광선에는 걸리므로 맨 앞에 걸린 것이 이 카드인지 본다
  const updateHover = (event: ThreeEvent<PointerEvent>) => {
    const isFront = event.intersections[0]?.object === event.object;
    if (isFront) event.stopPropagation();
    setHovered(isFront);
  };

  const [x, y, z] = ornament.position;
  const [nx, ny, nz] = ornament.normal;

  return (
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
        castShadow
        receiveShadow
        onClick={(event) => {
          // 카드 뒤의 트리에 새 장식이 달리지 않게 여기서 멈춘다
          event.stopPropagation();
          if (event.delta > DRAG_THRESHOLD_PX) return;
          onSelect(ornament.id);
        }}
        onPointerOver={updateHover}
        onPointerMove={updateHover}
        onPointerOut={() => setHovered(false)}
      >
        <planeGeometry />
        {/* 투명한 곳은 그리지 않아 그림 모양대로 가려지고 그림자도 그림 모양으로 진다.
            alphaToCoverage는 잘린 가장자리를 안티에일리어싱으로 부드럽게 한다 */}
        <meshStandardMaterial
          map={texture}
          alphaTest={0.5}
          alphaToCoverage
          shadowSide={THREE.DoubleSide}
          roughness={0.7}
        />
      </mesh>
    </group>
  );
}

/** 잎·별·받침이 한 덩어리인 트리 모델. 다 받을 때까지 Suspense로 멈춘다 */
function TreeModel({
  onClick,
  onReady,
}: {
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
  onTreeClick,
  onSelect,
  onOrnamentShown,
  onReady,
}: XmasTreeSceneProps & { onReady: () => void }) {
  const groupRef = useRef<THREE.Group>(null);
  const invalidate = useThree((state) => state.invalidate);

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
        [0, "rgba(30, 15, 5, 0.45)"],
        [0.55, "rgba(30, 15, 5, 0.2)"],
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
    // 처진 가지의 면 방향은 옆이나 아래를 향할 때가 많다. 스티커가 엉뚱한 쪽으로 뜨거나
    // 돌릴 때 깜빡이지 않도록 줄기에서 바깥으로 향하는 방향을 쓴다
    const radial = Math.hypot(localPoint.x, localPoint.z);
    const normal =
      radial > 0.05
        ? new THREE.Vector3(
            localPoint.x / radial,
            STICKER_NORMAL_LIFT,
            localPoint.z / radial,
          ).normalize()
        : event.face.normal
            .clone()
            .transformDirection(event.object.matrixWorld)
            .transformDirection(group.matrixWorld.clone().invert());
    onTreeClick(
      { position: round3(localPoint), normal: round3(normal) },
      event.nativeEvent.clientX,
      event.nativeEvent.clientY,
    );
  };

  return (
    <group ref={groupRef} position={[0, TREE_OFFSET_Y, 0]}>
      <Suspense fallback={null}>
        <TreeModel onClick={handleTreeClick} onReady={onReady} />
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

      {ornaments.map((ornament) => (
        <Suspense key={ornament.id} fallback={null}>
          <Sticker
            ornament={ornament}
            isSelected={ornament.id === selectedId}
            shadowTexture={stickerShadowTexture}
            onSelect={onSelect}
            onShown={onOrnamentShown}
          />
        </Suspense>
      ))}
    </group>
  );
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
  const { onSelect } = props;
  // 모델(1.3MB)을 받는 동안 빈 화면 대신 자리표시를 덮어 둔다
  const [isModelReady, setIsModelReady] = useState(false);
  const handleModelReady = useCallback(() => setIsModelReady(true), []);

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
        onPointerMissed={() => onSelect(null)}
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
        <Tree {...props} onReady={handleModelReady} />
      </Canvas>
      {!isModelReady && (
        <div className="skeleton pointer-events-none absolute inset-0 rounded-[24px]" />
      )}
    </SceneErrorBoundary>
  );
}
