'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import type { AssetFile } from '../types/AssetTypes';
import { WaveformRenderer } from './WaveformRenderer';
import { FileValidation } from '../filesystem/FileValidation';

interface AudioViewerProps {
  asset: AssetFile;
  readFile: (path: string) => Promise<Blob>;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
}

export const AudioViewer: React.FC<AudioViewerProps> = ({
  asset,
  readFile,
  onNavigatePrev,
  onNavigateNext,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Load audio file blob and extract peaks for waveform
  useEffect(() => {
    let active = true;
    let url: string | null = null;

    const loadAudio = async () => {
      try {
        const blob = asset.blob || (await readFile(asset.relativePath));
        url = URL.createObjectURL(blob);
        if (active) {
          setAudioUrl(url);
        }

        // Extract peaks for waveform
        const extracted = await WaveformRenderer.extractPeaks(blob, 140);
        if (active) {
          setPeaks(extracted);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to decode audio');
        }
      }
    };

    loadAudio();

    return () => {
      active = false;
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [asset, readFile]);

  // Keep waveform canvas in sync with playback progress
  const updateCanvas = useCallback(() => {
    if (!canvasRef.current) return;
    const progress = duration > 0 ? currentTime / duration : 0;
    WaveformRenderer.renderToCanvas(canvasRef.current, peaks, progress, {
      barColor: '#334155',
      progressColor: '#38bdf8',
      cursorColor: '#f43f5e',
      barGap: 2,
    });
  }, [currentTime, duration, peaks]);

  useEffect(() => {
    updateCanvas();
  }, [updateCanvas]);

  // Resize canvas according to display width
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          canvas.width = Math.floor(width * window.devicePixelRatio);
          canvas.height = Math.floor(height * window.devicePixelRatio);
          updateCanvas();
        }
      }
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [updateCanvas]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch((err) => {
        console.warn('Playback error:', err);
      });
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration || 0);
      audioRef.current.volume = isMuted ? 0 : volume;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.loop = isLooping;
    }
  };

  const handleSeek = (newProgress: number) => {
    if (!audioRef.current || duration <= 0) return;
    const target = Math.max(0, Math.min(duration, newProgress * duration));
    audioRef.current.currentTime = target;
    setCurrentTime(target);
  };

  const handleWaveformClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const progress = clickX / rect.width;
    handleSeek(progress);
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (audioRef.current) {
      audioRef.current.volume = newVol;
    }
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (audioRef.current) {
      audioRef.current.volume = next ? 0 : volume;
    }
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const toggleLoop = () => {
    const next = !isLooping;
    setIsLooping(next);
    if (audioRef.current) {
      audioRef.current.loop = next;
    }
  };

  const formatSeconds = (sec: number): string => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100 select-none">
      {/* Hidden Native Audio Element */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
        />
      )}

      {/* Header Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-300 truncate max-w-48">{asset.name}</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-400 font-mono text-[10px]">
            AUDIO
          </span>
          <span className="text-slate-500">({FileValidation.formatBytes(asset.size)})</span>
        </div>

        <div className="flex items-center gap-1.5">
          {onNavigatePrev && (
            <button
              onClick={onNavigatePrev}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
              title="Previous Asset"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          {onNavigateNext && (
            <button
              onClick={onNavigateNext}
              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white"
              title="Next Asset"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Waveform Visualization Canvas (Click & Scrub) */}
      <div className="p-4 bg-slate-900/40 border-b border-slate-800 flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Interactive Waveform</span>
          <span className="font-mono text-cyan-400">
            {formatSeconds(currentTime)} / {formatSeconds(duration)}
          </span>
        </div>

        <div className="relative h-28 bg-slate-900 rounded-lg p-2 border border-slate-800 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            onClick={handleWaveformClick}
            className="w-full h-full cursor-pointer rounded"
          />
        </div>
      </div>

      {/* Playback Controls & Settings */}
      <div className="p-4 flex flex-col gap-4">
        {error && (
          <div className="p-2.5 bg-red-950/40 border border-red-800 text-red-400 text-xs rounded">
            {error}
          </div>
        )}

        {/* Primary Transport Controls */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={togglePlay}
              className="w-12 h-12 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white flex items-center justify-center shadow-lg shadow-cyan-900/30 transition-transform active:scale-95"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                  <path fillRule="evenodd" d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg className="w-6 h-6 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                  <path fillRule="evenodd" d="M8 5v14l11-7z" clipRule="evenodd" />
                </svg>
              )}
            </button>

            <button
              onClick={toggleLoop}
              className={`p-2 rounded border text-xs flex items-center gap-1.5 transition-colors ${
                isLooping
                  ? 'bg-cyan-950 border-cyan-500 text-cyan-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle Loop"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Loop
            </button>
          </div>

          {/* Speed Selector */}
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded p-1 text-xs">
            <span className="text-[10px] text-slate-500 px-1">SPEED</span>
            {[0.5, 1, 1.5, 2].map((rate) => (
              <button
                key={rate}
                onClick={() => handleRateChange(rate)}
                className={`px-2 py-0.5 rounded text-[11px] ${
                  playbackRate === rate
                    ? 'bg-cyan-600 text-white font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        {/* Volume Slider */}
        <div className="flex items-center gap-3 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
          <button
            onClick={toggleMute}
            className="text-slate-400 hover:text-white"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted || volume === 0 ? (
              <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
              </svg>
            )}
          </button>

          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={isMuted ? 0 : volume}
            onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
            className="flex-1 accent-cyan-500 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
          />
          <span className="text-xs font-mono text-slate-400 min-w-8 text-right">
            {Math.round((isMuted ? 0 : volume) * 100)}%
          </span>
        </div>

        {/* Audio File Attributes */}
        <div className="bg-slate-900/40 p-3 rounded-lg border border-slate-800/80 text-xs flex flex-col gap-1.5 text-slate-400">
          <div className="flex justify-between">
            <span className="text-slate-500">MIME Type:</span>
            <span className="font-mono text-slate-300">{asset.mimeType}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">File Size:</span>
            <span className="font-mono text-slate-300">{FileValidation.formatBytes(asset.size)}</span>
          </div>
          {asset.metadata?.sampleRate && (
            <div className="flex justify-between">
              <span className="text-slate-500">Sample Rate:</span>
              <span className="font-mono text-slate-300">{String(asset.metadata.sampleRate)} Hz</span>
            </div>
          )}
          {asset.metadata?.channels && (
            <div className="flex justify-between">
              <span className="text-slate-500">Channels:</span>
              <span className="font-mono text-slate-300">
                {asset.metadata.channels === 1 ? 'Mono (1 ch)' : `${asset.metadata.channels} Channels`}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-auto px-3 py-1.5 bg-slate-900/90 border-t border-slate-800 text-[11px] text-slate-400">
        Path: {asset.relativePath}
      </div>
    </div>
  );
};
