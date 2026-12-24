# Finelo — Especificação funcional consolidada

Usar **Finelo** como nome do aplicativo na web, no Android e no iOS durante o uso pessoal do casal. **Theo** continua sendo o nome do assistente financeiro previsto para uma etapa futura.

As escolhas explícitas do casal e as correções finais prevalecem sobre as alternativas dos formulários anteriores. Os códigos abaixo conservam as famílias de requisitos do histórico. A divisão em áreas organiza a leitura e não fixa o número de abas.

## 1. Pessoas, classificação e acesso

- Um grupo financeiro reúne os dois integrantes. Ambos consultam integralmente os dados individuais e compartilhados do grupo. Cada registro identifica grupo e responsável. A visibilidade integral não define quem pode editar ou excluir dados do outro.
- Cada lançamento é individual ou compartilhado, à escolha de quem registra. Identificar pagador, participantes, divisão configurável e reembolsos. O rateio preserva o total original.
- Alternar entre uma pessoa, apenas o que é compartilhado e o consolidado dos dois. Manter autoria e titularidade em todas as visões. Preparar isolamento entre grupos desde o início.

## 2. Painel, orçamento e análises

O painel mostra saldos total e livre, receitas previstas e recebidas, gastos fixos e variáveis, despesas pagas e pendentes, faturas, próximos vencimentos, parcelas futuras, patrimônio e metas. Para obter a disponibilidade, descontar compromissos e reservas sem repetir obrigações já representadas na fatura. Separar previsão, realização e saldo confirmado.

Planejar por mês e categoria, com limites, agendamentos, recorrências, comparação previsto × realizado, sobra ou déficit e fluxo até o próximo recebimento. Prever calendário diário, semanal e mensal. Alertar para déficit, vencimentos, fatura elevada, limite comprometido, orçamento excedido e meta atrasada.

Relatórios por pessoa, casal, categoria, origem e período. Comparar meses, recorrência, renda comprometida, dívidas, parcelas, reserva, patrimônio e andamento de projetos. Projetar 3, 6 e 12 meses. Simular compras, financiamentos, empréstimos, antecipações, mudanças de renda, imprevistos e poupança sem alterar dados reais.

## 3. Contas e movimentações

Contas bancárias, carteiras, dinheiro e reservas têm saldo inicial, atual e histórico. Cada lançamento guarda conta, valor, tipo, descrição, data, categoria e subcategoria personalizáveis, responsável, grupo, classificação, situação (previsto, realizado ou cancelado), origem e eventual projeto. Permitir editar, excluir, estornar e anexar comprovantes, preservando histórico.

Cadastro manual e importação CSV/OFX coexistem desde o início. Identificar lote e origem, detectar possíveis duplicidades antes de efetivar e conciliar com registros existentes. Transferir entre contas próprias só altera a distribuição dos saldos. Reembolso vinculado reduz o gasto correspondente sem inflar a renda.

## 4. Cartões e parcelas

Cadastrar limites total e disponível, fechamento e vencimento. Distinguir compra original, parcelas, faturas abertas, fechadas e pagas, pagamentos e estornos. Guardar valor original, parcela atual, quantidade, histórico pago e restante. Projetar próximas faturas mesmo sem novas compras. Reconhecer a despesa uma vez, sem repetir o gasto ao pagar a fatura. Controlar compras em cartão de terceiros, responsável pelo pagamento e valores a receber.

## 5. Remuneração por integrante

| Referência | Comportamento |
|---|---|
| REM-01 a REM-06 | Empregador, vínculo, salário bruto e líquido, histórico de reajustes por vigência e pagamentos. Estimar 13º anual e duas parcelas com meses trabalhados, reajustes, verbas variáveis e descontos. Permitir datas e valores conhecidos e conciliar pagamentos reais. |
| FER-01 a FER-08 | Receber início e dias de férias, calcular retorno, valor proporcional, terço, médias variáveis, abono, eventual antecipação do 13º, descontos incluindo INSS e IRRF, bruto, líquido e data prevista. Registrar data e valor reais. |
| FER-09 a FER-14 | Distribuir dias por competência, rastrear antecipações, projetar folhas seguintes até normalização e conciliar recibos. Considerar calendário de pagamento e descontos. Evitar tanto pagar duas vezes quanto tratar descanso remunerado como perda salarial. |
| REC-01 a REC-06 | Extras com descrição, valor, data, origem, categoria, conta, integrante, observações e projeto opcional. Separar bônus CLT, comissões, presentes, serviços, trabalhos extras e reembolsos. Alimentar painel, fluxo, metas, histórico e relatórios por origem e período. |

Projeções independem de API bancária. Substituir a previsão pelo realizado na conciliação, preservando a estimativa histórica. Separar recorrência, extraordinário e antecipação.

## 6. Projetos e planejamentos

**PROJ-01 a PROJ-05.** Casa própria, veículo, viagem, casamento, reforma, reserva, quitação, investimento ou objetivo personalizado. Registrar nome, descrição, participantes, prioridade, situação, meta, valor reservado, valor faltante, prazos principal e alternativo, orçamento e histórico. Cada etapa pode ter responsável, prazo, valores previsto e realizado e estado.

Vincular contas, aplicações e despesas sem criar novos ativos. Levar o aporte mensal planejado ao orçamento. Para imóvel, considerar entrada, documentação, custos, FGTS elegível, simulação e etapas da compra. O cálculo pessoal da compra ficou para depois, dentro do módulo. Para viagem, comprar passagens conclui uma etapa e consome orçamento.

| Barra | Medida |
|---|---|
| Financeira | Recursos acumulados para a finalidade ÷ meta financeira |
| Etapas | Etapas concluídas ÷ etapas previstas |
| Execução | Gastos realizados ÷ orçamento previsto |

Adaptar o progresso ao tipo de projeto. Identificar estimativas futuras separadamente dos recursos já disponíveis.

## 7. FGTS e patrimônio

**FGTS-01 a FGTS-07.** Registrar por vínculo saldo confirmado, data de referência, última competência depositada, salário e reajustes. Perguntar se há bloqueio. Se houver, permitir vários contratos com instituição, identificação, valor, início, situação, previsão de liberação e observações. Somar automaticamente. Comparar saldos da mesma data e sinalizar bloqueios superiores ao total.

Projetar mensalmente depósitos conforme vínculo e remuneração, inclusive 13º, TR e juros aplicáveis. Separar distribuição de resultados e considerar apenas anúncios oficiais. Prever atualização por fonte oficial e correção manual pelo extrato. Recalcular o futuro sem apagar histórico ou repetir competências. Distinguir confirmado, projetado, bloqueado, não bloqueado e elegível para a finalidade. A parcela desbloqueada não entra automaticamente na entrada da casa.

Patrimônio inclui contas, espécie, aplicações, FGTS, veículos, imóveis e outros bens. Mostrar ativos totais, passivos, patrimônio líquido (ativos menos passivos), recursos livres, vinculados e indisponíveis. Crédito disponível não é ativo.

## 8. Aplicações, resgates e Limite Garantido

- Catálogo inicial e modalidades personalizadas por instituição. Registrar titular, produto, aportes, resgates, indexador, taxa, vigência, condições, limites promocionais, vencimento, liquidez, meta e histórico de avaliações. Cálculo automático com ajuste pelo saldo real do banco.
- Caixinhas e Turbo com percentuais configuráveis, como 100%, 104% e 115% do CDI. Limite Garantido, CDB/RDB pré, pós ou híbrido e Tesouro Selic, Prefixado e IPCA+. Prever extensão para poupança, fundos, ações, ETFs, FIIs e previdência.
- No resgate, identificar aportes envolvidos, prazos e rendimentos correspondentes. Estimar IOF quando aplicável e depois IR sobre a base ajustada. Mostrar bruto, impostos e líquido. Distinguir modalidades isentas, fundos com come-cotas e renda variável. Versionar regras, tabelas, fontes, datas de atualização e vigências. Conciliar pelo líquido real informado pelo banco.
- **Correção final do Limite Garantido.** Vincular aplicação e cartão. Separar saldo aplicado, limite gerado, uso atribuído ao produto, parcela comprometida, valor resgatável e crédito disponível. No produto descrito, todo o saldo rende a 100% do CDI. Disponível para resgate = máximo entre zero e saldo aplicado menos valor comprometido. Pagamentos e estornos que liberam comprometimento restauram disponibilidade. Regra configurável por produto. Contar o investimento uma única vez.

## 9. Dívidas e obrigações

Controle completo de financiamentos de imóveis e veículos, empréstimos pessoais e consignados, contas e compras parceladas fora do cartão, débitos familiares e com terceiros. Registrar valor original, saldo atualizado, taxas, juros, encargos, parcelas, vencimentos, responsáveis, participantes, pagamentos e histórico. Evitar duplicação com obrigações de cartão.

## 10. Configurações, integrações e Theo

- Preferências individuais, categorias, integrantes, permissões, conexões, exportação, exclusão, recuperação e segurança.
- **OF-01 a OF-04.** Priorizar CSV/OFX. Bancos desejados são Nubank, Santander e Itaú. Avaliar Pluggy e Belvo em ambiente de testes, sem contratação nesta fase. O uso gratuito de duas contas Pluggy Passport no mesmo app ficou sem confirmação. Verificar autorização do provedor antes de depender disso. Produção comercial somente se viável.
- Evoluções sugeridas incluem categorização corrigível e leitura de fotos ou PDFs de recibos, boletos e notas com confirmação antes do lançamento.
- Theo fica para uma etapa posterior. Consultar dados autorizados, explicar cálculos, padrões, variações, riscos de caixa e cenários. Exigir confirmação explícita antes de registrar, alterar saldos ou realizar movimentações.

As regras de folha, FGTS e tributação são requisitos de cálculo. Validar parâmetros, fontes oficiais, vigência e particularidades dos produtos antes de implementar. A conversa anterior não substitui essa validação.
