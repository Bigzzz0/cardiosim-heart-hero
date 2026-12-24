export type ScrollMetrics = { scrollTop: number; scrollHeight: number; clientHeight: number };

const minimumThumb = 44;

/** Thumb size and offset inside a rail as tall as the visible part of the list. */
export function railThumb({ scrollTop, scrollHeight, clientHeight }: ScrollMetrics) {
  const range = scrollHeight - clientHeight;
  if (clientHeight <= 0 || range <= 4) return null;
  const height = Math.min(clientHeight, Math.max(minimumThumb, clientHeight * clientHeight / scrollHeight));
  const progress = Math.min(1, Math.max(0, scrollTop / range));
  return { height, top: progress * (clientHeight - height) };
}

/** Scroll position that puts the thumb's top edge at a point on the rail. */
export function scrollTopForThumb(thumbTop: number, metrics: ScrollMetrics) {
  const thumb = railThumb(metrics);
  if (!thumb) return 0;
  const travel = metrics.clientHeight - thumb.height;
  if (travel <= 0) return 0;
  return Math.min(1, Math.max(0, thumbTop / travel)) * (metrics.scrollHeight - metrics.clientHeight);
}
