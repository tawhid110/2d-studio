import type { LayerSpec, StackLayerSpec } from './schema';

export interface StackSlot {
  layer: LayerSpec;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeStackSlots(
  stack: StackLayerSpec,
  stageWidth: number,
  stageHeight: number,
): StackSlot[] {
  const width = stack.width * stageWidth;
  const height = stack.height * stageHeight;
  const horizontal = stack.direction === 'row';
  const [padX, padY] = Array.isArray(stack.padding)
    ? stack.padding
    : [stack.padding ?? 0, stack.padding ?? 0];
  const mainSize = (horizontal ? width : height) - 2 * (horizontal ? padX * stageWidth : padY * stageHeight);
  const crossSize = (horizontal ? height : width) - 2 * (horizontal ? padY * stageHeight : padX * stageWidth);
  const gap = (stack.gap ?? 0) * (horizontal ? stageWidth : stageHeight);
  const paddingMain = horizontal ? padX * stageWidth : padY * stageHeight;
  const paddingCross = horizontal ? padY * stageHeight : padX * stageWidth;
  const children = stack.children;
  if (children.length === 0) return [];

  const basis = children.map((child) =>
    child.layout?.basis === undefined
      ? mainSize / children.length
      : child.layout.basis * (horizontal ? stageWidth : stageHeight),
  );
  const minSizes = children.map((child, i) =>
    Math.max(
      horizontal ? child.layout?.minWidth ?? 0 : child.layout?.minHeight ?? 0,
      basis[i],
    ),
  );
  const fixed = minSizes.reduce((sum, size) => sum + size, 0) + gap * Math.max(0, children.length - 1);
  const growTotal = children.reduce((sum, child) => sum + (child.layout?.grow ?? 0), 0);
  const remaining = Math.max(0, mainSize - fixed);
  const sizes = minSizes.map((size, i) => size + (growTotal > 0 ? remaining * (children[i].layout?.grow ?? 0) / growTotal : 0));
  const used = sizes.reduce((sum, size) => sum + size, 0) + gap * Math.max(0, children.length - 1);
  if (stack.wrap) {
    let mainCursor = paddingMain;
    let crossCursor = paddingCross;
    let lineCross = 0;
    const slots: StackSlot[] = [];
    children.forEach((layer, index) => {
      const main = sizes[index];
      const cross = crossSize;
      if (mainCursor > paddingMain && mainCursor + main > paddingMain + mainSize) {
        mainCursor = paddingMain;
        crossCursor += lineCross + gap;
        lineCross = 0;
      }
      const x = horizontal
        ? mainCursor + main / 2 - width / 2
        : crossCursor + cross / 2 - height / 2;
      const y = horizontal
        ? crossCursor + cross / 2 - height / 2
        : mainCursor + main / 2 - height / 2;
      slots.push({
        layer,
        x,
        y,
        width: horizontal ? main : cross,
        height: horizontal ? cross : main,
      });
      mainCursor += main + gap;
      lineCross = Math.max(lineCross, cross);
    });
    return slots;
  }
  let cursor = paddingMain;
  let actualGap = gap;
  const justify = stack.justify ?? 'start';
  if (justify === 'center') cursor += Math.max(0, (mainSize - used) / 2);
  else if (justify === 'end') cursor += Math.max(0, mainSize - used);
  else if (justify === 'space-between' && children.length > 1) actualGap += Math.max(0, (mainSize - used) / (children.length - 1));

  return children.map((layer, index) => {
    const main = sizes[index];
    const requestedCross = horizontal ? layer.layout?.minHeight : layer.layout?.minWidth;
    const cross = stack.align === 'stretch' || requestedCross === undefined
      ? crossSize
      : Math.min(crossSize, requestedCross * (horizontal ? stageHeight : stageWidth));
    let crossOffset = paddingCross;
    if (stack.align === 'center') crossOffset += (crossSize - cross) / 2;
    else if (stack.align === 'end') crossOffset += crossSize - cross;
    const x = horizontal
      ? cursor + main / 2 - width / 2
      : crossOffset + cross / 2 - height / 2;
    const y = horizontal
      ? crossOffset + cross / 2 - height / 2
      : cursor + main / 2 - height / 2;
    cursor += main + actualGap;
    return {
      layer,
      x,
      y,
      width: horizontal ? main : cross,
      height: horizontal ? cross : main,
    };
  });
}
