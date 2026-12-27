import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, AppState, View } from 'react-native';
import { parse, SvgAst } from 'react-native-svg';
import { useFocusEffect } from 'expo-router';
import { Label, colors } from './ui';
import { findPreview } from './previewLookup';

const sequence = [0, 1, 2, 1];
const figureBlue = '#365B83';
const parsedFrames = new Map<string, ReturnType<typeof parse>>();
const svgSize = { width: '100%', height: '100%' };

function getBlueFrame(svg: string) {
  const cached = parsedFrames.get(svg);
  if (cached) return cached;
  const ast = parse(svg.replace(/#F4F2ED/gi, figureBlue));
  if (parsedFrames.size >= 48) parsedFrames.delete(parsedFrames.keys().next().value!);
  parsedFrames.set(svg, ast);
  return ast;
}

export function usePreviewMotion() {
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState(0);
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive'
  );
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const appListener = AppState.addEventListener('change', state => setForeground(state !== 'background' && state !== 'inactive'));
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(reduced => { if (mounted) setPlaying(!reduced); })
      .catch(() => { /* Keep the default when the platform cannot report motion preferences. */ });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', reduced => setPlaying(!reduced));
    return () => { mounted = false; listener?.remove(); appListener.remove(); };
  }, []);
  useEffect(() => {
    if (!playing || !focused || !foreground) return;
    const timer = setInterval(() => setFrame(f => (f + 1) % sequence.length), 500);
    return () => clearInterval(timer);
  }, [playing, focused, foreground]);
  return { playing, setPlaying, frame: playing ? sequence[frame] : 0 };
}

export const ExercisePreview = React.memo(function ExercisePreview({ frames, frame, height = 140 }: {
  frames?: string[]; frame: number; height?: number;
}) {
  const svg = frames?.[frame] || frames?.[0];
  const ast = useMemo(() => svg ? getBlueFrame(svg) : null, [svg]);
  return <View style={{ width: '100%', height, backgroundColor: '#ffffff', alignItems: 'center',
    justifyContent: 'center', overflow: 'hidden' }}>
    {ast ? <View style={{ width: '88%', height: '88%' }}>
      <SvgAst ast={ast} override={svgSize} />
    </View> : <Label style={{ color: colors.muted, fontSize: 11, textAlign: 'center' }}>No preview</Label>}
  </View>;
});

function MovingPreview({ frames, height }: { frames: string[]; height: number }) {
  const { frame } = usePreviewMotion();
  return <ExercisePreview frames={frames} frame={frame} height={height} />;
}

export function NamedExercisePreview({ name, height = 140 }: { name: string; height?: number }) {
  const frames = useMemo(() => findPreview(name), [name]);
  return frames?.length ? <MovingPreview frames={frames} height={height} />
    : <ExercisePreview frame={0} height={height} />;
}
