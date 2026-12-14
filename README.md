# Alto Padrão — site da Raíssa na Vercel, só com Blob (Raissa Nail Design)

Variante **só-Blob** da versão Vercel do site de agendamento da
Raíssa (a versão com KV está na pasta `../vercel/`). O site é o
mesmo: mesmo visual, mesmos endereços (`/api/...`), mesmas mensagens,
mesma área dela protegida por senha, mesmos procedimentos e fotos
padrão. A única diferença é onde os dados ficam guardados.

**Por que esta variante existe:** o Vercel KV (que por baixo é o
Upstash) passou a exigir cartão de crédito para criar o banco, mesmo
no plano gratuito. O armazenamento **Blob** (`altopadrao-blob`) já
foi criado e conectado de graça. Então esta versão guarda **tudo**
no Blob e não usa KV nenhum — não precisa de cartão.

O endereço do projeto já existe: **https://altopadrao-raissa.vercel.app**
(projeto `altopadrao` na Vercel, Blob já conectado, `ADMIN_PASSWORD`
já criada). Falta só a variável nova `DATA_KEY` e o deploy destes
arquivos (ver "Como publicar").

## Arquitetura

- **Vercel Functions** (JavaScript, CommonJS, pasta `api/`) +
  **Vercel Blob** para tudo. Páginas estáticas em `public/`,
  idênticas às da versão com KV.
- Todo o acesso ao Blob passa por `api/_store.js` (o `_` no nome faz
  ele não virar um endereço do site). Arquivos guardados no Blob:
  - Reserva: `booking/AAAA-MM-DD/HHMM-<aleatorio>.json` —
    **conteúdo cifrado** (ver "Privacidade" abaixo). O nome do
    arquivo já diz data e horário, então a disponibilidade do mês é
    lida só pelos nomes, sem abrir nenhuma reserva.
  - Bloqueio de um horário: `blocked/AAAA-MM-DD/HHMM.json`, JSON com
    `date, time, reason, createdAt`.
  - Bloqueio de um dia inteiro: `blocked-day/AAAA-MM-DD.json`, JSON
    com `date, reason, createdAt`. Nesse dia nenhum horário aparece
    no site e nenhuma reserva é aceita.
  - Procedimentos e valores: `config/services.json`, lista JSON de
    `{ id, name, price }` (`price` é texto como `"85,00"` ou vazio =
    site mostra só o nome). Se ainda não houver lista guardada, o
    site usa a lista padrão de 17 procedimentos que já estava na
    página.
  - Galeria: índice em `config/gallery.json`, lista ordenada de
    `{ type: "url", url, alt }`; as fotos enviadas pela área dela
    ficam em `gallery/<id>.jpg` no Blob e a URL pública delas entra
    no índice. Se ainda não houver índice guardado, o site usa as 6
    fotos que já estavam na galeria, na mesma ordem. Foto nova entra
    em primeiro lugar.
  - Curso: parte "Cursos Disponíveis" do site (banner, nome,
    descrição e valor). A escolha fica em `config/course.json`:
    `{ bannerUrl, nome, descricao, valor }` (banner enviado fica em
    `course/<id>.jpg` no Blob; `bannerUrl: null` = banner removido;
    textos vazios não aparecem; valor vazio = sem preço no site). Se
    ainda não houver nada guardado, o site mostra o banner que já
    estava na página, sem textos. Sem banner, sem nome e sem
    descrição, a parte de cursos some do site. O botão continua indo
    para o WhatsApp, com o nome do curso na mensagem quando houver.
  - Tabela de valores: foto logo abaixo do formulário de
    agendamento. A escolha fica em `config/price-table.json`:
    `{ url }` com a foto atual (a enviada fica em
    `price-table/<id>.jpg` no Blob) ou `{ url: null }` quando ela
    remove a foto — aí o site não mostra foto nenhuma ali. Se ainda
    não houver nada guardado, o site mostra a foto que já estava na
    página (nada muda visualmente até ela trocar ou remover).
- Não foi criada nenhuma regra nova de negócio: não há bloqueio de
  domingo nem de datas passadas além do mínimo "hoje" no campo de
  data. Só horários reservados/bloqueados e dias bloqueados ficam
  indisponíveis.

## Privacidade (dados das clientes cifrados)

As URLs do Blob são públicas para quem souber o endereço, e a
reserva tem nome e WhatsApp da cliente. Por isso o conteúdo de cada
reserva é **cifrado com AES-256-GCM** antes de gravar, usando a
chave da variável de ambiente **`DATA_KEY`** (32 bytes em base64,
só na Vercel — nunca no código). O arquivo guardado é só texto
cifrado no formato `base64(iv).base64(authTag).base64(ciphertext)`:
sem nome, sem telefone, sem nada legível. Quem abrir o arquivo sem
a chave não lê nada.

- Se a `DATA_KEY` faltar ou for inválida, o agendamento dá erro
  (500) — **nunca** grava em texto puro.
- Bloqueios e configurações não têm dado pessoal e ficam em JSON
  puro.
- **Não troque a `DATA_KEY` depois que houver reservas**: reservas
  gravadas com a chave antiga não abrem com uma chave nova. Guarde
  uma cópia da chave em lugar seguro (ex.: gerenciador de senhas).
- Os dados das clientes só aparecem decifrados na área da Raíssa,
  protegida pela senha (`ADMIN_PASSWORD`).

## Arquivos

- `public/index.html` e `public/admin.html` — idênticos aos da
  versão com KV (logomarca, cores, galeria, cursos, serviços, sobre,
  Instagram, mapa, rodapé com o botãozinho **Dashboard** e a área
  dela didática com as 7 seções: Agendamentos, Agendar para uma
  cliente, Bloquear dia ou horário, Procedimentos e valores, Fotos
  da galeria, Tabela de valores (foto), Curso (banner e
  informações)). A foto da tabela de valores é centralizada em
  qualquer tela (celular e computador).
- `api/_store.js` — todo o armazenamento no Blob (nomes dos
  arquivos, leitura sem cache, paginação da listagem e a cifragem
  das reservas).
- `api/availability.js` — `GET ?month=AAAA-MM`, devolve
  `{ "AAAA-MM-DD": ["08:30", ...] }` com os horários ocupados do mês
  (reservados, bloqueados e todos os horários dos dias bloqueados).
- `api/book.js` — `POST {date, time, name, phone, service, coupon}`;
  valida data (não pode ser passada, no fuso America/Sao_Paulo),
  horário (um dos seis fixos) e campos; devolve 409 quando o horário
  já está reservado/bloqueado ou o dia está bloqueado.
- `api/services.js` — `GET` devolve os procedimentos atuais
  (`{id, name, price, label}`); sem lista guardada, devolve a lista
  padrão de 17 procedimentos. `label` é o texto do site e da
  mensagem do WhatsApp: com valor `Nome (R$85,00)`, sem valor só
  `Nome`.
- `api/gallery.js` — `GET` devolve as fotos da galeria na ordem do
  site (`{id, src, alt}`); sem índice guardado, devolve as 6 fotos
  que já estavam no site.
- `api/course.js` — `GET` devolve o curso (`{banner, nome,
  descricao, valor}`); sem nada guardado, devolve o banner que já
  estava no site, sem textos.
- `api/price-table.js` — `GET` devolve a foto da tabela de valores
  (`{image: "<url>"}` ou `{image: null}` quando ela removeu a foto);
  sem nada guardado, devolve a foto que já estava no site.
- `api/admin.js` — `POST {action, password, ...}`; a senha é
  conferida no servidor contra a variável de ambiente
  `ADMIN_PASSWORD`. Ações: `list` (mês, com dias bloqueados do mês),
  `cancel` (libera o horário), `block` (bloqueia um horário),
  `book` (agenda para uma cliente), `block-day` / `unblock-day` /
  `list-blocked-days`, `save-services` (salva
  procedimentos/valores), `add-photo` / `delete-photo` (galeria; a
  foto enviada vai para o Vercel Blob e a URL pública entra no
  índice), `get-price-table` / `set-price-table` /
  `remove-price-table` (foto da tabela de valores: ver a atual,
  trocar/adicionar e remover).
- `package.json` — só a dependência `@vercel/blob` (nenhum KV).

## Como publicar

O projeto `altopadrao` já existe na Vercel, com o Blob
`altopadrao-blob` conectado e a `ADMIN_PASSWORD` criada. Falta:

1. **Crie a variável `DATA_KEY`** em **Settings → Environment
   Variables**, valendo para Production e Preview, com um segredo
   de 32 bytes em base64. Para gerar um: no computador,
   `openssl rand -base64 32` (ou qualquer gerador de 32 bytes
   aleatórios em base64). Guarde uma cópia em lugar seguro e **não**
   coloque a chave no código nem no GitHub.
2. Publique estes arquivos no projeto (subindo esta pasta
   `vercel-blob/` como raiz, ou trocando o conteúdo do repositório
   pelos arquivos daqui) e faça o deploy. Se a `DATA_KEY` for criada
   depois de um deploy, faça um novo deploy para as funções
   enxergarem a variável.
3. Teste no endereço **https://altopadrao-raissa.vercel.app**, sem
   mexer no site da Netlify (que continua no ar):
   - abra a página e confira que o visual é o mesmo de sempre
     (logomarca, galeria, cursos, serviços, sobre, Instagram, mapa) e
     que há um botãozinho **Dashboard** no rodapé;
   - escolha uma data e reserve um horário → aparece a tela
     "Agendamento confirmado!" com o botão do WhatsApp, e o horário
     some das opções ao escolher a data de novo; tente reservar o
     mesmo horário outra vez → é recusado com o aviso;
   - entre pelo botão Dashboard (ou `/admin.html`) com a senha → o
     agendamento aparece na lista com nome e WhatsApp (decifrado);
     cancele → o horário volta a ficar livre;
   - em **Agendar para uma cliente**, marque um horário → ele some do
     site; cancele na lista → ele volta;
   - em **Bloquear dia ou horário**, bloqueie um dia inteiro → nesse
     dia o site mostra "Não há horários disponíveis neste dia" e
     nenhuma reserva é aceita; desbloqueie → os horários voltam.
     Bloqueie também um horário só e confira que ele some do site;
   - em **Procedimentos e valores**, mude um valor (ex.: Blindagem
     para 75) e salve → o site mostra "Blindagem (R$75,00)"; adicione
     um procedimento novo e salve → ele aparece na lista do site;
     apague um procedimento e salve → ele some do site;
   - em **Fotos da galeria**, adicione uma foto do celular → ela
     aparece em primeiro lugar na galeria do site; apague uma foto →
     ela some do site;
   - em **Curso (banner e informações)**, confira que o banner atual
     é o que já estava no site; escreva nome, descrição e valor e
     salve → os textos aparecem no site e o botão do WhatsApp passa a
     citar o nome do curso; toque em **Remover o banner** e confirme
     → a imagem some do site (os textos ficam); toque em **Adicionar
     banner do curso** e escolha uma imagem → ela volta ao site;
     apague nome e descrição, salve e remova o banner → a parte de
     cursos some do site;
   - em **Tabela de valores (foto)**, confira que a foto atual é a
     que já estava no site; toque em **Remover a foto** e confirme →
     a foto some do site, sem deixar espaço vazio; toque em
     **Adicionar foto da tabela de valores** e escolha uma foto →
     ela aparece no site abaixo do agendamento; toque em **Trocar a
     foto** e escolha outra → o site mostra a foto nova.
4. Só depois dos testes, faça a virada (abaixo). Até lá, o endereço
   que vale continua sendo o da Netlify.

## Virada (troca de endereço)

Os agendamentos já gravados na Netlify **não** vêm sozinhos para a
Vercel. Para nenhuma cliente perder o horário:

1. Na área da Raíssa **da Netlify** (`altopadrao.netlify.app/admin.html`),
   liste os agendamentos de cada mês com reserva (dezembro, janeiro e
   os seguintes, se houver).
2. Na área da Raíssa **da Vercel**
   (`altopadrao-raissa.vercel.app/admin.html`), use **Agendar para
   uma cliente** para recriar cada agendamento com a mesma data,
   horário, nome, WhatsApp e procedimento. Ignore qualquer
   agendamento de teste (ex.: "Teste Xodó"). Se houver dia ou horário
   bloqueado na Netlify, bloqueie igual na Vercel. Se ela já tiver
   editado procedimentos ou fotos na Netlify, repita a edição na
   Vercel.
3. Confira no site novo que os horários migrados sumiram da lista.
4. Troque o link da bio do Instagram para o endereço novo
   (**https://altopadrao-raissa.vercel.app**). A Raíssa avisa no
   stories que o link de agendamento mudou e que quem já tinha
   agendado continua com o horário garantido.
5. O site antigo da Netlify continua no ar, sem ser tocado. Quem abrir
   o link antigo ainda vê o site velho (com bloqueio, mas sem os
   agendamentos novos) — por isso a troca na bio e o aviso no stories
   são importantes. Depois de um tempo, se quiser, o site da Netlify
   pode ser apagado.

## Observações importantes

- **O armazenamento começa vazio**: procedimentos e galeria começam
  pelas listas padrão do código (os 17 procedimentos e as 6 fotos que
  já estavam no site). Agendamentos só existem depois da migração da
  virada (acima) ou de novas reservas.
- **Procedimentos e galeria têm lista padrão no código** (em
  `api/services.js` e `api/gallery.js`; a galeria padrão também está
  em `api/admin.js` — se mudar uma, mude a outra). É só o ponto de
  partida: depois que a Raíssa salva qualquer mudança na área dela,
  vale o que está guardado no Blob. Apagar todas as fotos deixa a
  galeria vazia (respeitado); a lista de procedimentos não pode ficar
  vazia.
- **O banner do curso também tem padrão no código** (a URL que já
  estava no site, em `api/course.js`, `api/admin.js` e como `src`
  inicial em `public/index.html` — se mudar uma, mude as outras).
  Nome, descrição e valor começam vazios; o valor é opcional e é
  formatado no servidor (ex.: "499" vira "499,00"). O banner é
  comprimido maior (1600px), igual à foto da tabela.
- **A foto da tabela de valores também tem padrão no código** (a URL
  que já estava no site, em `api/price-table.js`, `api/admin.js` e
  como `src` inicial em `public/index.html` — se mudar uma, mude as
  outras). Remover a foto grava `{ url: null }` e o site não mostra
  foto nenhuma ali; adicionar outra depois volta a mostrar. A foto da
  tabela é comprimida maior que a da galeria (1600px) para os valores
  continuarem legíveis.
- **Foto enviada é guardada como JPEG** depois de diminuída no celular
  (máximo 1200px de largura) e fica no Vercel Blob com URL pública. O
  servidor recusa foto maior que 4 MB depois de decodificada (a
  compressão no celular deixa a foto bem abaixo disso). Se uma foto
  não abrir no celular dela (ex.: formato estranho), a área avisa para
  tentar outra ou enviar um print.
- A verificação "horário livre?" seguida da gravação não é atômica:
  existe uma janela mínima de corrida se duas clientes reservarem o
  mesmo horário no mesmo instante (igual à versão Netlify). Para o
  volume deste salão é aceitável; o site também tira o horário da
  lista assim que a data é escolhida, e o segundo envio recebe o
  erro 409.
- A senha da área dela fica só na memória da página enquanto ela está
  aberta; ao sair ou fechar, precisa digitar de novo.
