# Moradia — ativar as proteções no Supabase

Esta atualização **não altera as tabelas principais de imóveis, perfis, conversas ou mensagens**. Ela adiciona duas tabelas auxiliares (`reports` e `notifications`), políticas RLS e gatilhos de segurança. É uma migração aditiva.

## 1. Executar a migração SQL

Se o banco inicial da Moradia já está criado, não execute o schema inicial novamente.

1. Abra o projeto no Supabase.
2. Entre em **SQL Editor → New query**.
3. Abra e copie o conteúdo de `supabase/migrations/20261203010000_safety_messaging_status.sql`.
4. Cole no SQL Editor e clique em **Run**.

A migração cria as notificações persistentes e o registro interno das denúncias, bloqueia mensagens ofensivas também no PostgreSQL e impede novas interações quando o imóvel não está `active`.

## 2. Configurar o envio de denúncias por e-mail

O destinatário já está fixado no código da função como:

`satorogojohyomensukuna@gmail.com`

O envio é feito pela Edge Function `report-user`, usando Resend. A chave do Resend fica apenas nos segredos do servidor — nunca no `config.js` nem no JavaScript do navegador.

### Preparar o Resend

1. Crie uma conta no Resend: https://resend.com/.
2. Cadastre e verifique um domínio que você controla na área **Domains** do Resend.
3. Gere uma API Key em **API Keys**.
4. Escolha um remetente desse domínio verificado, por exemplo `Moradia <denuncias@seudominio.com>`.

O endereço Gmail de suporte é o **destinatário**. O campo `From` precisa usar um remetente permitido/verificado no Resend; não coloque a senha do Gmail nem a chave do Resend no site.

### Guardar os segredos no Supabase

No Dashboard do Supabase, abra **Edge Functions → Secrets** e adicione:

- `RESEND_API_KEY` = sua chave privada do Resend (`re_...`).
- `RESEND_FROM_EMAIL` = `Moradia <denuncias@seudominio.com>` (substitua pelo remetente do seu domínio verificado).

As variáveis `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS` e `SUPABASE_SECRET_KEYS` são fornecidas pelo ambiente das Edge Functions do Supabase. Não as copie para o navegador.

### Publicar a Edge Function

Instale a Supabase CLI, abra um terminal na pasta `moradia` e execute:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy report-user
```

`SEU_PROJECT_REF` é o identificador do projeto que aparece na URL do Dashboard. O arquivo `supabase/config.toml` mantém a verificação de JWT ativada para a função: somente usuários autenticados conseguem enviar denúncias.

Depois do deploy e da configuração dos dois segredos do Resend, cada denúncia é registrada no banco e o e-mail é enviado diretamente ao endereço de suporte. O sistema limita cada conta a 3 denúncias por hora. Se o Resend estiver sem configuração ou rejeitar o remetente, o site informa que o e-mail não foi entregue; não mostra uma falsa confirmação.

## 3. Como funcionam os filtros de chat

- O chat verifica termos ofensivos e formas comuns de disfarçá-los antes de enviar.
- Um gatilho no PostgreSQL repete a verificação. Portanto, chamar a API diretamente não remove essa proteção.
- Mensagens com termos bloqueados são rejeitadas e não ficam gravadas.
- O filtro usa uma lista de termos em português, não um modelo de compreensão de contexto. Expressões novas ou formas muito diferentes podem exigir atualização da lista no `app.js` e na migração SQL.

## 4. Status do imóvel e interações

No formulário de anúncio e no painel do proprietário existe um seletor pronto. No painel, a alteração é salva imediatamente.

| Modalidade do anúncio | Status disponíveis |
|---|---|
| Venda | Disponível, Reservado, Vendido, Pausado |
| Aluguel | Disponível, Reservado, Alugado, Pausado |

Regras:

- **Disponível (`active`)**: pode receber favoritos, novas conversas e contatos.
- **Reservado (`reserved`)**: aparece no catálogo com o status, mas não aceita novas interações.
- **Vendido (`sold`)** ou **Alugado (`rented`)**: aparece como anúncio encerrado para consulta, mas bloqueia favoritos, WhatsApp, telefone e novas conversas.
- **Pausado (`inactive`)**: fica oculto para o público e visível somente ao proprietário.

Conversas que já existiam continuam acessíveis para consultar o histórico, mas não permitem enviar novas mensagens enquanto o imóvel não estiver disponível. O banco também valida as combinações: anúncio de venda não pode receber status `rented`, e anúncio de aluguel não pode receber `sold`.

## 5. Notificações de mensagens

- Cada mensagem recebida gera uma notificação gravada em `notifications`.
- O sino no topo e a lista de conversas exibem a quantidade não lida.
- Ao abrir a conversa, as notificações dela são marcadas como lidas.
- Na tela **Mensagens**, clique em **Ativar notificações** e autorize o navegador para receber um aviso do sistema enquanto o site estiver aberto.
- Mesmo sem permissão de notificação do navegador, o contador de mensagens não lidas continua salvo no Supabase e aparece quando a pessoa voltar ao site.

Esta versão usa notificações em tempo real enquanto o site está aberto. Ela não configura push em segundo plano com a aba fechada.

## 6. Teste recomendado

1. Crie/entre com duas contas distintas.
2. Publique um imóvel como **Disponível** na primeira conta.
3. Entre pela segunda conta, abra o imóvel e inicie uma conversa.
4. Envie uma mensagem normal e confira a notificação na primeira conta.
5. Tente enviar um xingamento comum: a mensagem deve ser bloqueada.
6. Denuncie o perfil pela conversa ou pela página do imóvel e confira a chegada do e-mail de suporte.
7. Na primeira conta, altere o status do imóvel para **Reservado**, **Vendido/Alugado** ou **Pausado**; a segunda conta não deve conseguir iniciar conversas, favoritar ou usar os contatos daquele anúncio.
8. Volte o status para **Disponível** e confirme que as interações são liberadas novamente.

## 7. Segurança das chaves

O `config.js` do site deve conter somente a URL do projeto e a chave pública (`publishable` ou `anon`). Nunca coloque nele uma chave `secret`, `service_role`, API Key do Resend ou senha de e-mail.
