import type { SnapGuideState } from '../types/editor';

export const CENTER_SNAP_THRESHOLD = 0.018;
export const SAFE_MARGIN_RATIO = 0.06;
export const ANGLE_SNAP_STEP = 45;
export const ANGLE_SNAP_TOLERANCE = 4.5;

export interface PositionSnapResult {
  x: number;
  y: number;
  guides: SnapGuideState;
}

export function snapNormalizedPosition(
  rawX: number,
  rawY: number,
  currentAngle: number,
): PositionSnapResult {
  let x = rawX;
  let y = rawY;
  let verticalCenter = false;
  let horizontalCenter = false;

  if (Math.abs(rawX - 0.5) <= CENTER_SNAP_THRESHOLD) {
    x = 0.5;
    verticalCenter = true;
  }

  if (Math.abs(rawY - 0.5) <= CENTER_SNAP_THRESHOLD) {
    y = 0.5;
    horizontalCenter = true;
  }

  const safeBoundsWarning =
    x < SAFE_MARGIN_RATIO ||
    x > 1 - SAFE_MARGIN_RATIO ||
    y < SAFE_MARGIN_RATIO ||
    y > 1 - SAFE_MARGIN_RATIO;

  return {
    x,
    y,
    guides: {
      verticalCenter,
      horizontalCenter,
      safeBoundsWarning,
      snappedAngle: getSnappedAngleIfClose(currentAngle),
    },
  };
}

export function getSnappedAngleIfClose(angleDeg: number): number | null {
  const normalized = ((angleDeg % 360) + 360) % 360;
  const nearest = Math.round(normalized / ANGLE_SNAP_STEP) * ANGLE_SNAP_STEP;
  const diff = Math.abs(normalized - nearest);
  if (diff <= ANGLE_SNAP_TOLERANCE) {
    return nearest % 360;
  }
  return null;
}

export function snapRotationAngle(angleDeg: number): { angle: number; snapped: number | null } {
  const snapped = getSnappedAngleIfClose(angleDeg);
  if (snapped !== null) {
    return { angle: snapped, snapped };
  }
  return { angle: angleDeg, snapped: null };
}
