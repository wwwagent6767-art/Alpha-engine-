import type { AlphaGame } from './game';
import { getImageSync } from './media';
import { IVec2, Vec2 } from './math';
import type { RigidBody } from './rigidBody';
import type { BackgroundImageConfig, DebugRenderOptions, SpriteConfig } from './types';
import { type World, getSafePhysicsBounds } from './world';

export const DEFAULT_DEBUG_OPTIONS: DebugRenderOptions = {
  showVelocities: false,
  showContacts: false,
  showAABBs: false,
  showForces: false,
  showGrid: true,
  showSoftStrain: true,
  showTelemetryOverlay: true,
  showRigs: true,
  showFluidDebug: false,
  showDestructionDebug: false,
};

export interface PointerDragVisual {
  anchorWorld: Vec2;
  targetWorld: Vec2;
}

export interface WorldViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  physicsX: number;
  physicsY: number;
  physicsWidth: number;
  physicsHeight: number;
}

/**
 * Computes the uniform scale & centered translation that fits a physics collision arena
 * (`width` x `height`) inside the rendered output window (`viewportWidth` x `viewportHeight`).
 */
export function computeViewportTransform(
  viewportWidth: number,
  viewportHeight: number,
  physicsBounds: { x: number; y: number; width: number; height: number }
): WorldViewportTransform {
  const safeViewW = Math.max(1, Number.isFinite(viewportWidth) ? viewportWidth : 900);
  const safeViewH = Math.max(1, Number.isFinite(viewportHeight) ? viewportHeight : 540);
  const px = Number.isFinite(physicsBounds.x) ? physicsBounds.x : 0;
  const py = Number.isFinite(physicsBounds.y) ? physicsBounds.y : 0;
  const pw = Math.max(80, Number.isFinite(physicsBounds.width) ? physicsBounds.width : 900);
  const ph = Math.max(80, Number.isFinite(physicsBounds.height) ? physicsBounds.height : 540);

  const scale = Math.min(safeViewW / pw, safeViewH / ph);
  const offsetX = (safeViewW - pw * scale) * 0.5 - px * scale;
  const offsetY = (safeViewH - ph * scale) * 0.5 - py * scale;

  return {
    scale,
    offsetX,
    offsetY,
    physicsX: px,
    physicsY: py,
    physicsWidth: pw,
    physicsHeight: ph,
  };
}

export class CanvasRenderer2D {
  private interpBuf = { x: 0, y: 0, angle: 0 };

  render(
    ctx: CanvasRenderingContext2D,
    world: World,
    viewportWidth: number,
    viewportHeight: number,
    debug: DebugRenderOptions = DEFAULT_DEBUG_OPTIONS,
    dragVisual: PointerDragVisual | null = null,
    activeGame: AlphaGame | null = null,
    interpolationAlpha: number = 1
  ): void {
    const alpha = Number.isFinite(interpolationAlpha) ? Math.max(0, Math.min(1, interpolationAlpha)) : 1;
    const useInterp = alpha < 0.9999;
    ctx.save();
    // Clear entire output window with developer-configured world background color
    const bgColor = world.backgroundColor || '#0B111E';
    const isLightBg = this.isLightColor(bgColor);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);

    // 0b. Optional World Background Image (covers entire output window)
    if (world.backgroundImage) {
      this.drawBackgroundImage(ctx, world.backgroundImage, viewportWidth, viewportHeight);
    }

    // Fit physics collision arena (width x height) into the rendered output window
    const bounds = getSafePhysicsBounds(world);
    const xform = computeViewportTransform(viewportWidth, viewportHeight, bounds);
    ctx.translate(xform.offsetX, xform.offsetY);
    ctx.scale(xform.scale, xform.scale);

    // 1. Coordinate Grid
    if (debug.showGrid) {
      const minGridX = Math.floor(-xform.offsetX / Math.max(1e-6, xform.scale) / 40) * 40;
      const minGridY = Math.floor(-xform.offsetY / Math.max(1e-6, xform.scale) / 40) * 40;
      const maxGridX = Math.ceil((viewportWidth - xform.offsetX) / Math.max(1e-6, xform.scale));
      const maxGridY = Math.ceil((viewportHeight - xform.offsetY) / Math.max(1e-6, xform.scale));
      this.drawGrid(ctx, minGridX, minGridY, maxGridX, maxGridY, isLightBg);
    }

    // 2. AlphaWindows (physics chambers / collision area boundaries)
    for (const win of world.windows) {
      ctx.save();
      ctx.fillStyle = win.background;
      ctx.fillRect(win.x, win.y, win.width, win.height);

      if (win.borderColor && win.borderColor !== 'transparent') {
        ctx.strokeStyle = win.borderColor;
        ctx.lineWidth = win.wallThickness;
        if (win.wallMode === 'wrap') {
          ctx.setLineDash([8, 6]);
        } else if (win.wallMode === 'open') {
          ctx.setLineDash([3, 6]);
        }
        ctx.strokeRect(win.x, win.y, win.width, win.height);
        ctx.setLineDash([]);
      }

      // Window header telemetry label (shown in playground/debug mode, hidden in clean fullscreen standalone)
      if (debug.showTelemetryOverlay) {
        ctx.fillStyle = isLightBg ? 'rgba(15, 23, 42, 0.72)' : 'rgba(148, 163, 184, 0.72)';
        ctx.font = '500 11px "JetBrains Mono", monospace';
        const modeTag = (world.mode ?? 'landscape').toUpperCase();
        ctx.fillText(
          `${win.title} · ${win.wallMode.toUpperCase()} · ${modeTag} (${Math.round(win.width)}×${Math.round(win.height)} · ${win.size})`,
          win.x + 10,
          win.y + 18
        );
      }
      ctx.restore();
    }

    // 3. Fluid Regions
    for (const fluid of world.fluidRegions) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, fluid.y, 0, fluid.y + fluid.height);
      grad.addColorStop(0, fluid.color ?? 'rgba(14, 165, 233, 0.16)');
      grad.addColorStop(1, 'rgba(2, 132, 199, 0.34)');
      ctx.fillStyle = grad;
      ctx.fillRect(fluid.x, fluid.y, fluid.width, fluid.height);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(fluid.x, fluid.y, fluid.width, fluid.height);

      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `${fluid.label ?? 'Fluid'} (ρ=${fluid.density.toFixed(2)})`,
        fluid.x + 8,
        fluid.y + 16
      );
      ctx.restore();
    }

    // 4. Force Fields
    for (const field of world.forceFields) {
      if (field.enabled === false) continue;
      ctx.save();
      const baseColor =
        field.color ??
        (field.type === 'vortex'
          ? 'rgba(245, 158, 11, 0.35)'
          : field.strength >= 0
          ? 'rgba(56, 189, 248, 0.3)'
          : 'rgba(244, 63, 94, 0.3)');

      ctx.beginPath();
      ctx.arc(field.position.x, field.position.y, field.radius, 0, Math.PI * 2);
      ctx.fillStyle = baseColor.replace(/[\d.]+\)$/, '0.07)');
      ctx.fill();
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner core
      ctx.beginPath();
      ctx.arc(field.position.x, field.position.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = baseColor.replace(/[\d.]+\)$/, '0.9)');
      ctx.fill();

      // Field vector hint
      if (field.type === 'vortex') {
        ctx.beginPath();
        ctx.arc(field.position.x, field.position.y, field.radius * 0.45, 0, Math.PI * 1.35);
        ctx.strokeStyle = baseColor.replace(/[\d.]+\)$/, '0.75)');
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (field.type === 'directional' && field.direction) {
        const d = Vec2.normalize(field.direction);
        this.drawArrow(
          ctx,
          field.position,
          { x: field.position.x + d.x * 36, y: field.position.y + d.y * 36 },
          baseColor.replace(/[\d.]+\)$/, '0.9)')
        );
      }

      ctx.fillStyle = 'rgba(203, 213, 225, 0.8)';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText(
        `${field.label ?? field.type} (${field.strength})`,
        field.position.x + 8,
        field.position.y - 8
      );
      ctx.restore();
    }

    // 5. Joints (mechanical springs/wheels stay visible; structural bone rigs obey debug.showRigs)
    for (const joint of world.joints) {
      const { anchorA, anchorB } = joint.getWorldAnchors();
      if (
        !Number.isFinite(anchorA.x) ||
        !Number.isFinite(anchorA.y) ||
        !Number.isFinite(anchorB.x) ||
        !Number.isFinite(anchorB.y)
      ) {
        continue;
      }
      const isMechanicalSpring = joint.type === 'spring' || joint.type === 'mouse' || joint.type === 'wheel';
      if (!debug.showRigs && !isMechanicalSpring) {
        continue;
      }

      ctx.save();
      ctx.strokeStyle = joint.color;
      ctx.lineWidth = debug.showRigs ? 2 : 1.5;

      if (joint.type === 'spring' || joint.type === 'mouse') {
        this.drawSpringLine(ctx, anchorA, anchorB, 9, 5);
      } else if (joint.type === 'wheel') {
        this.drawSpringLine(ctx, anchorA, anchorB, 6, 4);
      } else if (joint.type === 'prismatic') {
        ctx.beginPath();
        ctx.moveTo(anchorA.x, anchorA.y);
        ctx.lineTo(anchorB.x, anchorB.y);
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (joint.type === 'motor') {
        const targetPos = joint.bodyA.localToWorld(joint.linearOffset);
        ctx.beginPath();
        ctx.moveTo(joint.bodyA.position.x, joint.bodyA.position.y);
        ctx.lineTo(targetPos.x, targetPos.y);
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (joint.type === 'weld') {
        ctx.beginPath();
        ctx.moveTo(anchorA.x, anchorA.y);
        ctx.lineTo(anchorB.x, anchorB.y);
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(anchorA.x, anchorA.y);
        ctx.lineTo(anchorB.x, anchorB.y);
        ctx.stroke();
      }

      if (debug.showRigs) {
        ctx.fillStyle =
          (joint.type === 'revolute' || joint.type === 'wheel') && joint.enableMotor
            ? '#F59E0B'
            : '#E2E8F0';
        ctx.beginPath();
        ctx.arc(
          anchorA.x,
          anchorA.y,
          joint.type === 'revolute' || joint.type === 'wheel' ? 4.5 : 3,
          0,
          Math.PI * 2
        );
        ctx.arc(
          anchorB.x,
          anchorB.y,
          joint.type === 'revolute' || joint.type === 'wheel' ? 4.5 : 3,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Soft Bodies
    for (const soft of world.softBodies) {
      this.drawSoftBody(ctx, soft, debug);
    }

    // 7. Rigid Bodies
    for (const body of world.rigidBodies) {
      if (!Number.isFinite(body.position.x) || !Number.isFinite(body.position.y) || !Number.isFinite(body.angle)) {
        continue;
      }
      const isHiddenSensor = body.isSensor && body.color === 'transparent';
      const hideShapeByUser = Boolean(body.userData?.hideBodyShape);
      const spriteImg = body.sprite ? getImageSync(body.sprite.src) : null;
      const hideShapeBySprite = Boolean(spriteImg && body.sprite?.hideShape !== false);
      const hideShape = hideShapeByUser || hideShapeBySprite;
      if ((isHiddenSensor || hideShapeByUser) && !spriteImg && !debug.showAABBs && !debug.showContacts && !debug.showVelocities) {
        continue;
      }

      ctx.save();
      if (debug.showAABBs) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(
          body.aabb.minX,
          body.aabb.minY,
          body.aabb.maxX - body.aabb.minX,
          body.aabb.maxY - body.aabb.minY
        );
      }

      if (!hideShape) {
        const pose = useInterp
          ? body.getInterpolatedTransformInto(alpha, this.interpBuf)
          : { x: body.position.x, y: body.position.y, angle: body.angle };
        const px = pose.x;
        const py = pose.y;
        const pang = pose.angle;
        const dx = px - body.position.x;
        const dy = py - body.position.y;
        const dCos = Math.cos(pang);
        const dSin = Math.sin(pang);

        if (body.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(px, py, body.radius, 0, Math.PI * 2);
          ctx.fillStyle = body.isStatic ? 'rgba(51, 65, 85, 0.7)' : this.withAlpha(body.color, 0.26);
          ctx.fill();
          ctx.lineWidth = 1.75;
          ctx.strokeStyle = body.isStatic ? '#64748B' : body.color;
          if (body.isSensor) ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Orientation radius line
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + dCos * body.radius, py + dSin * body.radius);
          ctx.strokeStyle = body.strokeColor;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        } else if (body.shape === 'capsule') {
          const p1x = useInterp
            ? px + dCos * body.capsuleLocalP1.x - dSin * body.capsuleLocalP1.y
            : body.capsuleWorldP1.x;
          const p1y = useInterp
            ? py + dSin * body.capsuleLocalP1.x + dCos * body.capsuleLocalP1.y
            : body.capsuleWorldP1.y;
          const p2x = useInterp
            ? px + dCos * body.capsuleLocalP2.x - dSin * body.capsuleLocalP2.y
            : body.capsuleWorldP2.x;
          const p2y = useInterp
            ? py + dSin * body.capsuleLocalP2.x + dCos * body.capsuleLocalP2.y
            : body.capsuleWorldP2.y;
          const r = body.radius;
          const angle = Math.atan2(p2y - p1y, p2x - p1x);

          ctx.beginPath();
          ctx.arc(p1x, p1y, r, angle + Math.PI / 2, angle - Math.PI / 2);
          ctx.arc(p2x, p2y, r, angle - Math.PI / 2, angle + Math.PI / 2);
          ctx.closePath();

          ctx.fillStyle = body.isStatic ? 'rgba(51, 65, 85, 0.7)' : this.withAlpha(body.color, 0.28);
          ctx.fill();
          ctx.lineWidth = 1.75;
          ctx.strokeStyle = body.isStatic ? '#64748B' : body.color;
          if (body.isSensor) ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Core spine line
          ctx.beginPath();
          ctx.moveTo(p1x, p1y);
          ctx.lineTo(p2x, p2y);
          ctx.strokeStyle = body.strokeColor;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        } else if (body.shape === 'segment') {
          const p1x = useInterp
            ? px + dCos * body.segmentLocalP1.x - dSin * body.segmentLocalP1.y
            : body.segmentWorldP1.x;
          const p1y = useInterp
            ? py + dSin * body.segmentLocalP1.x + dCos * body.segmentLocalP1.y
            : body.segmentWorldP1.y;
          const p2x = useInterp
            ? px + dCos * body.segmentLocalP2.x - dSin * body.segmentLocalP2.y
            : body.segmentWorldP2.x;
          const p2y = useInterp
            ? py + dSin * body.segmentLocalP2.x + dCos * body.segmentLocalP2.y
            : body.segmentWorldP2.y;
          ctx.beginPath();
          ctx.moveTo(p1x, p1y);
          ctx.lineTo(p2x, p2y);
          ctx.lineCap = 'round';
          ctx.lineWidth = Math.max(3, body.radius * 2);
          ctx.strokeStyle = body.color;
          ctx.stroke();

          ctx.fillStyle = body.strokeColor;
          ctx.beginPath();
          ctx.arc(p1x, p1y, Math.max(2, body.radius * 0.65), 0, Math.PI * 2);
          ctx.arc(p2x, p2y, Math.max(2, body.radius * 0.65), 0, Math.PI * 2);
          ctx.fill();
        } else {
          const verts = useInterp ? body.localVertices : body.worldVertices;
          if (verts.length >= 3) {
            ctx.beginPath();
            if (useInterp) {
              ctx.moveTo(px + dCos * verts[0].x - dSin * verts[0].y, py + dSin * verts[0].x + dCos * verts[0].y);
              for (let i = 1; i < verts.length; i++) {
                const vx = verts[i].x;
                const vy = verts[i].y;
                ctx.lineTo(px + dCos * vx - dSin * vy, py + dSin * vx + dCos * vy);
              }
            } else {
              ctx.moveTo(verts[0].x, verts[0].y);
              for (let i = 1; i < verts.length; i++) {
                ctx.lineTo(verts[i].x, verts[i].y);
              }
            }
            ctx.closePath();
            ctx.fillStyle = isHiddenSensor
              ? 'rgba(56, 189, 248, 0.08)'
              : body.isStatic
              ? 'rgba(30, 41, 59, 0.85)'
              : body.isSensor
              ? this.withAlpha(body.color, 0.14)
              : this.withAlpha(body.color, 0.24);
            ctx.fill();
            ctx.lineWidth = 1.75;
            ctx.strokeStyle = isHiddenSensor
              ? 'rgba(56, 189, 248, 0.45)'
              : body.isStatic
              ? '#475569'
              : body.color;
            if (body.isSensor) ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
        // Keep dx/dy referenced cleanly via debug velocity arrow when interpolating
        if (body.sprite && spriteImg) {
          this.drawBodySprite(ctx, body, body.sprite, spriteImg, px, py, pang);
        }
        if (debug.showVelocities && !body.isStatic && body.velocity.lenSq() > 4) {
          this.drawArrow(
            ctx,
            { x: body.position.x + dx, y: body.position.y + dy },
            {
              x: body.position.x + dx + body.velocity.x * 0.25,
              y: body.position.y + dy + body.velocity.y * 0.25,
            },
            '#34D399'
          );
        }
      } else {
        if (body.sprite && spriteImg) {
          const pose = useInterp
            ? body.getInterpolatedTransformInto(alpha, this.interpBuf)
            : { x: body.position.x, y: body.position.y, angle: body.angle };
          this.drawBodySprite(ctx, body, body.sprite, spriteImg, pose.x, pose.y, pose.angle);
        }
        if (debug.showVelocities && !body.isStatic && body.velocity.lenSq() > 4) {
          this.drawArrow(
            ctx,
            body.position,
            {
              x: body.position.x + body.velocity.x * 0.25,
              y: body.position.y + body.velocity.y * 0.25,
            },
            '#34D399'
          );
        }
      }

      ctx.restore();
    }

    // 7a. Ink & Bones Puppet Sprites
    for (const puppet of world.puppets) {
      puppet.draw(ctx);
    }

    // 7b. Articulated Skeleton / Rig Overlay (controlled by Rig checkbox)
    if (debug.showRigs) {
      this.drawRigOverlay(ctx, world, isLightBg, alpha);
    }

    // 8. Particles
    for (const p of world.particles.particles) {
      if (!Number.isFinite(p.position.x) || !Number.isFinite(p.position.y)) continue;
      const alpha = Number.isFinite(p.life) ? Math.max(0.1, p.life / p.maxLife) : 0.88;
      ctx.fillStyle = this.withAlpha(p.color, alpha);
      ctx.beginPath();
      ctx.arc(p.position.x, p.position.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 8b. SPH Fluid Simulation rendering & debug visualization
    if (world.fluid) {
      this.drawFluid(ctx, world, debug);
    }

    // 8c. Destructible World health & fracture debug bars
    if (debug.showDestructionDebug && world.destruction) {
      this.drawDestructionDebug(ctx, world);
    }

    // 9. Contact Manifolds & Normals (Debug)
    if (debug.showContacts) {
      for (const m of world.activeManifolds) {
        if (!m?.normal) continue;
        for (const c of m.contacts) {
          if (!c?.position || !Number.isFinite(c.position.x) || !Number.isFinite(c.position.y)) continue;
          ctx.fillStyle = '#FB7185';
          ctx.beginPath();
          ctx.arc(c.position.x, c.position.y, 3.5, 0, Math.PI * 2);
          ctx.fill();

          this.drawArrow(
            ctx,
            c.position,
            {
              x: c.position.x + m.normal.x * 24,
              y: c.position.y + m.normal.y * 24,
            },
            '#FB7185'
          );
        }
      }
    }

    // 10. Pointer Spring Tether
    if (dragVisual) {
      ctx.save();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(dragVisual.anchorWorld.x, dragVisual.anchorWorld.y);
      ctx.lineTo(dragVisual.targetWorld.x, dragVisual.targetWorld.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(dragVisual.targetWorld.x, dragVisual.targetWorld.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 11. World Render Hooks (e.g., native Box2D v3 renderer, custom gizmos)
    world.invokeRenderHooks(ctx);

    // 12. Active Mini-Game Overlay (if any)
    if (activeGame) {
      activeGame.renderOverlay(ctx);
    }

    ctx.restore();
  }

  private drawSoftBody(
    ctx: CanvasRenderingContext2D,
    soft: World['softBodies'][number],
    debug: DebugRenderOptions
  ): void {
    ctx.save();

    if (!soft || soft.nodes.length === 0) {
      ctx.restore();
      return;
    }

    // Filled closed membrane for blobs
    if (soft.mode === 'blob' && soft.perimeterIndices.length >= 3) {
      const firstNode = soft.nodes[soft.perimeterIndices[0]];
      if (firstNode) {
        ctx.beginPath();
        const first = firstNode.position;
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < soft.perimeterIndices.length; i++) {
          const currNode = soft.nodes[soft.perimeterIndices[i]];
          const nextNode =
            soft.nodes[soft.perimeterIndices[(i + 1) % soft.perimeterIndices.length]];
          if (!currNode || !nextNode) continue;
          const curr = currNode.position;
          const next = nextNode.position;
          const midX = (curr.x + next.x) * 0.5;
          const midY = (curr.y + next.y) * 0.5;
          ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
        }
        ctx.closePath();

        // Pressure-responsive tint
        const compressionRatio = soft.restArea / Math.max(1, soft.currentArea);
        const fillAlpha = Math.min(0.5, 0.2 + (compressionRatio - 1) * 0.25);
        ctx.fillStyle = this.withAlpha(soft.color, Math.max(0.16, fillAlpha));
        ctx.fill();
        ctx.strokeStyle = soft.color;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Internal pressure readout at centroid
        const c = soft.getCentroid();
        ctx.fillStyle = 'rgba(254, 243, 199, 0.85)';
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`P=${Math.round(soft.internalPressure)} Pa`, c.x, c.y + 3);
        ctx.textAlign = 'left';
      }
    }

    // Optional UV-mapped sprite texture deformed across softbody mesh triangles
    if (soft.sprite && soft.meshTriangles && soft.meshTriangles.length > 0) {
      const img = getImageSync(soft.sprite.src);
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        this.drawTexturedSoftMesh(ctx, soft, img, soft.sprite.opacity ?? 1);
      }
    }

    // Springs
    const hideMeshOverlay = Boolean(soft.sprite) && !debug.showSoftStrain && !debug.showAABBs;
    if (!hideMeshOverlay) {
      for (const s of soft.springs) {
        if (s.broken) continue;
        if (soft.mode === 'blob' && s.kind === 'cross' && !debug.showSoftStrain) continue;
        const na = soft.nodes[s.a];
        const nb = soft.nodes[s.b];
        if (!na || !nb) continue;
        ctx.beginPath();
        ctx.moveTo(na.position.x, na.position.y);
        ctx.lineTo(nb.position.x, nb.position.y);

        if (debug.showSoftStrain) {
          const strain = Math.min(1, Math.abs(s.lastStrain) * 4);
          ctx.strokeStyle =
            s.kind === 'cross'
              ? 'rgba(253, 230, 138, 0.22)'
              : strain > 0.35
              ? `rgba(251, 113, 133, ${0.4 + strain * 0.5})`
              : this.withAlpha(soft.strokeColor, 0.65);
        } else {
          ctx.strokeStyle = this.withAlpha(soft.strokeColor, 0.65);
        }
        ctx.lineWidth = s.kind === 'structural' ? 1.6 : 0.9;
        ctx.stroke();
      }

      // Nodes
      for (const n of soft.nodes) {
        ctx.beginPath();
        ctx.arc(n.position.x, n.position.y, n.pinned ? n.radius * 1.15 : n.radius * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = n.pinned ? '#F43F5E' : soft.strokeColor;
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawTexturedSoftMesh(
    ctx: CanvasRenderingContext2D,
    soft: World['softBodies'][number],
    img: HTMLImageElement,
    opacity: number
  ): void {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, opacity));

    for (const [ia, ib, ic] of soft.meshTriangles) {
      const a = soft.nodes[ia];
      const b = soft.nodes[ib];
      const c = soft.nodes[ic];
      if (!a || !b || !c || !a.uv || !b.uv || !c.uv) continue;

      const x0 = a.position.x;
      const y0 = a.position.y;
      const x1 = b.position.x;
      const y1 = b.position.y;
      const x2 = c.position.x;
      const y2 = c.position.y;

      const u0 = a.uv.u * w;
      const v0 = a.uv.v * h;
      const u1 = b.uv.u * w;
      const v1 = b.uv.v * h;
      const u2 = c.uv.u * w;
      const v2 = c.uv.v * h;

      const denom = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1);
      if (Math.abs(denom) < 1e-4) continue;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.clip();

      const m11 = (x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / denom;
      const m12 = (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / denom;
      const m21 = (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / denom;
      const m22 = (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / denom;
      const dx =
        (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / denom;
      const dy =
        (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / denom;

      ctx.transform(m11, m12, m21, m22, dx, dy);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawFluid(ctx: CanvasRenderingContext2D, world: World, debug: DebugRenderOptions): void {
    const fluid = world.fluid;
    if (!fluid) return;

    // Fluid containers
    for (const c of fluid.containers) {
      ctx.save();
      ctx.strokeStyle = this.withAlpha(c.color, 0.72);
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x, c.y, c.width, c.height);
      if (debug.showFluidDebug) {
        ctx.fillStyle = this.withAlpha(c.color, 0.06);
        ctx.fillRect(c.x, c.y, c.width, c.height);
      }
      ctx.restore();
    }

    // Fluid emitters
    for (const em of fluid.emitters) {
      ctx.save();
      ctx.fillStyle = em.enabled ? em.color : '#64748B';
      ctx.beginPath();
      ctx.arc(em.x, em.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (debug.showFluidDebug) {
        this.drawArrow(
          ctx,
          { x: em.x, y: em.y },
          { x: em.x + em.dirX * 26, y: em.y + em.dirY * 26 },
          em.color
        );
      }
      ctx.restore();
    }

    // SPH fluid particles
    const rest = Math.max(0.05, fluid.restDensity);
    for (let i = 0; i < fluid.particles.length; i++) {
      const p = fluid.particles[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;

      if (debug.showFluidDebug) {
        const ratio = Math.max(0, Math.min(2, p.density / rest));
        const r = Math.round(56 + Math.min(1, Math.max(0, ratio - 0.8)) * 195);
        const g = Math.round(189 - Math.min(1, Math.max(0, ratio - 1.0)) * 120);
        const b = Math.round(248 - Math.min(1, Math.max(0, ratio - 1.1)) * 140);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.85)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Soft glossy droplet look
        ctx.fillStyle = this.withAlpha(p.color, 0.36);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = this.withAlpha(p.color, 0.84);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.92, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawDestructionDebug(ctx: CanvasRenderingContext2D, world: World): void {
    const entries = world.destruction.getDestructibleEntries();
    if (entries.length === 0) return;
    ctx.save();
    for (const e of entries) {
      const barW = 34;
      const barH = 4;
      const x = e.body.position.x - barW * 0.5;
      const y = e.body.aabb.minY - 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x, y, barW, barH);
      ctx.fillStyle = e.ratio > 0.55 ? '#34D399' : e.ratio > 0.25 ? '#FBBF24' : '#FB7185';
      ctx.fillRect(x, y, barW * e.ratio, barH);
    }
    ctx.restore();
  }

  private drawRigOverlay(
    ctx: CanvasRenderingContext2D,
    world: World,
    isLightBg: boolean,
    alpha: number = 1
  ): void {
    ctx.save();
    const boneStroke = isLightBg ? 'rgba(15, 23, 42, 0.72)' : 'rgba(226, 232, 240, 0.85)';
    const labelColor = isLightBg ? 'rgba(15, 23, 42, 0.85)' : 'rgba(241, 245, 249, 0.88)';
    const activeAnimColor = '#38BDF8';
    const limitArcColor = 'rgba(250, 204, 21, 0.55)';
    const hasTracks = world.animator.tracks.length > 0;
    const useInterp = alpha < 0.9999;

    // Draw parent -> joint pivot -> child skeletal bones
    for (const joint of world.joints) {
      if (!joint.bodyB) continue;
      const { anchorA, anchorB } = joint.getWorldAnchors();
      const pivot = { x: (anchorA.x + anchorB.x) * 0.5, y: (anchorA.y + anchorB.y) * 0.5 };
      const isAnim = hasTracks && world.animator.isJointAnimated(joint.id);

      // Bone chain lines connecting centers through the pivot
      ctx.strokeStyle = isAnim ? activeAnimColor : boneStroke;
      ctx.lineWidth = isAnim ? 2.5 : 1.75;
      ctx.beginPath();
      ctx.moveTo(joint.bodyA.position.x, joint.bodyA.position.y);
      ctx.lineTo(pivot.x, pivot.y);
      ctx.lineTo(joint.bodyB.position.x, joint.bodyB.position.y);
      ctx.stroke();

      // Angle-limit arc for revolute joints
      if (joint.type === 'revolute' && joint.enableLimit) {
        const baseAng = joint.bodyA.angle + joint.referenceAngle;
        ctx.strokeStyle = limitArcColor;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pivot.x, pivot.y, 13, baseAng + joint.lowerAngle, baseAng + joint.upperAngle);
        ctx.stroke();
      }

      // Active animation halo ring
      if (isAnim) {
        const pulse = 8 + Math.sin(world.time * 7) * 2;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pivot.x, pivot.y, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Joint pivot socket
      ctx.fillStyle = isAnim ? '#38BDF8' : joint.enableMotor ? '#F59E0B' : '#FFFFFF';
      ctx.strokeStyle = isLightBg ? '#FFFFFF' : '#0F172A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pivot.x, pivot.y, isAnim ? 4.5 : 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Draw local coordinate axes (+X red, +Y green) and bone/part tags for dynamic bodies
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    for (const body of world.rigidBodies) {
      if (body.isSensor && body.color === 'transparent') continue;
      const isAnim = hasTracks && world.animator.isBodyAnimated(body.id);
      if (body.isStatic && !isAnim) continue;

      const pose = useInterp
        ? body.getInterpolatedTransformInto(alpha, this.interpBuf)
        : { x: body.position.x, y: body.position.y, angle: body.angle };
      const axisLen = body.shape === 'capsule' ? Math.max(12, body.radius * 1.4) : 14;
      const cos = Math.cos(pose.angle);
      const sin = Math.sin(pose.angle);

      // Local +X axis
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pose.x, pose.y);
      ctx.lineTo(pose.x + cos * axisLen, pose.y + sin * axisLen);
      ctx.stroke();

      // Local +Y axis
      ctx.strokeStyle = '#34D399';
      ctx.beginPath();
      ctx.moveTo(pose.x, pose.y);
      ctx.lineTo(pose.x - sin * axisLen, pose.y + cos * axisLen);
      ctx.stroke();

      // Origin marker (highlighted when body has an active animation track)
      ctx.fillStyle = isAnim ? '#38BDF8' : '#F8FAFC';
      ctx.beginPath();
      ctx.arc(pose.x, pose.y, isAnim ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();

      if (isAnim) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(pose.x, pose.y, 10 + Math.sin(world.time * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Concise bone/body label with live angle
      const boneName =
        typeof body.userData?.boneName === 'string'
          ? body.userData.boneName
          : null;
      if (boneName || isAnim) {
        const deg = Math.round(((pose.angle * 180) / Math.PI) % 360);
        const tag = boneName ? `${boneName} ${deg}°` : `${body.label} ${deg}°`;
        ctx.fillStyle = isAnim ? '#38BDF8' : labelColor;
        ctx.fillText(tag, pose.x + 8, pose.y - 6);
      }
    }

    // Draw animated soft-body targets
    for (const track of world.animator.tracks) {
      if (!track.enabled) continue;
      if (track.targetKind === 'body_position' || track.targetKind === 'soft_node') {
        const p = track.currentTargetPos;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        if (track.body) {
          ctx.beginPath();
          ctx.moveTo(track.body.position.x, track.body.position.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(p.x - 6, p.y);
        ctx.lineTo(p.x + 6, p.y);
        ctx.moveTo(p.x, p.y - 6);
        ctx.lineTo(p.x, p.y + 6);
        ctx.stroke();
      }
    }

    // Draw Ink & Bones puppet skeletal hierarchies
    for (const puppet of world.puppets) {
      puppet.drawRigOverlay(ctx);
    }

    ctx.restore();
  }

  private drawBackgroundImage(
    ctx: CanvasRenderingContext2D,
    cfg: BackgroundImageConfig,
    width: number,
    height: number
  ): void {
    const img = getImageSync(cfg.src);
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, cfg.opacity ?? 1));
    const scale = Math.max(0.05, cfg.scale ?? 1);
    const ox = cfg.offsetX ?? 0;
    const oy = cfg.offsetY ?? 0;
    const fit = cfg.fit ?? 'cover';

    if (fit === 'tile') {
      const pattern = ctx.createPattern(img, 'repeat');
      if (pattern) {
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);
        ctx.fillStyle = pattern;
        ctx.fillRect(-ox / scale, -oy / scale, width / scale, height / scale);
      }
    } else if (fit === 'stretch') {
      ctx.drawImage(img, ox, oy, width * scale, height * scale);
    } else {
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const viewAspect = width / Math.max(1, height);
      let drawW = width;
      let drawH = height;
      if (fit === 'cover') {
        if (imgAspect > viewAspect) {
          drawH = height;
          drawW = drawH * imgAspect;
        } else {
          drawW = width;
          drawH = drawW / imgAspect;
        }
      } else {
        // contain
        if (imgAspect > viewAspect) {
          drawW = width;
          drawH = drawW / imgAspect;
        } else {
          drawH = height;
          drawW = drawH * imgAspect;
        }
      }
      drawW *= scale;
      drawH *= scale;
      const dx = (width - drawW) * 0.5 + ox;
      const dy = (height - drawH) * 0.5 + oy;
      ctx.drawImage(img, dx, dy, drawW, drawH);
    }

    if (cfg.tint) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = cfg.tint;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  private drawBodySprite(
    ctx: CanvasRenderingContext2D,
    body: RigidBody,
    cfg: SpriteConfig,
    img: HTMLImageElement,
    posX: number = body.position.x,
    posY: number = body.position.y,
    angle: number = body.angle
  ): void {
    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;

    const boxW = Math.max(4, cfg.width ?? (body.shape === 'circle' ? body.radius * 2 : body.width));
    const boxH = Math.max(4, cfg.height ?? (body.shape === 'circle' ? body.radius * 2 : body.height));
    const fit = cfg.fit ?? 'contain';

    let drawW = boxW;
    let drawH = boxH;
    if (fit === 'contain' || fit === 'cover') {
      const imgAspect = natW / natH;
      const boxAspect = boxW / boxH;
      if (fit === 'contain') {
        if (imgAspect > boxAspect) {
          drawW = boxW;
          drawH = boxW / imgAspect;
        } else {
          drawH = boxH;
          drawW = boxH * imgAspect;
        }
      } else {
        if (imgAspect > boxAspect) {
          drawH = boxH;
          drawW = boxH * imgAspect;
        } else {
          drawW = boxW;
          drawH = boxW / imgAspect;
        }
      }
    }

    const uniform = cfg.scale ?? 1;
    const sx = (cfg.scaleX ?? 1) * uniform * (cfg.flipX ? -1 : 1);
    const sy = (cfg.scaleY ?? 1) * uniform * (cfg.flipY ? -1 : 1);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, cfg.opacity ?? 1));
    ctx.translate(posX, posY);
    ctx.rotate(angle + (cfg.rotationOffset ?? 0));
    if (cfg.offsetX || cfg.offsetY) {
      ctx.translate(cfg.offsetX ?? 0, cfg.offsetY ?? 0);
    }
    ctx.scale(sx, sy);
    ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    ctx.restore();
  }

  private drawGrid(
    ctx: CanvasRenderingContext2D,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    isLightBg: boolean
  ): void {
    const step = 40;
    ctx.strokeStyle = isLightBg ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += step) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = minY; y <= maxY; y += step) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  }

  private isLightColor(color: string): boolean {
    if (!color.startsWith('#')) return false;
    const clean = color.slice(1);
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return false;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 165;
  }

  private drawArrow(
    ctx: CanvasRenderingContext2D,
    from: IVec2,
    to: IVec2,
    color: string
  ): void {
    if (!from || !to) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (!Number.isFinite(len) || len < 2) return;
    const angle = Math.atan2(dy, dx);
    const head = Math.min(8, len * 0.35);

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - head * Math.cos(angle - Math.PI / 6), to.y - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(to.x - head * Math.cos(angle + Math.PI / 6), to.y - head * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  }

  private drawSpringLine(
    ctx: CanvasRenderingContext2D,
    a: IVec2,
    b: IVec2,
    coils: number,
    amplitude: number
  ): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const side = i % 2 === 0 ? 1 : -1;
      ctx.lineTo(a.x + dx * t + nx * amplitude * side, a.y + dy * t + ny * amplitude * side);
    }
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  private withAlpha(hexOrRgba: string, alpha: number): string {
    if (!hexOrRgba.startsWith('#')) return hexOrRgba;
    const clean = hexOrRgba.slice(1);
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return hexOrRgba;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
