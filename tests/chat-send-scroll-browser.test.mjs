import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { compileBrowserModule as compile } from './browser-module-loader.mjs';

const adapter = await compile(new URL('../client/web.ts', import.meta.url));
const preferences = await compile(new URL('../client/preferences.ts', import.meta.url));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {}),
});
try {
  for (const { tagged, direct, order } of [
    { tagged: false, order: 'same-commit' },
    { tagged: false, order: 'composer-after-row' },
    { tagged: false, order: 'host-scroll-first' },
    { tagged: true, order: 'same-commit' },
    { direct: true, order: 'same-commit' },
    { direct: true, order: 'host-scroll-first' },
    { direct: 'virtualized', order: 'same-commit' },
  ]) {
    const page = await browser.newPage();
    await page.setContent(`
      <div id="chat" data-testid="agent-chat-scroll" style="height:240px;overflow:auto;overflow-anchor:none">
        <div id="content" style="padding-bottom:16px">
          <div data-testid="older-history-slot"></div>
          ${direct ? '' : `<div id="timeline" ${tagged ? 'data-testid="agent-chat-timeline"' : ''} style="position:relative">`}
            ${direct === 'virtualized' ? '<div style="position:relative;height:600px"><div data-history-row-id="virtual" data-index="0">Virtualized history</div></div>' : ''}
            <div data-history-row-id="old" style="height:${direct === 'virtualized' ? 50 : 650}px">Earlier messages</div>
          ${direct ? '' : '</div>'}
          <div id="footer" style="height:24px"><div data-testid="turn-working-indicator">Working</div></div>
        </div>
      </div>
      ${direct ? `<div>
        <div id="queue"><div><div>A sent message</div><div>
          <button aria-label="Edit queued message"></button><button aria-label="Send queued message now"></button>
        </div></div></div>
        <div><div data-testid="message-input-root"><textarea></textarea></div></div>
      </div>` : ''}
    `);
    await page.addScriptTag({ type: 'module', content: `
      import { defaults, setPreferences } from '${preferences}';
      import { installMotion } from '${adapter}';
      const chat = document.getElementById('chat');
      chat.scrollTop = chat.scrollHeight;
      setPreferences({ ...defaults, elasticScroll: false, edgePeek: false });
      window.disposeMotion = installMotion();
    ` });
    await page.waitForFunction(() => typeof window.disposeMotion === 'function' &&
      !document.getElementById('chat').hasAttribute('data-native-polish-hydrating'));
    const result = await page.evaluate(async (order) => {
      const chat = document.getElementById('chat');
      const content = document.getElementById('content');
      const timeline = document.getElementById('timeline') ?? content;
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));

      if (order !== 'composer-after-row') chat.style.height = '300px';
      document.getElementById('queue')?.remove();
      const row = document.createElement('div');
      row.setAttribute('data-history-row-id', 'new');
      row.innerHTML = '<div data-testid="user-message" style="height:180px">A sent message</div>';
      timeline.insertBefore(row, timeline === content ? document.getElementById('footer') : null);
      // The host can scroll in its layout effect or follow up in a queued frame.
      if (order === 'host-scroll-first') chat.scrollTop = chat.scrollHeight;
      await Promise.resolve();
      const rise = () => timeline.style.transform ||
        (getComputedStyle(row).translate === 'none' ? '' : getComputedStyle(row).translate);
      const preparedRise = rise();
      const entrance = row.getAnimations().find(animation =>
        animation.effect.getKeyframes()[0]?.opacity === '0');
      const entranceFrom = entrance?.effect.getKeyframes()[0]?.transform;
      if (order === 'composer-after-row') chat.style.height = '300px';
      const naturalBottom = content.offsetHeight - chat.clientHeight;
      const hostBottom = await new Promise(resolve => requestAnimationFrame(() => {
        chat.scrollTop = chat.scrollHeight;
        resolve(chat.scrollTop);
      }));

      const deadline = performance.now() + 2000;
      let maxScrollRange = chat.scrollHeight - chat.clientHeight;
      while ((rise() || row.getAnimations().length) && performance.now() < deadline) {
        await frame();
        maxScrollRange = Math.max(maxScrollRange, chat.scrollHeight - chat.clientHeight);
      }
      const settledBottom = chat.scrollTop;
      const settled = rise() === '' && content.style.overflowY === '';
      window.disposeMotion();
      return { preparedRise, entranceFrom, naturalBottom, hostBottom, settledBottom, maxScrollRange, settled };
    }, order);
    const scenario = `${direct === 'virtualized' ? 'direct with virtualized history' : direct ? 'direct' : tagged ? 'tagged' : 'untagged'} ${order}`;
    assert.ok(result.preparedRise, `${scenario} must exercise scroll compensation`);
    assert.ok(result.settled, `${scenario} removes its transform and temporary clip`);
    assert.equal(result.settledBottom, result.naturalBottom, `${scenario} settles at the natural bottom`);
    assert.equal(result.hostBottom, result.naturalBottom, `${scenario} overshot the natural bottom: ${JSON.stringify(result)}`);
    if (direct) {
      assert.ok(Number(result.entranceFrom?.match(/translateY\((\d+)px\)/)?.[1]) > 6, `${scenario} must animate a queued handoff`);
      assert.equal(result.maxScrollRange, result.naturalBottom, `${scenario} must keep the scroll bounds fixed throughout the entrance`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
