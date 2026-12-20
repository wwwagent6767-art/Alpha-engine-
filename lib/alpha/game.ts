import { IVec2, Vec2 } from './math';
import type { World } from './world';

export interface TouchPoint {
  id: number;
  position: Vec2;
}

export interface GameInputState {
  keysDown: Set<string>;
  keysPressed: Set<string>;
  keysReleased: Set<string>;
  pointer: Vec2;
  pointerDown: boolean;
  pointerJustPressed: boolean;
  pointerJustReleased: boolean;
  touches: TouchPoint[];
  isKeyDown(code: string): boolean;
  wasKeyPressed(code: string): boolean;
  wasKeyReleased(code: string): boolean;
}

export type GameStatus = 'ready' | 'playing' | 'won' | 'lost' | 'paused';

export interface AlphaKeyEventPayload {
  key: string;
  code: string;
  repeat: boolean;
  input: GameInputState;
  game: AlphaGame;
}

export interface AlphaPointerEventPayload {
  position: Vec2;
  button: number;
  pointerType: string;
  input: GameInputState;
  game: AlphaGame;
}

export type AlphaGameEventMap = {
  keydown: AlphaKeyEventPayload;
  keyup: AlphaKeyEventPayload;
  pointerdown: AlphaPointerEventPayload;
  pointermove: AlphaPointerEventPayload;
  pointerup: AlphaPointerEventPayload;
  touchstart: AlphaPointerEventPayload;
  reset: { game: AlphaGame };
};

export interface AlphaGameConfig {
  title: string;
  subtitle?: string;
  controlsHint?: string;
  initialStatus?: GameStatus;
  onUpdate?: (dt: number, input: GameInputState, game: AlphaGame) => void;
  onRender?: (ctx: CanvasRenderingContext2D, game: AlphaGame) => void;
  onReset?: (game: AlphaGame) => void;
  onKeyDown?: (event: AlphaKeyEventPayload) => void;
  onKeyUp?: (event: AlphaKeyEventPayload) => void;
  onPointerDown?: (event: AlphaPointerEventPayload) => void;
  onPointerMove?: (event: AlphaPointerEventPayload) => void;
  onPointerUp?: (event: AlphaPointerEventPayload) => void;
  onTouchStart?: (event: AlphaPointerEventPayload) => void;
}

export class AlphaGame {
  readonly world: World;
  title: string;
  subtitle: string;
  controlsHint: string;
  score: number = 0;
  lives: number = 3;
  status: GameStatus;
  hudMessage: string = '';
  state: Record<string, number | string | boolean> = {};

  private onUpdateCb?: (dt: number, input: GameInputState, game: AlphaGame) => void;
  private onRenderCb?: (ctx: CanvasRenderingContext2D, game: AlphaGame) => void;
  private onResetCb?: (game: AlphaGame) => void;
  private listeners: {
    [K in keyof AlphaGameEventMap]?: Array<(payload: AlphaGameEventMap[K]) => void>;
  } = {};

  constructor(world: World, config: AlphaGameConfig) {
    this.world = world;
    this.title = config.title;
    this.subtitle = config.subtitle ?? '';
    this.controlsHint = config.controlsHint ?? '';
    this.status = config.initialStatus ?? 'playing';
    this.onUpdateCb = config.onUpdate;
    this.onRenderCb = config.onRender;
    this.onResetCb = config.onReset;

    if (config.onKeyDown) this.on('keydown', config.onKeyDown);
    if (config.onKeyUp) this.on('keyup', config.onKeyUp);
    if (config.onPointerDown) this.on('pointerdown', config.onPointerDown);
    if (config.onPointerMove) this.on('pointermove', config.onPointerMove);
    if (config.onPointerUp) this.on('pointerup', config.onPointerUp);
    if (config.onTouchStart) this.on('touchstart', config.onTouchStart);
  }

  on<K extends keyof AlphaGameEventMap>(
    event: K,
    handler: (payload: AlphaGameEventMap[K]) => void
  ): () => void {
    const list = (this.listeners[event] ?? []) as Array<(payload: AlphaGameEventMap[K]) => void>;
    list.push(handler);
    this.listeners[event] = list as AlphaGame['listeners'][K];
    return () => {
      const current = (this.listeners[event] ?? []) as Array<(payload: AlphaGameEventMap[K]) => void>;
      this.listeners[event] = current.filter((h) => h !== handler) as AlphaGame['listeners'][K];
    };
  }

  emit<K extends keyof AlphaGameEventMap>(event: K, payload: AlphaGameEventMap[K]): void {
    const list = this.listeners[event] as Array<(payload: AlphaGameEventMap[K]) => void> | undefined;
    if (!list) return;
    for (const handler of list) {
      handler(payload);
    }
  }

  onKeyDown(handler: (event: AlphaKeyEventPayload) => void): () => void {
    return this.on('keydown', handler);
  }

  onKeyUp(handler: (event: AlphaKeyEventPayload) => void): () => void {
    return this.on('keyup', handler);
  }

  onPointerDown(handler: (event: AlphaPointerEventPayload) => void): () => void {
    return this.on('pointerdown', handler);
  }

  onPointerMove(handler: (event: AlphaPointerEventPayload) => void): () => void {
    return this.on('pointermove', handler);
  }

  onPointerUp(handler: (event: AlphaPointerEventPayload) => void): () => void {
    return this.on('pointerup', handler);
  }

  onTouchStart(handler: (event: AlphaPointerEventPayload) => void): () => void {
    return this.on('touchstart', handler);
  }

  dispatchKeyDown(key: string, code: string, repeat: boolean, input: GameInputState): void {
    this.emit('keydown', { key, code, repeat, input, game: this });
  }

  dispatchKeyUp(key: string, code: string, input: GameInputState): void {
    this.emit('keyup', { key, code, repeat: false, input, game: this });
  }

  dispatchPointerDown(
    position: IVec2,
    button: number,
    pointerType: string,
    input: GameInputState
  ): void {
    const payload: AlphaPointerEventPayload = {
      position: Vec2.from(position),
      button,
      pointerType,
      input,
      game: this,
    };
    this.emit('pointerdown', payload);
    if (pointerType === 'touch') {
      this.emit('touchstart', payload);
    }
  }

  dispatchPointerMove(position: IVec2, pointerType: string, input: GameInputState): void {
    this.emit('pointermove', {
      position: Vec2.from(position),
      button: 0,
      pointerType,
      input,
      game: this,
    });
  }

  dispatchPointerUp(
    position: IVec2,
    button: number,
    pointerType: string,
    input: GameInputState
  ): void {
    this.emit('pointerup', {
      position: Vec2.from(position),
      button,
      pointerType,
      input,
      game: this,
    });
  }

  update(dt: number, input: GameInputState): void {
    if (this.onUpdateCb && this.status !== 'paused') {
      this.onUpdateCb(dt, input, this);
    }
    input.keysPressed.clear();
    input.keysReleased.clear();
    input.pointerJustPressed = false;
    input.pointerJustReleased = false;
  }

  renderOverlay(ctx: CanvasRenderingContext2D): void {
    if (this.onRenderCb) {
      this.onRenderCb(ctx, this);
    }
  }

  reset(): void {
    this.score = 0;
    this.status = 'playing';
    this.hudMessage = '';
    if (this.onResetCb) {
      this.onResetCb(this);
    }
    this.emit('reset', { game: this });
  }
}

export function createInputState(): GameInputState {
  const keysDown = new Set<string>();
  const keysPressed = new Set<string>();
  const keysReleased = new Set<string>();
  return {
    keysDown,
    keysPressed,
    keysReleased,
    pointer: Vec2.zero(),
    pointerDown: false,
    pointerJustPressed: false,
    pointerJustReleased: false,
    touches: [],
    isKeyDown(code: string) {
      return keysDown.has(code) || keysDown.has(code.toLowerCase());
    },
    wasKeyPressed(code: string) {
      return keysPressed.has(code) || keysPressed.has(code.toLowerCase());
    },
    wasKeyReleased(code: string) {
      return keysReleased.has(code) || keysReleased.has(code.toLowerCase());
    },
  };
}
