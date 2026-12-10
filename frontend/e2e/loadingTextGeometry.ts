import { expect, type Locator } from '@playwright/test';

/** Compare the visible bar with the resulting text, rather than just its outer box. */
export async function pendingTextPosition(slot: Locator) {
  await slot.page().evaluate(() => document.fonts.ready);
  const bone = slot.locator('.loading-bone').first();
  await expect(bone).toBeVisible();
  const rect = await bone.boundingBox();
  if (!rect) throw new Error('Missing visible text skeleton');
  return { x: rect.x, centerY: rect.y + rect.height / 2 };
}

export async function expectTextPosition(slot: Locator, before: Awaited<ReturnType<typeof pendingTextPosition>>, verticalTolerance = 2) {
  const text = await slot.evaluate(element => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const parent = node.parentElement;
      if (!parent || getComputedStyle(parent).visibility === 'hidden' || parent.closest('[aria-hidden="true"]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = Array.from(range.getClientRects()).find(box => box.width > 0 && box.height > 0);
      if (rect) return { x: rect.x, centerY: rect.y + rect.height / 2 };
    }
    throw new Error('Missing loaded text');
  });
  expect(Math.abs(before.x - text.x), 'skeleton/text horizontal anchor').toBeLessThanOrEqual(1);
  expect(Math.abs(before.centerY - text.centerY), 'skeleton/text line center').toBeLessThanOrEqual(verticalTolerance);
}
