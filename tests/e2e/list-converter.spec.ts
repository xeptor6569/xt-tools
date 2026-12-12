// List converter multi-link paste (iOS text/uri-list) and %20 cleanup.
import { expect, test, waitForHydration } from './fixtures.ts';

test('pastes all links from text/uri-list when text/plain only has the first link', async ({ page }) => {
  await page.goto('tools/list-converter/');
  await waitForHydration(page);
  const input = page.locator('[data-xt="input"]');
  const output = page.locator('[data-xt="output"]');

  await input.focus();
  await input.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'https://example.com/one');
    dt.setData('text/uri-list', 'https://example.com/one\r\nhttps://example.com/two\r\nhttps://example.com/three');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });

  await expect(input).toHaveValue('https://example.com/one\nhttps://example.com/two\nhttps://example.com/three');
  await expect(output).toHaveValue('https://example.com/one, https://example.com/two, https://example.com/three');
});

test('pastes links from text/uri-list when text/plain is empty', async ({ page }) => {
  await page.goto('tools/list-converter/');
  await waitForHydration(page);
  const input = page.locator('[data-xt="input"]');
  const output = page.locator('[data-xt="output"]');

  await input.focus();
  await input.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', '# comment\r\nhttps://example.com/a\r\nhttps://example.com/b');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });

  await expect(input).toHaveValue('https://example.com/a\nhttps://example.com/b');
  await expect(output).toHaveValue('https://example.com/a, https://example.com/b');
});

test('strips trailing %20 on links and removes all %20 when toggled', async ({ page }) => {
  await page.goto('tools/list-converter/');
  await waitForHydration(page);
  const input = page.locator('[data-xt="input"]');
  const output = page.locator('[data-xt="output"]');

  await page.getByLabel('Join with').selectOption('newline');
  await input.fill('https://example.com/my%20page%20https://example.com/next%20');
  await expect(output).toHaveValue('https://example.com/my%20page\nhttps://example.com/next');

  await page.getByLabel('Split on').selectOption('url');
  await expect(output).toHaveValue('https://example.com/my%20page\nhttps://example.com/next');

  await page.getByRole('switch', { name: 'Remove %20' }).check();
  await expect(output).toHaveValue('https://example.com/mypage\nhttps://example.com/next');
});
