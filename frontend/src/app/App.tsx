import { lazy, Suspense, useEffect } from 'react'
import {
  Route,
  Routes,
  Link,
  Navigate,
  matchPath,
  useLocation,
  useSearchParams,
} from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Layout } from '@/components/Layout'
import { ErrorState, Loading, Warning } from '@/components/States'
import { parseSelection, supportsFilters } from '@/lib/filters'
import { discardPreviousReleases, metaOptions } from '@/lib/queries'
import { Anomalies, Comparison, DataPage, Overview, TeamProfile } from '@/features/Reports'
import { Guide } from '@/features/Guide'

const ProjectTwoRoutes = lazy(() =>
  import('@/features/project-two/ProjectTwoRoutes').then((module) => ({
    default: module.ProjectTwoRoutes,
  })),
)

const ProjectThree = lazy(() => import('@/features/project-three/SelectionReport'))

export function App() {
  const location = useLocation()
  const isProjectTwo = Boolean(
    matchPath('/projeto-2', location.pathname) || matchPath('/projeto-2/*', location.pathname),
  )
  const isProjectThree = Boolean(matchPath('/projeto-3/*', location.pathname))
  const isProjectOne = !isProjectTwo && !isProjectThree
  const isGuide = location.pathname.replace(/\/+$/, '') === '/guia'
  const meta = useQuery({ ...metaOptions, enabled: !isGuide && isProjectOne })
  const client = useQueryClient()
  const [params] = useSearchParams()
  const filtersEnabled = supportsFilters(location.pathname)
  const selection = parseSelection(filtersEnabled ? params : new URLSearchParams())
  const release = meta.data?.context.release_id
  useEffect(() => {
    if (release) void discardPreviousReleases(client, release)
  }, [client, release])
  if (isProjectOne && !filtersEnabled && location.search) {
    return <Navigate to={{ pathname: location.pathname, hash: location.hash }} replace />
  }
  return (
    <Layout project={isProjectThree ? 3 : isProjectTwo ? 2 : 1}>
      {isProjectThree ? (
        <Suspense fallback={<Loading />}>
          <ProjectThree />
        </Suspense>
      ) : isProjectTwo ? (
        <Suspense fallback={<Loading />}>
          <ProjectTwoRoutes />
        </Suspense>
      ) : isGuide ? (
        <Guide />
      ) : selection.issues.length > 0 ? (
        <Warning>
          Revise os filtros acima para consultar os dados. Nenhum resultado foi calculado com esta
          seleção inválida.
        </Warning>
      ) : meta.isPending ? (
        <Loading label="Conectando à base validada…" />
      ) : meta.isError ? (
        <ErrorState error={meta.error} retry={() => void meta.refetch()} />
      ) : (
        <Routes>
          <Route path="/" element={<Overview meta={meta.data} selection={selection} />} />
          <Route
            path="/times/:teamId"
            element={<TeamProfile meta={meta.data} selection={selection} />}
          />
          <Route path="/comparar" element={<Comparison meta={meta.data} selection={selection} />} />
          <Route
            path="/fora-da-curva"
            element={<Anomalies meta={meta.data} selection={selection} />}
          />
          <Route path="/dados" element={<DataPage meta={meta.data} />} />
          <Route
            path="*"
            element={
              <div className="state-panel">
                <h2>Esta página não foi encontrada</h2>
                <Link to="/">Voltar à visão geral</Link>
              </div>
            }
          />
        </Routes>
      )}
    </Layout>
  )
}
