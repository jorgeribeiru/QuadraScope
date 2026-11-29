import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { decimal4, percent } from '@/lib/format'
import { clusterColor, clusterName, NOISE_COLOR } from '@/features/project-two/helpers'
import { TheoryPage } from '@/features/project-two/TheoryPage'

describe('Projeto 2 — formatadores, rótulos e página de teoria', () => {
  it('padroniza índices de validação em 4 casas e percentuais em 1 casa', () => {
    expect(decimal4(0.1445)).toBe('0,1445')
    expect(decimal4(0.142)).toBe('0,1420')
    expect(percent(0.6913)).toBe('69,1%')
  })

  it('distingue grupos válidos de ruído (-1) por nome e cor', () => {
    expect(clusterName(1)).toBe('Grupo 1')
    expect(clusterName(-1)).toBe('Ruído')
    expect(clusterColor(-1)).toBe(NOISE_COLOR)
    expect(clusterColor(1)).not.toBe(NOISE_COLOR)
  })

  it('apresenta justificativa de framework, 7 fundamentos do K-Means e os 5 algoritmos na teoria', () => {
    render(
      <MemoryRouter initialEntries={['/projeto-2/teoria']}>
        <TheoryPage />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Por que FastAPI \+ React em vez de Flask/i)).toBeInTheDocument()
    expect(screen.getByText(/1\. O que é um centroide/i)).toBeInTheDocument()
    expect(screen.getByText(/2\. Como a distância Euclidiana funciona/i)).toBeInTheDocument()
    expect(
      screen.getByText(/3\. Como as observações são atribuídas aos clusters/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/4\. Como os centroides são recalculados/i)).toBeInTheDocument()
    expect(screen.getByText(/5\. O que é a função de custo do K-Means/i)).toBeInTheDocument()
    expect(screen.getByText(/6\. O que significa convergência/i)).toBeInTheDocument()
    expect(
      screen.getByText(/7\. Por que o resultado pode variar dependendo da inicialização/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Hierarchical Clustering/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /DBSCAN/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Gaussian Mixture Model/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Spectral Clustering/i })).toBeInTheDocument()
    expect(
      screen.getByRole('table', {
        name: /Resumo das propriedades estruturais dos cinco algoritmos/i,
      }),
    ).toBeInTheDocument()
  })
})
