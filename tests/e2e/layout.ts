import type { Page } from '@playwright/test';

/** How far a button's bottom edge sits above the bottom of the screen, in px (look 4's thumb zone). */
export async function bottomGap(page: Page, name: string) {
  const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
  return page.viewportSize()!.height - (box.y + box.height);
}
