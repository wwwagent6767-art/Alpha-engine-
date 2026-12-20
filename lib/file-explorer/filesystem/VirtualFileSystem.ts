import type { AssetFile, FileSystemAdapter } from '../types/AssetTypes';
import { PathResolver } from './PathResolver';
import { FileValidation } from './FileValidation';

/**
 * Generates an in-memory 16-bit PCM WAV Blob with procedural tones (e.g., sine jump, coin chirp, explosion, laser).
 * This ensures the AudioViewer and Web Audio API waveform renderer have 100% valid audio data out-of-the-box.
 */
export function generateSyntheticWavBlob(
  type: 'jump' | 'coin' | 'explosion' | 'laser' | 'hit' | 'ambient'
): Blob {
  const sampleRate = 22050;
  let duration = 0.35;
  if (type === 'explosion') duration = 0.6;
  if (type === 'ambient') duration = 1.2;
  const numSamples = Math.floor(sampleRate * duration);

  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  // Helper to write ASCII strings
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF identifier
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');

  // fmt sub-chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 for PCM)
  view.setUint16(22, 1, true); // NumChannels (1 = mono)
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate (SampleRate * NumChannels * BitsPerSample/8)
  view.setUint16(32, 2, true); // BlockAlign (NumChannels * BitsPerSample/8)
  view.setUint16(34, 16, true); // BitsPerSample (16)

  // data sub-chunk
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Write audio waveform samples
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    switch (type) {
      case 'jump': {
        // Pitch rises smoothly from 260Hz to 640Hz
        const freq = 260 + 380 * (t / duration);
        const envelope = Math.max(0, 1 - t / duration);
        sample = Math.sin(2 * Math.PI * freq * t) * envelope;
        break;
      }
      case 'coin': {
        // High 2-tone chime: 987Hz (B5) then 1318Hz (E6)
        const freq = t < duration * 0.4 ? 987 : 1318;
        const envelope = Math.exp(-t * 6);
        sample = (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(4 * Math.PI * freq * t)) * envelope;
        break;
      }
      case 'laser': {
        // Fast pitch drop from 1200Hz down to 200Hz
        const freq = Math.max(150, 1200 - 1000 * (t / duration));
        const envelope = Math.max(0, 1 - t / duration);
        sample = (Math.sin(2 * Math.PI * freq * t) > 0 ? 0.8 : -0.8) * envelope;
        break;
      }
      case 'explosion': {
        // Low frequency noise burst with decay
        const noise = Math.random() * 2 - 1;
        const lowRumble = Math.sin(2 * Math.PI * 65 * t);
        const envelope = Math.exp(-t * 4);
        sample = (noise * 0.7 + lowRumble * 0.5) * envelope;
        break;
      }
      case 'hit': {
        // Short punchy impact
        const noise = Math.random() * 2 - 1;
        const sub = Math.sin(2 * Math.PI * 120 * t);
        const envelope = Math.exp(-t * 12);
        sample = (sub * 0.8 + noise * 0.4) * envelope;
        break;
      }
      case 'ambient': {
        // Soft dual-sine pad
        const f1 = 220;
        const f2 = 330;
        const tremolo = 0.5 + 0.5 * Math.sin(2 * Math.PI * 2 * t);
        sample = (Math.sin(2 * Math.PI * f1 * t) + 0.7 * Math.sin(2 * Math.PI * f2 * t)) * 0.4 * tremolo;
        break;
      }
    }

    // Clamp and convert to 16-bit PCM integer (-32768 to 32767)
    sample = Math.max(-1, Math.min(1, sample));
    const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    view.setInt16(offset, Math.floor(intSample), true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Generates an SVG image Blob representing realistic game sprites and textures.
 */
export function generateSyntheticSvgBlob(
  type: 'player' | 'coin' | 'enemy' | 'tileset' | 'background'
): Blob {
  let svgContent = '';
  switch (type) {
    case 'player':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <radialGradient id="birdGrad" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fde047" />
      <stop offset="100%" stop-color="#ca8a04" />
    </radialGradient>
    <filter id="dropGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="2" dy="4" stdDeviation="3" flood-opacity="0.3"/>
    </filter>
  </defs>
  <circle cx="64" cy="64" r="44" fill="url(#birdGrad)" filter="url(#dropGlow)" stroke="#78350f" stroke-width="4"/>
  <!-- Belly -->
  <ellipse cx="64" cy="74" rx="34" ry="24" fill="#fef08a" opacity="0.8"/>
  <!-- Eye -->
  <circle cx="84" cy="50" r="14" fill="#ffffff" stroke="#78350f" stroke-width="3"/>
  <circle cx="88" cy="50" r="6" fill="#1e293b"/>
  <circle cx="90" cy="48" r="2" fill="#ffffff"/>
  <!-- Beak -->
  <polygon points="98,58 122,66 98,74" fill="#ea580c" stroke="#78350f" stroke-width="3" stroke-linejoin="round"/>
  <!-- Wing -->
  <path d="M 30,64 Q 48,50 62,68 Q 48,82 30,64 Z" fill="#ffffff" stroke="#78350f" stroke-width="3.5"/>
</svg>`;
      break;

    case 'coin':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
  <defs>
    <linearGradient id="coinGlow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef08a" />
      <stop offset="50%" stop-color="#eab308" />
      <stop offset="100%" stop-color="#a16207" />
    </linearGradient>
  </defs>
  <circle cx="48" cy="48" r="40" fill="url(#coinGlow)" stroke="#713f12" stroke-width="4"/>
  <circle cx="48" cy="48" r="30" fill="none" stroke="#fde047" stroke-width="2.5" stroke-dasharray="4,4"/>
  <text x="48" y="58" font-family="system-ui, sans-serif" font-weight="900" font-size="34" fill="#713f12" text-anchor="middle">★</text>
</svg>`;
      break;

    case 'enemy':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="enemyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ef4444" />
      <stop offset="100%" stop-color="#991b1b" />
    </linearGradient>
  </defs>
  <polygon points="64,16 112,96 16,96" fill="url(#enemyGrad)" stroke="#450a0a" stroke-width="4" stroke-linejoin="round"/>
  <!-- Spikes -->
  <polygon points="64,6 74,20 54,20" fill="#450a0a"/>
  <!-- Eye -->
  <circle cx="64" cy="65" r="16" fill="#18181b"/>
  <circle cx="64" cy="65" r="7" fill="#fbbf24"/>
  <circle cx="64" cy="65" r="3" fill="#000000"/>
</svg>`;
      break;

    case 'tileset':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">
  <rect width="192" height="192" fill="#1e293b"/>
  <!-- Grid of 3x3 tiles -->
  <g stroke="#334155" stroke-width="2">
    <line x1="64" y1="0" x2="64" y2="192"/>
    <line x1="128" y1="0" x2="128" y2="192"/>
    <line x1="0" y1="64" x2="192" y2="64"/>
    <line x1="0" y1="128" x2="192" y2="128"/>
  </g>
  <!-- Grass tile -->
  <rect x="4" y="4" width="56" height="56" fill="#15803d" rx="6"/>
  <path d="M 10,20 L 16,6 L 22,20 L 30,8 L 38,20" stroke="#86efac" stroke-width="3" fill="none"/>
  <!-- Dirt tile -->
  <rect x="68" y="4" width="56" height="56" fill="#78350f" rx="6"/>
  <circle cx="84" cy="24" r="3" fill="#92400e"/>
  <circle cx="106" cy="38" r="4" fill="#92400e"/>
  <!-- Stone tile -->
  <rect x="132" y="4" width="56" height="56" fill="#475569" rx="6"/>
  <polygon points="144,18 160,14 172,32 150,44" fill="#334155"/>
  <!-- Brick tile -->
  <rect x="4" y="68" width="56" height="56" fill="#b91c1c" rx="6"/>
  <line x1="8" y1="86" x2="56" y2="86" stroke="#7f1d1d" stroke-width="2"/>
  <line x1="8" y1="104" x2="56" y2="104" stroke="#7f1d1d" stroke-width="2"/>
  <!-- Water tile -->
  <rect x="68" y="68" width="56" height="56" fill="#0284c7" rx="6"/>
  <path d="M 74,86 Q 84,76 96,86 T 118,86" fill="none" stroke="#7dd3fc" stroke-width="3"/>
  <path d="M 74,106 Q 84,96 96,106 T 118,106" fill="none" stroke="#7dd3fc" stroke-width="3"/>
  <!-- Wood tile -->
  <rect x="132" y="68" width="56" height="56" fill="#854d0e" rx="6"/>
  <line x1="140" y1="72" x2="140" y2="120" stroke="#713f12" stroke-width="2"/>
  <line x1="160" y1="72" x2="160" y2="120" stroke="#713f12" stroke-width="2"/>
  <line x1="180" y1="72" x2="180" y2="120" stroke="#713f12" stroke-width="2"/>
  <!-- Lava tile -->
  <rect x="4" y="132" width="56" height="56" fill="#c2410c" rx="6"/>
  <circle cx="24" cy="154" r="8" fill="#f97316"/>
  <circle cx="44" cy="162" r="5" fill="#fde047"/>
  <!-- Ice tile -->
  <rect x="68" y="132" width="56" height="56" fill="#06b6d4" rx="6"/>
  <polygon points="80,140 100,146 94,168 76,160" fill="#a5f3fc" opacity="0.6"/>
  <!-- Portal tile -->
  <rect x="132" y="132" width="56" height="56" fill="#581c87" rx="6"/>
  <circle cx="160" cy="160" r="18" fill="none" stroke="#c084fc" stroke-width="4"/>
  <circle cx="160" cy="160" r="8" fill="#e9d5ff"/>
</svg>`;
      break;

    case 'background':
      svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">
  <defs>
    <linearGradient id="skyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="60%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#3b0764"/>
    </linearGradient>
  </defs>
  <rect width="320" height="180" fill="url(#skyGrad)"/>
  <!-- Stars -->
  <circle cx="30" cy="20" r="1.5" fill="#ffffff"/>
  <circle cx="85" cy="45" r="1" fill="#fef08a"/>
  <circle cx="160" cy="15" r="2" fill="#ffffff"/>
  <circle cx="240" cy="35" r="1.5" fill="#93c5fd"/>
  <circle cx="295" cy="25" r="1" fill="#ffffff"/>
  <!-- Distant mountains -->
  <polygon points="0,180 40,110 110,180" fill="#1e1b4b" opacity="0.8"/>
  <polygon points="80,180 170,95 260,180" fill="#2e1065" opacity="0.9"/>
  <polygon points="210,180 280,120 320,180" fill="#1e1b4b" opacity="0.8"/>
  <!-- Foreground ground line -->
  <rect y="165" width="320" height="15" fill="#09090b"/>
</svg>`;
      break;
  }

  return new Blob([svgContent], { type: 'image/svg+xml' });
}

/**
 * In-memory Virtual File System that implements the FileSystemAdapter interface.
 * Stores all files as Blobs, supporting full project CRUD without disk access.
 */
export class VirtualFileSystem implements FileSystemAdapter {
  readonly id = 'virtual-fs';
  readonly name = 'Project Virtual Drive';
  readonly isNative = false;
  readonly isReadOnly = false;

  private files: Map<string, { asset: AssetFile; blob: Blob }> = new Map();
  private directories: Set<string> = new Set(['', 'assets', 'assets/sprites', 'assets/sounds', 'assets/levels', 'src', 'config']);

  constructor() {
    this.seedDefaultProject();
  }

  async initialize(): Promise<void> {
    // Virtual FS is always ready instantly
    return Promise.resolve();
  }

  /**
   * Populate realistic game project assets.
   */
  private seedDefaultProject(): void {
    // 1. Audio Assets
    this.registerVirtualFile('assets/sounds/jump.wav', generateSyntheticWavBlob('jump'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
    });
    this.registerVirtualFile('assets/sounds/coin.wav', generateSyntheticWavBlob('coin'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
    });
    this.registerVirtualFile('assets/sounds/laser.wav', generateSyntheticWavBlob('laser'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
    });
    this.registerVirtualFile('assets/sounds/explosion.wav', generateSyntheticWavBlob('explosion'), {
      duration: 0.6,
      sampleRate: 22050,
      channels: 1,
    });
    this.registerVirtualFile('assets/sounds/ambient_loop.wav', generateSyntheticWavBlob('ambient'), {
      duration: 1.2,
      sampleRate: 22050,
      channels: 1,
    });

    // 2. Duplicate audio file in subfolder for Testing Ambiguity Detection
    // e.g. assets/effects/jump.wav sharing the filename "jump.wav" with assets/sounds/jump.wav
    this.directories.add('assets/effects');
    this.registerVirtualFile('assets/effects/jump.wav', generateSyntheticWavBlob('jump'), {
      duration: 0.35,
      sampleRate: 22050,
      channels: 1,
      variant: 'effects-channel',
    });

    // 3. Image Assets
    this.registerVirtualFile('assets/sprites/bird_hero.svg', generateSyntheticSvgBlob('player'), {
      width: 128,
      height: 128,
    });
    this.registerVirtualFile('assets/sprites/gold_coin.svg', generateSyntheticSvgBlob('coin'), {
      width: 96,
      height: 96,
    });
    this.registerVirtualFile('assets/sprites/spiky_enemy.svg', generateSyntheticSvgBlob('enemy'), {
      width: 128,
      height: 128,
    });
    this.registerVirtualFile('assets/sprites/terrain_tileset.svg', generateSyntheticSvgBlob('tileset'), {
      width: 192,
      height: 192,
    });
    this.registerVirtualFile('assets/sprites/night_sky.svg', generateSyntheticSvgBlob('background'), {
      width: 320,
      height: 180,
    });

    // 4. Code & Configuration Assets
    const playerConfigJson = JSON.stringify(
      {
        entity: 'BirdHero',
        version: '1.4.0',
        physics: {
          mass: 1.2,
          gravityScale: 1.0,
          restitution: 0.25,
          friction: 0.1,
          fixedRotation: false,
        },
        rig: {
          joints: [
            { id: 'beak_joint', type: 'revolute', lowerAngle: -0.2, upperAngle: 0.2 },
            { id: 'wing_hinge', type: 'prismatic', maxTravel: 8 },
          ],
        },
        animation: {
          flapSpeed: 1.4,
          maxTiltAngle: 0.785, // ~45 deg
          glideDamping: 0.98,
        },
      },
      null,
      2
    );
    this.registerVirtualFile(
      'config/physics_rules.json',
      new Blob([playerConfigJson], { type: 'application/json' })
    );

    const levelDataJson = JSON.stringify(
      {
        levelName: 'Cavern of Sparks',
        worldBounds: { x: 0, y: 0, width: 3200, height: 720 },
        gravity: { x: 0, y: 9.81 },
        spawnPoint: { x: 120, y: 360 },
        obstacles: [
          { type: 'pipe_pair', x: 400, gapY: 280, gapSize: 160 },
          { type: 'pipe_pair', x: 720, gapY: 340, gapSize: 140 },
          { type: 'moving_hazard', x: 1040, rangeY: [150, 450], speed: 1.8 },
        ],
      },
      null,
      2
    );
    this.registerVirtualFile(
      'assets/levels/level_01.json',
      new Blob([levelDataJson], { type: 'application/json' })
    );

    const characterControllerTs = `/**
 * Physics Character Controller
 * Synthesized Game Engine source script
 */
import { RigidBody, Vector2 } from './physics';

export class PlayerBirdController {
  private body: RigidBody;
  private flapImpulse = 8.5;
  private maxVelocity = 15.0;

  constructor(body: RigidBody) {
    this.body = body;
  }

  public flap(): void {
    const currentVel = this.body.getLinearVelocity();
    this.body.setLinearVelocity(new Vector2(currentVel.x, -this.flapImpulse));
    this.body.setAngularVelocity(-3.14);
  }

  public update(dt: number): void {
    const vel = this.body.getLinearVelocity();
    // Clamp terminal falling speed
    if (vel.y > this.maxVelocity) {
      this.body.setLinearVelocity(new Vector2(vel.x, this.maxVelocity));
    }
  }
}
`;
    this.registerVirtualFile(
      'src/PlayerController.ts',
      new Blob([characterControllerTs], { type: 'text/typescript' }),
      { lineCount: characterControllerTs.split('\n').length }
    );

    const folderAHelpersTs = `import { World } from 'alpha';
// Images and audio do NOT need exports — import them directly by valid path & extension
import goldCoinImg from '../../assets/sprites/gold_coin.svg';

export function spawnCoins(world: World, count: number): void {
  for (let i = 0; i < count; i++) {
    world.addRigidBody({
      id: \`folderA_coin_\${i}\`,
      label: \`Coin \${i + 1}\`,
      shape: 'circle',
      position: { x: 240 + i * 110, y: 120 + (i % 2) * 45 },
      velocity: { x: (i % 2 === 0 ? 1 : -1) * 90, y: -40 },
      radius: 22,
      restitution: 0.86,
      sprite: { src: goldCoinImg, scale: 1.2 },
    });
  }
}
`;
    this.registerVirtualFile(
      'scenes/folderA/helpers.ts',
      new Blob([folderAHelpersTs], { type: 'text/typescript' }),
      { lineCount: folderAHelpersTs.split('\n').length }
    );

    const folderASceneTs = `import { World, playAudio } from 'alpha';
import skyBg from '../../assets/sprites/night_sky.svg';
import birdImg from '../../assets/sprites/bird_hero.svg';
import coinSfx from '../../assets/sounds/coin.wav';
import { spawnCoins } from './helpers';

// Running this script executes ONLY Folder A (sceneA.ts + helpers.ts)
// and the assets imported here — nothing from Folder B is executed.
export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 480 },
  });

  world.setBackgroundImage(skyBg, { fit: 'cover', opacity: 0.94 });

  world.addRigidBody({
    label: 'Folder A Floor',
    shape: 'box',
    position: { x: 450, y: 512 },
    width: 860,
    height: 36,
    isStatic: true,
    friction: 0.65,
    color: '#1E293B',
    strokeColor: '#38BDF8',
  });

  world.addRigidBody({
    id: 'folderA_hero',
    label: 'Folder A Bird',
    shape: 'circle',
    position: { x: 450, y: 140 },
    velocity: { x: 140, y: -80 },
    radius: 28,
    restitution: 0.82,
    sprite: { src: birdImg, scale: 1.3 },
  });

  spawnCoins(world, 4);

  world.playAudioOnCollision(coinSfx, {
    minSpeed: 80,
    volume: 0.45,
    cooldownMs: 130,
  });

  playAudio(coinSfx, { volume: 0.25, rate: 1.1 });

  return world;
}
`;
    this.registerVirtualFile(
      'scenes/folderA/sceneA.ts',
      new Blob([folderASceneTs], { type: 'text/typescript' }),
      { lineCount: folderASceneTs.split('\n').length }
    );

    const folderBSceneTs = `import { World, Skeletons, createRagdoll, createSpinner, playAudio } from 'alpha';
import spikyImg from '../../assets/sprites/spiky_enemy.svg';
import boomSfx from '../../assets/sounds/explosion.wav';
import jumpSfx from '../../assets/sounds/jump.wav';

// Running this script executes ONLY Folder B (sceneB.ts)
// and its imported assets — nothing from Folder A is executed.
export function build() {
  const world = new World({
    width: 900,
    height: 540,
    gravity: { x: 0, y: 520 },
    backgroundColor: '#1E1B4B',
  });

  world.addRigidBody({
    label: 'Folder B Floor',
    shape: 'box',
    position: { x: 450, y: 512 },
    width: 860,
    height: 36,
    isStatic: true,
    friction: 0.72,
    color: '#312E81',
    strokeColor: '#A78BFA',
  });

  const hazard = world.addRigidBody({
    id: 'folderB_spiky',
    label: 'Spiky Orb',
    shape: 'circle',
    position: { x: 680, y: 150 },
    velocity: { x: -240, y: -70 },
    radius: 26,
    restitution: 0.85,
    sprite: { src: spikyImg, scale: 1.25 },
  });

  const ragdoll = createRagdoll(world, {
    skeleton: Skeletons.frontViewHuman11,
    position: { x: 430, y: 185 },
    scale: 88,
    color: '#A78BFA',
    strokeColor: '#DDD6FE',
  });
  ragdoll.animatePose('wave', { frequencyScale: 1.0, stiffness: 145 });

  createSpinner(world, {
    position: { x: 260, y: 365 },
    length: 145,
    thickness: 14,
    motorSpeed: 3.1,
    color: '#F472B6',
  });

  world.playAudioOnCollision(boomSfx, {
    bodyA: hazard,
    minSpeed: 180,
    volume: 0.45,
    cooldownMs: 180,
  });

  playAudio(jumpSfx, { volume: 0.25 });

  return world;
}
`;
    this.registerVirtualFile(
      'scenes/folderB/sceneB.ts',
      new Blob([folderBSceneTs], { type: 'text/typescript' }),
      { lineCount: folderBSceneTs.split('\n').length }
    );

    const readmeMd = `# 2D Physics Game Engine Project Assets

This project directory contains all assets managed by the **Project Files** sidebar and **Asset Explorer**:
- \`scenes/folderA/\`: Example scene A importing \`./helpers\` plus images/audio directly.
- \`scenes/folderB/\`: Independent example scene B (strictly isolated from Folder A unless imported).
- \`assets/sounds/\`: Sound effects and ambient audio.
- \`assets/sprites/\`: Vector SVG character sprites, enemies, and backgrounds.
- \`assets/levels/\`: Structured JSON level definitions.
- \`config/\`: Global engine and physics configuration files.
- \`src/\`: Programmable engine scripts and rig controllers.

### Direct Media Imports (No Export Needed)
Import any existing image or audio file anywhere using a valid path and extension:
\`\`\`ts
import skyBg from '../../assets/sprites/night_sky.svg';
import coinSfx from '../../assets/sounds/coin.wav';
\`\`\`
`;
    this.registerVirtualFile(
      'README.md',
      new Blob([readmeMd], { type: 'text/markdown' }),
      { lineCount: readmeMd.split('\n').length }
    );
  }

  private registerVirtualFile(
    rawPath: string,
    blob: Blob,
    metadata?: Record<string, unknown>
  ): AssetFile {
    const relativePath = PathResolver.normalize(rawPath);
    const parentPath = PathResolver.getParent(relativePath);
    const name = PathResolver.getFilename(relativePath);
    const extension = PathResolver.getExtension(name);
    const mimeType = FileValidation.getMimeType(extension, blob.type);
    const category = FileValidation.categorize(extension, mimeType);

    // Auto-create parent directory entries
    if (parentPath) {
      let current = '';
      for (const part of parentPath.split('/')) {
        current = current ? `${current}/${part}` : part;
        this.directories.add(current);
      }
    }

    const id = `asset_${Math.random().toString(36).slice(2, 10)}`;
    const asset: AssetFile = {
      id,
      name,
      extension,
      relativePath,
      parentPath,
      mimeType,
      size: blob.size,
      category,
      lastModified: Date.now(),
      blob,
      metadata: metadata || {},
    };

    this.files.set(relativePath, { asset, blob });
    return asset;
  }

  async listDirectory(path: string): Promise<{ files: AssetFile[]; directories: string[] }> {
    const targetDir = PathResolver.normalize(path);
    const resultFiles: AssetFile[] = [];
    const directDirs = new Set<string>();

    for (const [filePath, { asset }] of this.files.entries()) {
      const fileParent = PathResolver.getParent(filePath);
      if (fileParent === targetDir) {
        resultFiles.push(asset);
      }
    }

    for (const dir of this.directories) {
      if (!dir) continue;
      const parent = PathResolver.getParent(dir);
      if (parent === targetDir) {
        directDirs.add(dir);
      }
    }

    return {
      files: resultFiles,
      directories: Array.from(directDirs).sort(),
    };
  }

  async readFile(path: string): Promise<File> {
    const norm = PathResolver.normalize(path);
    const entry = this.files.get(norm);
    if (!entry) {
      throw new Error(`File not found: "${norm}"`);
    }
    const name = PathResolver.getFilename(norm);
    return new File([entry.blob], name, {
      type: entry.asset.mimeType,
      lastModified: entry.asset.lastModified,
    });
  }

  async writeFile(path: string, data: Blob | string): Promise<void> {
    const norm = PathResolver.normalize(path);
    const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data;
    this.registerVirtualFile(norm, blob);
  }

  async createDirectory(path: string): Promise<void> {
    const norm = PathResolver.normalize(path);
    if (!norm) return;
    let cur = '';
    for (const seg of norm.split('/')) {
      cur = cur ? `${cur}/${seg}` : seg;
      this.directories.add(cur);
    }
  }

  async rename(path: string, newName: string): Promise<void> {
    const norm = PathResolver.normalize(path);
    const parent = PathResolver.getParent(norm);
    const targetPath = parent ? `${parent}/${newName}` : newName;

    // Check if it's a file
    const fileEntry = this.files.get(norm);
    if (fileEntry) {
      this.files.delete(norm);
      this.registerVirtualFile(targetPath, fileEntry.blob, fileEntry.asset.metadata);
      return;
    }

    // Check if it's a directory
    if (this.directories.has(norm)) {
      this.directories.delete(norm);
      this.directories.add(targetPath);
      // Migrate all child files and subdirectories
      const prefix = `${norm}/`;
      const targetPrefix = `${targetPath}/`;

      const filesToMigrate: Array<{ oldPath: string; newPath: string; blob: Blob; meta?: Record<string, unknown> }> = [];
      for (const [p, val] of this.files.entries()) {
        if (p.startsWith(prefix)) {
          const suffix = p.slice(prefix.length);
          filesToMigrate.push({
            oldPath: p,
            newPath: `${targetPrefix}${suffix}`,
            blob: val.blob,
            meta: val.asset.metadata,
          });
        }
      }
      for (const item of filesToMigrate) {
        this.files.delete(item.oldPath);
        this.registerVirtualFile(item.newPath, item.blob, item.meta);
      }

      const dirsToMigrate: string[] = [];
      for (const d of this.directories) {
        if (d.startsWith(prefix)) {
          dirsToMigrate.push(d);
        }
      }
      for (const oldDir of dirsToMigrate) {
        this.directories.delete(oldDir);
        this.directories.add(`${targetPrefix}${oldDir.slice(prefix.length)}`);
      }
      return;
    }

    throw new Error(`Item to rename does not exist: "${path}"`);
  }

  async move(sourcePath: string, destinationParentPath: string): Promise<void> {
    const normSource = PathResolver.normalize(sourcePath);
    const normDestParent = PathResolver.normalize(destinationParentPath);
    const filename = PathResolver.getFilename(normSource);
    const newPath = normDestParent ? `${normDestParent}/${filename}` : filename;

    await this.rename(normSource, filename);
    // If target parent differs, update
    const entry = this.files.get(PathResolver.getParent(normSource) ? `${PathResolver.getParent(normSource)}/${filename}` : filename);
    if (entry && entry.asset.relativePath !== newPath) {
      this.files.delete(entry.asset.relativePath);
      this.registerVirtualFile(newPath, entry.blob, entry.asset.metadata);
    }
  }

  async delete(path: string, isDirectory = false): Promise<void> {
    const norm = PathResolver.normalize(path);
    if (isDirectory) {
      this.directories.delete(norm);
      const prefix = `${norm}/`;
      // Delete child files
      const toDelete: string[] = [];
      for (const p of this.files.keys()) {
        if (p.startsWith(prefix)) {
          toDelete.push(p);
        }
      }
      for (const p of toDelete) {
        this.files.delete(p);
      }
      // Delete child dirs
      const dirDelete: string[] = [];
      for (const d of this.directories) {
        if (d.startsWith(prefix)) {
          dirDelete.push(d);
        }
      }
      for (const d of dirDelete) {
        this.directories.delete(d);
      }
    } else {
      this.files.delete(norm);
    }
  }

  async exportFile(path: string): Promise<Blob> {
    const norm = PathResolver.normalize(path);
    const entry = this.files.get(norm);
    if (!entry) {
      throw new Error(`File not found for export: "${norm}"`);
    }
    return entry.blob;
  }

  getAllFiles(): AssetFile[] {
    return Array.from(this.files.values()).map((v) => v.asset);
  }

  getAllDirectories(): string[] {
    return Array.from(this.directories).sort();
  }
}
