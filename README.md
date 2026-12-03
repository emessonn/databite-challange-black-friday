# Desafio Técnico DataBite — Landing Page Black Friday

Landing page criada em Angular + Tailwind CSS + Firebase (Firestore e Hosting) para a campanha de Black Friday da DataBite voltada a donos e gestores de restaurantes.

O visitante passa por 4 etapas: hero da campanha, cadastro rápido, fila virtual de 2 minutos e liberação do cupom promocional com o CTA "Cadastre seu restaurante".

- **Aplicação publicada:** `https://databite-black-friday.web.app`
- **Repositório:** `https://github.com/emessonn/databite-challange-black-friday`

---

## Como rodar o projeto localmente

### Pré-requisitos

- Node.js 20+
- npm 10+
- Angular CLI (`npm install -g @angular/cli`)
- Firebase CLI (`npm install -g firebase-tools`) — apenas se for subir regras ou fazer deploy

### Passo a passo

1. Clone o repositório e entre na pasta:
   ```bash
   git clone https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   cd SEU-REPOSITORIO
   ```
2. Instale as dependências:
   ```bash
   npm install
   ```
3. Configure as credenciais do Firebase em `src/environments/environment.development.ts` (veja a seção abaixo).
4. Suba o servidor local:
   ```bash
   ng serve
   ```
5. Acesse `http://localhost:4200`.

Para gerar o build de produção:

```bash
ng build
```

---

## Como apontar para outro projeto Firebase e fazer deploy

A aplicação usa estratégias diferentes para desenvolvimento e produção para evitar chaves reais no Git e permitir o mesmo build em qualquer ambiente:

- **Produção (Firebase Hosting):** `src/environments/environment.ts` mantém apenas placeholders (`'test'`). Antes de montar a aplicação, o `FirebaseService.init()` (via `provideAppInitializer`) busca a configuração automaticamente na rota reservada `/__/firebase/init.json` do próprio projeto onde o site está hospedado.
- **Desenvolvimento local (`ng serve`):** usa `src/environments/environment.development.ts` (`production: false`) diretamente, sem chamada HTTP extra.
- **SSR / Prerender (`ng build`):** quando `!isPlatformBrowser`, não chama `fetch` e usa `environment.firebase` para não quebrar o build em Node.

### Para rodar localmente apontando pro seu Firebase

1. Crie um projeto no [Firebase Console](https://console.firebase.google.com/) no plano gratuito (Spark) e ative o **Cloud Firestore** em modo de produção (recomendo a região `southamerica-east1` para menor latência no Brasil).
2. Em **Visão geral do projeto**, registre um app Web (`</>`) e preencha `src/environments/environment.development.ts` com o seu `firebaseConfig`:
   ```ts
   export const environment = {
     production: false,
     firebase: {
       apiKey: 'SUA_API_KEY',
       authDomain: 'seu-projeto.firebaseapp.com',
       projectId: 'seu-projeto',
       storageBucket: 'seu-projeto.firebasestorage.app',
       messagingSenderId: '000000000000',
       appId: '1:000000000000:web:000000000000',
     },
   };
   ```
3. Rode `ng serve`.

### Para fazer deploy no seu Firebase Hosting (zero alteração de código)

1. Autentique e vincule seu projeto:
   ```bash
   firebase login
   firebase use --add
   ```
   _(Selecione o projeto criado e dê um alias, ou edite diretamente o `.firebaserc` na raiz.)_
2. Gere o build e publique (Hosting + Security Rules):
   ```bash
   ng build
   firebase deploy
   ```

O arquivo `firebase.json` já está configurado com o diretório de saída do Angular (`dist/<nome-do-projeto>/browser`) e rewrite de SPA para `/index.html`, além de apontar para o `firestore.rules` versionado aqui na raiz.

_(Se precisar hospedar fora do Firebase Hosting, basta substituir os placeholders em `src/environments/environment.ts` pelas chaves reais — o serviço detecta automaticamente e ignora o `/__/firebase/init.json`.)_

---

## Escolhas do formulário

Como a campanha é de Black Friday e boa parte do tráfego vem do celular, a prioridade foi manter o cadastro curto pra não perder conversão, mas trazendo informação útil pro time comercial da DataBite.

### O que entrou e como validei

- **Seu nome (`name`):** obrigatório, entre 3 e 100 caracteres. Serve pra personalizar a espera na fila/tela do cupom e dar contexto pro vendedor quando chamar o lead.
- **WhatsApp (`whatsapp`):** obrigatório, com máscara progressiva `(XX) 9XXXX-XXXX` e validação de DDD + número brasileiro válido (10 ou 11 dígitos, removendo o DDI `55` automaticamente se a pessoa colar com código do país). No mercado de restaurantes no Brasil, WhatsApp converte muito melhor que e-mail — e ainda usei o número limpo como chave pra evitar cadastro duplicado.
- **Nome do restaurante (`restaurantName`):** obrigatório, entre 2 e 120 caracteres. Filtra curiosos e já qualifica o lead como B2B real.
- **Como gerencia os pedidos hoje (`currentSystem`):** 3 opções em botão (`Ainda não uso sistema`, `Uso outro sistema`, `Já uso DataBite`), sem precisar digitar nada nem abrir `<select>` nativo no celular. Ajuda o CRM a priorizar abordagem (quem já usa outro sistema tem dor diferente de quem está começando).

### O que ficou de fora

- **CNPJ e endereço completo:** pedir CNPJ no celular derruba bastante a taxa de preenchimento em landing page de topo de funil. Esse dado faz mais sentido na etapa comercial seguinte.
- **E-mail:** redundante tendo o WhatsApp como canal principal; menos um campo para o usuário digitar em tela pequena.

---

## Modelagem do Firestore e eventos

Separei os dados em duas coleções raiz para manter os documentos leves e fáceis de consultar/exportar.

### 1. Coleção `leads/{phoneId}`

O ID do documento é o próprio WhatsApp sanitizado (só dígitos, ex.: `85999999999`). Escolhi isso porque permite checar se o usuário já se cadastrou com um único `getDoc` direto no ID, sem precisar de query ou índice composto.

```json
{
  "name": "Carlos Andrade",
  "phone": "11999999999",
  "restaurantName": "Pizzaria Forno Nobre",
  "currentSystem": "other",
  "couponCode": "BF-DB-1199-X7K2",
  "queueEndsAt": 1796300120000,
  "createdAt": "Timestamp (serverTimestamp)",
  "redeemedAt": "Timestamp | null"
}
```

### 2. Coleção `funnel_events/{autoId}`

Coleção _append-only_ (só escrita) para acompanhar onde o pessoal entra, espera e converte.

```json
{
  "sessionId": "uuid-da-sessao",
  "leadId": "11999999999",
  "event": "form_submit_success",
  "device": "mobile",
  "timestamp": "Timestamp (serverTimestamp)"
}
```

**Eventos registrados:**

- `page_view`: entrada na landing page (travado em 1x por sessão).
- `cta_hero_click`: clique no botão principal do hero (travado em 1x por sessão).
- `form_submit_success`: cadastro novo salvo com sucesso.
- `form_submit_duplicate`: usuário tentou cadastrar um WhatsApp que já estava na base e teve a fila ou cupom recuperado.
- `queue_resumed`: visitante recarregou a página durante os 2 minutos e retomou a fila pelo `localStorage` (travado em 1x por sessão).
- `coupon_unlocked`: timer zerou e o cupom foi liberado/sincronizado no Firestore.
- `cta_register_restaurant_click`: clique no CTA final "Cadastre seu restaurante" (travado em 1x por sessão).

### Security Rules (`firestore.rules`)

Mesmo sem login de usuário, o banco não ficou aberto:

- Em `leads`, `allow list: if false` impede que alguém liste todos os telefones da base.
- O `create` valida que o documento ainda não existe (`!exists`), trava os campos aceitos com `hasOnly(...)` (evita injeção de payload gigante), exige tipos/tamanhos válidos e obriga `createdAt == request.time` e `redeemedAt == null`.
- O `update` só libera alterar o campo `redeemedAt`, uma única vez (`resource.data.redeemedAt == null`), e só depois de passarem pelo menos **115 segundos** no relógio do servidor (`request.time >= resource.data.createdAt + duration.value(115, 's')`), dando 5s de margem pra latência sem deixar burlar a fila pela API.
- Em `funnel_events`, só `create` é permitido com whitelist de eventos e campos exatos; leitura, edição e exclusão são bloqueadas.

---

## Decisões técnicas, UX e escalabilidade

### Organização do código

- **Angular standalone + Signals + OnPush:** estado da jornada centralizado no `LeadService`, com `currentStep`, `remainingSeconds` e `progressPercent` calculados via `computed()` para evitar estados quebrados (tipo o timer bater `00:00` e a tela continuar na fila).
- **Separação de camadas:** `FirebaseService` inicializa o SDK modular (via `provideAppInitializer` antes das rotas montarem); `LeadService` cuida das regras da fila e persistência; `AnalyticsService` faz o envio _fire-and-forget_ de eventos; os 4 componentes da pasta `features/black-friday/components` são apresentacionais e recebem/emitem dados via `input()` e `output()`.
- **Roteamento:** a página principal é carregada com `loadComponent` em `app.routes.ts` e fallback `**` para evitar tela 404 em URLs quebradas no Hosting.

### Casos de borda tratados

- **Recarregar a página (F5) durante a fila:** o estado mínimo da fila vai pro `localStorage`. Ao recarregar, a página lê o `queueEndsAt` salvo sem gastar leitura nova no Firestore e continua de onde parou.
- **Aba em segundo plano no celular:** o cronômetro não faz `segundos--`; ele sempre subtrai `Date.now()` do horário alvo (`queueEndsAt`) e escuta o evento `visibilitychange` pra atualizar na hora que o usuário volta pra aba.
- **Abrir em outra aba:** um listener do evento `storage` mantém as abas sincronizadas. Se duas abas zerarem no mesmo segundo, existe uma trava em memória e o tratamento de `permission-denied` do `updateDoc` garante que só uma grave o evento `coupon_unlocked`.
- **Cadastro duplicado:** se o usuário abrir uma aba anônima e enviar o mesmo WhatsApp, o `LeadService` encontra o documento existente, calcula o tempo restante usando o `createdAt` do servidor (evitando diferença de relógio entre dispositivos) e exibe um aviso claro retomando a fila ou mostrando direto o cupom. Se duas abas enviarem ao mesmo tempo, o `catch` faz fallback para `getDoc`.
- **Queda de conexão:** ouvintes de `online`/`offline` avisam na tela. No formulário, o botão trava se estiver sem rede; durante a fila, o timer continua rodando normalmente no navegador, libera o cupom ao zerar e sincroniza o `redeemedAt` no Firestore assim que a internet voltar.
- **Geração do cupom:** o código (`BF-DB-XXXX-YYYY`) é gerado de forma determinística com um hash FNV-1a em cima de um salt fixo + telefone. Assim, mesmo se alguém limpar cache e tentar cadastrar de novo, o código gerado continua sendo o mesmo.

### Cuidados de UX no mobile

- Inputs com `16px` (`text-base`) para evitar o zoom automático do Safari no iOS.
- Botões com altura mínima de `48px–54px` e `tabular-nums` no cronômetro para os números não ficarem "dançando" na tela.
- Quando o visitante já está na fila ou com o cupom liberado, o hero fica compacto e a página rola direto para o card de status, evitando que ele dê F5 no celular e ache que voltou pro início.
- Atributos de acessibilidade (`aria-invalid`, `aria-describedby`, `role="radiogroup"`, `role="progressbar"`, `aria-live="polite"`).

### Escalabilidade e limites do plano Spark

O plano gratuito Spark dá **50.000 leituras** e **20.000 escritas por dia**.

- **Zero polling na fila:** a contagem de 2 minutos não faz nenhuma requisição ao Firestore.
- **Custo por visitante:** um visitante que só olha a página gera no máximo 1 a 2 escritas (`page_view` e `cta_hero_click`), travadas em 1x por sessão no `sessionStorage` para que reloads ou cliques repetidos não queimem a cota. Um lead que completa a jornada inteira consome **1 leitura** e no máximo **7 escritas** (2 em `leads` + 5 em `funnel_events`).
- **Teto estimado no Spark:** considerando uma conversão de ~20% de landing page, a cota diária de 20.000 escritas suporta algo em torno de **6.000 a 8.000 visitantes únicos/dia** sem custo.

### Limitações conhecidas

- **Consulta por telefone (`allow get`) sem backend:** como o desafio pede plano Spark (que não tem Cloud Functions) e sem autenticação, recuperar o cadastro em outro dispositivo exige permitir `get` direto em `leads/{phoneId}`. O `list` está bloqueado, mas alguém que tente adivinhar um número válido conseguiria ler os campos daquele documento específico. Em produção (plano Blaze), essa verificação iria para uma Cloud Function protegida com App Check retornando apenas `queueEndsAt` e `couponCode`, sem expor nome ou restaurante.
- **Relógio local do navegador:** se o usuário adiantar o relógio do próprio sistema operacional em 2 minutos, a interface libera a visualização do cupom mais cedo, embora as Security Rules ainda bloqueiem a gravação de `redeemedAt` no banco antes dos 115 segundos reais no servidor. A correção definitiva também depende de validação server-side.
- **Telemetria no Firestore:** gravar `page_view` e cliques no banco transacional funciona bem no escopo do desafio, mas em uma Black Friday com dezenas de milhares de acessos por hora o ideal é enviar eventos de topo de funil para uma ferramenta dedicada (GA4, PostHog ou BigQuery) e deixar o Firestore exclusivo para os leads.

---

## Uso de IA

- **Textos de copy da página (títulos, subtítulos e mensagens de apoio):** revisados com apoio de IA para deixar a comunicação mais direta pro público de restaurantes.
- **Assets:** não foram utilizados assets externos gerados por IA (a interface usa apenas tipografia, layout e estilização com Tailwind CSS).
- **Lógica, estrutura Angular, regras da fila, Firestore e Security Rules:** implementados manualmente.
