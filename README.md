# Finelo — Gestão financeira pessoal e do casal

O casal escolheu **Finelo** para uso pessoal. A pesquisa anterior encontrou os domínios `finelo.com.br` e `finelo.com` registrados e outro aplicativo financeiro com esse nome nas duas lojas. Se o casal decidir publicar o aplicativo, retomar a pesquisa de domínios, Google Play, App Store e marcas no INPI antes de definir o nome comercial.

Registro de continuidade do [histórico compartilhado](https://chatgpt.com/share/6b2d7e0b-3978-83ac-a481-530c34bfbedc), restrito ao aplicativo. A referência é a especificação funcional 1.0 com as escolhas do casal, a modelagem e as correções posteriores. Os valores dos exemplos são cenários de teste. Nenhum saldo pessoal foi cadastrado.

**Ponto de retomada em 24/12/2026** — As [nove migrations](supabase/migrations) passaram no teste local com PGlite, 68 tabelas com RLS habilitada e quatro visões. O ambiente simula a identidade do Supabase. Próximo marco — validar em Supabase de desenvolvimento com Auth real e iniciar autenticação e navegação. Sem implantação remota.

1. [Requisitos e regras de negócio](REQUISITOS.md) reúne as escolhas e a evolução do escopo.
2. [Plano do banco e testes de aceitação](BANCO-E-TESTES.md) preserva os nomes propostos, as lacunas e a sequência de implementação.

## Direção do produto

O casal quer saber quanto pode gastar até o próximo recebimento, quais compromissos já assumiu e se os objetivos continuam viáveis. Cada pessoa tem login próprio. A mesma conta funciona na web, no Android e no iOS, com sincronização. Interface em português, moderna, profissional e minimalista. Uso inicial pelo casal, com possibilidade de atender outros grupos e virar produto futuramente.

## Ordem de entrega

| Etapa | Escopo recuperado |
|---|---|
| Fundação local | Nove migrations PostgreSQL, catálogos iniciais, políticas de acesso e testes entre usuários. [Execução e limitações](BANCO-E-TESTES.md). |
| Primeira versão funcional | Autenticação, grupo do casal, navegação, contas, saldos, categorias, lançamentos manuais e CSV/OFX, transferências, cartões, parcelas, faturas futuras, painel, orçamento mensal, salários e reajustes, extras, projeções de 13º e férias, projetos e metas básicos. |
| Evolução | Folha avançada, automação e conciliação do FGTS, projetos avançados, calendário, relatórios completos, alertas, simuladores e testes de integrações. |
| Futuro | Theo, análises preditivas, Open Finance em produção se viável e possível comercialização. |

O banco previsto já inclui investimentos, tributação, FGTS e passivos. O histórico confirmou o escopo desses módulos, mas não fixou a versão de estreia de todas as telas de investimentos e dívidas. O planejamento inicial chamou a projeção do FGTS e as três barras de essenciais. A divisão posterior do MVP reservou a automação completa e o progresso avançado para a evolução. Preservar os dados necessários desde a fundação.

## Como manter o histórico

Registrar mudanças com data, motivo, requisito afetado, implementação e teste correspondente. Distinguir planejado, desenvolvido e validado. Ao final, depois dos testes, produzir a documentação oficial solicitada com visão geral, ficha técnica, arquitetura web/mobile/API, módulos, modelo relacional e migrations, cálculos, integrações, segurança, roteiro de evolução e manual de configuração e uso.
