# Alto Padrão — site da Raíssa na Vercel (Raissa Nail Design)

Versão Vercel do site de agendamento da Raíssa, com o mesmo visual e o
mesmo funcionamento da versão Netlify (que está na pasta acima e
continua no ar): bloqueio de horários (duas clientes não marcam o
mesmo horário; o horário reservado some das opções) e a área dela
protegida por senha para cuidar dos agendamentos, bloquear dias e
horários, editar procedimentos/valores e trocar as fotos da galeria.
A confirmação continua pelo WhatsApp, do mesmo jeito.

Motivo da mudança: os créditos do plano gratuito da Netlify acabaram e
os deploys de produção lá ficaram pausados até 27/12/2026. Na Vercel,
o site publica sem esse limite. O endereço muda: sai
`altopadrao.netlify.app`, entra um endereço `*.vercel.app` (ver
"Como publicar" e "Virada" abaixo).

## Arquitetura

- **Vercel Functions** (JavaScript, CommonJS, pasta `api/`) +
  **Vercel KV** (banco chave-valor) + **Vercel Blob** (arquivos das
  fotos enviadas pela área dela). Páginas estáticas em `public/`.
- Chaves no KV (mesmas da versão Netlify):
  - Reserva: chave `booking:AAAA-MM-DD:HH:MM`, valor JSON com
    `date, time, name, phone, service, coupon, createdAt`.
  - Bloqueio de um horário: chave `blocked:AAAA-MM-DD:HH:MM`, valor
    JSON com `date, time, reason, createdAt`.
  - Bloqueio de um dia inteiro: chave `blocked-day:AAAA-MM-DD`, valor
    JSON com `date, reason, createdAt`. Nesse dia nenhum horário
    aparece no site e nenhuma reserva é aceita.
  - Procedimentos e valores: chave `config:services`, lista JSON de
    `{ id, name, price }` (`price` é texto como `"85,00"` ou vazio =
    site mostra só o nome). Se ainda não houver lista guardada, o site
    usa a lista padrão de 17 procedimentos que já estava na página.
  - Galeria: índice na chave `config:gallery`, lista ordenada de
    `{ type: "url", url, alt }`. As fotos que já estavam no site têm a
    URL original; as fotos enviadas pela área dela ficam no Vercel Blob
    e a URL pública delas entra no índice do mesmo jeito. Se ainda não
    houver índice guardado, o site usa as 6 fotos que já estavam na
    galeria, na mesma ordem. Foto nova entra em primeiro lugar.
- Não foi criada nenhuma regra nova de negócio: não há bloqueio de
  domingo nem de datas passadas além do mínimo "hoje" no campo de data.
  Só horários reservados/bloqueados e dias bloqueados ficam
  indisponíveis.

## Arquivos

- `public/index.html` — a página pública, idêntica à da Netlify
  (logomarca, cores, galeria, cursos, serviços, sobre, Instagram, mapa
  e rodapé iguais), só com os endereços do back-end trocados para
  `/api/...`:
  - data mínima = hoje; ao escolher a data, busca a disponibilidade e
    tira da lista os horários ocupados (quem chega depois nem vê o
    horário já reservado; se não sobrar horário, mostra "Não há
    horários disponíveis neste dia");
  - ao enviar, reserva o horário no back-end antes de ir para o
    WhatsApp; se o horário foi pego nesse meio tempo, avisa e não
    redireciona;
  - a lista de procedimentos vem de `/api/services` e as fotos da
    galeria de `/api/gallery` (é o que a Raíssa edita na área dela). Se
    alguma busca falhar, ficam os procedimentos e as fotos escritos na
    própria página — o agendamento nunca quebra por causa disso;
  - um botão pequeno e discreto **Dashboard** no rodapé, perto dos
    direitos reservados, leva para a área dela (`/admin.html`). Ele só
    abre a tela de senha; sem a senha ninguém entra.
- `public/admin.html` — área da Raíssa (protegida por senha, pensada
  para o celular e para quem não tem muita facilidade com tecnologia:
  textos simples, botões grandes, confirmação antes de cancelar/apagar
  e mensagem clara depois de cada ação). Seções:
  1. **Agendamentos** — lista do mês (dia, horário, cliente, WhatsApp,
     procedimento), botão para chamar no WhatsApp e botão "Cancelar
     agendamento" (libera o horário). Horários bloqueados também
     aparecem, com "Desbloquear horário".
  2. **Agendar para uma cliente** — marca um horário para quem pediu
     pelo WhatsApp (data, horário, nome, WhatsApp, procedimento), com
     a mesma validação do site: horário ocupado ou dia bloqueado é
     recusado com aviso claro.
  3. **Bloquear dia ou horário** — fecha um dia inteiro (folga,
     compromisso, consulta) ou só um horário; lista os dias bloqueados
     com botão "Desbloquear este dia". Se já houver agendamento no dia
     bloqueado, avisa (os agendamentos continuam marcados; ela cancela
     na lista se precisar).
  4. **Procedimentos e valores** — adiciona, edita e apaga
     procedimentos e muda os valores (valor opcional). Ao salvar, já
     vale no site. O valor pode ser digitado como `85`, `85,00`,
     `85.00` ou `R$ 85,00`; o sistema guarda como `85,00`.
  5. **Fotos da galeria** — adiciona foto nova do celular (a foto é
     diminuída no próprio celular antes de enviar, no máximo 1200px,
     para o site continuar leve) e apaga foto antiga. A foto nova
     entra em primeiro lugar na galeria.
- `api/availability.js` — `GET ?month=AAAA-MM`, devolve
  `{ "AAAA-MM-DD": ["08:30", ...] }` com os horários ocupados do mês
  (reservados, bloqueados e todos os horários dos dias bloqueados).
- `api/book.js` — `POST {date, time, name, phone, service, coupon}`;
  valida data (não pode ser passada, no fuso America/Sao_Paulo),
  horário (um dos seis fixos) e campos; devolve 409 quando o horário
  já está reservado/bloqueado ou o dia está bloqueado.
- `api/services.js` — `GET` devolve os procedimentos atuais
  (`{id, name, price, label}`); sem lista guardada, devolve a lista
  padrão de 17 procedimentos. `label` é o texto do site e da mensagem
  do WhatsApp: com valor `Nome (R$85,00)`, sem valor só `Nome`.
- `api/gallery.js` — `GET` devolve as fotos da galeria na ordem do
  site (`{id, src, alt}`); sem índice guardado, devolve as 6 fotos que
  já estavam no site.
- `api/admin.js` — `POST {action, password, ...}`; a senha é conferida
  no servidor contra a variável de ambiente `ADMIN_PASSWORD`. Ações:
  `list` (mês, com dias bloqueados do mês), `cancel` (libera o
  horário), `block` (bloqueia um horário), `book` (agenda para uma
  cliente), `block-day` / `unblock-day` / `list-blocked-days`,
  `save-services` (salva procedimentos/valores), `add-photo` /
  `delete-photo` (galeria; a foto enviada vai para o Vercel Blob e a
  URL pública entra no índice).
- `package.json` — dependências `@vercel/kv` e `@vercel/blob`.

## Como publicar

1. Crie um projeto novo na Vercel a partir destes arquivos (importando
   o repositório do GitHub com a pasta `vercel/` como raiz do projeto,
   ou subindo esta pasta como um projeto novo). Nome preferido do
   projeto: **`altopadrao`**, para o endereço ficar
   `https://altopadrao.vercel.app`. Se o nome já estiver em uso, a
   Vercel sugere outro — anote o endereço final, porque é ele que vai
   para a bio do Instagram.
2. No projeto, aba **Storage**: crie e conecte um banco **KV** e um
   armazenamento **Blob**. Ao conectar, a Vercel cria sozinha as
   variáveis que o código usa (`KV_REST_API_URL`, `KV_REST_API_TOKEN`
   e `BLOB_READ_WRITE_TOKEN`). Não precisa copiar nada na mão.
3. Em **Settings → Environment Variables**, crie `ADMIN_PASSWORD` com
   a senha da Raíssa (a mesma da Netlify, para ela não precisar decorar
   outra), valendo para Production e Preview. A senha não fica no
   código.
4. Faça o deploy e teste no endereço da Vercel, sem mexer no site da
   Netlify (que continua no ar):
   - abra a página e confira que o visual é o mesmo de sempre
     (logomarca, galeria, cursos, serviços, sobre, Instagram, mapa) e
     que há um botãozinho **Dashboard** no rodapé;
   - escolha uma data e reserve um horário → o horário some das
     opções ao escolher a data de novo; tente reservar o mesmo horário
     outra vez → é recusado com o aviso;
   - entre pelo botão Dashboard (ou `/admin.html`) com a senha → o
     agendamento aparece na lista; cancele → o horário volta a ficar
     livre;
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
     ela some do site.
5. Só depois dos testes, faça a virada (abaixo). Até lá, o endereço
   que vale continua sendo o da Netlify.

## Virada (troca de endereço)

Os agendamentos já gravados na Netlify **não** vêm sozinhos para a
Vercel. Para nenhuma cliente perder o horário:

1. Na área da Raíssa **da Netlify** (`altopadrao.netlify.app/admin.html`),
   liste os agendamentos de cada mês com reserva (dezembro, janeiro e
   os seguintes, se houver).
2. Na área da Raíssa **da Vercel** (novo endereço + `/admin.html`), use
   **Agendar para uma cliente** para recriar cada agendamento com a
   mesma data, horário, nome, WhatsApp e procedimento. Ignore qualquer
   agendamento de teste (ex.: "Teste Xodó"). Se houver dia ou horário
   bloqueado na Netlify, bloqueie igual na Vercel. Se ela já tiver
   editado procedimentos ou fotos na Netlify, repita a edição na
   Vercel.
3. Confira no site novo que os horários migrados sumiram da lista.
4. Troque o link da bio do Instagram para o endereço novo
   (`https://altopadrao.vercel.app`, ou o endereço final do passo 1).
   A Raíssa avisa no stories que o link de agendamento mudou e que
   quem já tinha agendado continua com o horário garantido.
5. O site antigo da Netlify continua no ar, sem ser tocado. Quem abrir
   o link antigo ainda vê o site velho (com bloqueio, mas sem os
   agendamentos novos) — por isso a troca na bio e o aviso no stories
   são importantes. Depois de um tempo, se quiser, o site da Netlify
   pode ser apagado.

## Observações importantes

- **O banco da Vercel começa vazio**: procedimentos e galeria começam
  pelas listas padrão do código (os 17 procedimentos e as 6 fotos que
  já estavam no site). Agendamentos só existem depois da migração da
  virada (acima) ou de novas reservas.
- **Procedimentos e galeria têm lista padrão no código** (em
  `api/services.js` e `api/gallery.js`; a galeria padrão também está em
  `api/admin.js` — se mudar uma, mude a outra). É só o ponto de
  partida: depois que a Raíssa salva qualquer mudança na área dela,
  vale o que está guardado no KV. Apagar todas as fotos deixa a
  galeria vazia (respeitado); a lista de procedimentos não pode ficar
  vazia.
- **Foto enviada é guardada como JPEG** depois de diminuída no celular
  (máximo 1200px de largura) e fica no Vercel Blob com URL pública. O
  servidor recusa foto maior que 4 MB depois de decodificada (a
  compressão no celular deixa a foto bem abaixo disso). Se uma foto
  não abrir no celular dela (ex.: formato estranho), a área avisa para
  tentar outra ou enviar um print.
- A verificação "horário livre?" seguida da gravação não é atômica:
  existe uma janela mínima de corrida se duas clientes reservarem o
  mesmo horário no mesmo instante. Para o volume deste salão é
  aceitável; o site também tira o horário da lista assim que a data é
  escolhida, e o segundo envio recebe o erro 409.
- Os dados das clientes (nome e WhatsApp) ficam no KV da Vercel e só
  aparecem na área da Raíssa, protegida por senha. A senha fica só na
  memória da página enquanto ela está aberta; ao sair ou fechar,
  precisa digitar de novo.
