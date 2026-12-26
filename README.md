# Doce em Dia

MVP local para organizar encomendas, entregas e pagamentos de uma confeitaria.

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
- Alertas no app para encomendas com entrega atrasada.
- Atalho para preparar um aviso de atraso no WhatsApp do cliente.
- Registro de pagamentos e cálculo automático do saldo.
- Resumo da encomenda preparado para compartilhar pelo WhatsApp.

## Desenvolvimento

- app.js: interface e interações do navegador.
- domain.js: validação, pagamentos, filtros e regras das encomendas.
- storage.js: leitura e gravação no armazenamento local.
- server.mjs: servidor HTTP local.

Execute a suíte automatizada com npm test.

## Testes no GitHub Actions

O workflow [tests.yml](./.github/workflows/tests.yml) executa os testes automaticamente a cada push. Ele configura o Node.js, instala as dependências com `npm ci` e roda `npm test`.

Para acompanhar o resultado, abra a aba [Actions](https://github.com/lucasschiavo95/doce-em-dia/actions/workflows/tests.yml) do repositório e selecione a execução mais recente. Uma execução verde indica que os testes passaram; se falhar, abra a etapa **Rodar testes** para ver a saída.

O escopo está descrito em [MVP-confeitaria.md](./MVP-confeitaria.md).
