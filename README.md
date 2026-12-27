# Doce em Dia

MVP para organizar encomendas, entregas e pagamentos de uma confeitaria.

## Demo

**[Abrir Doce em Dia](https://lucasschiavo95.github.io/doce-em-dia/)**

A demo funciona no navegador e não exige cadastro. Cada navegador mantém seus próprios dados localmente; encomendas não são enviadas ao servidor nem sincronizadas entre dispositivos. A primeira abertura cria encomendas de exemplo. Use dados fictícios na demonstração e baixe uma cópia para guardar seus registros.

## Iniciar

Requer Node.js 20.19 ou superior. Na pasta do projeto, execute:

    npm run dev

Abra http://localhost:4173.

O app não usa dependências externas. As encomendas são salvas no armazenamento local do navegador deste dispositivo. A primeira abertura cria pedidos de demonstração; eles podem ser excluídos pela tela de detalhes.

## Funcionalidades

- Visão geral das entregas de hoje, saldo a receber e pedidos em produção.
- Cadastro de encomenda com itens livres, data, horário, etapa, observações e pagamento inicial.
- Edição de encomendas com preservação do histórico de pagamentos.
- Duplicação de encomendas em um novo formulário, sem reutilizar pagamentos.
- Agenda semanal e filtros por etapa, status de pagamento e período de entrega.
- Busca por nome do cliente ou número de telefone.
- Alternância entre tema claro e escuro, com preferência salva neste navegador.
- Alertas no app para encomendas com entrega atrasada.
- Atalho para preparar um aviso de atraso no WhatsApp do cliente.
- Registro de pagamentos e cálculo automático do saldo.
- Cópia de segurança em JSON para baixar e restaurar encomendas em outro navegador.
- Resumo da encomenda preparado para compartilhar pelo WhatsApp.

## Desenvolvimento

- public/: página HTML e estilos servidos ao navegador.
- src/: interface, regras de negócio e armazenamento local.
- server.mjs: servidor HTTP local.
- tests/unit/: testes de domínio, armazenamento e interface simulada.
- tests/e2e/: fluxos reais no Chromium, usabilidade e responsividade.
- docs/MVP-confeitaria.md: objetivo, fluxo e escopo do produto.

Execute os testes de regra, armazenamento e interface simulada com `npm test`.

Os testes no navegador usam Chromium. Instale-o uma vez com `npx playwright install chromium` e execute `npm run test:e2e`. Eles percorrem fluxos de encomenda e WhatsApp e conferem a navegação em larguras de celular, tablet e desktop. Playwright requer Node.js 22, 24 ou 26 para essa suíte.

## Testes no GitHub Actions

O workflow [tests.yml](./.github/workflows/tests.yml) executa os testes automaticamente a cada push. Ele configura o Node.js, instala as dependências com `npm ci`, prepara o Chromium e roda `npm test` e `npm run test:e2e`.

Depois que os testes passam, o mesmo workflow publica a demo no GitHub Pages quando o push é feito na branch `main`. O script `npm run build:pages` prepara os arquivos estáticos usados na publicação.

Para acompanhar o resultado, abra a aba [Actions](https://github.com/lucasschiavo95/doce-em-dia/actions/workflows/tests.yml) do repositório e selecione a execução mais recente. Uma execução verde indica que os testes passaram. Em caso de falha, abra a etapa correspondente; o relatório HTML e os traces ficam disponíveis para baixar como artefato.

O escopo está descrito em [MVP-confeitaria.md](./docs/MVP-confeitaria.md).
