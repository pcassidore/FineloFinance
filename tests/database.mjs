import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new PGlite()
const sql = async statement => (await db.query(statement)).rows
const value = async statement => Object.values((await sql(statement))[0])[0]
const [a,b,c] = Array.from({length:3},()=>crypto.randomUUID())
const login = async id => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${id}'`)
const insert = (table,fields,data)=>value(`insert into ${table} (${fields}) values (${data}) returning id`)
const denied = async (statement,pattern=/permission denied|row-level security|foreign key|unique constraint|Convite inválido|Identidade imutável/)=>{
 await assert.rejects(db.exec(statement),pattern)
}
try {
 await db.exec(`
 create role anon;
 create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 insert into auth.users values ('${a}'),('${b}'),('${c}');
 update auth.users set email=id::text||'@example.org',email_confirmed_at=now();
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated,anon;
 `)
 const dir='supabase/migrations/'
 const files=readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()
 assert.equal(files.length,12)
 for(const file of files){
   console.log(file)
   await db.exec('begin;'+readFileSync(dir+file,'utf8')+';commit;')
 }
 assert.equal(await value("select count(*)::int from pg_tables where schemaname='public' and not rowsecurity"),0)
 console.log('Tabelas com RLS:',await value("select count(*) from pg_tables where schemaname='public'"))
 for(const id of [a,b,c]){
   await login(id)
   await db.exec("insert into users values(auth.uid(),'Teste')")
 }
 const other=await value("select create_financial_group('Outro')")
 const outside=await insert('financial_accounts','group_id,name,kind',`'${other}','Fora','bank'`)
 await login(a)
 const g=await value("select create_financial_group('Casal')")
 await sql("select save_profile('Ana','Ana Silva','ela/dela','data:image/jpeg;base64,/9j/') ")
 assert.equal(await value("select preferences->>'pronouns' from user_preferences"),'ela/dela')
 await denied("select save_profile('X','','','https://example.org')",/Foto inválida/)
 assert.equal(await value('select display_name from users where id=auth.uid()'),'Ana')
 await sql("select save_profile('Ana','Ana Silva','ela/dela',null)")
 assert.equal(await value("select preferences->>'avatar' from user_preferences"),null)
 const add=(table,fields,data)=>insert(table,'group_id,'+fields,`'${g}',`+data)
 assert.equal(await value('select count(*)::int from investment_products'),8)
 const account=await add('financial_accounts','name,kind',"'Conta','bank'")
 const invite=`select invite_partner('${g}',' ${b}@EXAMPLE.ORG ')`
 const inbox='select invite_id from list_couple_invites()'
 const respond=(id,allow=true)=>`select respond_couple_invite('${id}',${allow})`
 await denied(`select invite_partner('${g}','${a}@example.org')`,/inválido/)
 await denied(`insert into group_invitations(group_id,recipient) values ('${g}','${b}')`)
 await sql(invite)
 const cancelled=await value(inbox)
 await denied(respond(cancelled))
 await sql(respond(cancelled,false))
 await sql(invite)
 const expired=await value(inbox)
 await db.exec("reset role; update finance_private.couple_invitations set expires_at=now()-interval '1 day'")
 await login(b)
 await denied(respond(expired))
 await login(a)
 await sql(invite)
 const declined=await value(inbox)
 await db.exec(`reset role; update auth.users set email_confirmed_at=null where id='${b}'`)
 await login(b)
 assert.equal((await sql(inbox)).length,0)
 await denied(respond(declined))
 await db.exec(`reset role; update auth.users set email_confirmed_at=now() where id='${b}'`)
 await login(b)
 await sql(respond(declined,false))
 await login(a)
 await sql(invite)
 const invitation=await value(inbox)
 await login(c)
 assert.equal((await sql(inbox)).length,0)
 await denied(respond(invitation))
 await denied(invite,/Acesso negado/)
 await denied(`select finance_private.accept_group_invitation('${g}')`)
 await denied('select * from finance_private.couple_invitations')
 assert.equal(await value("select count(*)::int from pg_proc where pronamespace='public'::regnamespace and prosecdef"),0)
 await denied(`insert into group_members(group_id,user_id) values ('${g}',auth.uid())`)
 await denied(`insert into financial_accounts(group_id,name,kind) values ('${g}','X','bank')`)
 await login(b)
 await denied(respond(cancelled))
 assert.equal(await value(inbox),invitation)
 assert.equal(await value(respond(invitation)),g)
 assert.equal(await value('select count(*)::int from user_preferences'),0)
 assert.equal(await value(`select display_name from users where id='${a}'`),'Ana')
 console.log('OK edição de perfil, remoção de foto e privacidade entre integrantes')
 await denied(respond(invitation))
 await denied(invite,/Acesso negado/)
 await login(a)
 await denied(invite,/Grupo completo/)
 await login(b)
 console.log('OK convite, expiração, e-mail confirmado, recusa, cancelamento e uso único')
 assert.equal(await value('select count(*)::int from users'),2)
 assert.equal(await value('select count(*)::int from financial_accounts'),1)
 assert.equal((await sql('delete from financial_accounts returning id')).length,0)
 assert.equal((await sql("update financial_accounts set name='X' returning id")).length,0)
 await denied(`insert into financial_accounts(group_id,owner_id,name,kind) values ('${g}','${a}','X','bank')`)
 await login(a)
 await denied(`insert into transfers(group_id,from_account,to_account,amount,paid_on) values('${g}','${account}','${outside}',10,current_date)`)
 console.log('OK acesso, autoria, convite e isolamento')
 const tx=await add('transactions','account_id,description,amount,kind,competence,paid_on,state,shared,source_key',`'${account}','Teste',500,'expense',current_date,current_date,'posted',true,'1'`)
 await denied(`insert into transactions(group_id,account_id,description,amount,kind,competence,source_key) values('${g}','${account}','Repetido',500,'expense',current_date,'1')`)
 await db.exec(`insert into transaction_splits(group_id,transaction_id,participant,share) values ('${g}','${tx}','${a}',300),('${g}','${tx}','${b}',200)`)
 await denied('update transaction_splits set share=99',/Rateio inconsistente/)
 const card=await add('credit_cards','name,holder,base_limit,closing_day,due_day',"'Cartão','Titular',0,5,12")
 const inv=await add('card_invoices','card_id,closing_date,due_date',`'${card}',current_date,current_date+7`)
 await db.exec('begin')
 const purchase=await add('card_purchases','card_id,description,purchased_on,amount,installment_count',`'${card}','Compra',current_date,300,3`)
 for(let i=0;i<3;i++){
   const invoice=i===0?inv:await add('card_invoices','card_id,closing_date,due_date',`'${card}',current_date+${30*i},current_date+${30*i+7}`)
   await add('installments','card_id,purchase_id,invoice_id,position,amount',`'${card}','${purchase}','${invoice}',${i+1},100`)
 }
 await db.exec('commit')
 await denied('update installments set amount=101 where position=2',/Parcelas incompatíveis/)
 await denied('delete from installments where position=3',/Parcelas incompatíveis/)
 await denied(`insert into card_refunds(group_id,purchase_id,amount,refunded_on) values('${g}','${purchase}',301,current_date)`,/Estorno excede/)
 await add('invoice_payments','invoice_id,account_id,paid_on,amount',`'${inv}','${account}',current_date,100`)
 assert.equal(Number(await value('select sum(net_expenses) from monthly_activity')),800)
 const product=await value("select id from investment_products where name='Limite Garantido'")
 const investment=await add('investment_accounts','product_id,name,liquidity,opened_on',`'${product}','Teste','daily',current_date`)
 await add('investment_valuations','investment_id,as_of,estimated,confirmed',`'${investment}',current_date,2010,2000`)
 await add('investment_collaterals','investment_id,card_id,credit_limit_generated,committed_amount',`'${investment}','${card}',2000,1400`)
 assert.equal(Number(await value('select withdrawable_amount from collateral_availability')),600)
 await db.exec('update investment_collaterals set committed_amount=1000')
 assert.equal(Number(await value('select withdrawable_amount from collateral_availability')),1000)
 console.log('OK rateio, duplicidade, cartão e disponibilidade')
 const job=await add('employment_profiles','employer,contract_type,starts_on',"'Empresa','CLT','2024-01-01'")
 await add('vacation_periods','employment_id,starts_on,days',`'${job}','2026-12-16',20`)
 assert.equal(await value('select returns_on::text from vacation_periods'),'2027-01-05')
 const fg=await add('fgts_accounts','employment_id,name',`'${job}','FGTS'`)
 const snapshot=await add('fgts_balance_history','fgts_id,as_of,last_competence,confirmed',`'${fg}',current_date,current_date,8500`)
 for(const n of [100,1400,1500])await add('fgts_blocked_contracts','balance_id,contract_ref,blocked',`'${snapshot}','${n}',${n}`)
 assert.equal(Number(await value('select unblocked from fgts_availability')),5500)
 const project=await add('projects','name,kind,target',"'Casa','home',60000")
 await add('project_accounts','project_id,account_id,reserved',`'${project}','${account}',21000`)
 for(let i=0;i<5;i++)await add('project_milestones','project_id,name,completed_on',`'${project}','Etapa',${i<3?'current_date':'null'}`)
 await add('project_budgets','project_id,name,amount',`'${project}','Obras',2500`)
 await add('project_transactions','project_id,transaction_id',`'${project}','${tx}'`)
 assert.deepEqual(Object.values((await sql('select financial_pct,stages_pct,budget_pct from project_progress'))[0]).map(Number),[35,60,20])
 console.log('OK retorno de férias, bloqueios do FGTS e indicadores')
 await login(b)
 assert.equal(Number(await value('select sum(net_expenses) from monthly_activity')),800)
 assert.ok(Number(await value('select count(*) from audit_events'))>0)
 await denied('delete from audit_events')
 await login(a)
 await sql(`select revoke_group_member('${g}','${b}')`)
 for(const id of [b,c]){
   await login(id)
   for(const table of ['audit_events','monthly_activity','collateral_availability','fgts_availability','project_progress','transactions'])
     assert.equal(await value(`select count(*)::int from ${table} where group_id='${g}'`),0)
 }
 await db.exec('reset role; set role anon')
 await denied('select * from transactions')
 await denied("select create_financial_group('X')")
 console.log('OK auditoria, revogação, visões e acesso anônimo')
} catch(e) {
 console.error(e.message,e.detail,e.where,e.stack?.split('\n').filter(x=>x.includes('database.mjs')))
 process.exitCode=1
} finally {await db.close()}
