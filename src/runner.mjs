// A sprite that paces back and forth along a fixed-width track.
//
// Position comes from the wall clock, the same way the pet frames do, so the
// sprite advances every time Claude Code re-renders the statusline without
// anything having to keep state between runs.

// Walks 0 → width-1, then back down to 1, then repeats. The endpoints are
// visited once per lap so the turn does not stutter.
export function runnerStep(width, speedMs, now = Date.now()) {
  const track = Math.max(1, Math.floor(width));
  if (track === 1) return { pos: 0, goingRight: true, step: 0 };

  const cycle = track * 2 - 2;
  const step = Math.floor(now / Math.max(1, speedMs)) % cycle;
  const goingRight = step < track;

  return {
    pos: goingRight ? step : cycle - step,
    goingRight,
    step,
  };
}

// The rendered track is always the same printable width, so the rest of the
// line never shifts as the sprite moves.
export function renderRunner(width, speedMs, sprites, now = Date.now()) {
  const track = Math.max(1, Math.floor(width));
  const { pos, goingRight, step } = runnerStep(track, speedMs, now);

  const frames = (goingRight ? sprites?.right : sprites?.left) ?? [];
  if (frames.length === 0) return '';
  const sprite = frames[step % frames.length];

  return ' '.repeat(pos) + sprite + ' '.repeat(Math.max(0, track - 1 - pos));
}
