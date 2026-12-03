# Moradia — Live Server + Supabase

Esta versão usa HTML, CSS e JavaScript puro. Abra `index.html` com a extensão Live Server do VS Code. Não precisa instalar Node, npm, React ou Vite para visualizar a interface.

## Importante: sem anúncios fictícios

- O projeto não contém anúncios de exemplo nem perfis de proprietários fictícios.
- Não há login de demonstração, chat local ou favoritos simulados.
- Catálogo, perfis, favoritos, conversas e mensagens vêm do Supabase.
- Quando o banco estiver vazio, o catálogo mostra uma mensagem de lista vazia.
- Sem credenciais, o site abre para visualização do layout, mas não finge estar conectado e não grava anúncios localmente.

## Abrir no VS Code com Live Server

1. Extraia o ZIP.
2. Abra a pasta `moradia` no VS Code.
3. Instale a extensão **Live Server**, caso ainda não tenha.
4. Clique com o botão direito em `index.html` e escolha **Open with Live Server**.
5. O navegador abrirá o site em um endereço local, normalmente `http://127.0.0.1:5500`.

## Conectar ao Supabase

1. Abra `config.js`.
2. Preencha `supabaseUrl` com a URL do seu projeto.
3. Preencha `supabaseAnonKey` com sua chave pública (`anon` ou `publishable`).
4. Salve o arquivo e atualize a página.

Exemplo:

```js
window.MORADIA_CONFIG = {
  supabaseUrl: 'https://SEU-PROJETO.supabase.co',
  supabaseAnonKey: 'SUA_CHAVE_PUBLICA'
};
```

Nunca coloque `service_role`, chave `secret`, senha de e-mail ou chave do Resend no navegador.

## Banco de dados

O arquivo `SCHEMA-SUPABASE-ORIGINAL.sql` foi preservado sem alterações. Se você já executou esse SQL no seu projeto Supabase, não precisa executá-lo novamente. A aplicação usa as tabelas principais existentes: `profiles`, `properties`, `favorites`, `conversations` e `messages`, além dos buckets `property-images` e `avatars`.

Esta atualização adiciona apenas uma migração de segurança, `supabase/migrations/20261203010000_safety_messaging_status.sql`, que cria as tabelas auxiliares `reports` e `notifications`, políticas RLS e gatilhos. Execute essa migração uma vez no SQL Editor do Supabase para ativar os novos recursos. Não recria nem altera as tabelas principais.

## Segurança, denúncias e notificações

Consulte [`CONFIGURAR-SEGURANCA.md`](./CONFIGURAR-SEGURANCA.md) para executar a migração, configurar o Resend, publicar a Edge Function de denúncias e testar os recursos.

Resumo:

- O chat bloqueia termos ofensivos comuns no navegador e novamente no PostgreSQL.
- Denúncias de usuário/imóvel são enviadas pela Edge Function `report-user` para `satorogojohyomensukuna@gmail.com` depois que o Resend estiver configurado.
- Notificações persistentes indicam mensagens não lidas; o sino e as conversas exibem contadores. Notificações de sistema podem ser ativadas na página Mensagens enquanto o site estiver aberto.
- O painel e o formulário permitem escolher o status do imóvel: Disponível, Reservado, Vendido/Alugado e Pausado.
- Somente imóveis Disponíveis aceitam novos contatos, favoritos ou conversas. Vendidos, alugados e reservados ficam visíveis como consulta; Pausados ficam ocultos para o público.

## Recursos da aplicação

- Catálogo com filtros de localização, modalidade, tipo, preço e quartos.
- Detalhes do imóvel, galeria, características e mapa quando houver coordenadas.
- Cadastro e login pelo Supabase Auth.
- Publicação e edição de imóveis pelo usuário autenticado.
- Upload de imagens no Supabase Storage.
- Perfil público do anunciante e seus imóveis publicados.
- Favoritos gravados na tabela `favorites`.
- Conversas por imóvel e mensagens em tempo real.
- Painel do proprietário para alterar status e excluir os próprios anúncios.
- Página inicial com ilustração 3D em CSS.

## Observações

- A biblioteca Supabase JS v2 é carregada por CDN; é necessária conexão à internet para autenticação e dados reais.
- O Live Server é um servidor local de visualização; ele não publica o site na internet.
- O ZIP contém o código de cliente e a Edge Function, mas não publica a função nem configura credenciais no seu projeto. Essas duas etapas precisam ser feitas na sua conta Supabase/Resend conforme o manual.

## Identidade visual Moradia — edição premium

A interface recebeu uma atualização visual ampla, mantendo os fluxos e a integração Supabase existentes. A direção usa arquitetura editorial, verde profundo, tons minerais e acentos suaves, com animações discretas e layouts responsivos. A edição mobile reorganiza a navegação numa barra inferior com Início central, retira atalhos repetidos, otimiza formulários e cartões para telas estreitas e redesenha as telas de autenticação e carregamento.

### Pasta de marca

A pasta `logo/` contém os arquivos da identidade visual:

- `moradia.svg` — logo horizontal principal para fundos claros.
- `moradia-invertida.svg` — logo horizontal para fundos escuros.
- `moradia-icon.svg` — símbolo quadrado para favicon e usos reduzidos.

Para trocar a identidade mais tarde, substitua os SVGs mantendo os mesmos nomes e proporções.

### Navegação mobile e experiência de acesso

Em telas de celular, a navegação principal fica fixa na parte inferior: **Explorar**, **Salvos**, **Início** (destacado no centro), **Mensagens** e **Conta**. O menu suspenso antigo e os atalhos duplicados de mensagens foram removidos. As configurações ficam acessíveis pela área da conta; no desktop, continuam disponíveis pelo ícone de engrenagem.

A tela de login/cadastro tem uma composição própria, sem cabeçalho e rodapé competindo com o formulário. O campo de senha inclui controle de mostrar/ocultar. A tela de carregamento usa os arquivos locais da pasta `logo/`, com animação leve.

### Configurações disponíveis

Abra `Configurações` pela área da conta ou visite `#settings`.

- Tema Claro, Noturno ou Automático (acompanha o sistema).
- Densidade Confortável ou Compacta.
- Redução de animações para acessibilidade e conforto visual.
- Ativação de notificações do navegador para novas mensagens.
- Restaurar padrão.

As preferências de aparência são salvas localmente no navegador (`localStorage`, chave `moradia_preferences_v1`). Elas não alteram o banco, os anúncios, as mensagens ou os dados de outros usuários.

### O que foi preservado

- Supabase Auth, banco de dados, consultas e uploads.
- Catálogo exclusivamente com anúncios reais do Supabase (sem dados de demonstração).
- Favoritos, perfis, anúncios, conversas e mensagens.
- Proteção de chat, denúncias, status e notificações existentes.
- Migrações SQL e Edge Function de denúncia sem alterações nesta atualização visual.
- Compatibilidade com VS Code + Live Server; não requer npm ou Vite.
