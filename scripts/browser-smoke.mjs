// Created: 2026-05-26 01:45

import { chromium } from 'playwright';

const url = process.env.BROWSER_SMOKE_URL ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch();
const viewports = [
	{ name: 'desktop', width: 1440, height: 1100 },
	{ name: 'mobile', width: 390, height: 844 }
];

try {
	for (const viewport of viewports) {
		const errors = [];
		const page = await browser.newPage({ viewport });
		page.on('console', (message) => {
			if (message.type() === 'error') errors.push(message.text());
		});
		page.on('pageerror', (error) => {
			errors.push(error.message);
		});

		await page.goto(url, { waitUntil: 'domcontentloaded' });
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);

		const title = page.locator('input[name="workingTitle"] >> visible=true');
		await title.fill('Browser lane check');
		await page.locator('select[name="contestId"] >> visible=true').selectOption('werewolf-saga');
		await page.getByRole('heading', { name: 'Browser lane check' }).waitFor();

		const bodyText = await page.locator('body').innerText();
		const bodyLength = bodyText.trim().length;
		const overlay = await page
			.locator('.vite-error-overlay, #webpack-dev-server-client-overlay, [data-nextjs-dialog]')
			.count();
		const controls = await page.locator('select, input, textarea, button').count();
		const requiredText = await page.getByText('Pocket FM Contest Forge').count();
		const storyStudioAction = await page.getByText('Run Story Studio').count();
		const staleBriefs = await page.locator('[data-brief-freshness="stale"]').count();
		const seedVersion = await page.locator('[data-brief-version="seed-2026-05-29"]').count();
		const showsStaleAfter = bodyText.toLowerCase().includes('stale after 2026-06-05');
		const titleChanged = bodyText.includes('Browser lane check');
		const laneChanged = bodyText.includes('Werewolf Saga Contest');

		const result = {
			url,
			viewport: viewport.name,
			bodyLength,
			overlay,
			controls,
			requiredText,
			storyStudioAction,
			staleBriefs,
			seedVersion,
			showsStaleAfter,
			titleChanged,
			laneChanged,
			errors
		};
		console.log(JSON.stringify(result, null, 2));

		if (
			bodyLength < 200 ||
			overlay > 0 ||
			controls < 10 ||
			requiredText < 1 ||
			storyStudioAction < 1 ||
			staleBriefs < 1 ||
			seedVersion < 1 ||
			!showsStaleAfter ||
			!titleChanged ||
			!laneChanged ||
			errors.length > 0
		) {
			process.exitCode = 1;
		}

		await page.close();
	}
} finally {
	await browser.close();
}
