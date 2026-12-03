# Hooks Documentation

## 1. usePullToRefresh (`src/hooks/usePullToRefresh.ts`)

Zero-clutter pull-to-refresh hook. Only activates on downward drag when the scroll container is at `scrollTop === 0`.

### Usage

```tsx
import { usePullToRefresh } from '@/hooks/usePullToRefresh';

const pullToRefresh = usePullToRefresh(fetchSchedule);

// Attach to your scroll container:
<div
  ref={pullToRefresh.scrollRef}
  onTouchStart={pullToRefresh.handlers.onTouchStart}
  onTouchMove={pullToRefresh.handlers.onTouchMove}
  onTouchEnd={pullToRefresh.handlers.onTouchEnd}
  onTouchCancel={pullToRefresh.handlers.onTouchCancel}
>
  {/* Pull slot renders automatically */}
  <div style={{ height: pullToRefresh.pullY }}>
    {pullToRefresh.status === 'syncing' ? <Spinner /> : null}
    {pullToRefresh.status === 'done' && pullToRefresh.feedback}
  </div>
  {/* content */}
</div>
```

### Return Value

| Property | Type | Description |
|----------|------|-------------|
| `scrollRef` | `RefObject<HTMLDivElement>` | Attach to scroll container |
| `pullY` | `number` | Current slot height in px (0 to 44) |
| `status` | `'idle' \| 'pulling' \| 'ready' \| 'syncing' \| 'done'` | Pull state |
| `feedback` | `string` | Transient confirmation line ('Updated just now' / 'Offline • Saved schedule') |
| `handlers` | `PullToRefreshHandlers` | Touch event handlers (`onTouchStart`, `onTouchMove`, `onTouchEnd`, `onTouchCancel`) |

### Configuration Constants

| Constant | Value | Purpose |
|----------|-------|---------|
| `THRESHOLD` | `65` | px of damped pull required to trigger refresh + haptic snap |
| `MAX_PULL` | `96` | px cap on damped pull distance |
| `SNAP_HEIGHT` | `44` | px slot held while syncing |
| `FEEDBACK_MS` | `1000` | ms confirmation line displays before collapse |
| `DAMPING` | `0.45` | Rubber-band resistance multiplier (`dy * 0.45`) |

### Behavior

1. **Touch start**: Only tracks if `scrollTop === 0` on the real scroll container (resolved via `resolveScrollTop()` walking up parents). Ignores drags starting inside `[data-no-ptr]` elements (overlays, toasts).
2. **Touch move**: Computes `rawDy`, applies `dy * 0.45` damping, caps at `MAX_PULL`. When `damped >= THRESHOLD` and not yet ticked, fires one `ImpactStyle.Light` haptic (native only) and sets status to `'ready'`.
3. **Touch end**: If `pullY >= THRESHOLD`, sets status to `'syncing'`, pulls slot to `SNAP_HEIGHT` (44px), calls `onRefresh()`. On resolve (or catch → `false`), sets feedback line and status to `'done'`. After `FEEDBACK_MS` (1000ms), collapses slot to 0 and resets to `'idle'`.
4. **Touch cancel**: Collapses slot without triggering refresh.
5. **Re-entry guard**: `syncing` ref prevents concurrent refreshes. Timer cleared on new touch start to cancel in-flight collapse.

### Integration Requirements

- The scroll container must have `overscroll-behavior-y: none` (already on `html, body, main` in `index.css`)
- Attach `data-no-ptr` to any fixed overlays (toasts, speaker sheet, image modal) to prevent pull-to-refresh from hijacking their drag gestures

---

## 2. useDelayedLoading (`src/hooks/useDelayedLoading.ts`)

Zero-clutter pull-to-refresh hook. Only activates on downward drag when the scroll container is at `scrollTop === 0`.

### Usage

```tsx
import { usePullToRefresh } from '@/hooks/usePullToRefresh';

const pullToRefresh = usePullToRefresh(fetchSchedule);

// Attach to your scroll container:
<div
  ref={pullToRefresh.scrollRef}
  onTouchStart={pullToRefresh.handlers.onTouchStart}
  onTouchMove={pullToRefresh.handlers.onTouchMove}
  onTouchEnd={pullToRefresh.handlers.onTouchEnd}
  onTouchCancel={pullToRefresh.handlers.onTouchCancel}
>
  {/* Pull slot renders automatically */}
  <div style={{ height: pullToRefresh.pullY }}>
    {pullToRefresh.status === 'syncing' ? <Spinner /> : null}
    {pullToRefresh.status === 'done' && pullToRefresh.feedback}
  </div>
  {/* content */}
</div>
```

### Return Value

| Property | Type | Description |
|----------|------|-------------|
| `scrollRef` | `RefObject<HTMLDivElement>` | Attach to scroll container |
| `pullY` | `number` | Current slot height in px (0 to 44) |
| `status` | `'idle' \| 'pulling' \| 'ready' \| 'syncing' \| 'done'` | Pull state |
| `feedback` | `string` | Transient confirmation line ('Updated just now' / 'Offline • Saved schedule') |
| `handlers` | `PullToRefreshHandlers` | Touch event handlers (`onTouchStart`, `onTouchMove`, `onTouchEnd`, `onTouchCancel`) |

### Configuration Constants

| Constant | Value | Purpose |
|----------|-------|---------|
| `THRESHOLD` | `65` | px of damped pull required to trigger refresh + haptic snap |
| `MAX_PULL` | `96` | px cap on damped pull distance |
| `SNAP_HEIGHT` | `44` | px slot held while syncing |
| `FEEDBACK_MS` | `1000` | ms confirmation line displays before collapse |
| `DAMPING` | `0.45` | Rubber-band resistance multiplier (`dy * 0.45`) |

### Behavior

1. **Touch start**: Only tracks if `scrollTop === 0` on the real scroll container (resolved via `resolveScrollTop()` walking up parents). Ignores drags starting inside `[data-no-ptr]` elements (overlays, toasts).
2. **Touch move**: Computes `rawDy`, applies `dy * 0.45` damping, caps at `MAX_PULL`. When `damped >= THRESHOLD` and not yet ticked, fires one `ImpactStyle.Light` haptic (native only) and sets status to `'ready'`.
3. **Touch end**: If `pullY >= THRESHOLD`, sets status to `'syncing'`, pulls slot to `SNAP_HEIGHT` (44px), calls `onRefresh()`. On resolve (or catch → `false`), sets feedback line and status to `'done'`. After `FEEDBACK_MS` (1000ms), collapses slot to 0 and resets to `'idle'`.
4. **Touch cancel**: Collapses slot without triggering refresh.
5. **Re-entry guard**: `syncing` ref prevents concurrent refreshes. Timer cleared on new touch start to cancel in-flight collapse.

### Integration Requirements

- The scroll container must have `overscroll-behavior-y: none` (already on `html, body, main` in `index.css`)
- Attach `data-no-ptr` to any fixed overlays (toasts, speaker sheet, image modal) to prevent pull-to-refresh from hijacking their drag gestures

---

## 2. useDelayedLoading (`src/hooks/useDelayedLoading.ts`)

### Usage

```tsx
import { useDelayedLoading } from '@/hooks/useDelayedLoading';

const isLoading = await fetchData();
const showLoading = useDelayedLoading(isLoading, 180);

// In render:
{showLoading && <Skeleton />}
{!showLoading && <Content />}
```

### Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `isLoading` | `boolean` | — | Whether data is currently loading |
| `thresholdMs` | `number` | `180` | Milliseconds to wait before showing loading state |

### Returns

| Value | Type | Description |
|-------|------|-------------|
| `showLoading` | `boolean` | `true` only if loading has persisted for `thresholdMs` |

### Behavior

- Never flashes skeletons on fast network responses
- If `isLoading` becomes `false` before the threshold, the loading state never displays
- Cleanup clears pending timers on unmount

---

## 3. useIdlePreload (`src/hooks/useIdlePreload.ts`)

### Usage

```tsx
import { useIdlePreload } from '@/hooks/useIdlePreload';

// Pre-warm the disk cache for key images
useIdlePreload([
  'https://.../speaker1.webp',
  'https://.../speaker2.webp',
  'https://.../bts1.webp',
]);
```

### Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `imageUrls` | `string[]` | `[]` | Array of image URLs to pre-warm in the browser cache |

### Behavior

- Uses `requestIdleCallback` when available, falling back to `setTimeout(cb, 300)`
- Creates `new Image()` with `img.decoding = 'async'` for each URL
- Images are fetched and cached by the browser for later use
- Cleanup cancels any pending idle callback
