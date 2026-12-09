import { expect, test } from '@playwright/test';

test('landing supports mobile, dark mode and public navigation', async ({page})=>{
  await page.setViewportSize({width:360,height:780});
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1})).toHaveText('Reconnect.Grow. Give Back.');
  await expect(page.getByRole('img',{name:/PKAGI campus/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button',{name:'Use dark mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await page.getByRole('link',{name:'Explore the community'}).click();
  await expect(page).toHaveURL(/#community$/);
  await page.getByRole('link',{name:'Explore the directory'}).click();
  await expect(page).toHaveURL(/\/login\?next=directory$/);
  await page.getByRole('link',{name:'Forgot password?'}).click();
  await expect(page.getByRole('heading',{name:'Reset your password'})).toBeVisible();
  await page.getByRole('link',{name:'Back to sign in'}).click();
  await page.getByRole('link',{name:'Create an account'}).click();
  await expect(page.getByRole('heading',{name:'Join the alumni network'})).toBeVisible();
});

test('unauthenticated users cannot open member or admin routes',async ({page})=>{
  for (const route of ['/app','/app/messages','/app/admin']) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login$/);
  }
});
