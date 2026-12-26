# Plano técnico para retomada

## Verificação no Supabase em 25/12/2026

O ambiente de desenvolvimento em São Paulo recebeu 001 a 011. A 011 mantém a API de grupos no esquema público com funções invocadoras. A execução privilegiada fica em finance_private. As políticas separam leitura do grupo e escrita pelo responsável. O banco contém 68 tabelas públicas com RLS e quatro visões.

O [teste transacional](tests/hosted-rollback.sql) foi executado no banco hospedado. Com identidades temporárias, confirmou leitura somente após aceitar, edição negada a outro membro, bloqueio de terceiro e perda de acesso após revogação. O rollback foi confirmado. O teste simula a identidade dentro do PostgreSQL e não substitui a validação de uma sessão do Auth. Execute o arquivo completo apenas em ambiente de desenvolvimento.

O verificador de segurança não retornou alertas após a 011. O de desempenho indicou chaves estrangeiras sem índices de apoio e índices ainda sem uso. Avaliar esses índices com consultas representativas antes de ampliar o uso.

## Arquitetura de referência da conversa

Next.js e TypeScript na web, Recharts sugerido para gráficos. React Native com Expo no Android e iOS. Uma API Node.js centraliza cálculos, integrações e regras financeiras para as três plataformas. PostgreSQL no Supabase, Supabase Auth e políticas de segurança por linha (RLS). Nomes técnicos em inglês e interface em português.

Usar UUIDs, valores monetários em NUMERIC com precisão adequada, datas de competência separadas do pagamento e histórico de alterações. A escolha final de NUMERIC substitui a sugestão inicial de centavos inteiros. Definir precisão de taxas e arredondamento antes dos cálculos. Distinguir evento previsto, realizado e saldo confirmado.

## Sequência de migrations proposta no histórico

As nove primeiras migrations em `supabase/migrations` implementam a estrutura inicial. A décima, `010_couple.sql`, adiciona convites por e-mail confirmado, expiração em sete dias, limite de dois integrantes ativos e auditoria dos convites. O endereço fica no esquema privado. A auditoria registra o identificador do convite.

## Execução local em 24/12/2026

Na pasta do aplicativo, usar Node.js (teste realizado na versão 24.19.0), executar `npm ci --ignore-scripts` e depois `npm test`. O [teste](tests/database.mjs) cria um PostgreSQL temporário em memória via PGlite 0.6.4, simula auth.users e auth.uid(), aplica os nove arquivos em ordem e descarta o banco ao sair. Não executar o simulador de identidade em Supabase.

**Resultado local** — 68 tabelas públicas com RLS habilitada. Verificados acesso de dois membros, bloqueio de terceiro e de anônimo nos cenários testados, revogação, autoria, vínculo entre grupos, rateio, duplicidade de origem, parcelamento em três faturas, estorno excessivo, pagamento sem duplicar compra, disponibilidade de resgate, retorno de férias, bloqueios do FGTS, três indicadores e leitura de auditoria. A suíte verifica cenários selecionados e não certifica todas as operações de cada tabela.

**Decisões provisórias de implementação**

- Cada pessoa cadastra o próprio perfil. A função create_financial_group cria o grupo e a primeira associação. A partir da 010 o criador usa invite_partner. A consulta list_couple_invites atende criador e destinatário. A função respond_couple_invite permite aceitar, cancelar ou recusar e consome o convite na mesma transação. O criador pode usar revoke_group_member. Os registros do integrante removido permanecem no grupo. Ainda falta o fluxo de saída do criador.
- Membros ativos consultam o grupo. O responsável altera seus próprios registros. Preferências são pessoais. A auditoria registra autor, momento, operação, tabela e chave, sem guardar o conteúdo completo dos dados.
- Instituições foram antecipadas para 002, junto com orçamentos, rateios e bens. A migration 005 centraliza o vínculo com o cartão. Os catálogos iniciais são criados por grupo e pertencem ao criador. Nenhuma alíquota fiscal foi cadastrada sem validação.
- Gravar compra e todas as parcelas em uma única transação, assim como rateios completos. A visão monthly_activity usa a data de compra para reconhecer a despesa integral. O calendário de parcelas trata os vencimentos separadamente. O valor comprometido no Limite Garantido ainda precisa ser atualizado pelo serviço de conciliação.

**Ainda pendente** — testar com Supabase Auth, API e armazenamento de anexos reais em ambiente de desenvolvimento. Implementar os serviços de importação, conciliação, projeções, cálculo de impostos e folha, além das interfaces. A presença de tabelas não indica que esses serviços já funcionam.

## Mapa original

| Arquivo previsto | Estruturas propostas |
|---|---|
| `001_core.sql` | users, financial_groups, group_members, user_preferences, permissions. Perfis associados à identidade do Supabase Auth, grupos e acesso. |
| `002_accounts_transactions.sql` | financial_accounts, account_balances, transactions, transaction_categories, transfers, recurring_transactions, transaction_attachments, import_batches, imported_transactions. |
| `003_cards.sql` | credit_cards, card_invoices, card_purchases, installments, invoice_payments, card_credit_usage. |
| `004_income_payroll.sql` | employment_profiles, salary_history, payroll_projections, salary_payments, thirteenth_salary, vacation_periods, vacation_payments, extra_income, payroll_deductions. |
| `005_investments.sql` | financial_institutions, investment_products, investment_accounts, investment_rate_history, investment_transactions, investment_valuations, investment_contributions, investment_redemptions, investment_tax_rules, investment_tax_events, tax_rule_history, investment_collaterals. |
| `006_fgts.sql` | fgts_accounts, fgts_blocked_contracts, fgts_contributions, fgts_balance_history, fgts_projections, fgts_adjustments. Reutilizar employment_profiles. |
| `007_liabilities.sql` | liabilities, liability_installments, liability_payments, liability_interest_rates, liability_participants, liability_history. |
| `008_projects.sql` | projects, project_members, project_milestones, project_accounts, project_investments, project_transactions, project_progress_history, project_budgets. |
| `009_reports_audit.sql` | Histórico, auditoria e apoio a relatórios e projeções. Nomes físicos ainda em aberto. |

Prever dados iniciais editáveis de categorias, instituições, modalidades e regras tributárias com vigência e fonte verificadas. Usar dados fictícios nos testes.

## Pontos a resolver na implementação

Esta seção é uma análise nova do plano, separada das decisões anteriores.

1. **Acesso.** Visibilidade integral confirma leitura. Definir convites, saída do grupo, administração e direitos de editar ou excluir registros alheios. Evitar que um usuário se adicione por conta própria a outro grupo. Validar o grupo também nas referências entre tabelas.
2. **Cobertura.** Faltam estruturas explícitas para rateios, vínculos de reembolso, orçamento mensal por categoria, bens físicos e histórico de índices. O orçamento de um projeto não cobre sozinho o orçamento mensal do casal.
3. **Dependências.** Se contas dependerem de instituições, antecipar o catálogo ou adicionar a chave depois. Criar vínculos com projetos em 008. A proposta inicial cita card_guarantees e investment_collaterals. Preferir um único vínculo em 005, com a correção final do Limite Garantido, para evitar duas fontes de saldo comprometido.
4. **Cálculos.** Definir como atribuir uso entre limite comum e adicional, quando liberar valores após pagamento e como selecionar aportes em resgates parciais. Separar eventos de movimentação dos registros de detalhamento para impedir lançamentos em dobro. Definir denominadores vazios nas barras e tratamento de divergências na importação.
5. **Validação.** Rever regras oficiais por vigência antes de cadastrar parâmetros de IR, IOF, folha e FGTS. As taxas ilustrativas do diálogo não são parâmetros universais. Não vincular o MVP à disponibilidade de APIs externas.

## Segurança e operação

Aplicar RLS a cada módulo desde a criação. Prever autenticação e recuperação, criptografia em trânsito e em repouso, proteção de comprovantes e credenciais, auditoria de acessos e operações, backups e restauração, exportação e exclusão conforme LGPD. Em integrações, usar consentimento oficial revogável e proteger tokens. Nunca solicitar ou armazenar senha bancária.

## Cenários de aceitação do produto, parcialmente cobertos pelos testes locais

| Caso | Resultado esperado |
|---|---|
| Duas pessoas no grupo e uma fora | Ambos consultam os dados individuais e compartilhados. Uma terceira identidade externa não lê, grava ou vincula registros desse grupo. Testar também sessão anônima e revogação. |
| Despesa individual | Aparece para o titular e no consolidado. O parceiro pode consultá-la, mas ela não entra no filtro de gastos compartilhados. |
| Rateio de R$ 500 em 60% e 40% | R$ 300 e R$ 200 por pessoa, R$ 500 no total. |
| Saldo de R$ 4.000, contas de R$ 500, fatura de R$ 1.000 e reserva separada de R$ 500 | R$ 2.000 livres se os compromissos forem distintos. |
| Transferência própria, reembolso e reimportação do extrato | Transferência neutra no consolidado, reembolso ligado ao gasto, importação repetida sinalizada antes da gravação. |
| Compra de R$ 300 em três vezes | Três parcelas de R$ 100 nas faturas correspondentes. Os pagamentos não elevam a despesa total para R$ 600. |
| Férias iniciadas em 16/12/2026 por 20 dias | Retorno em 05/01/2027. Distribuir 16 dias em dezembro e 4 em janeiro. No calendário do exemplo, ajustar pagamentos de janeiro e fevereiro e normalizar março se nada mais mudar. Conciliar o adiantamento uma vez. |
| Reajuste e 13º | Preservar competências anteriores, atualizar projeções aplicáveis e substituir estimativas das parcelas pelos recebimentos reais sem soma duplicada. |
| FGTS de R$ 8.500 com bloqueios de R$ 100, R$ 1.400 e R$ 1.500 | R$ 3.000 bloqueados e R$ 5.500 não bloqueados. Exigir elegibilidade para a meta. Não repetir depósito incluído no extrato. |
| Limite Garantido de R$ 2.000 com R$ 1.400 comprometidos | R$ 600 resgatáveis, rendimento sobre R$ 2.000 e crédito fora do patrimônio. Se o comprometimento cair para R$ 1.000, liberar R$ 1.000, sem considerar rendimentos no exemplo. |
| Resgate parcial com dois aportes | Calcular por prazo e modalidade, guardar as regras aplicadas e conciliar pelo líquido real. Uma mudança de regra não altera o histórico. |
| Projeto com R$ 21 mil de R$ 60 mil, 3 de 5 etapas e R$ 6 mil gastos de R$ 30 mil | Mostrar 35% financeiro, 60% das etapas e 20% do orçamento. Vincular o investimento sem somá-lo outra vez. |
| Dívida e simulação | Saldo devedor reduz patrimônio líquido. Simular quitação não modifica saldo, parcelas ou histórico reais. |

**Primeiro marco verificável** — executar a fundação em ambiente de teste limpo, validar usuários, grupos, permissões e isolamento com identidades distintas e registrar resultados. Repetir os testes a cada módulo. Depois das migrations, seguir com a configuração do aplicativo, autenticação e navegação.
