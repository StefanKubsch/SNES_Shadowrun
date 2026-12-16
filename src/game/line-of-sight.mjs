import { roomTransitionState } from '../state/room-transition.mjs';
// The line of sight from a viewer object to a target object through the map boxes of
// the current cell list (lifted from 81:A25F; the register-level version in
// proof/replay/line-of-sight.mjs stays for the shooting natives 80:8AB5, 80:8A51 and
// 80:8A8C). The sight natives 80:8BC5, 80:8C08, 80:8C8D and 80:8CCF use it
// (src/game/combat-targets.mjs).
//
// Positions count in box units (coordinates over 4) and cell units (over 16). The
// cell list at the long pointer in the direct page FC holds a count byte and then
// 12-byte box records: x0, y0, an unused word, x1, y1 (box units) and the height. A
// box blocks the sight when three tests pass:
// 1. it overlaps the bounding box of the line on both axes;
// 2. in the plan view the line passes between its corners: the distances from the
//    viewer's cell to the box edges along the direction of travel, times the line's
//    spans, compared crosswise as byte products;
// 3. the line's height where it meets the box edge (the eye height plus the box's
//    rise times the span over the edge distance, as a byte product and a word by byte
//    division) reaches the target's bottom; at or above the target's top it blocks,
//    below it a gap of less than half the target's box height marks a low box.
// The arithmetic stays in 16 bits as in the original, with its wraps.
import { byteProduct, wordQuotient } from '../system/arithmetic.mjs';
import { BYTE_BITS, BYTE_MASK, LONG_MASK, WORD_MASK } from '../constants/bits.mjs';
import { objectWord, objectWordIn } from '../state/objects.mjs';
import { sightBox, sightBoxCount, sightBoxEnd } from '../content/room-lists.mjs';

// Coordinates to box units and box units to cell units.
const BOX_SHIFT = 2,
  CELL_SHIFT = 2;
// The quadrant bits: the target lies left of (x) or above (y) the viewer.
const LEFT = 2,
  ABOVE = 1;

const swapBytes = (value) => ((value >>> BYTE_BITS) | (value << BYTE_BITS)) & WORD_MASK;

// The line from the viewer to the target: its bounding box in box units, the viewer's
// cell, the cell spans with their bytes swapped (the span in the high byte, as the
// original combines it with an edge distance), the quadrant, the eye height and the target's bottom, top and
// box height.
function sightLine(mem, viewer, target) {
  const { wram } = mem;
  const viewerX = objectWord(mem, 'x', viewer) >>> BOX_SHIFT,
    viewerY = objectWord(mem, 'y', viewer) >>> BOX_SHIFT,
    targetX = objectWord(mem, 'x', target) >>> BOX_SHIFT,
    targetY = objectWord(mem, 'y', target) >>> BOX_SHIFT,
    cellX = viewerX >>> CELL_SHIFT,
    cellY = viewerY >>> CELL_SHIFT;
  let quadrant = 0;
  const span = (to, from, bit) => {
    const difference = (to >>> CELL_SHIFT) - from;
    if (difference >= 0) return swapBytes(difference);
    quadrant |= bit;
    return swapBytes(-difference);
  };
  const spanX = span(targetX, cellX, LEFT),
    spanY = span(targetY, cellY, ABOVE);
  const targetBox = objectWordIn(wram, 'boxHeight', target),
    targetBottom = objectWord(mem, 'height', target) >>> BOX_SHIFT,
    viewerBox = objectWordIn(wram, 'boxHeight', viewer);
  // The eye at three quarters of the viewer's box.
  const eye =
    ((objectWord(mem, 'height', viewer) >>> BOX_SHIFT) + (viewerBox >>> 1) + (viewerBox >>> 2)) &
    WORD_MASK;
  return {
    minX: Math.min(viewerX, targetX),
    maxX: Math.max(viewerX, targetX),
    minY: Math.min(viewerY, targetY),
    maxY: Math.max(viewerY, targetY),
    cellX,
    cellY,
    spanX,
    spanY,
    quadrant,
    eye,
    targetBottom,
    targetTop: (targetBottom + targetBox) & WORD_MASK,
    targetBox,
  };
}

// The distance in cell units from the viewer's cell to a box edge along the direction
// of travel: the 16-bit difference and whether it is not negative.
function edgeDistance(edge, cell, backwards) {
  const near = edge >>> CELL_SHIFT,
    difference = backwards ? cell - near : near - cell;
  return { value: difference & WORD_MASK, ahead: difference >= 0 };
}
// A box's edges seen from the viewer: the near and far x and y edges along the
// direction of travel.
function boxEdges(box, line) {
  const left = (line.quadrant & LEFT) !== 0,
    above = (line.quadrant & ABOVE) !== 0;
  return {
    nearX: edgeDistance(left ? box.x1 : box.x0, line.cellX, left),
    farX: edgeDistance(left ? box.x0 : box.x1, line.cellX, left),
    nearY: edgeDistance(above ? box.y1 : box.y0, line.cellY, above),
    farY: edgeDistance(above ? box.y0 : box.y1, line.cellY, above),
  };
}

// The crosswise product of an edge distance and a swapped span: the original combines
// both into one word (distance ORed with the span in the high byte) and multiplies its
// low byte by its high byte.
function crossProduct(distance, span) {
  const factors = (distance.value | span) & WORD_MASK;
  return byteProduct(factors, factors >>> BYTE_BITS);
}

// 2. The line passes between the box corners in the plan view (81:A344).
function linePassesBox(line, edges) {
  const { nearX, farX, nearY, farY } = edges;
  if (!farX.ahead) return false;
  if (nearY.ahead) {
    if (crossProduct(farX, line.spanY) < crossProduct(nearY, line.spanX)) return false;
  } else if (!farY.ahead) return false;
  if (!farY.ahead || !nearX.ahead) return true;
  return crossProduct(farY, line.spanX) >= crossProduct(nearX, line.spanY);
}

// 3. The line's height at the meeting edge against the target (81:A5B3 to 81:A656).
// axis is 'x' or 'y'; result.lowBox is set for a box just below the line.
function heightBlocks(line, box, edges, axis, result) {
  const near = axis === 'x' ? edges.nearX : edges.nearY,
    far = axis === 'x' ? edges.farX : edges.farY,
    span = (axis === 'x' ? line.spanX : line.spanY) >>> BYTE_BITS;
  // The box's rise above the eye in 8 bits.
  const rise = (box.height & BYTE_MASK) - (line.eye & BYTE_MASK),
    rising = rise >= 0;
  const quotient = wordQuotient(
    byteProduct(Math.abs(rise), span),
    (rising ? near : far).value & BYTE_MASK,
  );
  let height;
  if (rising) {
    height = line.eye + quotient;
    // Past FFFF the line runs out of the height range: blocked.
    if (height > WORD_MASK) return true;
  } else {
    // The original subtracts with the carry clear, one more.
    height = line.eye - quotient - 1;
    if (height < 0) return false;
  }
  if (height < line.targetBottom) return false;
  if (height >= line.targetTop) return true;
  if ((((line.targetTop - height) << 1) & WORD_MASK) < line.targetBox) result.lowBox = true;
  return false;
}

// The axis of the edge where the line meets the box (81:A55C): y when the near x edge
// lies behind the viewer, x when the near y edge does, otherwise by the products. That
// last test compares the box record's offset (the Y register, CPY) with the second
// product instead of the first, which the original computes and drops.
function meetingAxis(line, edges, recordOffset) {
  if (!edges.nearX.ahead) return 'y';
  if (!edges.nearY.ahead) return 'x';
  return recordOffset >= crossProduct(edges.nearY, line.spanX) ? 'y' : 'x';
}

// Whether a box of the cell list blocks the sight from viewer to target (object
// indices). Returns { blocked, lowBox }: lowBox marks a box whose top lies just below
// the line (the original's direct page word 68 = FFFF), which the shooting natives read.
export function lineOfSight(mem, viewer, target) {
  const list = roomTransitionState(mem.wram).sight.address & LONG_MASK,
    result = { blocked: false, lowBox: false },
    count = sightBoxCount(mem, list);
  if (count === 0) return result;
  const line = sightLine(mem, viewer, target);
  for (let n = 0; n < count; n++) {
    const box = sightBox(mem, list, n);
    // 1. The box overlaps the line's bounding box.
    if (line.maxX < box.x0 || line.maxY < box.y0 || box.x1 < line.minX || box.y1 < line.minY)
      continue;
    const edges = boxEdges(box, line);
    if (!linePassesBox(line, edges)) continue;
    const axis = meetingAxis(line, edges, sightBoxEnd(n) & WORD_MASK);
    if (heightBlocks(line, box, edges, axis, result)) {
      result.blocked = true;
      return result;
    }
  }
  return result;
}
