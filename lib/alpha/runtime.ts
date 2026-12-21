import { type AlphaTool, spawnToolObject } from './builders';
import { type AlphaGame, type GameInputState, createInputState } from './game';
import { Vec2 } from './math';
import { CanvasRenderer2D, DEFAULT_DEBUG_OPTIONS, type PointerDragVisual } from './renderer';
import type { RigidBody } from './rigidBody';
import type { SoftNode } from './softBody';
import type { DebugRenderOptions, SimulationMetrics } from './types';
import { World } from './world';

export interface AlphaRuntimeOptions {
  /** Initial simulation world. */
  world: World;
  /** Optional playable game controller attached to the world. */
  game?: AlphaGame | null;
  /** Logical simulation width in pixels (default 900). */
  width?: number;
  /** Logical simulation height in pixels (default 540). */
  height?: number;
  /** Start running immediately on mount (default true). */
  autoPlay?: boolean;
  /** Initial active interaction tool (default 'drag'). */
  tool?: AlphaTool;
  /** Initial debug rendering overlay flags. */
  debugOptions?: Partial<DebugRenderOptions>;
  /** Optional factory called when `reset()` is invoked with no active game. */
  onReset?: () => { world: World; game?: AlphaGame | null } | World | void;
  /** Optional metrics callback invoked ~10 times per second while playing. */
  onMetrics?: (metrics: SimulationMetrics) => void;
  /** Allow interactive spring-tether dragging when tool === 'drag' (default true). */
  enableDrag?: boolean;
  /** Attach keyboard & blur listeners on `window` (default true). */
  bindKeyboard?: boolean;
}

export interface AlphaRuntimeHandle {
  readonly canvas: HTMLCanvasElement;
  getWorld: () => World;
  getGame: () => AlphaGame | null;
  getMetrics: () => SimulationMetrics;
  isPlaying: () => boolean;
  play: () => void;
  pause: () => void;
  togglePlay: () => boolean;
  step: (dt?: number) => void;
  reset: () => void;
  setTimeScale: (scale: number) => void;
  getTimeScale: () => number;
  setTool: (tool: AlphaTool) => void;
  getTool: () => AlphaTool;
  spawnAt: (tool: Exclude<AlphaTool, 'drag'>, point: { x: number; y: number }) => unknown;
  setDebugOptions: (partial: Partial<DebugRenderOptions>) => DebugRenderOptions;
  getDebugOptions: () => DebugRenderOptions;
  setScene: (world: World, game?: AlphaGame | null) => void;
  destroy: () => void;
}

/**
 * Mounts an Alpha 2D physics simulation (and optional AlphaGame) onto any standard HTMLCanvasElement.
 * Works identically inside React or completely standalone in vanilla JS/TS, Vite, Electron, or WebViews.
 */
export function mountAlpha(
  canvas: HTMLCanvasElement,
  options: AlphaRuntimeOptions
): AlphaRuntimeHandle {
  const logicalWidth = options.width ?? 900;
  const logicalHeight = options.height ?? 540;
  const enableDrag = options.enableDrag ?? true;
  const bindKeyboard = options.bindKeyboard ?? true;

  let currentWorld: World = options.world;
  let currentGame: AlphaGame | null = options.game ?? null;
  let playing = options.autoPlay ?? true;
  let activeTool: AlphaTool = options.tool ?? 'drag';
  let debugOptions: DebugRenderOptions = {
    ...DEFAULT_DEBUG_OPTIONS,
    ...(options.debugOptions ?? {}),
  };

  let destroyed = false;
  let rafId = 0;
  let lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let uiTimer = 0;

  const renderer = new CanvasRenderer2D();
  const input: GameInputState = createInputState();

  let dragTarget:
    | { kind: 'rigid'; body: RigidBody; localAnchor: Vec2; pointerWorld: Vec2 }
    | { kind: 'soft'; node: SoftNode; pointerWorld: Vec2 }
    | null = null;

  const clearInputTransient = () => {
    dragTarget = null;
    input.keysPressed.clear();
    input.keysReleased.clear();
    input.pointerJustPressed = false;
    input.pointerJustReleased = false;
  };

  const toWorldPoint = (clientX: number, clientY: number): Vec2 => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return Vec2.zero();
    const x = ((clientX - rect.left) / rect.width) * logicalWidth;
    const y = ((clientY - rect.top) / rect.height) * logicalHeight;
    return new Vec2(x, y);
  };

  const emitMetrics = () => {
    if (options.onMetrics) {
      options.onMetrics(currentWorld.getMetrics());
    }
  };

  const isTextEditorFocused = (): boolean => {
    if (typeof document === 'undefined') return false;
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === canvas) return false;
    const tag = el.tagName.toLowerCase();
    return (
      tag === 'textarea' ||
      tag === 'input' ||
      tag === 'select' ||
      el.isContentEditable
    );
  };

  const isGameKey = (e: KeyboardEvent): boolean =>
    e.key === ' ' ||
    e.code === 'Space' ||
    e.key === 'ArrowUp' ||
    e.key === 'ArrowDown' ||
    e.key === 'ArrowLeft' ||
    e.key === 'ArrowRight';

  const handleKeyDown = (e: KeyboardEvent) => {
    if (isTextEditorFocused()) return;
    const canvasFocused = document.activeElement === canvas;
    if (isGameKey(e) && (currentGame || canvasFocused)) {
      e.preventDefault();
    }

    const wasAlreadyDown =
      input.keysDown.has(e.key) || (e.code ? input.keysDown.has(e.code) : false);
    input.keysDown.add(e.key);
    if (e.code) input.keysDown.add(e.code);

    if (!e.repeat && !wasAlreadyDown) {
      input.keysPressed.add(e.key);
      if (e.code) input.keysPressed.add(e.code);
    }

    if (currentGame) {
      currentGame.dispatchKeyDown(e.key, e.code, e.repeat, input);
    }
  };

  const handleKeyUp = (e: KeyboardEvent) => {
    input.keysDown.delete(e.key);
    input.keysDown.delete(e.key.toLowerCase());
    if (e.code) {
      input.keysDown.delete(e.code);
      input.keysDown.delete(e.code.toLowerCase());
    }
    input.keysReleased.add(e.key);
    if (e.code) input.keysReleased.add(e.code);

    if (currentGame && !isTextEditorFocused()) {
      currentGame.dispatchKeyUp(e.key, e.code, input);
    }
  };

  const handleWindowBlur = () => {
    input.keysDown.clear();
    input.keysPressed.clear();
    input.pointerDown = false;
    input.touches = [];
    dragTarget = null;
  };

  const handleInteractionDown = (pt: Vec2, button: number, pointerType: string) => {
    input.pointer.copy(pt);
    input.pointerDown = true;
    input.pointerJustPressed = true;

    if (typeof canvas.focus === 'function') {
      canvas.focus({ preventScroll: true });
    }

    if (currentGame) {
      currentGame.dispatchPointerDown(pt, button, pointerType, input);
    }

    if (activeTool === 'drag') {
      if (!enableDrag) return;
      if (currentGame && currentGame.status !== 'paused') {
        const hits = currentWorld.queryPoint(pt);
        const optInHit = hits.find((b) => !b.isStatic && b.userData?.draggable === true);
        if (!optInHit) return;
        dragTarget = {
          kind: 'rigid',
          body: optInHit,
          localAnchor: optInHit.worldToLocal(pt),
          pointerWorld: pt,
        };
        return;
      }

      const hits = currentWorld.queryPoint(pt);
      const dynamicHit = hits.find((b) => !b.isStatic) ?? hits[0];
      if (dynamicHit && !dynamicHit.isStatic) {
        dynamicHit.wakeUp();
        dragTarget = {
          kind: 'rigid',
          body: dynamicHit,
          localAnchor: dynamicHit.worldToLocal(pt),
          pointerWorld: pt,
        };
        return;
      }

      const softHit = currentWorld.querySoftNode(pt, 24);
      if (softHit && !softHit.node.pinned) {
        dragTarget = {
          kind: 'soft',
          node: softHit.node,
          pointerWorld: pt,
        };
      }
      return;
    }

    spawnToolObject(currentWorld, activeTool, pt);
    emitMetrics();
  };

  const handleInteractionMove = (pt: Vec2, pointerType: string) => {
    input.pointer.copy(pt);
    if (dragTarget) {
      dragTarget.pointerWorld = pt;
    }
    if (currentGame) {
      currentGame.dispatchPointerMove(pt, pointerType, input);
    }
  };

  const handleInteractionUp = (pt: Vec2, button: number, pointerType: string) => {
    input.pointer.copy(pt);
    input.pointerDown = false;
    input.pointerJustReleased = true;
    dragTarget = null;
    if (currentGame) {
      currentGame.dispatchPointerUp(pt, button, pointerType, input);
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const pt = toWorldPoint(e.clientX, e.clientY);
    handleInteractionDown(pt, e.button, e.pointerType || 'mouse');
    if (dragTarget && typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const pt = toWorldPoint(e.clientX, e.clientY);
    handleInteractionMove(pt, e.pointerType || 'mouse');
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const pt = toWorldPoint(e.clientX, e.clientY);
    handleInteractionUp(pt, e.button, e.pointerType || 'mouse');
    if (typeof canvas.hasPointerCapture === 'function' && canvas.hasPointerCapture(e.pointerId)) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }
  };

  const syncTouches = (touchList: TouchList) => {
    const pts: Array<{ id: number; position: Vec2 }> = [];
    for (let i = 0; i < touchList.length; i++) {
      const t = touchList.item(i);
      if (t) {
        pts.push({ id: t.identifier, position: toWorldPoint(t.clientX, t.clientY) });
      }
    }
    input.touches = pts;
  };

  const onTouchStart = (e: TouchEvent) => {
    e.preventDefault();
    syncTouches(e.touches);
    const first = e.changedTouches.item(0);
    if (!first) return;
    handleInteractionDown(toWorldPoint(first.clientX, first.clientY), 0, 'touch');
  };

  const onTouchMove = (e: TouchEvent) => {
    e.preventDefault();
    syncTouches(e.touches);
    const first = e.changedTouches.item(0) ?? e.touches.item(0);
    if (!first) return;
    handleInteractionMove(toWorldPoint(first.clientX, first.clientY), 'touch');
  };

  const onTouchEnd = (e: TouchEvent) => {
    e.preventDefault();
    syncTouches(e.touches);
    const first = e.changedTouches.item(0);
    const pt = first ? toWorldPoint(first.clientX, first.clientY) : input.pointer.clone();
    if (e.touches.length === 0) {
      handleInteractionUp(pt, 0, 'touch');
    }
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && !document.hidden) {
      lastTime = performance.now();
      currentWorld.resetAccumulator();
    }
  };

  const applyDragForce = () => {
    if (!dragTarget) return;
    if (dragTarget.kind === 'rigid') {
      if (!currentWorld.rigidBodies.includes(dragTarget.body) || dragTarget.body.isStatic) {
        dragTarget = null;
        return;
      }
      dragTarget.body.wakeUp();
      const worldAnchor = dragTarget.body.localToWorld(dragTarget.localAnchor);
      const rawDiff = Vec2.sub(dragTarget.pointerWorld, worldAnchor);
      const diffLen = rawDiff.len();
      const maxStretch = 220;
      const diff =
        diffLen > maxStretch && diffLen > 1e-6
          ? Vec2.scale(rawDiff, maxStretch / diffLen)
          : rawDiff;
      const velAtAnchor = new Vec2(
        dragTarget.body.velocity.x -
          dragTarget.body.angularVelocity * (worldAnchor.y - dragTarget.body.position.y),
        dragTarget.body.velocity.y +
          dragTarget.body.angularVelocity * (worldAnchor.x - dragTarget.body.position.x)
      );
      const effMass = Math.max(0.25, dragTarget.body.mass);
      const springF = Vec2.scale(diff, effMass * 55).sub(Vec2.scale(velAtAnchor, effMass * 10));
      const maxDragForce = Math.max(800, effMass * 2200);
      const fLen = springF.len();
      if (Number.isFinite(fLen) && fLen > 0) {
        if (fLen > maxDragForce) {
          springF.scale(maxDragForce / fLen);
        }
        dragTarget.body.applyForce(springF, worldAnchor);
      }
      if (Math.abs(dragTarget.body.angularVelocity) > 10) {
        dragTarget.body.angularVelocity *= 0.92;
      }
    } else if (dragTarget.kind === 'soft' && !dragTarget.node.pinned) {
      const diff = Vec2.sub(dragTarget.pointerWorld, dragTarget.node.position);
      const fx = (diff.x * 220 - dragTarget.node.velocity.x * 18) * dragTarget.node.mass;
      const fy = (diff.y * 220 - dragTarget.node.velocity.y * 18) * dragTarget.node.mass;
      if (Number.isFinite(fx) && Number.isFinite(fy)) {
        dragTarget.node.force.x += Math.max(-4000, Math.min(4000, fx));
        dragTarget.node.force.y += Math.max(-4000, Math.min(4000, fy));
      }
    }
  };

  const renderFrame = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const targetW = Math.round(logicalWidth * dpr);
    const targetH = Math.round(logicalHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    let dragVisual: PointerDragVisual | null = null;
    if (dragTarget?.kind === 'rigid' && currentWorld.rigidBodies.includes(dragTarget.body)) {
      const anchorWorld = dragTarget.body.localToWorld(dragTarget.localAnchor);
      if (Number.isFinite(anchorWorld.x) && Number.isFinite(anchorWorld.y)) {
        dragVisual = { anchorWorld, targetWorld: dragTarget.pointerWorld };
      }
    } else if (dragTarget?.kind === 'soft') {
      if (
        Number.isFinite(dragTarget.node.position.x) &&
        Number.isFinite(dragTarget.node.position.y)
      ) {
        dragVisual = { anchorWorld: dragTarget.node.position, targetWorld: dragTarget.pointerWorld };
      }
    }

    renderer.render(
      ctx,
      currentWorld,
      logicalWidth,
      logicalHeight,
      debugOptions,
      dragVisual,
      currentGame,
      playing ? currentWorld.interpolationAlpha : 1
    );
    ctx.restore();
  };

  const frame = (now: number) => {
    if (destroyed) return;
    const elapsed = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;

    if (playing) {
      currentWorld.update(elapsed, (stepDt) => {
        applyDragForce();
        if (currentGame) {
          currentGame.update(stepDt, input);
        }
      });
    }

    renderFrame();

    if (playing) {
      uiTimer += Math.min(0.1, elapsed);
      if (uiTimer >= 0.1) {
        uiTimer = 0;
        emitMetrics();
      }
    } else {
      uiTimer = 0;
    }

    rafId = requestAnimationFrame(frame);
  };

  // Attach DOM listeners
  if (!canvas.hasAttribute('tabindex')) {
    canvas.tabIndex = 0;
  }
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('touchstart', onTouchStart, { passive: false });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: false });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });

  if (bindKeyboard && typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleWindowBlur);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  emitMetrics();
  rafId = requestAnimationFrame(frame);

  return {
    canvas,
    getWorld: () => currentWorld,
    getGame: () => currentGame,
    getMetrics: () => currentWorld.getMetrics(),
    isPlaying: () => playing,
    play: () => {
      playing = true;
      lastTime = performance.now();
      currentWorld.resetAccumulator();
    },
    pause: () => {
      playing = false;
    },
    togglePlay: () => {
      playing = !playing;
      if (playing) {
        lastTime = performance.now();
        currentWorld.resetAccumulator();
      }
      return playing;
    },
    step: (dt: number = 1 / 60) => {
      if (currentGame) currentGame.update(dt, input);
      currentWorld.step(dt);
      renderFrame();
      emitMetrics();
    },
    reset: () => {
      clearInputTransient();
      if (currentGame) {
        currentGame.reset();
        emitMetrics();
        return;
      }
      if (options.onReset) {
        const res = options.onReset();
        if (res instanceof World) {
          currentWorld = res;
          currentGame = null;
        } else if (res && typeof res === 'object' && 'world' in res) {
          currentWorld = res.world;
          currentGame = res.game ?? null;
        }
        emitMetrics();
      }
    },
    setTimeScale: (scale: number) => {
      currentWorld.setTimeScale(scale);
    },
    getTimeScale: () => currentWorld.timeScale,
    setTool: (tool: AlphaTool) => {
      activeTool = tool;
      canvas.style.cursor = tool === 'drag' ? 'grab' : 'crosshair';
    },
    getTool: () => activeTool,
    spawnAt: (tool, point) => {
      const result = spawnToolObject(currentWorld, tool, point);
      emitMetrics();
      return result;
    },
    setDebugOptions: (partial) => {
      debugOptions = { ...debugOptions, ...partial };
      return { ...debugOptions };
    },
    getDebugOptions: () => ({ ...debugOptions }),
    setScene: (nextWorld, nextGame = null) => {
      clearInputTransient();
      currentWorld = nextWorld;
      currentGame = nextGame;
      lastTime = performance.now();
      emitMetrics();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      if (bindKeyboard && typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown, { capture: true });
        window.removeEventListener('keyup', handleKeyUp, { capture: true });
        window.removeEventListener('blur', handleWindowBlur);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    },
  };
}
