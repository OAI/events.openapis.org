import { test, expect } from '@playwright/test';

test.describe('Smoke checks across pages', () => {
  for (const path of ['/', '/past-events']) {
    test(`renders ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveTitle(/OpenAPI/i);
    });
  }

  // Reached through whichever event the homepage lists first, rather than a
  // hardcoded slug: events come and go from data/, and with `output: export` a
  // slug that no longer exists fails as a 500 ("missing param in
  // generateStaticParams()"), not a 404 — so a stale literal here rots into a
  // confusing failure. Talk links share the /events/ prefix, hence the filter.
  // The homepage only lists upcoming/active events, so between events (when
  // everything is finished) fall back to the past-events page.
  test('renders the first event linked from the homepage', async ({ page }) => {
    const eventLinks = page.locator('a[href^="/events/"]:not([href*="/events/talks/"])');
    await page.goto('/');
    if ((await eventLinks.count()) === 0) await page.goto('/past-events');
    const href = await eventLinks.first().getAttribute('href');

    expect(href, 'homepage or past-events page should link to at least one event').toBeTruthy();

    await page.goto(href!);
    await expect(page).toHaveTitle(/OpenAPI/i);
  });
});

test.describe('Live event phase', () => {
  test('every event reads as finished once its dates are in the past', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2099-01-01T12:00:00'));
    await page.goto('/');

    const cards = page.locator('[data-phase]');
    // Between events the homepage has no cards; the past-events page does.
    if ((await cards.count()) === 0) await page.goto('/past-events');
    await expect(cards.first()).toBeAttached();
    await expect
      .poll(() => page.locator('[data-phase="upcoming"], [data-phase="ongoing"]').count())
      .toBe(0);
  });

  test('an event in progress says it is happening now', async ({ page }) => {
    await page.goto('/');

    const featured = page.locator('[data-phase][data-start][data-end]').first();
    // A finished event never reads as "happening now" (an explicit
    // `status: finished` wins), so this needs an upcoming or active event.
    test.skip((await featured.count()) === 0, 'no upcoming or active event on the homepage');
    await expect(featured).toBeAttached();
    const start = await featured.getAttribute('data-start');
    const end = await featured.getAttribute('data-end');
    expect(start, 'featured card should carry a parsed start date').toBeTruthy();
    expect(new Date(end!).getTime()).toBeGreaterThan(new Date(start!).getTime());

    // A minute past the opening bell — inside the window whatever the event is.
    await page.clock.setFixedTime(new Date(new Date(start!).getTime() + 60_000));
    await page.reload();

    const live = page.locator('[data-phase][data-start="' + start + '"]').first();
    await expect(live).toHaveAttribute('data-phase', 'ongoing');
    await expect(live.getByText('Happening now', { exact: true })).toBeVisible();
  });
});
