import type { LngLat, Map as MapLibreMap } from 'maplibre-gl';
import { hapticImpact } from '../lib/nativeBridge';

export interface LongPressLocation {
  lng: number;
  lat: number;
  elevationM: number;
}

export interface AlpineGesturesOptions {
  getElevationM: (lng: number, lat: number) => number;
  onLongPress?: (loc: LongPressLocation) => void;
}

const DOUBLE_TAP_WINDOW_MS = 320;
const DOUBLE_TAP_MAX_DISTANCE_PX = 34;
const DOUBLE_TAP_DRAG_THRESHOLD_PX = 6;
const LONG_PRESS_DELAY_MS = 480;
const LONG_PRESS_MAX_MOVE_PX = 8;

/**
 * Pure helper converting vertical drag distance (px) during a one-finger
 * double-tap-and-drag gesture into a MapLibre zoom delta.
 * Dragging down (+deltaY) zooms in (+); dragging up (-deltaY) zooms out (-).
 */
export function computeDoubleTapDragZoomDelta(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  // ~83px vertical drag corresponds to 1.0 zoom level; clamp per-event spikes
  const raw = deltaY * 0.012;
  return Math.max(-1.5, Math.min(1.5, raw));
}

function getCanvasPoint(canvas: HTMLElement, clientX: number, clientY: number): [number, number] {
  const rect = canvas.getBoundingClientRect();
  return [clientX - rect.left, clientY - rect.top];
}

/**
 * Attaches native-feeling alpine touch gestures to a MapLibre map instance:
 * 1. One-finger double-tap-and-drag zoom (Google Maps style) around the tap anchor.
 * 2. 480ms stationary single-pointer long-press to drop a pin with haptic feedback.
 */
export function attachAlpineGestures(
  map: MapLibreMap,
  options: AlpineGesturesOptions,
): () => void {
  const canvas = map.getCanvas();
  if (!canvas) return () => undefined;

  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  let doubleTapCandidate = false;
  let dragZoomActive = false;
  let anchorX = 0;
  let anchorY = 0;
  let lastDragY = 0;
  let anchorLngLat: LngLat | null = null;
  let disabledDragPanByUs = false;

  let longPressTimer: ReturnType<typeof setTimeout> | null = null;
  let longPressOriginX = 0;
  let longPressOriginY = 0;

  const clearLongPress = () => {
    if (longPressTimer !== null) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  const endDoubleTapDrag = () => {
    doubleTapCandidate = false;
    dragZoomActive = false;
    anchorLngLat = null;
    if (disabledDragPanByUs) {
      disabledDragPanByUs = false;
      try {
        map.dragPan.enable();
      } catch {
        // Map may already be disposed
      }
    }
  };

  const scheduleLongPress = (clientX: number, clientY: number) => {
    clearLongPress();
    if (!options.onLongPress) return;
    longPressOriginX = clientX;
    longPressOriginY = clientY;
    longPressTimer = setTimeout(() => {
      longPressTimer = null;
      if (dragZoomActive) return;
      try {
        const pt = getCanvasPoint(canvas, longPressOriginX, longPressOriginY);
        const lngLat = map.unproject(pt);
        const elevationM = options.getElevationM(lngLat.lng, lngLat.lat);
        hapticImpact('light');
        options.onLongPress?.({
          lng: lngLat.lng,
          lat: lngLat.lat,
          elevationM,
        });
      } catch {
        // Ignore if map was torn down before timer fired
      }
    }, LONG_PRESS_DELAY_MS);
  };

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) {
      clearLongPress();
      endDoubleTapDrag();
      lastTapTime = 0;
      return;
    }

    const touch = e.touches[0];
    const now = Date.now();
    const dist = Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY);

    if (now - lastTapTime <= DOUBLE_TAP_WINDOW_MS && dist <= DOUBLE_TAP_MAX_DISTANCE_PX) {
      doubleTapCandidate = true;
      dragZoomActive = false;
      anchorX = touch.clientX;
      anchorY = touch.clientY;
      lastDragY = touch.clientY;
      try {
        anchorLngLat = map.unproject(getCanvasPoint(canvas, touch.clientX, touch.clientY));
      } catch {
        anchorLngLat = null;
      }
      lastTapTime = 0;
      clearLongPress();
      return;
    }

    lastTapTime = now;
    lastTapX = touch.clientX;
    lastTapY = touch.clientY;
    scheduleLongPress(touch.clientX, touch.clientY);
  };

  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length !== 1) {
      clearLongPress();
      endDoubleTapDrag();
      return;
    }

    const touch = e.touches[0];

    if (longPressTimer !== null) {
      const moved = Math.hypot(touch.clientX - longPressOriginX, touch.clientY - longPressOriginY);
      if (moved >= LONG_PRESS_MAX_MOVE_PX) {
        clearLongPress();
      }
    }

    if (!doubleTapCandidate) return;

    const totalDy = touch.clientY - anchorY;
    if (!dragZoomActive && Math.abs(totalDy) > DOUBLE_TAP_DRAG_THRESHOLD_PX) {
      dragZoomActive = true;
      clearLongPress();
      try {
        if (map.dragPan.isEnabled()) {
          map.dragPan.disable();
          disabledDragPanByUs = true;
        }
      } catch {
        // Ignore if dragPan is unavailable
      }
    }

    if (dragZoomActive) {
      if (e.cancelable) e.preventDefault();
      const stepDy = touch.clientY - lastDragY;
      lastDragY = touch.clientY;
      const zoomDelta = computeDoubleTapDragZoomDelta(stepDy);
      if (zoomDelta !== 0) {
        const nextZoom = Math.max(
          map.getMinZoom(),
          Math.min(map.getMaxZoom(), map.getZoom() + zoomDelta),
        );
        map.zoomTo(nextZoom, {
          around: anchorLngLat ?? undefined,
          duration: 0,
        });
      }
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    clearLongPress();
    if (dragZoomActive) {
      if (e.cancelable) e.preventDefault();
      endDoubleTapDrag();
    } else if (doubleTapCandidate && e.touches.length === 0) {
      doubleTapCandidate = false;
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    scheduleLongPress(e.clientX, e.clientY);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || longPressTimer === null) return;
    const moved = Math.hypot(e.clientX - longPressOriginX, e.clientY - longPressOriginY);
    if (moved >= LONG_PRESS_MAX_MOVE_PX) {
      clearLongPress();
    }
  };

  const onPointerUpOrCancel = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    clearLongPress();
  };

  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd, { passive: false });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerup', onPointerUpOrCancel, { passive: true });
  canvas.addEventListener('pointercancel', onPointerUpOrCancel, { passive: true });

  return () => {
    clearLongPress();
    endDoubleTapDrag();
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
    canvas.removeEventListener('touchcancel', onTouchEnd);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUpOrCancel);
    canvas.removeEventListener('pointercancel', onPointerUpOrCancel);
  };
}
