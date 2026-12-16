import { test, expect } from '@playwright/test'
test('seleciona equipe e alvo e consulta os relatórios do Projeto 3', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Projeto 3', exact: true }).click()
  const pearson = page.getByRole('table', { name: 'Top 5 · Pearson' })
  await expect(pearson).toBeVisible()
  const score = pearson.getByRole('button', { name: 'Pontuação' })
  await score.click()
  await score.click()
  await expect(pearson.getByRole('row').nth(1)).toContainText('FGM')
  await page.getByRole('combobox', { name: 'Time', exact: true }).selectOption('1610612745')
  await page.getByRole('combobox', { name: 'Variável alvo', exact: true }).selectOption('AST')
  await page.getByRole('combobox', { name: 'Quantidade', exact: true }).selectOption('10')
  await page.getByRole('combobox', { name: 'Técnica', exact: true }).selectOption('lasso')
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Houston Rockets · AST no próximo jogo' }),
  ).toBeVisible()
  await expect(page.getByRole('table', { name: 'Top 10 · LASSO' })).toBeVisible()
  await page.getByRole('link', { name: 'Ranking híbrido' }).click()
  const spearman = page.getByRole('checkbox', { name: 'Spearman' })
  await spearman.click()
  await expect(spearman).toBeChecked()
  await expect(page.getByRole('columnheader', { name: 'Spearman' })).toBeVisible()
  await page.getByRole('checkbox', { name: 'VIF', exact: true }).click()
  await expect(
    page.getByRole('columnheader', { name: 'Métodos de relevância no Top 10' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Diagnósticos', exact: true }).click()
  await expect(
    page.getByRole('table', { name: 'Tratamento das candidatas no treino' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Metodologia', exact: true }).click()
  await expect(page.getByRole('table', { name: 'Validação cronológica' })).toBeVisible()
  await page.getByRole('link', { name: 'Projeto 2', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Navegação do Projeto 2' })).toBeVisible()
})

test('atualiza os metadados ao receber um ranking de outra versão', async ({ page }) => {
  let metadataRequests = 0
  let selectionRequests = 0
  await page.route('**/api/projeto-3/v1/meta', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    if (++metadataRequests === 1) json.release_id = '0'.repeat(64)
    await route.fulfill({ json })
  })
  await page.route('**/api/projeto-3/v1/selection?*', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    if (++selectionRequests === 1) json.train.n = 987
    await route.fulfill({ json })
  })

  await page.goto('/projeto-3')
  await expect(page.getByText(/O ranking usa 56 jogos de desenvolvimento/)).toBeVisible()
  expect(metadataRequests).toBe(2)
  expect(selectionRequests).toBe(2)
})
