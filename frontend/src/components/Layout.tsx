import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  ChevronRight,
  Database,
  GitCompareArrows,
  Globe,
  GraduationCap,
  Layers,
  LayoutDashboard,
  PanelLeftClose,
  ScanLine,
  Users,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { FilterBar } from './FilterBar'
import { teams } from '@/lib/format'
import { selectionHref, supportsFilters } from '@/lib/filters'
import { ReportSearch, SectionNavigation } from './ReportNavigation'

const navigation = [
  { to: '/guia', label: 'Guia do projeto', Icon: BookOpen },
  { to: '/', label: 'Visão geral', Icon: LayoutDashboard },
  { to: '/times/1610612737', label: 'Perfil dos times', Icon: Users },
  { to: '/comparar', label: 'Comparação', Icon: BarChart3 },
  { to: '/fora-da-curva', label: 'Fora da curva', Icon: ScanLine },
  { to: '/dados', label: 'Dados e métodos', Icon: Database },
]
const projectTwoNavigation = [
  {
    to: '/projeto-2',
    label: 'Atlanta e Houston',
    heading: 'Partes 1 e 2 · Atlanta e Houston',
    eyebrow: 'PROJETO 2 · CLUSTERING EM 149 PARTIDAS',
    Icon: Layers,
  },
  {
    to: '/projeto-2/liga',
    label: 'Liga (30 times)',
    heading: 'Parte 3 · Liga completa (30 times)',
    eyebrow: 'PROJETO 2 · PERFIS DAS 30 FRANQUIAS DA NBA',
    Icon: Globe,
  },
  {
    to: '/projeto-2/comparacao',
    label: 'Comparação',
    heading: 'Comparação dos 5 algoritmos',
    eyebrow: 'PROJETO 2 · TOMADA DE DECISÃO',
    Icon: GitCompareArrows,
  },
  {
    to: '/projeto-2/teoria',
    label: 'Teoria',
    heading: 'Teoria e matemática dos algoritmos',
    eyebrow: 'PROJETO 2 · FUNDAMENTOS TEÓRICOS',
    Icon: GraduationCap,
  },
]
const projectThreeNavigation = [
  {
    to: '/projeto-3',
    label: 'Ranking individual',
    heading: 'Seleção de variáveis',
    eyebrow: 'PROJETO 3 · PRÓXIMO JOGO',
    Icon: BarChart3,
  },
  {
    to: '/projeto-3/comparacao',
    label: 'Ranking híbrido',
    heading: 'Comparação dos métodos',
    eyebrow: 'PROJETO 3 · RANKINGS',
    Icon: GitCompareArrows,
  },
  {
    to: '/projeto-3/diagnosticos',
    label: 'Diagnósticos',
    heading: 'Diagnósticos das variáveis',
    eyebrow: 'PROJETO 3 · QUALIDADE',
    Icon: ScanLine,
  },
  {
    to: '/projeto-3/metodologia',
    label: 'Metodologia',
    heading: 'Relatório técnico',
    eyebrow: 'PROJETO 3 · MÉTODOS',
    Icon: BookOpen,
  },
]
const mobileQuery = '(max-width: 700px)'
function subscribeToViewport(callback: () => void) {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
function mobileSnapshot() {
  return window.matchMedia(mobileQuery).matches
}
function serverSnapshot() {
  return false
}

export function Layout({ children, project }: { children: React.ReactNode; project: 1 | 2 | 3 }) {
  const location = useLocation()
  const isProjectTwo = project === 2
  const [menuOpen, setMenuOpen] = useState(false)
  const mobile = useSyncExternalStore(subscribeToViewport, mobileSnapshot, serverSnapshot)
  const mobileMenuOpen = mobile && menuOpen
  const focusAfterClose = useRef<'content' | 'menu' | null>(null)
  const brandRef = useRef<HTMLAnchorElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (mobileMenuOpen) brandRef.current?.focus()
    else if (focusAfterClose.current) {
      const target = focusAfterClose.current === 'content' ? mainRef.current : menuButtonRef.current
      target?.focus()
      focusAfterClose.current = null
    }
  }, [mobileMenuOpen])
  function closeNavigation() {
    if (menuOpen) {
      if (mobileMenuOpen) focusAfterClose.current = 'content'
      setMenuOpen(false)
    }
  }
  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/'
  const active = navigation.find((item) =>
    item.to === '/'
      ? normalizedPath === '/'
      : normalizedPath.startsWith(item.to.split('/').slice(0, 2).join('/')),
  )
  const items = project === 3 ? projectThreeNavigation : projectTwoNavigation
  const activeProject = items.find((item) => normalizedPath === item.to)
  return (
    <div
      className="app-shell"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && mobileMenuOpen) {
          focusAfterClose.current = 'menu'
          setMenuOpen(false)
        }
      }}
    >
      <a className="skip-link" href="#conteudo" onClick={closeNavigation}>
        Pular para o conteúdo
      </a>
      <aside id="navegacao" className={`sidebar ${menuOpen ? 'is-open' : ''}`}>
        <Link
          ref={brandRef}
          to={selectionHref('/', location.search)}
          className="brand"
          onClick={closeNavigation}
        >
          <img src="/favicon.svg" alt="" width="36" height="36" />
          <span>
            QuadraScope<small>O JOGO EM DADOS</small>
          </span>
        </Link>
        <div className="sidebar-season">
          <span className="live-dot" />
          NBA · 2025–26<span className="season-phase">Temporada regular</span>
        </div>
        <p id="projetos-label" className="nav-label">
          PROJETOS
        </p>
        <nav className="project-navigation" aria-labelledby="projetos-label">
          <Link
            to={selectionHref('/', location.search)}
            aria-current={project === 1 ? 'true' : undefined}
            className="nav-item project-link"
            onClick={closeNavigation}
          >
            <BarChart3 size={19} aria-hidden="true" />
            Projeto 1
          </Link>
          <Link
            to="/projeto-2"
            aria-current={isProjectTwo ? 'true' : undefined}
            className="nav-item project-link"
            onClick={closeNavigation}
          >
            <Layers size={19} aria-hidden="true" />
            Projeto 2
          </Link>
          <Link
            to="/projeto-3"
            aria-current={project === 3 ? 'true' : undefined}
            className="nav-item project-link"
            onClick={closeNavigation}
          >
            <ScanLine size={19} />
            Projeto 3
          </Link>
        </nav>
        {project !== 1 ? (
          <>
            <p className="nav-label">PROJETO {project}</p>
            <nav aria-label={`Navegação do Projeto ${project}`}>
              {items.map(({ to, label, Icon }) => (
                <Link
                  key={to}
                  to={project === 3 ? to + location.search : to}
                  aria-current={activeProject?.to === to ? 'page' : undefined}
                  className={`nav-item ${activeProject?.to === to ? 'active' : ''}`}
                  onClick={closeNavigation}
                >
                  <Icon size={19} />
                  {label}
                  {activeProject?.to === to && <ChevronRight size={15} />}
                </Link>
              ))}
            </nav>
          </>
        ) : (
          <>
            <p className="nav-label">EXPLORAR</p>
            <nav aria-label="Navegação principal">
              {navigation.map(({ to, label, Icon }) => (
                <Link
                  key={to}
                  to={selectionHref(to, location.search)}
                  aria-current={active?.to === to ? 'page' : undefined}
                  className={`nav-item ${active?.to === to ? 'active' : ''}`}
                  onClick={closeNavigation}
                >
                  <Icon size={19} />
                  {label}
                  {active?.to === to && <ChevronRight size={15} />}
                </Link>
              ))}
            </nav>
            <div className="sidebar-teams">
              <p className="nav-label">EM FOCO</p>
              {teams.map((team) => (
                <Link
                  to={`/times/${team.id}`}
                  className="sidebar-team"
                  key={team.id}
                  onClick={closeNavigation}
                >
                  <img className="team-logo" src={team.logo} alt="" width="32" height="32" />
                  <span>
                    {team.city}
                    <strong>{team.nickname}</strong>
                  </span>
                  <ArrowUpRight size={15} />
                </Link>
              ))}
            </div>
          </>
        )}
        <div className="sidebar-footer">
          <BookOpen size={18} />
          <div>
            Laboratório de Ciência de Dados<small>UFAPE · 2026.2</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            <button
              ref={menuButtonRef}
              className="menu-toggle"
              aria-label="Alternar navegação"
              aria-expanded={menuOpen}
              aria-controls="navegacao"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <PanelLeftClose size={20} />
            </button>
            <span className="breadcrumb">RELATÓRIO NBA</span>
            <ChevronRight size={14} />
            <span>
              {project !== 1
                ? `Projeto ${project} · ${activeProject?.label ?? 'Página'}`
                : active?.label || 'Página'}
            </span>
          </div>
          {project === 1 && <ReportSearch />}
          <span className="topbar-status">
            <Activity size={15} />
            {project === 3
              ? 'Seleção de variáveis'
              : isProjectTwo
                ? 'Agrupamento'
                : 'Análise descritiva'}
          </span>
        </header>
        <main ref={mainRef} id="conteudo" tabIndex={-1} inert={mobileMenuOpen}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {project !== 1
                  ? (activeProject?.eyebrow ?? `PROJETO ${project}`)
                  : 'ATLANTA HAWKS × HOUSTON ROCKETS'}
              </div>
              <h1>
                {project !== 1
                  ? (activeProject?.heading ?? `Projeto ${project}`)
                  : active?.to === '/'
                    ? 'O jogo, em perspectiva.'
                    : active?.label || 'Página não encontrada'}
              </h1>
              <p>Projeto {project} · Laboratório de Ciência de Dados</p>
            </div>
            <span className="season-tag">
              2025<span>—</span>26
            </span>
          </div>
          {supportsFilters(location.pathname) && <FilterBar />}
          {children}
          <SectionNavigation />
          <footer className="page-footer">
            <span>QuadraScope · Laboratório de Ciência de Dados · UFAPE</span>
            {project === 1 && (
              <Link to="/dados#origem">
                Sobre os dados <ArrowUpRight size={13} />
              </Link>
            )}
          </footer>
        </main>
      </div>
    </div>
  )
}
