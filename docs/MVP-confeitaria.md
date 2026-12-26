# MVP: encomendas para confeitaria

## Objetivo

Ajudar confeiteiras que recebem pedidos pelo WhatsApp ou Instagram a acompanhar cada encomenda, sua data de entrega e o valor ainda a receber.

**Promessa do produto:** em uma tela, saber o que precisa ser produzido e entregue, e quanto falta receber.

## Público inicial

Confeiteira autônoma ou pequena confeitaria, com uma a três pessoas na operação, que recebe pedidos sob encomenda e controla datas e pagamentos em conversas, caderno ou planilha.

## Hipótese principal

Se registrar uma encomenda levar menos de um minuto e a agenda mostrar entregas e saldos pendentes com clareza, a confeiteira usará o sistema para controlar os pedidos da semana.

## Fluxo principal

```mermaid
flowchart LR
    A[Receber pedido] --> B[Registrar encomenda]
    B --> C[Confirmar data e valor]
    C --> D[Ver agenda de produção]
    D --> E[Atualizar andamento]
    E --> F[Registrar pagamento]
    F --> G[Marcar como entregue]
```

## Telas

### 1. Hoje

Tela inicial, otimizada para celular.

- Entregas de hoje e dos próximos sete dias, ordenadas por horário.
- Em cada cartão: cliente, resumo dos itens, horário, etapa e saldo pendente.
- Atalho **Nova encomenda** sempre visível.
- Filtros por período e etapa.

Exemplo de cartão:

> **10h — Ana Souza**
>
> Bolo de chocolate, 2 kg
>
> Em produção · Total R$ 180 · Falta receber R$ 90

### 2. Nova encomenda

Formulário curto, com os campos nesta ordem:

1. Cliente e telefone/WhatsApp.
2. Data e horário de entrega.
3. Um ou mais itens: nome, quantidade e detalhes de sabor, tamanho ou decoração.
4. Valor total.
5. Pagamento recebido agora, se houver.
6. Observações.

O preço é digitado pela confeiteira. Os itens são texto livre para evitar exigir um catálogo antes de começar.

### 3. Detalhe da encomenda

- Dados do cliente e da entrega.
- Itens e observações.
- Histórico simples de pagamentos.
- Saldo calculado automaticamente.
- Ações para mudar a etapa, registrar pagamento ou abrir uma mensagem pronta no WhatsApp.

### 4. Agenda

Visão semanal em lista, agrupada por dia. Mostra a quantidade de encomendas e o total ainda a receber em cada data. A lista é a visão principal; o calendário mensal pode vir depois.

## Etapas e pagamento

A etapa da encomenda e o pagamento são acompanhados separadamente.

**Etapas:** Orçamento, Confirmado, Em produção, Pronto, Entregue e Cancelado.

**Pagamento:** registrar um ou mais valores recebidos, com data e forma de pagamento. O sistema calcula:

`saldo = valor total - pagamentos registrados`

A etiqueta do pagamento é derivada do saldo: Pendente, Parcial ou Pago.

## Regras importantes

- A data de entrega é obrigatória para confirmar a encomenda.
- O horário pode ficar vazio quando ainda não foi combinado.
- Alterar a etapa não altera o pagamento.
- Uma encomenda cancelada deixa de aparecer na lista de produção, mas continua no histórico.
- Encomendas entregues continuam consultáveis para conferir pagamentos e detalhes.

## Escopo inicial

O MVP inclui cadastro e edição de encomendas, duplicação para criar um novo pedido preenchido, agenda, etapas, alertas no app para entregas atrasadas, atalho para preparar uma mensagem de atraso no WhatsApp, filtros por status de pagamento e período de entrega, registro manual de pagamentos, busca por cliente ou telefone e compartilhamento de um resumo pelo WhatsApp do celular. A pessoa revisa e envia a mensagem no WhatsApp. A duplicação começa sem pagamentos registrados e como orçamento.

Deixar para uma etapa posterior: catálogo online, cobrança integrada, controle de ingredientes e receitas, cálculo de custo e margem, emissão fiscal, estoque, permissões para equipe e envio automático de notificações pelo WhatsApp Business Platform.

## Dados principais

- **Cliente:** nome, telefone.
- **Encomenda:** cliente, data e horário, etapa, observações, valor total, data de criação.
- **Item:** encomenda, descrição, quantidade e detalhes.
- **Pagamento:** encomenda, valor, data e forma de pagamento.

## Critérios para considerar o MVP utilizável

- Registrar uma encomenda comum no celular em até um minuto.
- Encontrar rapidamente o que vence hoje e nos próximos sete dias.
- Ver o saldo pendente sem fazer contas fora do sistema.
- Atualizar a etapa com uma ação simples.
- Reabrir uma encomenda entregue para consultar os detalhes.

## Validação inicial

Convidar de cinco a dez confeiteiras para usar o fluxo com pedidos reais por duas semanas. Observar:

- Quantos pedidos reais elas registram.
- Quanto tempo levam para cadastrar um pedido.
- Se consultam a agenda antes de planejar a produção.
- Se o saldo pendente ajuda a lembrar cobranças.
- Em que momento voltam a usar o WhatsApp, caderno ou planilha para recuperar informação.

A decisão seguinte deve depender do principal atrito observado: cadastro demorado, visão de produção insuficiente, acompanhamento de pagamentos ou falta de diferenciação em relação às ferramentas que já usam.
