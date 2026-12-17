import { test, expect, type Page } from '@playwright/test';
import { contentEn } from '../src/i18n/content-en';
import { contentRu } from '../src/i18n/content-ru';
import { en } from '../src/i18n/en';
import { ru } from '../src/i18n/ru';
import { uz } from '../src/i18n/uz';
import { CONCEPTS, QUIZ_IDS } from '../src/content/curriculum';

// Exercise the single-file production build without external font requests.
test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
    : route.abort());
});

async function seedProgress(page: Page, raw: string) {
  await page.addInitScript((value) => localStorage.setItem('iv.progress', value), raw);
}

async function currentQuestion(page: Page, locale: 'en' | 'ru' = 'en') {
  const dict = locale === 'en' ? contentEn : contentRu;
  const id = await page.locator('main h2').first().textContent();
  const key = QUIZ_IDS.find((k) => dict.quiz[k].q === id);
  expect(key, 'Visible question must belong to the quiz').toBeTruthy();
  return key!;
}

async function answerCorrect(page: Page, locale: 'en' | 'ru' = 'en') {
  const key = await currentQuestion(page, locale);
  const question = (locale === 'en' ? contentEn : contentRu).quiz[key];
  await page.getByRole('button', { name: question.a[question.correct], exact: false }).click();
  return key;
}

test('damaged progress does not prevent home or settings from opening', async ({ page }) => {
  await seedProgress(page, '{"done":null}');
  await page.goto('/#/en');
  await expect(page.getByRole('heading', { name: en.home.heroTitle })).toBeVisible();
  await page.goto('/#/en/settings');
  await expect(page.getByRole('heading', { name: en.settings.title })).toBeVisible();
});

test('storage can be unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Storage disabled', 'SecurityError'); },
  }));
  await page.goto('/#/en/settings');
  await expect(page.getByRole('heading', { name: en.settings.title })).toBeVisible();
  await page.getByRole('button', { name: en.settings.light, exact: true }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('skip link focuses main without changing the lesson URL', async ({ page }) => {
  await page.goto('/#/en/learn/' + CONCEPTS[0].id);
  const url = page.url();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: en.nav.skip })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  expect(page.url()).toBe(url);
});

test('map selection follows browser history and direct links', async ({ page }) => {
  await page.goto('/#/en/map/l1');
  const map = page.getByRole('application');
  const initial = map.getByRole('button', { name: en.places.yourDevice, exact: true });
  const router = map.getByRole('button', { name: en.places.homeRouter, exact: true });
  await expect(initial).toHaveAttribute('aria-pressed', 'true');
  await router.click();
  await expect(page).toHaveURL(/map\/l1\/router$/);
  await expect(router).toHaveAttribute('aria-pressed', 'true');
  const level = page.getByRole('tablist').first().getByRole('tab').first();
  await level.press('Home');
  await expect(page).toHaveURL(/map\/l1\/router$/);
  await page.goBack();
  await expect(initial).toHaveAttribute('aria-pressed', 'true');
  await page.goForward();
  await expect(router).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/#/en/map/l1/router');
  await expect(router).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/#/en/map/l1/unknown');
  await expect(initial).toHaveAttribute('aria-pressed', 'true');
});

test('map playback resumes mid-route and restarts at the end', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/en/map/l1');
  await page.getByRole('button', { name: en.journey.start }).click();
  const steps = page.locator('ol[aria-label]');
  const buttons = steps.getByRole('button');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(2);
  await buttons.nth(1).click();
  await page.getByRole('button', { name: en.common.play }).click();
  await expect(buttons.nth(1)).toHaveAttribute('aria-current', 'step');
  await page.getByRole('button', { name: en.common.pause }).click();
  await buttons.last().click();
  await page.getByRole('button', { name: en.common.play }).click();
  await expect(buttons.first()).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('button', { name: en.common.pause })).toBeVisible();
});

test('quiz attempt survives lesson navigation and language switching', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
  await page.goto('/#/en/quiz');
  await page.getByRole('combobox').selectOption('16');
  await page.getByRole('button', { name: en.quiz.startQuiz }).click();
  const first = await answerCorrect(page);
  await page.getByRole('button', { name: en.quiz.nextQuestion }).click();
  const second = await answerCorrect(page);
  await page.getByRole('button', { name: en.quiz.reviewConcept }).click();
  await expect(page).toHaveURL(/\/learn\//);
  await page.goBack();
  await expect(page.locator('main h2').first()).toHaveText(contentEn.quiz[second].q);
  await expect(page.getByText('Score: 2')).toBeVisible();
  await page.getByRole('button', { name: en.a11y.languageSwitcher }).click();
  await page.getByRole('button', { name: 'Русский' }).click();
  await expect(page.locator('main h2').first()).toHaveText(contentRu.quiz[second].q);
  await expect(page.getByRole('button', { name: contentRu.quiz[second].a[contentRu.quiz[second].correct] })).toBeDisabled();
  await page.getByRole('button', { name: ru.quiz.nextQuestion }).click();
  const seen = new Set([first, second]);
  const correctPositions: number[] = [];
  for (let i = 2; i < 16; i++) {
    const questionKey = await currentQuestion(page, 'ru');
    const question = contentRu.quiz[questionKey];
    const options = await page.locator('main ul button').allTextContents();
    correctPositions.push(options.findIndex((option) => option.includes(question.a[question.correct])));
    const key = await answerCorrect(page, 'ru');
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    await page.getByRole('button', { name: i === 15 ? ru.quiz.finish : ru.quiz.nextQuestion }).click();
  }
  expect(correctPositions.every((position) => position >= 0)).toBe(true);
  expect(correctPositions.some(position => position === 0 || position === 3)).toBe(true);
  await expect(page.getByRole('heading', { name: ru.quiz.results })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('iv.progress') || '{}').quiz?.length)).toBe(1);
  const results = await page.evaluate(() => JSON.parse(localStorage.getItem('iv.progress') || '{}').quiz);
  expect(results[0]).toMatchObject({ score: 16, total: 16 });
});

test('tabs support arrow keys and speed buttons expose their state', async ({ page }) => {
  await page.goto('/#/en/map/l1');
  const tabs = page.getByRole('tablist').first().getByRole('tab');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.first()).toHaveAttribute('tabindex', '-1');
  await page.goto('/#/en/journey');
  const fast = page.getByRole('button', { name: en.journey.fast });
  await fast.focus();
  await page.keyboard.press('Enter');
  await expect(fast).toHaveAttribute('aria-pressed', 'true');
});

test('reset clears an unfinished quiz even with no completed lessons', async ({ page }) => {
  await page.goto('/#/en/quiz');
  await page.getByRole('button', { name: en.quiz.startQuiz }).click();
  await answerCorrect(page);
  await page.goto('/#/en/settings');
  await page.getByRole('button', { name: en.settings.resetProgress }).click();
  await page.getByRole('button', { name: en.settings.yes }).click();
  await page.goBack();
  await expect(page.getByRole('button', { name: en.quiz.startQuiz })).toBeVisible();
});

test('language selection persists across reload and reset can be cancelled', async ({ page }) => {
  await seedProgress(page, JSON.stringify({ done: [CONCEPTS[0].id], quiz: [], last: CONCEPTS[0].id }));
  await page.goto('/#/en/settings');
  await page.getByRole('button', { name: en.settings.resetProgress }).click();
  await page.getByRole('button', { name: en.settings.cancel }).click();
  await expect(page.getByRole('button', { name: en.settings.resetProgress })).toBeVisible();
  await page.getByRole('button', { name: en.settings.resetProgress }).click();
  await page.getByRole('button', { name: en.settings.yes }).click();
  await expect(page.getByText(en.settings.resetDone)).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('iv.progress') || '{}')))
    .toEqual({ done: [], last: null, quiz: [] });
  await page.getByRole('button', { name: 'Русский' }).click();
  await expect(page.getByRole('heading', { name: ru.settings.title })).toBeVisible();
  await page.getByRole('button', { name: /O.?zbekcha/i }).click();
  await expect(page.getByRole('heading', { name: uz.settings.title })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
});

test('search result opens and scrolls to the learning level', async ({ page }) => {
  await page.goto('/#/en');
  await page.getByRole('button', { name: en.search.open }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill(en.levels.l7.title);
  await dialog.getByRole('button', { name: new RegExp(en.levels.l7.title) }).last().click();
  await expect(page).toHaveURL(/learn\/level\/l7$/);
  await expect(page.getByRole('heading', { name: en.learn.title })).toBeAttached();
  const levelHeading = page.locator('#l7').getByRole('heading', { name: en.levels.l7.title });
  await expect(levelHeading).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(levelHeading).not.toBeInViewport();
  await page.getByRole('button', { name: en.search.open }).click();
  await dialog.getByRole('textbox').fill(en.levels.l7.title);
  await dialog.getByRole('button', { name: new RegExp(en.levels.l7.title) }).last().click();
  await expect(levelHeading).toBeInViewport();
});

test('search keeps focus in the dialog and Escape closes it from a button', async ({ page }) => {
  await page.goto('/#/en');
  const trigger = page.getByRole('button', { name: en.search.open });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox')).toBeFocused();
  const close = dialog.getByRole('button', { name: en.nav.close });
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('main :focus, header :focus, nav :focus')).toHaveCount(0);
  await close.focus();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('closed mobile navigation is hidden from keyboard and accessibility navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/en');
  const menu = page.getByRole('button', { name: en.nav.menu });
  const navigation = page.getByRole('navigation', { name: en.nav.menu });
  await expect(navigation).toBeHidden();
  await menu.click();
  await expect(navigation.getByRole('link', { name: en.nav.home })).toBeVisible();
  await menu.click();
  await expect(navigation).toBeHidden();
});

test('mobile map inspector opens and reduced motion is respected', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/en/map/l1');
  await expect(page.locator('html')).toHaveClass(/no-motion/);
  const inspector = page.getByRole('button', { name: new RegExp(en.map.inspector) });
  await expect(inspector).toHaveAttribute('aria-expanded', 'false');
  await inspector.click();
  await expect(inspector).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: en.places.yourDevice })).toBeVisible();
  await inspector.click();
  await expect(inspector).toHaveAttribute('aria-expanded', 'false');
});
