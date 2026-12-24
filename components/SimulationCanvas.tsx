'use client';

import React, { useEffect, useRef } from 'react';
import {
  AlphaGame,
  CanvasRenderer2D,
  DebugRenderOptions,
  GameInputState,
  RigidBody,
  SoftNode,
  Vec2,
  World,
  computeViewportTransform,
  createChain,
  createInputState,
  createRagdoll,
  createRegularPolygonVertices,
  createSpinner,
  ensureWorldCompatibility,
  getSafePhysicsBounds,
  getSafeSizePercent,
  getSafeWorldMode,
} from '@/lib/alpha';

export type CanvasTool =
  | 'drag'
  | 'explode'
  | 'box'
  | 'circle'
  | 'capsule'
  | 'polygon'
  | 'chain'
  | 'ragdoll'
  | 'spinner'
  | 'soft_blob'
  | 'soft_grid'
  | 'vortex'
  | 'particles';

export type SceneOverlayComponentProps = {
  world: World;
  game: AlphaGame | null;
};

export type SceneOverlayUI =
  | React.ReactNode
  | React.ComponentType<SceneOverlayComponentProps>
  | HTMLElement
  | string
  | null;

class OverlayErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey: unknown },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode; resetKey: unknown }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error): void {
    console.error('[Alpha UI Overlay]', error);
  }

  componentDidUpdate(prevProps: { resetKey: unknown }): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="pointer-events-auto m-3 max-w-md rounded border border-rose-500/60 bg-slate-950/90 px-3 py-2 text-xs text-rose-200 shadow-lg">
          <div className="font-semibold text-rose-300">UI Overlay Error</div>
          <div className="mt-1 font-mono text-[11px]">{this.state.error.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

function isHTMLElementValue(val: unknown): val is HTMLElement {
  return typeof HTMLElement !== 'undefined' && val instanceof HTMLElement;
}

function computeStageLayout(
  bounds: { width: number; height: number },
  sizePct: number,
  mode: 'landscape' | 'portrait'
) {
  const rawW = Math.max(80, bounds.width);
  const rawH = Math.max(80, bounds.height);
  const scale = sizePct / 100;
  if (mode === 'portrait') {
    const aspectW = rawW <= rawH ? rawW : rawH;
    const aspectH = rawW <= rawH ? rawH : rawW;
    return {
      mode,
      aspectRatio: `${aspectW} / ${aspectH}`,
      containerWidth: 'auto',
      containerHeight: `calc(min(68vh, 620px) * ${scale})`,
      containerAspectRatio: `${aspectW} / ${aspectH}`,
      canvasHeight: '100%',
    };
  }
  return {
    mode,
    aspectRatio: `${rawW} / ${rawH}`,
    containerWidth: `${sizePct}%`,
    containerHeight: 'auto',
    containerAspectRatio: '',
    canvasHeight: 'auto',
  };
}

interface SimulationCanvasProps {
  world: World;
  game: AlphaGame | null;
  overlayUI?: SceneOverlayUI;
  isPlaying: boolean;
  tool: CanvasTool;
  debugOptions: DebugRenderOptions;
  stepTrigger: number;
  onMetricsUpdate: () => void;
}

export default function SimulationCanvas({
  world,
  game,
  overlayUI = null,
  isPlaying,
  tool,
  debugOptions,
  stepTrigger,
  onMetricsUpdate,
}: SimulationCanvasProps) {
  ensureWorldCompatibility(world);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const domOverlayHostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<CanvasRenderer2D | null>(null);
  const inputStateRef = useRef<GameInputState | null>(null);
  const [worldOverlayVersion, setWorldOverlayVersion] = React.useState(0);
  const dragTargetRef = useRef<
    | { kind: 'rigid'; body: RigidBody; localAnchor: Vec2; pointerWorld: Vec2 }
    | { kind: 'soft'; node: SoftNode; pointerWorld: Vec2 }
    | null
  >(null);

  const worldRef = useRef(world);
  const gameRef = useRef(game);
  const isPlayingRef = useRef(isPlaying);
  const toolRef = useRef(tool);
  const debugRef = useRef(debugOptions);
  const onMetricsRef = useRef(onMetricsUpdate);

  useEffect(() => {
    ensureWorldCompatibility(world);
    worldRef.current = world;
    gameRef.current = game;
    isPlayingRef.current = isPlaying;
    toolRef.current = tool;
    debugRef.current = debugOptions;
    onMetricsRef.current = onMetricsUpdate;
  }, [world, game, isPlaying, tool, debugOptions, onMetricsUpdate]);

  // Clear drag/input and auto-focus canvas whenever world or game switches
  useEffect(() => {
    dragTargetRef.current = null;
    const input = inputStateRef.current;
    if (input) {
      input.keysPressed.clear();
      input.keysReleased.clear();
      input.pointerJustPressed = false;
      input.pointerJustReleased = false;
    }
    if (game) {
      canvasRef.current?.focus({ preventScroll: true });
    }
  }, [world, game]);

  // Re-sync HTML5 overlays mounted via world.mountHTML(...)
  useEffect(() => {
    if (typeof world.onHTMLOverlayChange !== 'function') return;
    return world.onHTMLOverlayChange(() => {
      setWorldOverlayVersion((v) => v + 1);
    });
  }, [world]);

  // Mount native HTMLElement / HTML string overlays inside the exact same output window
  useEffect(() => {
    const host = domOverlayHostRef.current;
    if (!host) return;
    host.innerHTML = '';

    const appended: Node[] = [];
    const appendItem = (item: unknown) => {
      if (isHTMLElementValue(item)) {
        host.appendChild(item);
        appended.push(item);
      } else if (typeof item === 'string' && item.trim().length > 0) {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = item;
        while (wrapper.firstChild) {
          const child = wrapper.firstChild;
          host.appendChild(child);
          appended.push(child);
        }
      }
    };

    const worldItems =
      typeof world.getHTMLOverlays === 'function' ? world.getHTMLOverlays() : [];
    for (const item of worldItems) {
      appendItem(item);
    }

    if (isHTMLElementValue(overlayUI) || typeof overlayUI === 'string') {
      appendItem(overlayUI);
    }

    return () => {
      for (const node of appended) {
        if (node.parentNode === host) {
          host.removeChild(node);
        }
      }
    };
  }, [world, overlayUI, worldOverlayVersion]);

  // Handle single-step trigger when paused
  useEffect(() => {
    if (stepTrigger === 0) return;
    const w = worldRef.current;
    const g = gameRef.current;
    const input = inputStateRef.current;
    if (g && input) g.update(1 / 60, input);
    w.step(1 / 60);
    onMetricsRef.current();
  }, [stepTrigger]);

  const toWorldPoint = (clientX: number, clientY: number): Vec2 => {
    const canvas = canvasRef.current;
    if (!canvas) return Vec2.zero();
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return Vec2.zero();
    const viewW = canvas.clientWidth || rect.width;
    const viewH = canvas.clientHeight || rect.height;
    const canvasX = ((clientX - rect.left) / rect.width) * viewW;
    const canvasY = ((clientY - rect.top) / rect.height) * viewH;
    const xform = computeViewportTransform(viewW, viewH, getSafePhysicsBounds(worldRef.current));
    return new Vec2(
      (canvasX - xform.offsetX) / Math.max(1e-6, xform.scale),
      (canvasY - xform.offsetY) / Math.max(1e-6, xform.scale)
    );
  };

  // Keyboard listeners (capture phase) for Mini Games & canvas controls
  useEffect(() => {
    if (!inputStateRef.current) {
      inputStateRef.current = createInputState();
    }
    const input = inputStateRef.current;

    const isTextEditorFocused = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === canvasRef.current) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === 'textarea' ||
        tag === 'input' ||
        tag === 'select' ||
        el.isContentEditable ||
        Boolean(el.closest('.cm-editor, .monaco-editor'))
      );
    };

    const isGameKey = (e: KeyboardEvent) =>
      e.key === ' ' ||
      e.code === 'Space' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextEditorFocused()) return;

      const g = gameRef.current;
      const canvasFocused = document.activeElement === canvasRef.current;

      if (isGameKey(e) && (g || canvasFocused)) {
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

      if (g) {
        g.dispatchKeyDown(e.key, e.code, e.repeat, input);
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

      const g = gameRef.current;
      if (g && !isTextEditorFocused()) {
        g.dispatchKeyUp(e.key, e.code, input);
      }
    };

    const handleWindowBlur = () => {
      input.keysDown.clear();
      input.keysPressed.clear();
      input.pointerDown = false;
      input.touches = [];
      dragTargetRef.current = null;
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, []);

  const handleInteractionDown = (pt: Vec2, button: number, pointerType: string) => {
    const input = inputStateRef.current;
    if (input) {
      input.pointer.copy(pt);
      input.pointerDown = true;
      input.pointerJustPressed = true;
    }

    const w = worldRef.current;
    const g = gameRef.current;
    const activeTool = toolRef.current;

    // Focus canvas so subsequent Space/Arrow keystrokes go straight to the simulation
    canvasRef.current?.focus({ preventScroll: true });

    // Always notify AlphaGame listeners immediately (zero frame lag on quick taps)
    if (g && input) {
      g.dispatchPointerDown(pt, button, pointerType, input);
    }

    if (activeTool === 'drag') {
      // Do not hijack taps inside playable games unless the body opts into dragging
      if (g && g.status !== 'paused') {
        const hits = w.queryPoint(pt);
        const optInHit = hits.find((b) => !b.isStatic && b.userData?.draggable === true);
        if (!optInHit) return;
        dragTargetRef.current = {
          kind: 'rigid',
          body: optInHit,
          localAnchor: optInHit.worldToLocal(pt),
          pointerWorld: pt,
        };
        return;
      }

      const hits = w.queryPoint(pt);
      const dynamicHit = hits.find((b) => !b.isStatic) ?? hits[0];
      if (dynamicHit && !dynamicHit.isStatic) {
        dynamicHit.wakeUp();
        dragTargetRef.current = {
          kind: 'rigid',
          body: dynamicHit,
          localAnchor: dynamicHit.worldToLocal(pt),
          pointerWorld: pt,
        };
        return;
      }

      const softHit = w.querySoftNode(pt, 24);
      if (softHit && !softHit.node.pinned) {
        dragTargetRef.current = {
          kind: 'soft',
          node: softHit.node,
          pointerWorld: pt,
        };
      }
      return;
    }

    const targetWindow = w.windows.find((win) => win.containsPoint(pt));
    const windowId = targetWindow?.id;

    if (activeTool === 'explode') {
      w.explode(pt, 220, 1450, true);
    } else if (activeTool === 'box') {
      w.addRigidBody({
        shape: 'box',
        position: pt,
        width: 44 + Math.random() * 18,
        height: 44 + Math.random() * 18,
        restitution: 0.3,
        friction: 0.4,
        color: '#38BDF8',
        windowId,
      });
    } else if (activeTool === 'circle') {
      w.addRigidBody({
        shape: 'circle',
        position: pt,
        radius: 18 + Math.random() * 10,
        restitution: 0.55,
        friction: 0.3,
        color: '#818CF8',
        windowId,
      });
    } else if (activeTool === 'capsule') {
      w.addRigidBody({
        shape: 'capsule',
        position: pt,
        length: 40,
        radius: 13,
        angle: (Math.random() - 0.5) * 0.8,
        restitution: 0.35,
        friction: 0.4,
        color: '#F472B6',
        windowId,
      });
    } else if (activeTool === 'polygon') {
      const sides = 5 + Math.floor(Math.random() * 3);
      w.addRigidBody({
        shape: 'polygon',
        position: pt,
        vertices: createRegularPolygonVertices(sides, 26),
        restitution: 0.35,
        friction: 0.4,
        color: '#34D399',
        windowId,
      });
    } else if (activeTool === 'chain') {
      createChain(w, {
        startPoint: pt,
        linkCount: 6,
        linkLength: 24,
        linkRadius: 6,
        shape: 'capsule',
        pinStart: true,
        color: '#CBD5E1',
        windowId,
      });
    } else if (activeTool === 'ragdoll') {
      createRagdoll(w, {
        position: pt,
        scale: 72,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
        windowId,
      });
    } else if (activeTool === 'spinner') {
      createSpinner(w, {
        position: pt,
        length: 145,
        thickness: 14,
        motorSpeed: 4.0,
        windowId,
      });
    } else if (activeTool === 'soft_blob') {
      w.addSoftBody({
        mode: 'blob',
        position: pt,
        radius: 40,
        segments: 16,
        pressure: 210,
        stiffness: 440,
        damping: 7,
        color: '#F59E0B',
        strokeColor: '#FDE68A',
        windowId,
      });
    } else if (activeTool === 'soft_grid') {
      w.addSoftBody({
        mode: 'grid',
        position: pt,
        cols: 4,
        rows: 4,
        spacing: 22,
        stiffness: 480,
        damping: 7,
        color: '#10B981',
        strokeColor: '#6EE7B7',
        windowId,
      });
    } else if (activeTool === 'vortex') {
      w.addForceField({
        label: 'User Vortex',
        type: 'vortex',
        position: pt,
        radius: 150,
        strength: 220,
        falloff: 1,
      });
    } else if (activeTool === 'particles') {
      w.particles.spawnBurst(pt, 28, {
        speedMin: 40,
        speedMax: 220,
        radius: 4.5,
        color: '#38BDF8',
      });
    }

    onMetricsRef.current();
  };

  const handleInteractionMove = (pt: Vec2, pointerType: string) => {
    const input = inputStateRef.current;
    if (input) {
      input.pointer.copy(pt);
    }
    if (dragTargetRef.current) {
      dragTargetRef.current.pointerWorld = pt;
    }
    const g = gameRef.current;
    if (g && input) {
      g.dispatchPointerMove(pt, pointerType, input);
    }
  };

  const handleInteractionUp = (pt: Vec2, button: number, pointerType: string) => {
    const input = inputStateRef.current;
    if (input) {
      input.pointer.copy(pt);
      input.pointerDown = false;
      input.pointerJustReleased = true;
    }
    dragTargetRef.current = null;
    const g = gameRef.current;
    if (g && input) {
      g.dispatchPointerUp(pt, button, pointerType, input);
    }
  };

  // Native non-passive touch listeners so mobile/tablet screen touches respond immediately without scrolling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const syncTouches = (touchList: TouchList) => {
      const input = inputStateRef.current;
      if (!input) return;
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
      const pt = toWorldPoint(first.clientX, first.clientY);
      handleInteractionDown(pt, 0, 'touch');
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      syncTouches(e.touches);
      const first = e.changedTouches.item(0) ?? e.touches.item(0);
      if (!first) return;
      const pt = toWorldPoint(first.clientX, first.clientY);
      handleInteractionMove(pt, 'touch');
    };

    const onTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      syncTouches(e.touches);
      const first = e.changedTouches.item(0);
      const pt = first
        ? toWorldPoint(first.clientX, first.clientY)
        : inputStateRef.current?.pointer.clone() ?? Vec2.zero();

      if (e.touches.length === 0) {
        handleInteractionUp(pt, 0, 'touch');
      }
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  // Main animation & physics loop
  useEffect(() => {
    if (!rendererRef.current) {
      rendererRef.current = new CanvasRenderer2D();
    }
    if (!inputStateRef.current) {
      inputStateRef.current = createInputState();
    }

    let rafId = 0;
    let lastTime = performance.now();
    let uiTimer = 0;

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastTime = performance.now();
        worldRef.current.resetAccumulator();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const frame = (now: number) => {
      const elapsed = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;

      const w = worldRef.current;
      const g = gameRef.current;
      const input = inputStateRef.current;

      if (isPlayingRef.current) {
        w.update(elapsed, (stepDt) => {
          const drag = dragTargetRef.current;
          if (drag?.kind === 'rigid') {
            if (!w.rigidBodies.includes(drag.body) || drag.body.isStatic) {
              dragTargetRef.current = null;
            } else {
              drag.body.wakeUp();
              const worldAnchor = drag.body.localToWorld(drag.localAnchor);
              const rawDiff = Vec2.sub(drag.pointerWorld, worldAnchor);
              const diffLen = rawDiff.len();
              // Cap effective stretch distance so pulling a limb across the screen never spikes impulse
              const maxStretch = 220;
              const diff =
                diffLen > maxStretch && diffLen > 1e-6
                  ? Vec2.scale(rawDiff, maxStretch / diffLen)
                  : rawDiff;
              const velAtAnchor = new Vec2(
                drag.body.velocity.x -
                  drag.body.angularVelocity * (worldAnchor.y - drag.body.position.y),
                drag.body.velocity.y +
                  drag.body.angularVelocity * (worldAnchor.x - drag.body.position.x)
              );
              const effMass = Math.max(0.25, drag.body.mass);
              const springF = Vec2.scale(diff, effMass * 55).sub(
                Vec2.scale(velAtAnchor, effMass * 10)
              );
              const maxDragForce = Math.max(800, effMass * 2200);
              const fLen = springF.len();
              if (Number.isFinite(fLen) && fLen > 0) {
                if (fLen > maxDragForce) {
                  springF.scale(maxDragForce / fLen);
                }
                drag.body.applyForce(springF, worldAnchor);
              }
              // Mildly bleed excess spin while user holds a body/ragdoll limb
              if (Math.abs(drag.body.angularVelocity) > 10) {
                drag.body.angularVelocity *= 0.92;
              }
            }
          } else if (drag?.kind === 'soft' && !drag.node.pinned) {
            const diff = Vec2.sub(drag.pointerWorld, drag.node.position);
            const fx = (diff.x * 220 - drag.node.velocity.x * 18) * drag.node.mass;
            const fy = (diff.y * 220 - drag.node.velocity.y * 18) * drag.node.mass;
            if (Number.isFinite(fx) && Number.isFinite(fy)) {
              drag.node.force.x += Math.max(-4000, Math.min(4000, fx));
              drag.node.force.y += Math.max(-4000, Math.min(4000, fy));
            }
          }

          if (g && input) g.update(stepDt, input);
        });
      }

      const container = stageContainerRef.current;
      const canvas = canvasRef.current;
      const bounds = getSafePhysicsBounds(w);
      const sizePct = getSafeSizePercent(w);
      const worldMode = getSafeWorldMode(w);
      const stageLayout = computeStageLayout(bounds, sizePct, worldMode);
      if (container) {
        if (container.style.width !== stageLayout.containerWidth) {
          container.style.width = stageLayout.containerWidth;
        }
        if (container.style.height !== stageLayout.containerHeight) {
          container.style.height = stageLayout.containerHeight;
        }
        if (container.style.aspectRatio !== stageLayout.containerAspectRatio) {
          container.style.aspectRatio = stageLayout.containerAspectRatio;
        }
        if (container.dataset.alphaMode !== stageLayout.mode) {
          container.dataset.alphaMode = stageLayout.mode;
        }
      }
      if (canvas && rendererRef.current) {
        if (canvas.style.aspectRatio !== stageLayout.aspectRatio) {
          canvas.style.aspectRatio = stageLayout.aspectRatio;
        }
        if (canvas.style.height !== stageLayout.canvasHeight) {
          canvas.style.height = stageLayout.canvasHeight;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const logicalW = Math.max(80, Math.round(canvas.clientWidth || bounds.width));
          const logicalH = Math.max(80, Math.round(canvas.clientHeight || bounds.height));
          const targetW = Math.max(1, Math.round(logicalW * dpr));
          const targetH = Math.max(1, Math.round(logicalH * dpr));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          ctx.save();
          ctx.scale(dpr, dpr);

          let dragVisual = null;
          const drag = dragTargetRef.current;
          if (drag?.kind === 'rigid' && w.rigidBodies.includes(drag.body)) {
            const anchorWorld = drag.body.localToWorld(drag.localAnchor);
            if (Number.isFinite(anchorWorld.x) && Number.isFinite(anchorWorld.y)) {
              dragVisual = {
                anchorWorld,
                targetWorld: drag.pointerWorld,
              };
            }
          } else if (drag?.kind === 'soft') {
            if (Number.isFinite(drag.node.position.x) && Number.isFinite(drag.node.position.y)) {
              dragVisual = {
                anchorWorld: drag.node.position,
                targetWorld: drag.pointerWorld,
              };
            }
          }

          rendererRef.current.render(
            ctx,
            w,
            logicalW,
            logicalH,
            debugRef.current,
            dragVisual,
            g,
            isPlayingRef.current ? w.interpolationAlpha : 1
          );
          ctx.restore();
        }
      }

      if (isPlayingRef.current) {
        uiTimer += Math.min(0.1, elapsed);
        if (uiTimer >= 0.1) {
          uiTimer = 0;
          onMetricsRef.current();
        }
      } else {
        uiTimer = 0;
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return; // Handled by native non-passive touchstart
    const pt = toWorldPoint(e.clientX, e.clientY);
    handleInteractionDown(pt, e.button, e.pointerType || 'mouse');
    if (dragTargetRef.current) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const pt = toWorldPoint(e.clientX, e.clientY);
    handleInteractionMove(pt, e.pointerType || 'mouse');
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    const pt = toWorldPoint(e.clientX, e.clientY);
    handleInteractionUp(pt, e.button, e.pointerType || 'mouse');
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const physicsBounds = getSafePhysicsBounds(world);
  const outputSizePct = getSafeSizePercent(world);
  const worldMode = getSafeWorldMode(world);
  const initialStageLayout = computeStageLayout(physicsBounds, outputSizePct, worldMode);

  let renderedReactOverlay: React.ReactNode = null;
  if (overlayUI && !isHTMLElementValue(overlayUI) && typeof overlayUI !== 'string') {
    if (typeof overlayUI === 'function') {
      const OverlayComp = overlayUI as React.ComponentType<SceneOverlayComponentProps>;
      renderedReactOverlay = <OverlayComp world={world} game={game} />;
    } else if (React.isValidElement(overlayUI) || Array.isArray(overlayUI)) {
      renderedReactOverlay = overlayUI;
    }
  }

  return (
    <div
      ref={stageContainerRef}
      data-alpha-mode={initialStageLayout.mode}
      style={{
        width: initialStageLayout.containerWidth,
        height: initialStageLayout.containerHeight,
        aspectRatio: initialStageLayout.containerAspectRatio || undefined,
        maxWidth: '100%',
      }}
      className="relative mx-auto overflow-hidden rounded-lg border border-slate-800 bg-[#0B111E] transition-[width,height] duration-150"
    >
      <canvas
        ref={canvasRef}
        tabIndex={0}
        style={{
          aspectRatio: initialStageLayout.aspectRatio,
          height: initialStageLayout.canvasHeight,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`block w-full touch-none select-none outline-none focus:ring-1 focus:ring-sky-500/40 ${
          tool === 'drag' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
        }`}
      />
      <div
        data-alpha-ui-layer="true"
        className="pointer-events-none absolute inset-0 z-10 overflow-auto [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_dialog]:pointer-events-auto [&_form]:pointer-events-auto [&_input]:pointer-events-auto [&_label]:pointer-events-auto [&_select]:pointer-events-auto [&_textarea]:pointer-events-auto [&_[data-interactive=true]]:pointer-events-auto [&_[role=dialog]]:pointer-events-auto"
      >
        <div ref={domOverlayHostRef} className="pointer-events-none contents" />
        {renderedReactOverlay ? (
          <OverlayErrorBoundary resetKey={overlayUI}>
            {renderedReactOverlay}
          </OverlayErrorBoundary>
        ) : null}
      </div>
    </div>
  );
}
