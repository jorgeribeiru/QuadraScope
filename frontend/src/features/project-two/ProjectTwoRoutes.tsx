import { useQuery } from '@tanstack/react-query'
import { Link, Route, Routes } from 'react-router-dom'
import { QueryBoundary } from '@/components/QueryBoundary'
import { api, type ProjectTwoManifest } from '@/lib/api'
import { ClusterExplorer } from './ClusterExplorer'
import { ComparisonPage } from './ComparisonPage'
import { TheoryPage } from './TheoryPage'

const META_KEY = ['projeto-2', 'meta'] as const

function WithProjectTwoMeta({
  children,
}: {
  children: (manifest: ProjectTwoManifest) => React.ReactNode
}) {
  const meta = useQuery({
    queryKey: META_KEY,
    queryFn: ({ signal }) => api.projectTwoMeta(signal),
    staleTime: 0,
    refetchInterval: 60_000,
  })
  return <QueryBoundary query={meta}>{(manifest) => children(manifest)}</QueryBoundary>
}

export function ProjectTwoRoutes() {
  return (
    <Routes>
      <Route
        path="/projeto-2"
        element={
          <WithProjectTwoMeta>
            {(manifest) => <ClusterExplorer scope="focus" manifest={manifest} metaKey={META_KEY} />}
          </WithProjectTwoMeta>
        }
      />
      <Route
        path="/projeto-2/liga"
        element={
          <WithProjectTwoMeta>
            {(manifest) => (
              <ClusterExplorer scope="league" manifest={manifest} metaKey={META_KEY} />
            )}
          </WithProjectTwoMeta>
        }
      />
      <Route
        path="/projeto-2/comparacao"
        element={
          <WithProjectTwoMeta>
            {(manifest) => <ComparisonPage manifest={manifest} />}
          </WithProjectTwoMeta>
        }
      />
      <Route path="/projeto-2/teoria" element={<TheoryPage />} />
      <Route
        path="*"
        element={
          <div className="state-panel">
            <h2>Esta página do Projeto 2 não foi encontrada</h2>
            <Link to="/projeto-2">Voltar para o Projeto 2</Link>
          </div>
        }
      />
    </Routes>
  )
}
