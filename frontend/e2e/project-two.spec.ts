import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('exercita os 5 algoritmos na Parte 2, incluindo silhueta indefinida no DBSCAN', async ({
  page,
}) => {
  await page.goto('/projeto-2')
  const controls = page.getByRole('region', { name: 'Controles de agrupamento' })
  const algo = controls.getByLabel('Algoritmo')

  await algo.selectOption('hierarchical')
  await expect(
    page.getByRole('heading', {
      name: 'Configurações e avaliação · Hierarchical Clustering (Ward)',
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Distâncias de fusão (critério de Ward)' }),
  ).toBeVisible()

  await algo.selectOption('dbscan')
  await expect(
    page.getByRole('heading', { name: /Curva k-distância para calibração de eps/ }),
  ).toBeVisible()
  const dbConfig = controls.getByLabel('Configuração (eps · min)')
  await dbConfig.selectOption('eps2.0_ms5')
  await expect(page.getByText(/Silhueta indefinida na configuração/)).toBeVisible()

  await algo.selectOption('gmm')
  await expect(
    page.getByRole('heading', { name: 'Configurações e avaliação · Gaussian Mixture Model (GMM)' }),
  ).toBeVisible()
  await expect(page.getByText(/Confiança GMM:/).first()).toBeVisible()

  await algo.selectOption('spectral')
  await expect(
    page.getByRole('heading', { name: 'Configurações e avaliação · Spectral Clustering' }),
  ).toBeVisible()
})

test('navega pela Parte 3 (Liga 30 times), compara os 5 métodos e abre a teoria', async ({
  page,
}) => {
  await page.goto('/projeto-2/liga')
  await expect(
    page.getByRole('heading', { name: 'Parte 3 · Liga completa (30 times)', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('table', { name: /30 equipes da NBA/ }).getByRole('row')).toHaveCount(
    31,
  )
  await expect(page.getByRole('heading', { name: /Evolução mensal dos clusters/ })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Equipes com perfis estatísticos mais semelhantes na NBA' }),
  ).toBeVisible()

  // Destaca Houston Rockets na liga e recarrega a URL
  await page.getByLabel('Time em destaque').selectOption('1610612745')
  await expect(page.getByText(/Houston Rockets.*pertence ao/)).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Time em destaque')).toHaveValue('1610612745')

  // Abre comparação dos 5 algoritmos e alterna recortes
  await page
    .getByRole('navigation', { name: 'Navegação do Projeto 2' })
    .getByRole('link', { name: 'Comparação' })
    .click()
  await expect(page).toHaveURL(/\/projeto-2\/comparacao$/)
  await expect(
    page.getByRole('table', { name: /Comparação padronizada dos 5 algoritmos/ }).getByRole('row'),
  ).toHaveCount(6)
  await expect(page.getByRole('heading', { name: /Concordância entre algoritmos/ })).toBeVisible()
  await page.getByLabel('Recorte comparado').selectOption('league')
  await expect(page).toHaveURL(/recorte=league/)
  await expect(page.getByText(/30 perfis médios de equipes/)).toBeVisible()

  // Abre teoria matemática dos 5 algoritmos
  await page
    .getByRole('navigation', { name: 'Navegação do Projeto 2' })
    .getByRole('link', { name: 'Teoria' })
    .click()
  await expect(page).toHaveURL(/\/projeto-2\/teoria$/)
  await expect(
    page.getByRole('heading', { name: '1. K-Means — Fundamentos teóricos obrigatórios' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: '5. Spectral Clustering' })).toBeVisible()
})

test('todas as rotas do Projeto 2 passam na auditoria de acessibilidade sem violações críticas', async ({
  page,
}) => {
  for (const route of [
    '/projeto-2',
    '/projeto-2/liga',
    '/projeto-2/comparacao',
    '/projeto-2/teoria',
  ]) {
    await page.goto(route)
    await expect(page.locator('#conteudo h2').first()).toBeVisible()
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const blocking = results.violations.filter((v) =>
      ['critical', 'serious'].includes(v.impact ?? ''),
    )
    expect(blocking, `Violações em ${route}: ${JSON.stringify(blocking)}`).toEqual([])
  }
})
