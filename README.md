# Finelo — Gestão financeira pessoal e do casal

**Identidade escolhida — 01 Elo.** [Logotipos, ícones e paleta](identidade/elo/README.md). O símbolo representa a conexão entre as duas pessoas e seus objetivos financeiros.

O casal escolheu **Finelo** para uso pessoal. A pesquisa anterior encontrou os domínios `finelo.com.br` e `finelo.com` registrados e outro aplicativo financeiro com esse nome nas duas lojas. Se o casal decidir publicar o aplicativo, retomar a pesquisa de domínios, Google Play, App Store e marcas no INPI antes de definir o nome comercial.

Registro de continuidade do [histórico compartilhado](https://chatgpt.com/share/6b2d7e0b-3978-83ac-a481-530c34bfbedc), restrito ao aplicativo. A referência é a especificação funcional 1.0 com as escolhas do casal, a modelagem e as correções posteriores. Os valores dos exemplos são cenários de teste. Nenhum saldo pessoal foi cadastrado.

## Executar a versão web no Codespace

Com Node.js 24 na raiz do repositório, execute `npm ci` e `npm run dev`. Abra a porta 3000 na aba **Ports** do Codespace, mantendo a visibilidade privada. Para produção local use `npm run build` e `npm start`.

Sem configuração, o Finelo abre uma demonstração com dados fictícios. Use **Demonstração · Entrar** para ver o login e o cadastro. Contas, metas e lançamentos de teste ficam no armazenamento local deste navegador, na chave `finelo:demo:v1`. Use somente dados de exemplo.

O painel mostra saldos de abertura mais fluxos realizados até o mês escolhido. Entradas e saídas representam dinheiro movimentado, incluindo pagamentos de fatura e excluindo transferências próprias. O saldo não desconta compromissos futuros. As metas exibem a posição atual independentemente do mês selecionado.

## Perfil e aparência

Abra a foto ou a inicial no topo para editar o nome de exibição, nome completo, pronomes e foto. Apenas o nome de exibição fica visível ao grupo. A foto (JPG, PNG ou WebP até 5 MB) é centralizada e reduzida a um JPEG de 256 × 256 no navegador antes da gravação. Na conta real, os dados privados ficam em user_preferences. Na demonstração, ficam neste navegador.

Em **Meu perfil → Aparência**, escolha Sistema, Claro ou Escuro. A preferência é local ao navegador e também vale para o login. A opção de movimento reduzido do dispositivo desativa as animações. Para testar essas funções, execute `node tests/profile.cjs` com o servidor local aberto.

## Conectar um ambiente de desenvolvimento

O projeto de desenvolvimento Finelo em São Paulo já recebeu as [doze migrations](supabase/migrations). Não reaplicar os arquivos no mesmo banco. O histórico remoto usa versões automáticas e nomes finelo_001_core a finelo_012_profile. Conferir o histórico antes de usar a CLI para novas migrations. Em um banco novo, executar os arquivos em ordem.

Para cada ambiente, preencher `.env.local` conforme `.env.example` com a URL e a chave publicável, reiniciar o servidor e refazer o build de produção. Não versionar credenciais. Nunca usar a chave de serviço no cliente. Em Auth, manter a confirmação de e-mail habilitada e cadastrar os endereços exatos de redirecionamento. Para uso local, abrir http://localhost:3000. No Codespace, usar a origem HTTPS da porta encaminhada.

O primeiro login cria um perfil e, se necessário, um grupo. O serviço real respondeu ao teste de rejeição de credenciais fictícias. A confirmação por e-mail, o login bem-sucedido e a recuperação de senha requerem validação com uma conta real.

## Convidar outra pessoa

1. O criador abre **Casal**, confere o grupo ativo e informa o e-mail da outra pessoa. Aceitar o convite permite consultar inclusive lançamentos individuais e históricos desse grupo.
2. O convite fica no aplicativo por sete dias. Não há disparo de e-mail de convite. A outra pessoa pode se cadastrar depois, confirmar o e-mail e abrir **Casal** para aceitar ou recusar. O botão **Atualizar** consulta os convites pendentes.
3. Após aceitar, o grupo compartilhado se torna o ativo. O seletor permite voltar ao grupo anterior. Registros existentes não migram entre grupos. O navegador guarda a seleção por usuário.
4. O criador pode cancelar o convite ou remover o acesso. A remoção mantém o histórico. A interface consulta novamente os dados ao voltar à aba ou a cada minuto fora dos formulários. O banco verifica a participação a cada consulta.

O fluxo por UUID da versão 001 foi desativado na 010. Convites de teste antigos devem ser recriados na aba Casal.

## Verificações

- `npm test` executa as migrations e os cenários de banco no PGlite.
- `npm run build` verifica a compilação e os tipos da aplicação.
- Para testar os convites sem dados reais, inicie um servidor separado no Codespace com `NEXT_PUBLIC_SUPABASE_URL=https://finelo-test.invalid NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_test npm run dev -- -p 3214`. Em outro terminal, execute `node tests/couple.cjs`. O teste usa duas sessões do navegador com respostas simuladas da API.
- Com a demonstração rodando, instale o Chromium com `npx playwright install chromium` e execute `npm run test:web` em outro terminal. Para usar Chrome já instalado, defina `CHROME_CHANNEL=chrome`. Para outra porta, defina `FINELO_URL` com a URL local de teste.

## Referências

1. [Requisitos e regras de negócio](REQUISITOS.md) reúne as escolhas e a evolução do escopo.
2. [Plano do banco e testes de aceitação](BANCO-E-TESTES.md) preserva os nomes propostos, as lacunas e a sequência de implementação.

## Direção do produto

O casal quer saber quanto pode gastar até o próximo recebimento, quais compromissos já assumiu e se os objetivos continuam viáveis. Cada pessoa tem login próprio. A mesma conta funciona na web, no Android e no iOS, com sincronização. Interface em português, moderna, profissional e minimalista. Uso inicial pelo casal, com possibilidade de atender outros grupos e virar produto futuramente.

## Ordem de entrega

| Etapa | Escopo recuperado |
|---|---|
| Fundação | Doze migrations PostgreSQL, catálogos iniciais, políticas de acesso e testes entre usuários. [Execução e limitações](BANCO-E-TESTES.md). |
| Primeira versão funcional | Autenticação, grupo do casal, navegação, contas, saldos, categorias, lançamentos manuais e CSV/OFX, transferências, cartões, parcelas, faturas futuras, painel, orçamento mensal, salários e reajustes, extras, projeções de 13º e férias, projetos e metas básicos. |
| Evolução | Folha avançada, automação e conciliação do FGTS, projetos avançados, calendário, relatórios completos, alertas, simuladores e testes de integrações. |
| Futuro | Theo, análises preditivas, Open Finance em produção se viável e possível comercialização. |

O banco previsto já inclui investimentos, tributação, FGTS e passivos. O histórico confirmou o escopo desses módulos, mas não fixou a versão de estreia de todas as telas de investimentos e dívidas. O planejamento inicial chamou a projeção do FGTS e as três barras de essenciais. A divisão posterior do MVP reservou a automação completa e o progresso avançado para a evolução. Preservar os dados necessários desde a fundação.

## Como manter o histórico

Registrar mudanças com data, motivo, requisito afetado, implementação e teste correspondente. Distinguir planejado, desenvolvido e validado. Ao final, depois dos testes, produzir a documentação oficial solicitada com visão geral, ficha técnica, arquitetura web/mobile/API, módulos, modelo relacional e migrations, cálculos, integrações, segurança, roteiro de evolução e manual de configuração e uso.
