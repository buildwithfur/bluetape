import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

const SHAPES = {
  today: (
    <>
      <Rect x={4} y={5} width={16} height={15} rx={3} />
      <Path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  shopping: (
    <Path d="M4 8h16l-1.6 10.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8zM8.5 8a3.5 3.5 0 0 1 7 0" />
  ),
  meals: <Path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 12h2M20 12h2M9 3v3M15 3v3" />,
  notes: <Path d="M5 4h14v11l-5 5H5zM14 20v-5h5" />,
  add: <Path d="M12 5v14M5 12h14" />,
  remove: <Path d="M5 12h14" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  next: <Path d="M9 5l7 7-7 7" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  trash: <Path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  alert: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7.5v5.5M12 16.5v.01" />
    </>
  ),
  alarm: (
    <>
      <Circle cx={12} cy={13} r={7} />
      <Path d="M12 9v4l2.5 2M4 5l3-2M20 5l-3-2" />
    </>
  ),
  open: <Path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9" />,
  share: <Path d="M12 15V4M8 7.5L12 3.5l4 4M7 11H5v9h14v-9h-2" />,
  copy: <Path d="M9 9h11v11H9zM15 9V4H4v11h5" />,
  link: (
    <Path d="M10 14l4-4M11 7l2-2a4.2 4.2 0 0 1 6 6l-2 2M13 17l-2 2a4.2 4.2 0 0 1-6-6l2-2" />
  ),
  person: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M5 20c0-3.6 3-6 7-6s7 2.4 7 6" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
    </>
  ),
  refresh: <Path d="M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5" />,
  pin: <Path d="M9 3h6l-1 7 4 4H6l4-4zM12 14v7" />,
  microphone: (
    <>
      <Rect x={9} y={3} width={6} height={11} rx={3} />
      <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  camera: (
    <>
      <Path d="M4 8h4l1.5-3h5L16 8h4v11H4z" />
      <Circle cx={12} cy={13} r={3.5} />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={6} />
      <Path d="M16 16l4 4" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type LineIconName = keyof typeof SHAPES;

/** Bluetape's own icons: one line weight, round ends. */
export function LineIcon({
  name,
  size = 22,
  color = colors.ink,
  weight = 2,
}: {
  name: LineIconName;
  size?: number;
  color?: string;
  weight?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
    >
      {SHAPES[name]}
    </Svg>
  );
}
