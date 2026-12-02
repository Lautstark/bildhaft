<script lang="ts">
  /*
   * The banners live inside one permanent region rather than being live regions
   * themselves, and that is the same rule the toast is under (conventions.md
   * §3.8): a reader announces a change in something it was already watching.
   *
   * The busy banner used to carry role="status" itself, and the render set its
   * text and *then* inserted the node — so it entered the accessibility tree
   * already carrying the message and announced nothing, every time. The role
   * read as correct in the markup and in review, which is exactly how the
   * toast's version of this survived as long as it did.
   *
   * So the region is the `.banners` element, which is here for the life of the
   * page, and what changes is which banner is inside it. An addition to a live
   * region's subtree is a change, which is what makes this work where the old
   * arrangement could not. The banners themselves carry no role="status": two
   * regions nested inside each other would announce twice.
   *
   * The signature guard this used to need is gone with the hand-written paint.
   * A banner whose condition still holds is a block that was never re-entered,
   * so its spinner is never restarted — which is what the guard was for.
   */
  import { metacom, metacomGate, MetacomProvider } from '@lautstark/bildquelle';
  import { ablageGate } from '@lautstark/sicherung/folder-access';
  import FolderAccess from '@lautstark/sicherung/svelte/FolderAccess';
  import { ablage } from '../db/folder.ts';
  import { sourceStatusLine } from '../ui/symbolSources.ts';
  import { resetSymbolResolution } from '../ui/symbols.ts';
  import { folderBack } from './boot.ts';
  import { followsDefault, provider, providerId, s } from './state.svelte.ts';
  import { syncing } from './syncing.svelte.ts';
  import { openAppSettings } from './settings.ts';
  import { LANG, t } from '../i18n/index.ts';

  /* What the source last said about itself. bildquelle tells us when that
     changes; nothing else about it is a rune, so this is the one place the
     subscription has to reach. */
  let status = $state(metacom.status());
  $effect(() => metacom.subscribe(() => { status = metacom.status(); }));

  /*
   * The folders the browser let go of, said here on the main screen and not
   * only behind the gear.
   *
   * After a reload Chrome may withdraw the permission on both folders bildhaft
   * reads: the one the library lives in (sicherung's Ablage) and the METACOM
   * folder (bildquelle). The page then showed this browser's older copy and no
   * pictures. The notice is sicherung's `FolderAccess`, the same in every
   * Lautstark programme: one button asks for every waiting folder inside the
   * one click. What happens after is bildhaft's, and `folderBack` in boot.ts
   * has it.
   *
   * One data gate is enough. The Wortschatz's compartment follows bildhaft's
   * and holds the same folder under the same permission, and `folderBack`
   * brings it along.
   *
   * The language reloads the page when it changes, so `LANG` is read once.
   */
  const pictures = metacomGate(metacom);
  const gates = [ablageGate(ablage), pictures];
  /* Read through `status`, which is the rune bildquelle's subscription moves. */
  let picturesWait = $derived.by(() => { void status; return pictures.waiting() !== null; });

  /*
   * Indexing a real METACOM folder walks tens of thousands of files and takes
   * seconds. The source is not ready during that, but it is not broken either —
   * showing the warning through it left the user looking at an unchanged alarm
   * with no sign that the folder they just picked was being read.
   */
  let sourceBusy = $derived(providerId() === 'metacom' && status.kind === 'loading');
  /*
   * A pasted text, and how far through it we are.
   *
   * It shares the source's banner rather than getting one of its own: both
   * are the same sentence — something is working, wait — and the region below
   * shows one banner per kind. A single line does not raise it at all; its
   * spinner in the composer is over before there is anything to report, and a
   * banner that appears and vanishes within a second is noise.
   */
  let translating = $derived(s.batch !== null);
  /*
   * The folder being read, which is the third thing that shares this banner for
   * the reason the paragraph above gives: it is the same sentence — something
   * is working, wait. adr/0005.
   *
   * It is the one of the three that is also a promise about what is on screen,
   * so it is said first where more than one is true: the library is this
   * browser's copy until the read has ended, and that is the more useful half
   * of the same wait.
   *
   * **Drawn only once the wait is worth a sentence.** A boot counts as
   * unconfirmed whether or not a folder is connected (see `syncing.svelte.ts`),
   * and the five-minute watch syncs again every time whether anything changed
   * or not — so without this the banner would flash past on every load and
   * twice an hour afterwards. A household with no folder never sees it at all,
   * because its boot confirms itself in a few milliseconds.
   *
   * The delay is kept here rather than in a keyframe on `visibility`, which is
   * how wochenwerk does it for a span in its top bar: a banner is a block, and
   * one that is hidden but drawn would hold its height open for the wait and
   * push the page down for nothing.
   */
  const SHOWS_AFTER = 400;
  let waited = $state(false);
  $effect(() => {
    if (!syncing()) { waited = false; return; }
    const timer = setTimeout(() => { waited = true; }, SHOWS_AFTER);
    return () => clearTimeout(timer);
  });
  let checking = $derived(syncing() && waited);
  /*
   * The active source cannot answer. For METACOM this is the normal state
   * after anything that resets a browser's per-site permissions — a new
   * address, cleared site data — because the folder grant is scoped to the
   * site, not to the app. Without this the only signal was "(nicht bereit)"
   * in grey next to the composer, while every row showed broken symbols and
   * offered nothing to click.
   */
  /* Not while the METACOM folder waits for the browser: the folder notice says
     that, with the button that asks for it. This used to carry its own
     „Zugriff bestätigen“ for the same state, and two notices for one folder
     read as two problems. What is left here is what a press on the notice
     cannot mend: no folder set up, a folder without pictures, pictures that
     keep failing to read. */
  let sourceUnusable = $derived(s.sourceSettled && !sourceBusy && !picturesWait
    && (!provider().isReady() || (providerId() === 'metacom' && s.unreadable >= 3)));

  /* The source's own words win: a folder being read is why nothing is being
     looked up yet, which is the more useful half of the same wait. */
  let busyMessage = $derived(checking
    ? t('ui.syncing_folder')
    : status.kind === 'loading'
      ? sourceStatusLine(status)
      : s.batch
        ? t('ui.translating_lines', { n: Math.min(s.batch.done + 1, s.batch.total), total: s.batch.total })
        : t('ui.one_moment'));

  /**
   * The sentence for "METACOM is what this page is drawing in, and it cannot
   * draw". Which of the two it is matters, and so does who asked.
   *
   * bildhaft never quietly renders one source when another was asked for — the
   * page says the source is unavailable and shows nothing rather than filling
   * the rows with ARASAAC pictures under a collection that asked for METACOM.
   * A silent fall-back is the failure vorlaut met from the other side, where a
   * package baked pictures nobody had chosen.
   *
   * `no-folder` is the state that only became reachable when the source moved
   * onto the collection: restoring a backup onto a machine that has no METACOM
   * folder brings collections that ask for one. Confirming access is no use
   * there — nothing has been mislaid — so it says what is actually missing and
   * where the way out is.
   */
  let unusableMessage = $derived.by(() => {
    if (providerId() !== 'metacom') return t('ui.source_unavailable');
    if (status.kind === 'needs-setup' && status.code === 'no-folder') {
      return `${t(followsDefault() ? 'ui.metacom_missing_default' : 'ui.metacom_missing_own')} `
        + t('ui.metacom_missing_fix');
    }
    return t('ui.metacom_unreadable');
  });

  async function regrant(): Promise<void> {
    // Both need the click: re-granting and re-picking are gated on a user
    // gesture and cannot happen on load.
    const ok = await metacom.requestPermission().catch(() => false);
    if (!ok && MetacomProvider.supportsPersistentPicker) {
      await metacom.pickDirectory().catch(() => undefined);
    }
    // Re-granting alone changes nothing on screen: the symbols already gave
    // up and nothing about them has changed.
    resetSymbolResolution('metacom');
    s.unreadable = 0;
  }
</script>

<div class="banners" role="status"><FolderAccess id="folderAccess" {gates} restored={folderBack} lang={LANG} />{#if sourceBusy || translating || checking}<div class="banner banner--busy"><span class="spinner"></span><span style="flex:1">{busyMessage}</span></div>{/if}{#if sourceUnusable}<div class="banner" role="alert"><span style="flex:1">{unusableMessage}</span><button class="btn sm primary" type="button" style:display={providerId() === 'metacom' ? '' : 'none'} onclick={() => void regrant()}>{t('ui.confirm_access')}</button><button class="btn sm" type="button" onclick={() => openAppSettings()}>{t('ui.settings')}</button></div>{/if}{#if s.dbBlocked}<div class="banner" role="alert">{t('ui.blocked_by_tab')}</div>{/if}</div>
