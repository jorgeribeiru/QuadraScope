import { Link, useLocation } from 'react-router-dom'
import { DataTable } from '@/components/DataTable'
import { ReportSection } from '@/components/ReportPrimitives'

const SECTIONS = [
  ['decisoes-sistema', 'Arquitetura e decisões metodológicas'],
  ['fundamentos-comuns', 'Pré-processamento e métricas'],
  ['kmeans', '1. K-Means (7 fundamentos)'],
  ['hierarchical', '2. Hierarchical Clustering (Ward)'],
  ['dbscan', '3. DBSCAN'],
  ['gmm', '4. Gaussian Mixture Model (GMM)'],
  ['spectral', '5. Spectral Clustering'],
  ['quadro-teorico', 'Quadro comparativo teórico'],
]

const THEORY_MATRIX = [
  {
    algorithm: 'K-Means',
    geometry: 'Partições convexas / esféricas em torno de centroides',
    needsK: 'Sim (K = 2, 3, 4)',
    noise: 'Não (atribui 100%)',
    assignment: 'Rígida (hard)',
    determinism: 'Estocástico (mitigado por k-means++ e n_init=30)',
  },
  {
    algorithm: 'Hierarchical (Ward)',
    geometry: 'Fusão aglomerativa por incremento mínimo de variância',
    needsK: 'Sim, no corte da árvore (K = 2, 3, 4)',
    noise: 'Não (atribui 100%)',
    assignment: 'Rígida (hard)',
    determinism: 'Determinístico',
  },
  {
    algorithm: 'DBSCAN',
    geometry: 'Regiões conectadas de alta densidade (formas arbitrárias)',
    needsK: 'Não (usa eps e min_samples)',
    noise: 'Sim (rótulo -1 explícito)',
    assignment: 'Rígida com ruído',
    determinism: 'Determinístico (exceto raros pontos de borda)',
  },
  {
    algorithm: 'GMM',
    geometry: 'Mistura de distribuições gaussianas elipsoidais',
    needsK: 'Sim (componentes K = 2, 3, 4)',
    noise: 'Não (fornece probabilidade posterior)',
    assignment: 'Probabilística (soft -> MAP)',
    determinism: 'Estocástico (EM com n_init=30)',
  },
  {
    algorithm: 'Spectral Clustering',
    geometry: 'Cortes normalizados em grafo de similaridade local',
    needsK: 'Sim (autovetores K = 2, 3, 4)',
    noise: 'Não (atribui 100%)',
    assignment: 'Rígida no espaço espectral',
    determinism: 'Estocástico (etapa K-Means final)',
  },
]

export function TheoryPage() {
  const location = useLocation()
  return (
    <div className="report-stack">
      <nav className="report-index page-index" aria-label="Índice da teoria do Projeto 2">
        <h2>Teoria dos 5 algoritmos e metodologia</h2>
        <ul>
          {SECTIONS.map(([id, title]) => (
            <li key={id}>
              <Link to={{ pathname: location.pathname, hash: `#${id}` }}>
                <strong>{title}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <ReportSection
        id="decisoes-sistema"
        title="Justificativa do framework web e decisões metodológicas"
      >
        <dl className="kmeans-theory">
          <div>
            <dt>Por que FastAPI + React em vez de Flask?</dt>
            <dd>
              O enunciado sugere Flask e autoriza outro framework Python desde que justificado.
              Adotamos <strong>FastAPI</strong> no backend Python por oferecer validação estrita de
              parâmetros e contratos via Pydantic, geração automática de esquema OpenAPI e
              desempenho superior com ETag/cache imutável. O frontend em{' '}
              <strong>React + TypeScript + ECharts</strong> garante interatividade imediata na troca
              de algoritmo, K, time e variáveis, com gráficos acessíveis, tabelas padronizadas e
              links compartilháveis por URL — mantendo o processamento científico 100% em Python
              (offline via scikit-learn, SciPy e NumPy).
            </dd>
          </div>
          <div>
            <dt>Decisões metodológicas não especificadas no enunciado</dt>
            <dd>
              (1) <strong>Padronização Z-score obrigatória</strong> sobre as sete variáveis antes do
              ajuste, preservando valores originais para leitura; (2) manutenção dos totais de jogo
              incluindo prorrogações; (3) nas Partes 1 e 2, ajuste conjunto nas 149 observações
              time-partida de Atlanta e Houston (uma linha por equipe em confrontos diretos); (4) na
              Parte 3, agregação em 30 perfis médios (peso igual por equipe) e séries mensais com
              composição fixa dos clusters; (5) renumeração determinística dos grupos em ordem
              decrescente de pontos médios; (6) critério verificável de perfil equilibrado por
              distância RMS ≤ 0,50 DP da média do recorte.
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="fundamentos-comuns" title="Pré-processamento e métricas de avaliação">
        <dl className="kmeans-theory">
          <div>
            <dt>Padronização Z-score</dt>
            <dd>
              Como pontos variam na casa de 100–140 enquanto tocos variam entre 0 e 12, distâncias
              sem escala seriam dominadas por PTS. Transformamos cada variável j:
              <div
                className="p2-formula"
                role="math"
                aria-label="z igual a x menos mi dividido por sigma"
              >
                z<sub>ij</sub> = (x<sub>ij</sub> − μ<sub>j</sub>) / σ<sub>j</sub>
              </div>
              onde μ<sub>j</sub> e σ<sub>j</sub> são a média e o desvio-padrão populacional do
              recorte de ajuste.
            </dd>
          </div>
          <div>
            <dt>Silhouette Score (Índice de Silhueta)</dt>
            <dd>
              Para cada observação i, seja a(i) a distância média aos demais pontos do mesmo cluster
              e b(i) a menor distância média aos pontos de outro cluster:
              <div
                className="p2-formula"
                role="math"
                aria-label="s de i igual a b menos a dividido pelo máximo entre a e b"
              >
                s(i) = (b(i) − a(i)) / max(a(i), b(i)) &nbsp;&nbsp;∈ [−1, 1]
              </div>
              Valores próximos de +1 indicam boa coesão e separação; próximos de 0 indicam
              sobreposição de fronteira; negativos sugerem possível atribuição inadequada. A
              silhueta fica <strong>indefinida</strong> quando há menos de 2 clusters válidos (caso
              comum em configurações amplas do DBSCAN).
            </dd>
          </div>
          <div>
            <dt>Índice de Rand Ajustado (ARI) e estabilidade</dt>
            <dd>
              Mede a concordância entre duas partições corrigindo o acaso (1,0000 = partições
              idênticas; 0,0000 = concordância aleatória). Usamos o ARI tanto para medir
              sensibilidade a sementes aleatórias quanto para avaliar estabilidade por subamostragem
              (10 execuções de 85%) e concordância 5×5 entre os cinco algoritmos.
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="kmeans" title="1. K-Means — Fundamentos teóricos obrigatórios">
        <p>
          O K-Means particiona n observações em K grupos disjuntos C<sub>1</sub>, …, C<sub>K</sub>{' '}
          minimizando a dispersão interna em relação aos centros de massa de cada grupo.
        </p>
        <dl className="kmeans-theory">
          <div>
            <dt>1. O que é um centroide</dt>
            <dd>
              É o vetor médio das observações atribuídas a um cluster C<sub>k</sub> no espaço das p
              = 7 variáveis padronizadas:
              <div className="p2-formula">
                μ<sub>k</sub> = (1 / |C<sub>k</sub>|) · Σ<sub>xᵢ ∈ Cₖ</sub> x<sub>i</sub>
              </div>
            </dd>
          </div>
          <div>
            <dt>2. Como a distância Euclidiana funciona</dt>
            <dd>
              Mede o comprimento em linha reta entre uma observação x<sub>i</sub> e um centroide μ
              <sub>k</sub> nas sete coordenadas padronizadas:
              <div className="p2-formula">
                d(x<sub>i</sub>, μ<sub>k</sub>) = √[ Σ<sub>j=1..p</sub> (x<sub>ij</sub> − μ
                <sub>kj</sub>)² ]
              </div>
            </dd>
          </div>
          <div>
            <dt>3. Como as observações são atribuídas aos clusters</dt>
            <dd>
              Na etapa de atribuição (passo E), cada partida ou equipe é associada ao centroide de
              menor distância euclidiana (equivalente à menor distância quadrática):
              <div className="p2-formula">
                c<sub>i</sub> = argmin<sub>k ∈ &#123;1..K&#125;</sub> ‖x<sub>i</sub> − μ<sub>k</sub>
                ‖₂²
              </div>
            </dd>
          </div>
          <div>
            <dt>4. Como os centroides são recalculados</dt>
            <dd>
              Na etapa de atualização (passo M), cada centroide μ<sub>k</sub> é reposicionado para a
              nova média vetorial de todas as observações que receberam o rótulo k na etapa
              anterior.
            </dd>
          </div>
          <div>
            <dt>5. O que é a função de custo do K-Means (WCSS / Inércia)</dt>
            <dd>
              É a soma das distâncias euclidianas quadráticas de cada ponto ao centroide do seu
              próprio cluster:
              <div className="p2-formula">
                J(C, μ) = Σ<sub>k=1..K</sub> Σ<sub>xᵢ ∈ Cₖ</sub> ‖x<sub>i</sub> − μ<sub>k</sub>‖₂²
              </div>
              Quanto menor a inércia, mais compactos são os grupos; contudo, J sempre diminui ao
              aumentar K, exigindo métricas externas como a silhueta para escolher K.
            </dd>
          </div>
          <div>
            <dt>6. O que significa convergência</dt>
            <dd>
              Como as duas etapas alternadas nunca aumentam J e há número finito de partições, o
              algoritmo converge quando nenhuma observação muda de grupo ou quando o deslocamento
              dos centroides fica abaixo da tolerância (‖μ<sub>k</sub>
              <sup>(t)</sup> − μ<sub>k</sub>
              <sup>(t−1)</sup>‖₂ &lt; tol) ou atinge o limite de iterações.
            </dd>
          </div>
          <div>
            <dt>7. Por que o resultado pode variar dependendo da inicialização</dt>
            <dd>
              A função de custo J é não-convexa (problema NP-difícil), possuindo múltiplos{' '}
              <strong>mínimos locais</strong>. Centroides iniciais próximos podem aprisionar o
              algoritmo em partições subótimas. Por isso adotamos{' '}
              <code>init=&quot;k-means++&quot;</code> (escolha probabilística espaçada),{' '}
              <code>n_init=30</code> (30 execuções retendo a menor inércia) e{' '}
              <code>random_state=42</code> (reprodutibilidade).
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="hierarchical" title="2. Hierarchical Clustering (Aglomerativo · Ward)">
        <p>
          O agrupamento hierárquico aglomerativo constrói uma árvore de fusões (dendrograma) de
          baixo para cima (<em>bottom-up</em>): começa com cada observação como um cluster unitário
          e funde iterativamente o par de clusters mais próximo até restar um único grupo.
        </p>
        <dl className="kmeans-theory">
          <div>
            <dt>Critério de ligação de Ward</dt>
            <dd>
              Em cada passo, funde os dois clusters A e B que produzem o menor aumento na soma dos
              quadrados intra-cluster (ΔWCSS):
              <div className="p2-formula">
                Δ(A, B) = [ (|A| · |B|) / (|A| + |B|) ] · ‖μ<sub>A</sub> − μ<sub>B</sub>‖₂²
              </div>
              Diferente do <em>single linkage</em> (suscetível a encadeamento alongado), Ward produz
              grupos compactos e comparáveis ao K-Means, sendo totalmente determinístico.
            </dd>
          </div>
          <div>
            <dt>Escolha de K e leitura do histórico de fusões</dt>
            <dd>
              Cortar a árvore em K = 2, 3 ou 4 corresponde a interromper as fusões quando restam K
              ramos. O gráfico de distâncias de fusão exibido na tela de exploração evidencia os
              saltos de custo de cada aglomeração.
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="dbscan" title="3. DBSCAN (Density-Based Spatial Clustering)">
        <p>
          Diferente de métodos baseados em centroides, o DBSCAN define clusters como regiões densas
          separadas por regiões esparsas, descobrindo o número de grupos automaticamente e
          identificando pontos atípicos como <strong>ruído (−1)</strong>.
        </p>
        <dl className="kmeans-theory">
          <div>
            <dt>Vizinhança ε e classificação dos pontos</dt>
            <dd>
              A vizinhança de raio ε de um ponto p é o conjunto:
              <div className="p2-formula">
                N<sub>ε</sub>(p) = &#123; q ∈ X : d(p, q) ≤ ε &#125;
              </div>
              Um ponto é <strong>núcleo (core)</strong> se |N<sub>ε</sub>(p)| ≥{' '}
              <code>min_samples</code>; é <strong>borda (border)</strong> se pertence à vizinhança
              de um núcleo sem ser núcleo; caso contrário é <strong>ruído (noise, −1)</strong>.
            </dd>
          </div>
          <div>
            <dt>Alcançabilidade por densidade e limitações em 7D</dt>
            <dd>
              Pontos núcleo conectados por cadeias de vizinhanças ε formam um mesmo cluster. Em 7
              dimensões padronizadas (especialmente com n = 30 na Liga), as distâncias concentram-se
              em faixas estreitas — pequenos desvios em ε alteram fortemente a fração de ruído e
              podem fundir todos os pontos em 1 cluster (tornando a silhueta indefinida). Por isso
              avaliamos uma grade calibrada pela curva k-distância e sempre reportamos a cobertura
              junto da silhueta.
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="gmm" title="4. Gaussian Mixture Model (GMM)">
        <p>
          O GMM assume que os dados foram gerados por uma mistura ponderada de K distribuições
          normais multivariadas, atribuindo a cada observação uma <strong>probabilidade</strong> de
          pertencer a cada componente (<em>soft clustering</em>).
        </p>
        <dl className="kmeans-theory">
          <div>
            <dt>Função de densidade da mistura</dt>
            <dd>
              <div className="p2-formula">
                p(x) = Σ<sub>k=1..K</sub> π<sub>k</sub> · 𝒩(x | μ<sub>k</sub>, Σ<sub>k</sub>)
                &nbsp;&nbsp;com Σ<sub>k</sub> π<sub>k</sub> = 1, π<sub>k</sub> ≥ 0
              </div>
              onde π<sub>k</sub> é o peso da componente, μ<sub>k</sub> seu vetor de médias e Σ
              <sub>k</sub> sua matriz de covariância.
            </dd>
          </div>
          <div>
            <dt>Algoritmo EM (Expectation–Maximization)</dt>
            <dd>
              Maximiza iterativamente a log-verossimilhança log L(θ) = Σ<sub>i</sub> log p(x
              <sub>i</sub>):
              <div className="p2-formula">
                Passo E (responsabilidades): γ<sub>ik</sub> = [ π<sub>k</sub> · 𝒩(x<sub>i</sub> | μ
                <sub>k</sub>, Σ<sub>k</sub>) ] / [ Σ<sub>m</sub> π<sub>m</sub> · 𝒩(x<sub>i</sub> | μ
                <sub>m</sub>, Σ<sub>m</sub>) ]
              </div>
              No <strong>Passo M</strong>, atualizam-se π<sub>k</sub>, μ<sub>k</sub> e Σ<sub>k</sub>{' '}
              pelas médias ponderadas por γ<sub>ik</sub>. A classificação exibida nos gráficos usa a
              regra MAP (<code>argmax</code> de γ<sub>ik</sub>), preservando a confiança posterior
              máxima para inspeção.
            </dd>
          </div>
          <div>
            <dt>Seleção de covariância e critérios BIC/AIC</dt>
            <dd>
              Com p = 7 variáveis, uma matriz <code>full</code> exige 28 parâmetros de covariância
              por componente — excessivo para n = 30. Adotamos <code>tied</code> no foco (n = 149) e{' '}
              <code>diag</code> na liga (n = 30), reportando também o critério bayesiano{' '}
              <code>BIC = −2·ln(L) + m·ln(n)</code>, que penaliza complexidade.
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="spectral" title="5. Spectral Clustering">
        <p>
          O Spectral Clustering transforma o problema de agrupamento em um problema de corte de
          grafo: representa as observações como vértices ligados por afinidade local e projeta os
          dados nos autovetores do Laplaciano do grafo antes de aplicar o K-Means.
        </p>
        <dl className="kmeans-theory">
          <div>
            <dt>Grafo de afinidade e Laplaciano normalizado</dt>
            <dd>
              A partir da matriz de afinidade simétrica W (construída pelo grafo de k vizinhos mais
              próximos) e da matriz diagonal de graus D<sub>ii</sub> = Σ<sub>j</sub> W<sub>ij</sub>,
              define-se o Laplaciano simétrico normalizado:
              <div className="p2-formula">
                L<sub>sym</sub> = I − D<sup>−1/2</sup> W D<sup>−1/2</sup>
              </div>
              Os K autovetores associados aos K menores autovalores de L<sub>sym</sub> formam a
              matriz U ∈ ℝ<sup>n×K</sup>. Após normalizar as linhas de U, aplica-se K-Means sobre
              essas novas coordenadas espectrais.
            </dd>
          </div>
          <div>
            <dt>Vantagem e cuidado metodológico</dt>
            <dd>
              Consegue separar estruturas não-convexas que o K-Means tradicional não distingue, mas
              exige que o grafo de afinidade seja conexo. No QuadraScope validamos explicitamente
              que o grafo k-NN possui uma única componente conexa em ambos os recortes (n_neighbors
              = 10 em foco e 8 na liga).
            </dd>
          </div>
        </dl>
      </ReportSection>

      <ReportSection id="quadro-teorico" title="Quadro comparativo teórico dos 5 algoritmos">
        <DataTable
          data={THEORY_MATRIX}
          caption="Resumo das propriedades estruturais dos cinco algoritmos implementados"
          columns={[
            { accessorKey: 'algorithm', header: 'Algoritmo' },
            { accessorKey: 'geometry', header: 'Princípio / geometria' },
            { accessorKey: 'needsK', header: 'Exige K?' },
            { accessorKey: 'noise', header: 'Trata ruído?' },
            { accessorKey: 'assignment', header: 'Atribuição' },
            { accessorKey: 'determinism', header: 'Determinismo' },
          ]}
        />
      </ReportSection>
    </div>
  )
}
