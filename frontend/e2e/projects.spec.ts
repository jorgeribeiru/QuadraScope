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
  await expect(
    page.getByRole('heading', { name: 'Partes 1 e 2 · Atlanta e Houston', exact: true }),
  ).toBeVisible()
  await expect(projects.getByRole('link', { name: 'Projeto 2', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(page.getByRole('navigation', { name: 'Navegação do Projeto 2' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Buscar no relatório' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Filtros da análise' })).toHaveCount(0)

  const metadataRequests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/meta') metadataRequests.push(request.url())
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Partidas e atribuições' })).toBeVisible()
  expect(metadataRequests).toEqual([])

  await projects.getByRole('link', { name: 'Projeto 1', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'O jogo, em perspectiva.' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible()
})

test('seleciona algoritmo, configuração, time e variáveis com persistência na URL', async ({
  page,
}) => {
  await page.goto('/projeto-2')
  const controls = page.getByRole('region', { name: 'Controles de agrupamento' })
  const algo = controls.getByLabel('Algoritmo')
  const config = page.getByLabel('Número de grupos (K)')
  const team = page.getByLabel('Time exibido')
  const metric = page.getByLabel('Variável principal (X)')
  await expect(
    page.getByRole('table', { name: 'Partidas na seleção · K-Means (K = 2)' }).getByRole('row'),
  ).toHaveCount(150)
  await config.selectOption('3')
  await team.selectOption('1610612745')
  await metric.selectOption('REB')
  await expect(
    page.getByRole('heading', { name: 'Perfis e interpretação · K-Means (K = 3)' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Boxplot por grupo · Rebotes' })).toBeVisible()
  await expect(
    page.getByRole('table', { name: 'Partidas na seleção · K-Means (K = 3)' }).getByRole('row'),
  ).toHaveCount(75)
  await expect(page.locator('#conteudo canvas')).toHaveCount(7)

  await page.reload()
  await expect(algo).toHaveValue('kmeans')
  await expect(config).toHaveValue('3')
  await expect(team).toHaveValue('1610612745')
  await expect(metric).toHaveValue('REB')

  await config.selectOption('4')
  await expect(
    page.getByRole('heading', { name: 'Perfis e interpretação · K-Means (K = 4)' }),
  ).toBeVisible()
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
  await expect(
    page.getByRole('heading', { name: 'Partes 1 e 2 · Atlanta e Houston', exact: true }),
  ).toBeVisible()
})
