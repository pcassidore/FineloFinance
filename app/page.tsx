"use client";
import { expenses, suggestions, totalsFor, type Expense } from "./goal-links";
import { BudgetPanel } from "./budget-panel";
import { transfers } from "./transfers";
import { PeriodSwitch, YearTable } from "./year";
import { type Mode, totals } from "./periods";

import { useEffect, useState, useRef, type FormEvent } from "react";
import {
  bankAnalysis,
  matchPayments,
  cardAnalysis,
  isBillDebit,
} from "./reconciliation";
import Couple from "./couple";
import { Avatar, Profile, ThemeButton, useAppearance } from "./profile";
import {
  CalendarRange,
  CreditCard,
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Target,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Plus,
  Eye,
  EyeOff,
  ArrowDownLeft,
  ArrowUpRight,
  House,
  Plane,
  ShieldCheck,
  ShoppingCart,
  Car,
  Play,
  BriefcaseBusiness,
  Pill,
  Menu,
  X,
  ArrowRight,
  Users,
  Landmark,
} from "lucide-react";
import {
  client,
  loadData,
  sample,
  dateKey,
  shift,
  reais,
  balance,
  type Data,
} from "./finance";
import { Banking } from "./banking";
import "./banking.css";
import "./cards.css";
import { Cards } from "./cards";
import type { Batch } from "./statement";
import type { Route } from "./import-picker";

import { GoalForm } from "./goals";
const sections = [
  "Visão geral",
  "Movimentações",
  "Contas",
  "Metas",
  "Casal",
  "Meu perfil",
  "Cartões",
  "Planejamento",
];
const icons = [
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Target,
  Users,
  Users,
  CreditCard,
  CalendarRange,
];
const monthName = (key: string) =>
  new Date(key + "-01T12:00:00")
    .toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
    .replace(" de ", " ");
const storage = "finelo:demo:v1";
const hidden = "R$ •••••";
function Waves() {
  return (
    <svg
      className="waves"
      aria-hidden="true"
      viewBox="0 0 500 250"
      preserveAspectRatio="none"
    >
      {Array.from({ length: 28 }, (_, i) => (
        <path
          key={i}
          d={`M-40 ${220 + i * 3} Q135 ${290 - i * 6} 270 ${130 + i * 4} T550 ${32 + i * 6}`}
          fill="none"
          stroke="#66e8b5"
          strokeWidth="1.2"
          opacity={0.16 + i * 0.014}
        />
      ))}
    </svg>
  );
}
function Chart({
  data,
  month,
  masked,
}: {
  data: Data;
  month: string;
  masked: boolean;
}) {
  const [focus, setFocus] = useState(5);
  const points = Array.from({ length: 6 }, (_, i) => shift(month, i - 5));
  const nums = points.map((p) => balance(data, p));
  const step = Math.max(
    10000,
    Math.ceil((Math.max(...nums, 0) - Math.min(...nums, 0)) / 40000) * 10000,
  );
  const low = Math.floor(Math.min(0, ...nums) / step) * step;
  const high = Math.max(
    low + 4 * step,
    Math.ceil(Math.max(0, ...nums) / step) * step,
  );
  const y = (v: number) => 158 - (148 * (v - low)) / (high - low);
  let line = "M0 " + y(nums[0]);
  for (let i = 1; i < 6; i++)
    line +=
      " C" +
      (i * 100 - 50) +
      " " +
      y(nums[i - 1]) +
      " " +
      (i * 100 - 50) +
      " " +
      y(nums[i]) +
      " " +
      i * 100 +
      " " +
      y(nums[i]);
  return (
    <section className="panel chart">
      <header>
        <h2>Evolução do saldo</h2>
        <span className="muted">6 meses</span>
      </header>
      <div className="plot">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="gridline"
            style={{ top: (10 + 37 * i) / 1.65 + "%" }}
          >
            <small>
              {masked
                ? "•••"
                : ((high - ((high - low) * i) / 4) / 100).toLocaleString(
                    "pt-BR",
                    { notation: "compact" },
                  )}
            </small>
          </div>
        ))}
        <svg
          aria-hidden="true"
          viewBox="0 0 500 165"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#26c591" stopOpacity=".27" />
              <stop offset="1" stopColor="#26c591" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d={line + " L500 158 L0 158 Z"} fill="url(#fill)" />
          <path
            d={line}
            fill="none"
            stroke="#009970"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {points.map((p, i) => (
          <div className="point" key={p} style={{ left: i * 20 + "%" }}>
            <button
              aria-label={
                monthName(p) + " " + (masked ? hidden : reais(nums[i]))
              }
              className={i === focus ? "active" : ""}
              style={{ top: y(nums[i]) / 1.65 + "%" }}
              onFocus={() => setFocus(i)}
              onMouseEnter={() => setFocus(i)}
              onClick={() => setFocus(i)}
            >
              {focus === i && !masked && (
                <b
                  style={{
                    transform:
                      i === 5
                        ? "translateX(-85%)"
                        : i === 0
                          ? "translateX(-15%)"
                          : "translateX(-50%)",
                  }}
                >
                  {reais(nums[i])}
                </b>
              )}
            </button>
            <span>{monthName(p).slice(0, 3)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
export default function Home() {
  const appearance = useAppearance();
  const [revision, bump] = useState(0);
  const [data, setData] = useState<Data | null>(null),
    [busy, setBusy] = useState(true),
    [saving, setSaving] = useState(false);
  const [authMode, setMode] = useState("login"),
    [notice, setNotice] = useState(""),
    [show, setShow] = useState(false);
  const [joint, setJoint] = useState(false);
  const [mode, change] = useState<Mode>("month");
  function selectMonth(v: string) {
    setMonth(v);
    change("month");
  }
  const [tab, setTab] = useState(0),
    [month, setMonth] = useState(""),
    [masked, setMasked] = useState(false),
    [menu, setMenu] = useState(false);
  const [modal, setModal] = useState(""),
    [statement, setStatement] = useState("");
  const [pending, file] = useState<Batch>();
  const [fresh, setFresh] = useState<string[]>([]);
  const [suggestion, review] = useState<{ id: string; e: Expense }>();
  const [goalIndex, selectGoal] = useState(-1);
  const recovery = useRef(false);
  const today = dateKey();
  function demo() {
    setNotice("");
    let preview = sample();
    try {
      const saved = localStorage.getItem(storage);
      if (saved) preview = JSON.parse(saved);
    } catch {}
    setData(preview);
    setBusy(false);
  }
  const version = useRef(0);
  async function reload(group?: string) {
    const request = ++version.current;
    try {
      const loaded = await loadData(group);
      if (request !== version.current) return;
      setData(loaded);
      setNotice("");
    } catch {
      if (request !== version.current) return;
      setData(null);
      setNotice(
        "Não foi possível abrir o grupo. Confira a conexão e as migrations do Supabase.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setMonth(dateKey().slice(0, 7));
    if (!client) {
      demo();
      return;
    }
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        version.current++;
        setModal("");
        navigate(0);
        setMode("login");
        setData(null);
        setBusy(false);
      } else if (event === "PASSWORD_RECOVERY") {
        recovery.current = true;
        setData(null);
        setMode("reset");
        setBusy(false);
      } else if (event === "INITIAL_SESSION") {
        if (
          session &&
          !recovery.current &&
          !window.location.hash.includes("type=recovery")
        )
          setTimeout(() => {
            if (!recovery.current) void reload();
          }, 0);
        else setBusy(false);
      }
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!data || data.user === "demo") return;
    const refresh = () => {
      if (document.visibilityState === "visible" && !saving && !modal)
        void reload(data.group);
    };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [data?.group, data?.user, saving, modal]);

  function navigate(i: number) {
    change("month");
    file(undefined);
    setModal("");
    setTab(i);
    review(undefined);
    setFresh([]);
    setMenu(false);
    setStatement("");
    setNotice("");
  }
  async function exit() {
    if (data?.user !== "demo" && client) {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) {
        setNotice("Não foi possível sair. Tente de novo.");
        return;
      }
    }
    setData(null);
    setMode("login");
    setShow(false);
    navigate(0);
    setMonth(today.slice(0, 7));
    setMasked(false);
  }
  async function auth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email")).trim(),
      password = String(fields.get("password"));
    setSaving(true);
    setNotice("");
    try {
      if (authMode === "forgot") {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: location.origin,
        });
        if (error) throw error;
        setNotice("Se houver uma conta, você receberá um link por e-mail.");
        return;
      }
      if (authMode === "reset") {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        recovery.current = false;
      } else {
        const result =
          authMode === "register"
            ? await client.auth.signUp({
                email,
                password,
                options: {
                  data: { display_name: String(fields.get("name")).trim() },
                  emailRedirectTo: location.origin,
                },
              })
            : await client.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        if (!result.data.session) {
          setMode("login");
          setNotice("Confira seu e-mail para confirmar o cadastro.");
          return;
        }
      }
      setShow(false);
      await reload();
    } catch {
      setNotice(
        authMode === "login"
          ? "Não foi possível entrar. Confira seu e-mail e senha."
          : "Não foi possível concluir. Confira os dados e tente novamente.",
      );
    } finally {
      setSaving(false);
    }
  }
  if (busy)
    return (
      <main className="loading">
        <img src="/finelo.svg" width="170" alt="Carregando Finelo" />
      </main>
    );
  if (!data) {
    const login = authMode === "login",
      register = authMode === "register";
    const change = (s: string) => {
      setMode(s);
      setNotice("");
      setShow(false);
    };
    return (
      <div className="auth">
        <ThemeButton {...appearance} />
        <section className="cover">
          <img width="162" src="/finelo-escuro.svg" alt="Finelo" />
          <div>
            <h1>
              Suas finanças.
              <br />
              Seus planos.
              <br />
              <em>Tudo conectado.</em>
            </h1>
          </div>
          <Waves />
        </section>
        <form className="enter" onSubmit={auth} key={authMode}>
          <img
            className="mobileLogo"
            width="150"
            alt="Finelo"
            src="/finelo.svg"
          />
          <h1>
            {login
              ? "Boas-vindas de volta"
              : register
                ? "Crie sua conta"
                : authMode === "reset"
                  ? "Defina uma nova senha"
                  : "Recupere sua senha"}
          </h1>
          <p>
            {login
              ? "Entre para acompanhar suas finanças."
              : register
                ? "Organize sua vida financeira com o Finelo."
                : "Use o e-mail cadastrado no Finelo."}
          </p>
          {register && (
            <label>
              Nome
              <input
                name="name"
                autoComplete="name"
                required
                pattern=".*\S.*"
                placeholder="Seu nome"
              />
            </label>
          )}
          {authMode !== "reset" && (
            <label>
              E-mail
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="voce@exemplo.com"
              />
            </label>
          )}
          {authMode !== "forgot" && (
            <label>
              Senha
              <div className="password">
                <input
                  name="password"
                  autoComplete={login ? "current-password" : "new-password"}
                  required
                  type={show ? "text" : "password"}
                  minLength={login ? 1 : 8}
                  placeholder={login ? "Sua senha" : "Mínimo de 8 caracteres"}
                />
                <button
                  aria-label={show ? "Ocultar senha" : "Mostrar senha"}
                  type="button"
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
          )}
          {login && (
            <button
              type="button"
              className="link"
              onClick={() => change("forgot")}
            >
              Esqueci minha senha
            </button>
          )}
          {!client && (
            <p className="note">
              Modo local · Conecte o Supabase para usar contas reais.
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <button className="primary" disabled={!client || saving}>
            {saving
              ? "Aguarde…"
              : login
                ? "Entrar"
                : register
                  ? "Criar conta"
                  : authMode === "reset"
                    ? "Salvar senha"
                    : "Enviar link"}
            <ArrowRight />
          </button>
          <button
            className="link"
            type="button"
            onClick={() => change(login ? "register" : "login")}
          >
            {login ? "Criar uma conta" : "Voltar para o login"}
          </button>
          <button type="button" className="secondary" onClick={demo}>
            Explorar demonstração
          </button>
        </form>
      </div>
    );
  }

  const isDemo = data.user === "demo";
  const own = data.accounts.filter((a) => a.owner === data.user && !a.archived);
  const money = (n: number) => (masked ? hidden : reais(n));
  const movement = transfers(data);
  const list = data.entries
    .filter(
      (e) =>
        e.date.startsWith(month) &&
        !movement.ids.has(e.id) &&
        (!e.state || e.state === "posted"),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const filtered = list;
  const { net } = bankAnalysis(
    data.entries.filter((e) => !movement.ids.has(e.id)),
  );
  const period = mode === "month" ? month : month.slice(0, 4);
  const links = matchPayments(data);
  const cash = data.entries
    .filter(
      (e) => !movement.ids.has(e.id) && (!e.state || e.state === "posted"),
    )
    .map((e) => ({
      ...e,
      amount: net.get(e.id) ?? e.amount,
      linked: links.bank.has(e.id) ? -e.amount : 0,
    }));
  const { inflow: incoming, outflow: outgoing, linked } = totals(cash, period);
  const cards = cardAnalysis(data.lines || [], data.cardReview);
  const purchases = (data.lines || [])
    .filter((l) => l.due.startsWith(period))
    .reduce((n, l) => n - (cards.net.get(l.id) || 0), 0);
  const bills = cash
    .filter((e) => e.date.startsWith(period) && isBillDebit(e))
    .reduce((n, e) => n - e.amount, 0);
  const route: Route = (kind, batch) => {
    if (kind !== batch.kind) return;
    navigate(kind === "bank" ? 1 : 6);
    file(batch);
    setModal(
      kind === "card" ? "Importar fatura" : own.length ? "Importar" : "Conta",
    );
  };
  async function done(next: Data, period?: string, again = false) {
    if (
      pending &&
      !again &&
      period &&
      (modal === "Importar" || modal === "Importar fatura")
    ) {
      const old = new Set(
        [...data!.entries, ...(data!.lines || [])].map((e) => e.id),
      );
      setFresh([
        ...next.entries
          .filter((e) => !old.has(e.id) && e.source)
          .map((e) => "b:" + e.account + ":" + e.source),
        ...(next.lines || [])
          .filter((l) => !old.has(l.id) && l.source)
          .map((l) => "c:" + l.card + ":" + l.source),
      ]);
    }
    if (isDemo) {
      localStorage.setItem(storage, JSON.stringify(next));
      setData(next);
    } else await reload(next.group);
    if (period) selectMonth(period);
    bump((v) => v + 1);
    if (again) {
      setModal("Importar fatura");
      return;
    }
    if (modal === "Conta" && pending?.kind === "bank") {
      setModal("Importar");
      return;
    }
    file(undefined);
    setModal("");
  }
  function open(which: string) {
    file(undefined);
    selectGoal(-1);
    setNotice("");
    setModal(which);
  }
  const budget =
    tab === 7 || (tab === 0 && mode === "month") ? (
      <BudgetPanel
        key={data.group + month + tab}
        {...{ data, month, cash, money, done, masked }}
        shared={joint}
        scope={setJoint}
        net={cards.net}
        open={tab === 0 ? () => navigate(7) : undefined}
      />
    ) : null;
  const choices = expenses(data, cash, cards.net, isBillDebit);
  const proposed = fresh.length
    ? suggestions(data.goals, data.user, choices, new Set(fresh))
    : [];
  const available = new Map(choices.map((e) => [e.id, e.amount]));
  const displayGoals = data.goals.map((g) => {
    const view = g.owner && g.owner !== data.user ? undefined : available;
    let delta = 0,
      invalid = 0;
    const tasks = g.tasks?.map((t) => {
      const balance = totalsFor(t, view);
      invalid += balance.invalid;
      delta += balance.paid - totalsFor(t).paid;
      return { ...t, completed: balance.complete ? t.completed : "" };
    });
    return { ...g, tasks, current: g.current + delta, invalid };
  });
  const goals = (
    <section className="panel goals">
      <header>
        <h2>Metas</h2>
        {tab === 0 && (
          <button className="link" onClick={() => navigate(3)}>
            Ver todas <ArrowRight />
          </button>
        )}
      </header>
      {data.goals.length === 0 && (
        <button className="secondary" onClick={() => open("Meta")}>
          Criar primeira meta
        </button>
      )}
      {displayGoals.slice(0, tab === 0 ? 3 : undefined).map((g, i) => {
        const pct = Math.min(100, Math.floor((g.current * 100) / g.target)),
          Icon = [House, Plane, ShieldCheck][i] || Target;
        return (
          <div className="goal" key={i}>
            <i className={"tone" + (i % 3)}>
              <Icon />
            </i>
            <div>
              <header>
                <button
                  className="link goalName"
                  type="button"
                  onClick={() => {
                    selectGoal(i);
                    setModal("Meta");
                  }}
                >
                  {g.name}
                </button>
                <strong>{pct}%</strong>
              </header>
              <div className="track">
                <div
                  className={"bar" + (i % 3)}
                  style={{ width: Math.min(pct, 100) + "%" }}
                />
              </div>
              <small>
                {g.invalid > 0 && "Revise vínculos alterados ou estornados · "}
                {money(g.current)} de {money(g.target)}
                {g.deadline &&
                  " · Até " + g.deadline.split("-").reverse().join("/")}
                {!!g.tasks?.length &&
                  " · " +
                    g.tasks.filter((t) => t.completed).length +
                    "/" +
                    g.tasks.length +
                    " tarefas"}
              </small>
            </div>
          </div>
        );
      })}
    </section>
  );
  return (
    <div className="shell">
      {menu && (
        <button
          className="scrim"
          aria-label="Fechar"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={menu ? "visible" : ""}>
        <img width="142" src="/finelo.svg" alt="Finelo" />
        <small>Menu principal</small>
        {[0, 1, 6, 7, 2, 3, 4].map((i) => {
          const label = sections[i];
          const Icon = icons[i];
          return (
            <button
              key={label}
              className={tab === i ? "selected" : ""}
              onClick={() => navigate(i)}
            >
              <Icon />
              {label}
            </button>
          );
        })}
        <div className="user">
          <button
            className="profileLink"
            aria-label="Meu perfil"
            onClick={() => navigate(5)}
          >
            <Avatar name={data.name} photo={data.personal?.avatar} />
            <div>
              <strong>{data.name}</strong>
              <small>{data.personal?.pronouns || "Meu perfil"}</small>
            </div>
          </button>
          <button
            aria-label={isDemo ? "Ir para login" : "Sair"}
            title={isDemo ? "Ir para login" : "Sair"}
            onClick={exit}
          >
            <LogOut />
          </button>
        </div>
      </aside>
      <main className="work">
        <div className="top">
          <button
            className="hamb"
            aria-label="Menu"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <div className="greeting">
            Olá, <strong>{data.name.split(" ")[0]}</strong>
          </div>
          {!isDemo && (
            <button className="demo" onClick={() => navigate(4)}>
              <Users />
              {data.spaces?.find((g) => g.id === data.group)?.created_by ===
              data.user
                ? "Meu grupo"
                : "Grupo do casal"}
            </button>
          )}
          {isDemo && (
            <button className="demo" onClick={exit}>
              Demonstração · Entrar <ArrowRight />
            </button>
          )}
          <ThemeButton {...appearance} />
          <button
            className="eye"
            aria-label={masked ? "Mostrar valores" : "Ocultar valores"}
            onClick={() => setMasked(!masked)}
          >
            {masked ? <EyeOff /> : <Eye />}
          </button>
          <button
            aria-label="Abrir perfil"
            className="topAvatar"
            onClick={() => navigate(5)}
          >
            <Avatar name={data.name} photo={data.personal?.avatar} />
          </button>
        </div>
        <div className="content enter" key={tab}>
          <div className="heading">
            <h1>{sections[tab]}</h1>
            {(tab < 3 || tab === 6 || tab === 7) && (
              <div className="month">
                <button
                  aria-label={
                    mode === "month" ? "Mês anterior" : "Ano anterior"
                  }
                  onClick={() =>
                    setMonth(shift(month, mode === "month" ? -1 : -12))
                  }
                >
                  <ChevronLeft />
                </button>
                <span className="enter" key={month}>
                  {mode === "month" ? monthName(month) : month.slice(0, 4)}
                </span>
                <button
                  aria-label={mode === "month" ? "Próximo mês" : "Próximo ano"}
                  disabled={
                    tab !== 1 &&
                    tab !== 6 &&
                    tab !== 7 &&
                    period >= today.slice(0, period.length)
                  }
                  onClick={() =>
                    setMonth(shift(month, mode === "month" ? 1 : 12))
                  }
                >
                  <ChevronRight />
                </button>
              </div>
            )}
            {tab < 4 && (
              <button
                className="primary"
                onClick={() =>
                  open(
                    tab === 3
                      ? "Meta"
                      : tab === 2 || !own.length
                        ? "Conta"
                        : "Lançamento",
                  )
                }
              >
                <Plus />
                {tab === 3
                  ? "Nova meta"
                  : tab === 2 || !own.length
                    ? "Nova conta"
                    : "Novo lançamento"}
              </button>
            )}
          </div>
          {[0, 1, 6].includes(tab) && (
            <PeriodSwitch mode={mode} change={change} />
          )}
          {proposed.length > 0 && (
            <section className="panel goalMatches">
              <header>
                <h2>Vínculos sugeridos para metas</h2>
                <button className="link" onClick={() => setFresh([])}>
                  Ignorar sugestões
                </button>
              </header>
              <p>
                Importação salva. Revise cada sugestão antes de concluir a
                tarefa.
              </p>
              <div>
                {proposed.map(({ index, task, e, why }) => (
                  <article key={task.id + e.id}>
                    <strong>
                      {data.goals[index].name} · {task.name}
                    </strong>
                    <span>
                      {e.name} · {money(e.amount)} ·{" "}
                      {e.date.split("-").reverse().join("/")}
                    </span>
                    <small>
                      {e.label} · {why}
                    </small>
                    <button
                      className="link"
                      onClick={() => {
                        selectGoal(index);
                        review({ id: task.id, e });
                        setModal("Meta");
                      }}
                    >
                      Revisar vínculo
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}
          {notice && !modal && <p role="status">{notice}</p>}
          {tab === 0 && movement.pairs.some((p) => p.reason === "check") && (
            <button className="link" onClick={() => navigate(1)}>
              Há possíveis transferências entre suas contas. Revisar em
              Movimentações →
            </button>
          )}
          {tab === 0 && mode === "months" && (
            <section className="panel">
              <YearTable
                year={period}
                rows={cash}
                money={money}
                selectMonth={selectMonth}
                masked={masked}
              />
            </section>
          )}
          {tab === 0 && mode !== "months" && (
            <>
              <div className="summary">
                {["Saldo em contas", "Entradas", "Saídas"].map((label, i) => {
                  const Icon = [Wallet, ArrowDownLeft, ArrowUpRight][i];
                  return (
                    <section className={"panel total total" + i} key={label}>
                      {!i && <Waves />}
                      <div>
                        <i>
                          <Icon />
                        </i>
                        {label}
                      </div>
                      <b className="enter" key={month + revision}>
                        {money(
                          [
                            balance(
                              data,
                              mode === "year" ? period + "-12" : month,
                            ),
                            incoming,
                            outgoing,
                          ][i],
                        )}
                      </b>
                    </section>
                  );
                })}
              </div>
              {(bills > 0 || purchases !== 0) && (
                <section className="panel">
                  <header>
                    <h2>Consumo sem dupla contagem</h2>
                    <b>{money(outgoing - bills + purchases)}</b>
                  </header>
                  <p>
                    Saídas sem pagamentos de fatura · {money(outgoing - bills)}{" "}
                    · Compras líquidas no cartão · {money(purchases)}
                  </p>
                  <small>
                    Pagamentos de fatura nas saídas da conta · {money(bills)} ·
                    Conciliados com cartões · {money(linked)}. Pagamentos não
                    são receita nem nova compra.
                    {bills > linked && (
                      <>
                        {" "}
                        Há {money(bills - linked)} sem correspondência no
                        cartão. Se faltam faturas, o consumo pode estar
                        incompleto.
                      </>
                    )}
                  </small>
                </section>
              )}
              {budget}
              {mode === "year" ? (
                <section className="panel">
                  <YearTable
                    year={period}
                    rows={cash}
                    money={money}
                    selectMonth={selectMonth}
                    masked={masked}
                  />
                </section>
              ) : (
                <div className="middle">
                  <Chart
                    key={month + revision}
                    data={data}
                    masked={masked}
                    month={month}
                  />
                  {goals}
                </div>
              )}
            </>
          )}
          {tab === 4 && (
            <Couple
              key={data.group}
              data={data}
              refresh={reload}
              login={exit}
            />
          )}
          {tab === 5 && (
            <Profile
              key={data.user}
              data={data}
              appearance={appearance}
              onSave={async (name, personal) => {
                const next = { ...data, name, personal };
                if (isDemo) localStorage.setItem(storage, JSON.stringify(next));
                else {
                  const { error } = await client!.rpc("save_profile", {
                    display_label: name,
                    full_name: personal.fullName || "",
                    pronouns: personal.pronouns || "",
                    avatar: personal.avatar || null,
                  });
                  if (error) throw error;
                }
                version.current++;
                setData((current) =>
                  current?.user === next.user
                    ? { ...current, name, personal }
                    : current,
                );
              }}
            />
          )}
          {tab === 7 && budget}
          {tab === 3 && goals}
          {tab === 6 ? (
            <Cards
              mode={mode}
              selectMonth={selectMonth}
              key={"cards-" + data.group}
              onNuPay={(card) => {
                version.current++;
                setData((current) =>
                  current?.user === data.user && current.group === data.group
                    ? {
                        ...current,
                        cards: current.cards?.map((c) =>
                          c.id === card.id
                            ? { ...c, nuPayMerchants: card.nuPayMerchants }
                            : c,
                        ),
                      }
                    : current,
                );
              }}
              updateReview={(next) => {
                if (next.user === "demo")
                  localStorage.setItem(storage, JSON.stringify(next));
                version.current++;
                setData((current) =>
                  current?.user === next.user && current.group === next.group
                    ? {
                        ...current,
                        cardReview: next.cardReview,
                        cardHistory: next.cardHistory,
                      }
                    : current,
                );
              }}
              {...{ pending, route, data, money, month, modal, open, done }}
            />
          ) : (
            <Banking
              movement={movement}
              mode={mode}
              selectMonth={selectMonth}
              pending={pending}
              route={route}
              key={"banking-" + data.group + tab}
              {...{
                data,
                tab,
                month,
                money,
                modal,
                open,
                statement,
                setStatement,
              }}
              showAccount={(id) => {
                navigate(1);
                setStatement(id);
              }}
              done={done}
            />
          )}
          {tab === 0 && mode === "month" && (
            <section className="panel movements">
              <header>
                <h2>
                  {tab === 0 ? "Últimas movimentações" : "Lançamentos do mês"}
                </h2>
                {tab === 0 && (
                  <button className="link" onClick={() => navigate(1)}>
                    Ver todas <ArrowRight />
                  </button>
                )}
              </header>
              {!filtered.length && <p>Nenhuma movimentação encontrada.</p>}
              {filtered.slice(0, tab === 0 ? 5 : undefined).map((e) => {
                const Icon =
                  (
                    {
                      Alimentação: ShoppingCart,
                      Transporte: Car,
                      Lazer: Play,
                      Salário: BriefcaseBusiness,
                      Saúde: Pill,
                      Moradia: House,
                    } as Record<string, typeof House>
                  )[e.category] || Wallet;
                return (
                  <div key={e.id + revision} className="row">
                    <i
                      className={
                        e.amount > 0
                          ? "tone0"
                          : e.category === "Alimentação"
                            ? "tone3"
                            : "tone1"
                      }
                    >
                      <Icon />
                    </i>
                    <strong>
                      {e.name}
                      {e.shared && <Users aria-label="Compartilhado" />}
                    </strong>
                    <span>{e.category}</span>
                    <span>
                      {data.accounts.find((a) => a.id === e.account)?.name}
                    </span>
                    <small>
                      {e.date.slice(8)}/{e.date.slice(5, 7)}
                    </small>
                    <b className={e.amount > 0 ? "positive" : ""}>
                      {masked
                        ? hidden
                        : (e.amount > 0 ? "+ " : "− ") +
                          money(Math.abs(e.amount))}
                    </b>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      </main>
      {modal === "Meta" && (
        <GoalForm
          data={data}
          money={money}
          choices={choices}
          suggestion={suggestion}
          index={goalIndex}
          close={() => {
            review(undefined);
            setModal("");
          }}
          done={async (next) => {
            review(undefined);
            if (isDemo) {
              localStorage.setItem(storage, JSON.stringify(next));
              setData(next);
            } else await reload(data.group);
            bump((v) => v + 1);
            setModal("");
          }}
        />
      )}
    </div>
  );
}
