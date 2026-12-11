import { expect, test, type Page } from '@playwright/test';
import { mockArasaac } from './arasaac-mock.ts';
import { fakeFolders, readFolders, rememberMetacomFolder, writeFolders } from './folders.ts';
import { metacomCard, openAppSettings, openSymbolSettings } from './metacom-folder.ts';

/*
 * A folder the browser let go of, said on the main screen and given back in
 * one press.
 *
 * What happened on 2026-12-02: after a reload Chrome had withdrawn the
 * permission on the data folder and on the METACOM folder. The page showed the
 * browser's older copy and no pictures, and the only sentence about it was
 * behind the gear. These run that reload against e2e/folders.ts's stand-in
 * folders, with the page's own code - sicherung's Ablage, bildquelle's
 * provider - doing the restoring and the asking.
 *
 * Unlike the editor, bildhaft does not reload after the press. It reads the
 * folder again and redraws the sidebar and the open Sammlung in place
 * (`folderBack` in src/app/boot.ts).
 */

const notice = (page: Page) => page.locator('#folderAccess');
const rows = (page: Page) => page.locator('.sidebar__section--collections .collections__item');
const allow = (page: Page) => notice(page).getByRole('button', { name: 'Zugriff erlauben' });

async function start(page: Page): Promise<void> {
  await mockArasaac(page);
  await fakeFolders(page);
  await page.goto('/');
  await expect(page.getByLabel('Satz eingeben')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
}

/** Makes „Lautstark“ the store through „Deine Daten“, as a person would. */
async function chooseDataFolder(page: Page): Promise<void> {
  await writeFolders(page, { permission: { Lautstark: 'granted' } });
  await page.evaluate(() => {
    (window as unknown as { showDirectoryPicker: () => Promise<File> })
      .showDirectoryPicker = async () => new File([], 'Lautstark');
  });
  await openAppSettings(page);
  await page.locator('.panel > summary').filter({ hasText: 'Deine Daten' }).click();
  /* Not `.where-panel` alone: the voices' Azure panel is drawn in the same shape. */
  const panel = page.locator('details.panel:has(> summary:has-text("Deine Daten")) .where-panel');
  await panel.getByRole('button', { name: 'Ordner wählen …' }).click();
  await panel.getByRole('button', { name: '„Lautstark“ direkt benutzen' }).click();
  // The browser's copy went into the folder, and the panel says it is the store.
  await expect(panel.locator('.where')).toHaveAttribute('data-state', 'idle');
  await expect.poll(async () => Object.keys((await readFolders(page)).files)
    .some((path) => path.startsWith('Lautstark/bildhaft/sammlungen/'))).toBe(true);
  await page.keyboard.press('Escape');
}

test('after a reload with both folders withdrawn, one press asks for both and shows the folder\'s newest state', async ({ page }) => {
  await start(page);
  await chooseDataFolder(page);
  const before = (await rows(page).first().textContent())!.trim();

  /* Another device renamed the Sammlung in the folder while this browser was
     away: the folder is newer than the copy this browser holds. */
  const state = await readFolders(page);
  const file = Object.keys(state.files).find((path) => path.startsWith('Lautstark/bildhaft/sammlungen/'))!;
  const record = JSON.parse(state.files[file]!);
  await writeFolders(page, {
    files: { ...state.files, [file]: JSON.stringify({ ...record, name: 'Aus dem Ordner', updatedAt: record.updatedAt + 1000 }) },
  });
  await rememberMetacomFolder(page, 'METACOM_9', ['trinken', 'essen']);
  // And the browser, between visits, withdrew access to both.
  await writeFolders(page, { permission: { Lautstark: 'prompt', METACOM_9: 'prompt' }, asked: [] });
  await page.reload();
  await expect(page.getByLabel('Satz eingeben')).toBeVisible();

  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toContainText('„Lautstark“ und „METACOM_9“');
  await expect(notice(page)).toContainText('Bei jedem Besuch zulassen');
  // What is on screen is the browser's older copy.
  await expect(rows(page).first()).toContainText(before);

  await allow(page).click();

  await expect(notice(page)).toHaveCount(0);
  expect((await readFolders(page)).asked).toEqual(['Lautstark', 'METACOM_9']);
  await expect(rows(page).first()).toContainText('Aus dem Ordner');
});

test('only the METACOM folder withdrawn: the notice names it, and the press brings it back', async ({ page }) => {
  await start(page);
  await rememberMetacomFolder(page, 'METACOM_9', ['trinken', 'essen']);
  await writeFolders(page, { permission: { METACOM_9: 'prompt' }, asked: [] });
  await page.reload();
  await expect(page.getByLabel('Satz eingeben')).toBeVisible();

  await expect(notice(page)).toContainText('„METACOM_9“');
  await expect(notice(page)).toContainText('fehlen die Bilder');
  await expect(notice(page)).not.toContainText('Lautstark');

  await allow(page).click();
  await expect(notice(page)).toHaveCount(0);
  expect((await readFolders(page)).asked).toEqual(['METACOM_9']);
});

test('nothing is said while every folder works', async ({ page }) => {
  await start(page);
  await rememberMetacomFolder(page, 'METACOM_9', ['trinken']);
  await writeFolders(page, { permission: { METACOM_9: 'granted' } });
  await page.reload();
  await expect(page.getByLabel('Satz eingeben')).toBeVisible();
  /* Once the METACOM card offers itself as a choice, bildquelle's restore has
     answered and the gate has had its say. */
  await openSymbolSettings(page);
  await expect(metacomCard(page).getByRole('radio')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

/*
 * 2026-12-05, in the editor: the tab had been open for two days when Chrome let
 * go of the METACOM folder, with no reload in between. The pictures went and
 * the notice stayed hidden, because bildquelle only asked the browser at start.
 * Since bildquelle 2.8.0 the gate looks again whenever the page comes back into
 * view, and bildhaft mounts the same gate.
 */
test('the METACOM folder withdrawn while the page is open: coming back to it shows the notice, and one press brings it back', async ({ page }) => {
  await start(page);
  await rememberMetacomFolder(page, 'METACOM_9', ['trinken', 'essen']);
  await writeFolders(page, { permission: { METACOM_9: 'granted' }, asked: [] });
  await page.reload();
  await expect(page.getByLabel('Satz eingeben')).toBeVisible();
  // Restore has answered with the folder readable, as in the test above.
  await openSymbolSettings(page);
  await expect(metacomCard(page).getByRole('radio')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notice(page)).toHaveCount(0);

  // The browser lets go while nobody is looking, and the page is not reloaded.
  await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });
  await writeFolders(page, { permission: { METACOM_9: 'prompt' } });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(notice(page)).toContainText('„METACOM_9“');
  await expect(notice(page)).toContainText('fehlen die Bilder');

  await allow(page).click();
  await expect(notice(page)).toHaveCount(0);
  expect((await readFolders(page)).asked).toEqual(['METACOM_9']);
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
});
