import { expect, test } from '@playwright/test'

test('abre o Projeto 2 pela navegação e mantém as áreas separadas em link direto', async ({
  page,
}) => {
  await page.goto('/comparar?venue=home')
  const projects = page.getByRole('navigation', { name: 'Projetos' })
  await expect(projects.getByRole('link', { name: 'Projeto 1', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await projects.getByRole('link', { name: 'Projeto 2', exact: true }).click()

  await expect(page).toHaveURL(/\/projeto-2$/)
  await expect(page.getByRole('heading', { name: 'Projeto 2', exact: true })).toBeVisible()
  await expect(projects.getByRole('link', { name: 'Projeto 2', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Buscar no relatório' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Filtros da análise' })).toHaveCount(0)

  const metadataRequests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/meta') metadataRequests.push(request.url())
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Relatório em preparação' })).toBeVisible()
  expect(metadataRequests).toEqual([])

  await projects.getByRole('link', { name: 'Projeto 1', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'O jogo, em perspectiva.' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible()
})

test('fecha a navegação móvel e leva o foco ao Projeto 2', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const menu = page.getByRole('button', { name: 'Alternar navegação' })
  await menu.click()
  await page
    .getByRole('navigation', { name: 'Projetos' })
    .getByRole('link', { name: 'Projeto 2', exact: true })
    .click()

  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Projeto 2', exact: true })).toBeVisible()
})
