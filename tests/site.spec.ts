import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
const isDraft = (path: string) => parse(readFileSync(path, 'utf8').split('---')[1] ?? '')?.draft === true;
const contentRoutes = (collection: string, draft: boolean) => readdirSync(`src/content/${collection}`).filter(f=>f.endsWith('.md') && isDraft(`src/content/${collection}/${f}`) === draft).map(f=>`/${collection}/${f.slice(0,-3)}/`);
const workRoutes = contentRoutes('works', false);
const blogRoutes = contentRoutes('blog', false);
const routes = ['/', '/profile/', '/works/', '/blog/', ...workRoutes, ...blogRoutes];

test('drafts have no public pages, cards, sitemap entries or social images', async ({ page, request }) => {
  const draftRoutes = [...contentRoutes('works', true), ...contentRoutes('blog', true)];
  for (const route of draftRoutes) {
    expect((await request.get(route)).status()).toBe(404);
    if (route.startsWith('/blog/')) expect((await request.get(`/og${route.slice(0, -1)}.png`)).status()).toBe(404);
  }
  const sitemap = await (await request.get('/sitemap-0.xml')).text();
  const feed = await (await request.get('/rss.xml')).text();
  for (const route of draftRoutes) {
    expect(sitemap).not.toContain(route);
    expect(feed).not.toContain(route);
  }
  for (const route of ['/', '/works/', '/blog/', '/works/portfolio/']) {
    await page.goto(route);
    for (const draft of draftRoutes) await expect(page.locator(`a[href="${draft}"]`)).toHaveCount(0);
  }
});

test('each blog shares its own full-size PNG card on social networks', async ({ page, request }) => {
  for (const route of blogRoutes) {
    await page.goto(route);
    const imagePath = `/og${route.slice(0, -1)}.png`;
    const imageUrl = `https://mori-kamiyama.github.io${imagePath}`;
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', imageUrl);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', imageUrl);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    const response = await request.get(imagePath);
    expect(response.status()).toBe(200);
    const png = await response.body();
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  }
});

test('blog articles link to Home and offer RSS in the author card', async ({ page, request }) => {
  await page.goto('/blog/portfolio/');
  const home = page.getByRole('link', { name: '森川結太のポートフォリオ Home' });
  await expect(home).toBeInViewport();
  await home.click();
  await expect(page).toHaveURL('/');

  await page.goto('/blog/portfolio/');
  const author = page.getByRole('region', { name: '森川結太' });
  await expect(author.getByRole('img', { name: /森川結太/ })).toBeVisible();
  for (const name of ['GitHub', 'X', 'Zenn']) {
    const social = author.getByRole('link', { name, exact: true });
    await expect(social).toHaveAttribute('href', /^https:\/\//);
    await expect(social.locator('svg')).toBeVisible();
  }
  const rss = author.getByRole('link', { name: 'RSSで購読' });
  await expect(rss).toHaveAttribute('href', '/rss.xml');
  await expect(rss.locator('svg')).toBeVisible();
  expect((await request.get('/rss.xml')).ok()).toBe(true);
  await expect(page.getByRole('link', { name: /ページの先頭へ/ })).toHaveCount(0);
  await rss.focus();
  await page.keyboard.press('Tab');
  const articleIndex = page.getByRole('link', { name: '記事一覧に戻る' });
  await expect(articleIndex).toBeFocused();
  await articleIndex.press('Enter');
  await expect(page).toHaveURL('/blog/');
  await expect(page.getByRole('main').locator('.blog-index > section').last()).toHaveAccessibleName('森川結太');
  await expect(author.getByRole('img', { name: /森川結太/ })).toBeVisible();
  await expect(author.locator('a svg')).toHaveCount(3);
  await expect(page.locator('a[href="/rss.xml"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /ページの先頭へ/ })).toHaveCount(0);
});

test('article selection preserves mixed Japanese and Latin text', async ({ page }) => {
  await page.goto('/blog/chiteki-dopagaki/');
  const paragraph = page.locator('.prose p').filter({ hasText: 'KMC ADVENT 2026' }).first();
  if (await page.evaluate(() => CSS.supports('text-autospace', 'normal'))) {
    await expect(paragraph.locator('.typesetting-thin-space').first()).toHaveCSS('display', 'none');
  }
  const selected = await paragraph.evaluate(node => {
    const selection = window.getSelection()!;
    selection.selectAllChildren(node);
    return selection.toString();
  });
  expect(selected).toContain('KMC ADVENT 2026のadvent calenderの7日目');
});

test('skills motion can stop and resume, and reduced motion stays readable', async ({ page }) => {
  await page.goto('/');
  const tracks = page.locator('.marquee-track');
  await expect(tracks).toHaveCount(2);
  expect(await tracks.nth(0).evaluate(el => getComputedStyle(el).animationDirection)).toBe('normal');
  expect(await tracks.nth(1).evaluate(el => getComputedStyle(el).animationDirection)).toBe('reverse');
  await expect(page.locator('.marquee-group[aria-hidden="true"]')).toHaveCount(2);
  const motionToggle = page.getByRole('button', { name: 'スライドを停止', exact: true });
  expect(await motionToggle.evaluate(el => getComputedStyle(el).clipPath)).toBe('inset(50%)');
  await motionToggle.focus();
  await motionToggle.press('Enter');
  for (const track of await tracks.all()) expect(await track.evaluate(el => getComputedStyle(el).animationPlayState)).toBe('paused');
  await page.getByRole('button', { name: 'スライドを再開', exact: true }).press('Enter');
  for (const track of await tracks.all()) expect(await track.evaluate(el => getComputedStyle(el).animationPlayState)).toBe('running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.motion-toggle')).toBeHidden();
  for (const track of await tracks.all()) expect(await track.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  for (const group of await page.locator('.marquee-group[aria-hidden="true"]').all()) await expect(group).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('faded previews keep a visible route to complete content', async ({ page }) => {
  await page.goto('/');
  const preview = page.locator('.works-preview');
  expect(await preview.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(preview.getByRole('link')).toHaveCount(workRoutes.length);
  await expect(page.locator('.works-section button')).toHaveCount(0);
  await expect(page.locator('.works-section .arrow-link')).toHaveCount(1);
  await expect(page.locator('.blog-section .text-link')).toHaveCount(0);
  await expect(page.locator('.blog-section .arrow-link')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await preview.getByRole('link').first().focus();
  await expect(preview).toHaveCSS('max-height', 'none');
  await preview.getByRole('link').last().focus();
  expect(await preview.evaluate(el => getComputedStyle(el).maxHeight)).toBe('none');
  await expect(preview.getByRole('link').last()).toBeInViewport();
  await page.getByRole('link', { name: 'すべての作品を見る', exact: true }).click();
  await expect(page).toHaveURL(/\/works\/$/);
  await expect(page.locator('.work-card:visible')).toHaveCount(workRoutes.length);
  await page.goto('/blog/');
  const excerpt = page.locator('.blog-excerpt');
  expect(await excerpt.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await excerpt.evaluate(el => Math.abs(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight) - 3))).toBeLessThan(0.05);
  await page.getByRole('link', { name: /続きを読む/ }).click();
  await expect(page).toHaveURL(/\/blog\/portfolio\/$/);
  await expect(page.getByRole('heading', { name: '新聞から、商品棚へ' })).toBeVisible();
});

test('all pages render, local assets load, and metadata is complete', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('response', response=>{if(response.status()>=400)errors.push(`${response.status()} ${response.url()}`);});
  for (const route of routes) {
    const response = await page.goto(route);
    expect(response?.status(),route).toBe(200);
    await expect(page.locator('h1'),route).toHaveCount(1);
    await expect(page).toHaveTitle(/森川結太/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content',/.+/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href',`https://mori-kamiyama.github.io${route}`);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow on ${route}`).toBe(true);
    // Stop moving images for inspection, then expand Home to load images below the fade.
    if (route === '/') {
      await page.getByRole('button', { name: 'スライドを停止', exact: true }).focus();
      await page.getByRole('button', { name: 'スライドを停止', exact: true }).press('Enter');
      await page.keyboard.press('Tab');
      await page.locator('.works-preview a').first().focus();
      await expect(page.locator('.works-preview')).toHaveCSS('max-height', 'none');
    }
    for (const image of await page.locator('img').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(()=>image.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0),{message:`image failed on ${route}`}).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('category filters show matching works and can reset', async ({ page }) => {
  await page.goto('/works/');
  await expect(page.locator('.work-card:visible')).toHaveCount(workRoutes.length);
  for (const category of ['Program','Design','Research']) {
    await page.getByRole('button',{name:category,exact:true}).click();
    await expect(page.getByRole('button',{name:category,exact:true})).toHaveAttribute('aria-pressed','true');
    const visible = page.locator('.work-card:visible');
    expect(await visible.count()).toBeGreaterThan(0);
    for (const card of await visible.all()) expect((await card.getAttribute('data-categories'))?.split(' ')).toContain(category);
    await expect(page.getByRole('status')).toContainText(category);
  }
  await page.getByRole('button',{name:'All',exact:true}).click();
  await expect(page.locator('.work-card:visible')).toHaveCount(workRoutes.length);
});

test('navigation works with keyboard and the mobile menu closes', async ({ page, isMobile }) => {
  await page.goto('/');
  if (isMobile) {
    const toggle = page.getByRole('button',{name:'メニューを開く'});
    await toggle.click();
    await expect(page.locator('#mobile-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-menu')).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.click();
    await page.locator('#mobile-menu').getByRole('link',{name:'Works',exact:true}).click();
    await expect(page).toHaveURL(/\/works\/$/);
    await expect(page.locator('#mobile-menu')).toBeHidden();
  } else {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link',{name:'本文へ移動'})).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    await page.locator('#contact').scrollIntoViewIfNeeded();
    await expect(page.locator('#site-header')).toBeVisible();
    await page.locator('.desktop-nav').getByRole('link',{name:'Works',exact:true}).click();
    await expect(page).toHaveURL(/\/works\/$/);
  }
});

test('layout fits narrow phones, tablets and desktop', async ({ page }) => {
  test.setTimeout(90_000);
  for (const width of [320,375,412,768,1024,1512]) {
    await page.setViewportSize({width,height:900});
    for (const route of ['/', '/profile/', '/works/', '/works/portfolio/', '/blog/']) {
      await page.goto(route);
      await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${route} at ${width}px`).toBe(true);
    }
  }
});

test('legacy link redirects and not-found page offers recovery', async ({ page }) => {
  await page.goto('/1/');
  await expect(page).toHaveURL(/\/works\/portfolio\/$/);
  await page.goto('/404.html');
  await expect(page.getByRole('heading',{name:'ページが見つかりません。'})).toBeVisible();
  await page.getByRole('link',{name:'Homeに戻る'}).click();
  await expect(page.getByRole('heading',{name:'森川結太',exact:true})).toBeVisible();
});

for (const route of ['/', '/profile/', '/works/', '/works/portfolio/', '/blog/', ...blogRoutes, '/404.html']) {
  test(`accessibility: ${route}`, async ({ page }) => {
    await page.goto(route);
    await page.evaluate(()=>document.fonts.ready);
    const results = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  });
}
