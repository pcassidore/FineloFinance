"use client";
import { useEffect, useState, useRef, type FormEvent } from "react";
import Couple from "./couple";
import { Avatar, Profile, ThemeButton, useAppearance } from "./profile";
import {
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

const sections = [
  "Visão geral",
  "Movimentações",
  "Contas",
  "Metas",
  "Casal",
  "Meu perfil",
];
const icons = [LayoutDashboard, ArrowLeftRight, Wallet, Target, Users];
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
  const [mode, setMode] = useState("login"),
    [notice, setNotice] = useState(""),
    [show, setShow] = useState(false);
  const [tab, setTab] = useState(0),
    [month, setMonth] = useState(""),
    [masked, setMasked] = useState(false),
    [menu, setMenu] = useState(false);
  const [modal, setModal] = useState(""),
    [income, setIncome] = useState(false),
    [search, setSearch] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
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
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  function navigate(i: number) {
    setTab(i);
    setMenu(false);
    setSearch("");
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
      if (mode === "forgot") {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: location.origin,
        });
        if (error) throw error;
        setNotice("Se houver uma conta, você receberá um link por e-mail.");
        return;
      }
      if (mode === "reset") {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        recovery.current = false;
      } else {
        const result =
          mode === "register"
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
        mode === "login"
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
    const login = mode === "login",
      register = mode === "register";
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
        <form className="enter" onSubmit={auth} key={mode}>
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
                : mode === "reset"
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
          {mode !== "reset" && (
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
          {mode !== "forgot" && (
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
                  : mode === "reset"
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
  const own = data.accounts.filter((a) => a.owner === data.user);
  const money = (n: number) => (masked ? hidden : reais(n));
  const list = data.entries
    .filter((e) => e.date.startsWith(month) && !e.internal)
    .sort((a, b) => b.date.localeCompare(a.date));
  const filtered = list.filter((e) =>
    (e.name + " " + e.category).toLowerCase().includes(search.toLowerCase()),
  );
  const incoming = list.reduce((s, e) => s + Math.max(0, e.amount), 0),
    outgoing = list.reduce((s, e) => s - Math.min(0, e.amount), 0);
  function open(which: string) {
    setNotice("");
    setIncome(false);
    setModal(which);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    const form = new FormData(event.currentTarget);
    const get = (s: string) => String(form.get(s) || "").trim();
    const name = get("name"),
      amount = Math.round(Number(get("amount").replace(",", ".")) * 100);
    if (
      !name ||
      !Number.isSafeInteger(amount) ||
      (modal !== "Conta" && amount <= 0)
    ) {
      setNotice("Confira o nome e o valor informado.");
      return;
    }
    setSaving(true);
    setNotice("");
    const next = { ...data },
      group_id = data.group;
    const id = crypto.randomUUID();
    try {
      if (modal === "Conta") {
        if (isDemo)
          next.accounts = [
            ...data.accounts,
            { id, owner: data.user, name, opening: amount, date: today },
          ];
        else {
          const { error } = await client!.from("financial_accounts").insert({
            group_id,
            name,
            kind: "bank",
            opening_balance: amount / 100,
            opening_date: today,
          });
          if (error) throw error;
        }
      } else if (modal === "Meta") {
        if (isDemo)
          next.goals = [...data.goals, { name, target: amount, current: 0 }];
        else {
          const { error } = await client!
            .from("projects")
            .insert({ group_id, name, kind: "custom", target: amount / 100 });
          if (error) throw error;
        }
      } else {
        const account = get("account"),
          date = get("date"),
          category = get("category"),
          shared = !!get("shared");
        if (date < own.find((a) => a.id === account)!.date) {
          setNotice("Use uma data a partir da abertura da conta.");
          return;
        }
        if (isDemo)
          next.entries = [
            {
              id,
              name,
              amount: income ? amount : -amount,
              date,
              category: data.categories[category],
              account,
              shared,
            },
            ...data.entries,
          ];
        else {
          const { error } = await client!.from("transactions").insert({
            group_id,
            account_id: account,
            description: name,
            amount: amount / 100,
            kind: income ? "income" : "expense",
            category_id: category || null,
            paid_on: date,
            competence: date,
            state: "posted",
            shared,
          });
          if (error) throw error;
        }
        setMonth(date.slice(0, 7));
        setSearch("");
      }
      if (isDemo) {
        localStorage.setItem(storage, JSON.stringify(next));
        setData(next);
      } else await reload();
      bump((v) => v + 1);
      setModal("");
    } catch {
      setNotice("Não foi possível salvar. Confira a conexão e os dados.");
    } finally {
      setSaving(false);
    }
  }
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
      {data.goals.slice(0, tab === 0 ? 3 : undefined).map((g, i) => {
        const pct = Math.round((g.current / g.target) * 100),
          Icon = [House, Plane, ShieldCheck][i] || Target;
        return (
          <div className="goal" key={i}>
            <i className={"tone" + (i % 3)}>
              <Icon />
            </i>
            <div>
              <header>
                <strong>{g.name}</strong>
                <strong>{pct}%</strong>
              </header>
              <div className="track">
                <div
                  className={"bar" + (i % 3)}
                  style={{ width: Math.min(pct, 100) + "%" }}
                />
              </div>
              <small>
                {money(g.current)} de {money(g.target)}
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
        {sections.slice(0, 5).map((label, i) => {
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
            {tab < 3 && (
              <div className="month">
                <button
                  aria-label="Mês anterior"
                  onClick={() => setMonth(shift(month, -1))}
                >
                  <ChevronLeft />
                </button>
                <span className="enter" key={month}>
                  {monthName(month)}
                </span>
                <button
                  aria-label="Próximo mês"
                  disabled={month >= today.slice(0, 7)}
                  onClick={() => setMonth(shift(month, 1))}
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
          {notice && !modal && <p role="status">{notice}</p>}
          {tab === 0 && (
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
                        {money([balance(data, month), incoming, outgoing][i])}
                      </b>
                    </section>
                  );
                })}
              </div>
              <div className="middle">
                <Chart
                  key={month + revision}
                  data={data}
                  masked={masked}
                  month={month}
                />
                {goals}
              </div>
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
          {tab === 3 && goals}
          {tab === 2 && (
            <section className="panel">
              <header>
                <h2>Saldo em contas</h2>
                <b>{money(balance(data, month))}</b>
              </header>
              {!data.accounts.length && <p>Nenhuma conta cadastrada.</p>}
              {data.accounts.map((a) => (
                <div className="row" key={month + a.id}>
                  <i className="tone0">
                    <Landmark />
                  </i>
                  <strong>{a.name}</strong>
                  <b>{money(balance(data, month, a.id))}</b>
                </div>
              ))}
            </section>
          )}
          {tab < 2 && (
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
              {tab === 1 && (
                <input
                  type="search"
                  aria-label="Buscar"
                  placeholder="Buscar descrição ou categoria"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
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
      <dialog ref={dialog} onCancel={() => setModal("")} aria-label={modal}>
        {modal && (
          <form onSubmit={save}>
            <header>
              <h2>
                {modal === "Lançamento"
                  ? "Novo lançamento"
                  : "Nova " + modal.toLowerCase()}
              </h2>
              <button
                type="button"
                aria-label="Fechar"
                onClick={() => setModal("")}
              >
                <X />
              </button>
            </header>
            {modal === "Lançamento" && (
              <div className="switch">
                {["Despesa", "Receita"].map((text, i) => (
                  <button
                    key={i}
                    type="button"
                    className={income === !!i ? "selected" : ""}
                    onClick={() => setIncome(!!i)}
                  >
                    {text}
                  </button>
                ))}
              </div>
            )}
            <label>
              {modal === "Lançamento" ? "Descrição" : "Nome"}
              <input name="name" required maxLength={90} />
            </label>
            <label>
              {modal === "Conta"
                ? "Saldo inicial"
                : modal === "Meta"
                  ? "Objetivo"
                  : "Valor"}{" "}
              (R$)
              <input
                inputMode="decimal"
                name="amount"
                required
                pattern={
                  modal === "Conta"
                    ? "-?[0-9]+([.,][0-9]{1,2})?"
                    : "[0-9]+([.,][0-9]{1,2})?"
                }
                placeholder="0,00"
              />
            </label>
            {modal === "Lançamento" && (
              <>
                <label>
                  Conta
                  <select name="account">
                    {own.map((a) => (
                      <option value={a.id} key={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Categoria
                  <select name="category">
                    {Object.entries(data.categories).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Data
                  <input
                    type="date"
                    name="date"
                    required
                    max={today}
                    defaultValue={
                      month === today.slice(0, 7) ? today : month + "-01"
                    }
                  />
                </label>
                <label className="check">
                  <input name="shared" type="checkbox" />
                  Lançamento compartilhado
                </label>
              </>
            )}
            {notice && <span role="status">{notice}</span>}
            <button className="primary" disabled={saving}>
              {saving ? "Salvando…" : "Salvar"}
            </button>
          </form>
        )}
      </dialog>
    </div>
  );
}
