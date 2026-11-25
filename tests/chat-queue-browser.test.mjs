import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { compileBrowserModule as compile } from './browser-module-loader.mjs';

const adapter = await compile(new URL('../client/web.ts', import.meta.url));
const preferences = await compile(new URL('../client/preferences.ts', import.meta.url));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {}),
});
async function checkQueuedSend(mode) {
  const isRegular = mode === 'different-message' || mode === 'regular-rescan' || mode === 'assistant-rescan';
  const rescans = mode.endsWith('rescan');
  const page = await browser.newPage();
  if (mode === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setContent(`
    <div data-testid="workspace-pane-test">
      <div data-testid="agent-chat-scroll" style="height:240px;overflow:auto">
        <div data-testid="agent-chat-content">
          <div id="timeline" data-testid="agent-chat-timeline">
            <div data-history-row-id="old" style="height:650px">Earlier response</div>
          </div>
          ${mode === 'assistant-rescan' ? '<div data-testid="turn-working-indicator">Working</div>' : ''}
        </div>
      </div>
      <div style="margin-top:40px">
        <div id="queue">
          <div id="pill"><div>Queued follow-up</div><div>
            <button aria-label="Edit queued message"></button><button id="send" aria-label="Send queued message now"></button>
          </div></div>
        </div>
        <div><div data-testid="message-input-root"><textarea></textarea></div></div>
      </div>
    </div>
  `);
  await page.addScriptTag({ type: 'module', content: `
    import { defaults, setPreferences } from '${preferences}';
    import { installMotion } from '${adapter}';
    setPreferences({ ...defaults, edgePeek: false, elasticScroll: false, messages: ${mode !== 'disabled'} });
    const chat = document.querySelector('[data-testid="agent-chat-scroll"]');
    chat.scrollTop = chat.scrollHeight;
    window.disposeMotion = installMotion();
  ` });
  await page.waitForFunction(() => typeof window.disposeMotion === 'function' &&
    !document.querySelector('[data-testid="agent-chat-scroll"]').hasAttribute('data-native-polish-hydrating'));
  const result = await page.evaluate(async ({ mode, isRegular, rescans }) => {
    const chat = document.querySelector('[data-testid="agent-chat-scroll"]');
    const timeline = document.getElementById('timeline');
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const pillTop = document.getElementById('pill').getBoundingClientRect().top;
    if (mode === 'separate') document.getElementById('send').click();
    if (mode !== 'regular-rescan' && mode !== 'assistant-rescan') document.getElementById('queue').remove();
    if (mode === 'separate') await frame();
    if (mode === 'history') chat.insertAdjacentHTML('beforebegin', '<div data-testid="agent-history-overlay">Loading</div>');
    timeline.insertAdjacentHTML('beforeend', `
      ${isRegular ? '' : '<div data-history-row-id="completion">Turn complete</div>'}
      <div data-history-row-id="sent"><div data-testid="${mode === 'assistant-rescan' ? 'assistant-message' : 'user-message'}" aria-busy="true" style="height:32px">
        <div><div><div>${mode === 'different-message' ? 'Another message' : 'Queued follow-up'}</div></div><div data-testid="user-message-trailing-row"><span>12:00</span></div></div>
      </div></div>
    `);
    await Promise.resolve();
    let row = timeline.lastElementChild;
    const animation = row.getAnimations()[0];
    const keyframes = animation?.effect.getKeyframes();
    const naturalHeight = timeline.offsetHeight;
    let maxHeight = chat.scrollHeight;
    chat.scrollTop = chat.scrollHeight;
    const enteringTop = row.getBoundingClientRect().top;
    if (rescans) {
      animation.currentTime = 35;
      for (let i = 0; i < 2; i++) {
        timeline.append(document.createComment('An update while the row is entering'));
        await Promise.resolve();
      }
    }
    const confirm = () => {
      const confirmed = row.cloneNode(true);
      confirmed.style.transformOrigin = '';
      confirmed.dataset.historyRowId = 'confirmed-sent';
      confirmed.querySelector('[data-testid="user-message"]').setAttribute('aria-busy', 'false');
      confirmed.querySelector('[data-testid="user-message-trailing-row"]').textContent = '12:01';
      row.replaceWith(confirmed);
      row = confirmed;
    };
    let confirmation;
    if (mode === 'confirm-during-entrance') {
      animation.currentTime = 120;
      const opacityBefore = Number(getComputedStyle(row).opacity);
      confirm();
      await Promise.resolve();
      const opacityAfter = Number(getComputedStyle(row).opacity);
      confirmation = { opacityBefore, opacityAfter, currentTime: row.getAnimations()[0]?.currentTime };
    }
    const deadline = performance.now() + 600;
    let visibleWhileEasing = false;
    do {
      await frame();
      maxHeight = Math.max(maxHeight, chat.scrollHeight);
      const opacity = Number(getComputedStyle(row).opacity);
      visibleWhileEasing ||= opacity > 0 && opacity < 0.99 &&
        row.getBoundingClientRect().top < chat.getBoundingClientRect().bottom - 4;
    } while (row.getAnimations().length && performance.now() < deadline);
    const settled = row.getAnimations().length === 0 && row.style.transformOrigin === '';
    let replay;
    if (mode === 'confirmed') {
      confirm();
      await Promise.resolve();
      replay = row.getAnimations()[0]?.effect.getKeyframes();
    } else if (rescans) {
      timeline.append(document.createComment('An update after the row has finished entering'));
      await Promise.resolve();
      replay = row.getAnimations()[0]?.effect.getKeyframes();
    }
    window.disposeMotion();
    return { keyframes, pillTop, enteringTop, visibleWhileEasing, settled, maxHeight, naturalHeight, replay, confirmation };
  }, { mode, isRegular, rescans });
  if (['batched', 'separate', 'confirmed', 'rescan', 'confirm-during-entrance'].includes(mode)) {
    assert.ok(result.keyframes, `${mode}: the queued message must animate before its first paint`);
    assert.equal(result.keyframes[0].opacity, '0');
    assert.equal(result.keyframes.at(-1).opacity, '1');
    const offset = Number(result.keyframes[0].transform.match(/translateY\((\d+)px\)/)?.[1]);
    assert.ok(offset > 6, `${mode}: the queued message must rise from its pill`);
    assert.ok(Math.abs(result.pillTop - result.enteringTop) <= 6,
      `${mode}: the row must start at the pill after follow-output scroll (${JSON.stringify(result)})`);
    assert.ok(result.visibleWhileEasing, `${mode}: the row must be visible before the fade finishes`);
    assert.ok(result.settled, `${mode}: the entrance must release its temporary styles`);
    assert.equal(result.maxHeight, result.naturalHeight, `${mode}: the entrance must not extend the scroll range`);
    assert.equal(result.replay, undefined, `${mode}: later timeline commits must not replay the entrance`);
    if (mode === 'confirm-during-entrance') {
      assert.equal(result.confirmation.currentTime, 120, 'the confirmed row must inherit the elapsed time');
      assert.ok(result.confirmation.opacityBefore > 0 && result.confirmation.opacityBefore < 1);
      assert.equal(result.confirmation.opacityAfter, result.confirmation.opacityBefore, 'confirmation must not jump or reset opacity');
    }
  } else if (isRegular) {
    assert.match(result.keyframes[0].transform, /translateY\(6px\)/, 'unrelated sends use the regular entrance');
    assert.equal(result.replay, undefined, 'a regular message must also stay settled');
  } else {
    assert.equal(result.keyframes, undefined, `${mode}: there must be no queued handoff`);
  }
  await page.close();
}

try {
  const requestedModes = process.argv.slice(2);
  const modes = ['batched', 'separate', 'different-message', 'disabled', 'reduced', 'history',
    'confirmed', 'confirm-during-entrance', 'rescan', 'regular-rescan', 'assistant-rescan'];
  for (const mode of requestedModes.length ? requestedModes : modes) {
    await checkQueuedSend(mode);
  }
} finally {
  await browser.close();
}
