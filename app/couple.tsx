import { useState, useEffect } from "react";
import {
  Users,
  Mail,
  RefreshCw,
  CheckCircle2,
  LockKeyhole,
} from "lucide-react";
import { client, type Data } from "./finance";

type Invite = {
  invite_id: string;
  group_id: string;
  group_name: string;
  creator: string;
  email: string;
  expires_at: string;
  sent: boolean;
};
type Person = { id: string; display_name: string };
type Props = {
  data: Data;
  refresh: (id?: string) => Promise<void>;
  login: () => Promise<void>;
};
export default function Couple({ data, refresh, login }: Props) {
  const [members, setMembers] = useState<Person[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [email, setEmail] = useState("");
  const space = data.spaces?.find((s) => s.id === data.group);
  const owner = space?.created_by === data.user;
  const sent = invites.find((i) => i.sent && i.group_id === data.group);
  const received = invites.filter((i) => !i.sent);
  async function load() {
    if (!client || !space) return;
    setBusy(true);
    try {
      const [people, pending] = await Promise.all([
        client
          .from("group_members")
          .select("user_id,users(id,display_name)")
          .eq("group_id", space.id)
          .is("revoked_at", null),
        client.rpc("list_couple_invites"),
      ]);
      if (people.error || pending.error) throw Error();
      const current = people.data
        .map((m) => m.users)
        .flat()
        .filter(Boolean) as Person[];
      if (!current.some((m) => m.id === data.user)) {
        await refresh();
        return;
      }
      setMembers(current);
      setInvites(pending.data || []);
      setError("");
    } catch {
      setError(
        "Não foi possível consultar o grupo. Verifique a conexão e a migration 010.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, [data]);
  async function act(
    fn: string,
    params: Record<string, string | boolean>,
    message: string,
    confirmText?: string,
  ) {
    if (
      busy ||
      !client ||
      !space ||
      (confirmText && !window.confirm(confirmText))
    )
      return;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const result = await client.rpc(fn, params);
      if (result.error) throw result.error;
      if (params.accept === true) await refresh(result.data);
      else {
        setEmail("");
        await load();
        setStatus(message);
        await refresh(space.id);
      }
    } catch {
      await load();
      setError(
        "Não foi possível concluir. Confira se o endereço é diferente do seu e se o convite continua válido.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (!space)
    return (
      <section className="panel couple">
        <i className="tone0">
          <Users />
        </i>
        <h2>Finanças a dois</h2>
        <p>
          Na conta real, você pode convidar uma pessoa e acompanhar as finanças
          do casal. Cada pessoa usa seu próprio login. Os dados da demonstração
          ficam neste navegador.
        </p>
        <button className="primary" onClick={login}>
          Ir para o login
        </button>
      </section>
    );
  return (
    <div className="couple">
      <section className="panel">
        <header>
          <h2>Seu grupo</h2>
          <button disabled={busy} className="link" onClick={() => void load()}>
            <RefreshCw /> Atualizar
          </button>
        </header>
        {data.spaces!.length > 1 && (
          <label>
            Grupo ativo
            <select
              disabled={busy}
              value={space.id}
              onChange={(e) => void refresh(e.target.value)}
            >
              {data.spaces!.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.created_by === data.user
                    ? "Meu grupo"
                    : "Grupo compartilhado"}{" "}
                  · {s.name} · {s.id.slice(0, 6)}
                </option>
              ))}
            </select>
          </label>
        )}
        <p>
          <LockKeyhole size={16} /> Ambos podem consultar todos os dados deste
          grupo, inclusive os lançamentos individuais. Cada pessoa edita seus
          próprios registros. Os outros grupos continuam separados.
        </p>
        {members.map((m) => (
          <div className="row" key={m.id}>
            <i className="tone0">{m.display_name.slice(0, 1)}</i>
            <strong>
              {m.display_name}
              {m.id === data.user ? " (você)" : ""}
            </strong>
            {m.id === space.created_by ? (
              <small>Criador</small>
            ) : (
              owner && (
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() =>
                    act(
                      "revoke_group_member",
                      { g: space.id, target: m.id },
                      "Acesso removido.",
                      "Remover o acesso desta pessoa? Os registros dela continuarão neste grupo.",
                    )
                  }
                >
                  Remover acesso
                </button>
              )
            )}
          </div>
        ))}
      </section>
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {owner && members.length === 1 && (
        <section className="panel">
          <h2>Convidar uma pessoa</h2>
          {sent ? (
            <>
              <p>
                Convite pendente para <strong>{sent.email}</strong> até{" "}
                {new Date(sent.expires_at).toLocaleString("pt-BR")}.
              </p>
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  act(
                    "respond_couple_invite",
                    { invitation: sent.invite_id, accept: false },
                    "Convite cancelado.",
                  )
                }
              >
                Cancelar convite
              </button>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void act(
                  "invite_partner",
                  { g: space.id, address: email.trim() },
                  "Convite criado. A pessoa já pode aceitá-lo no Finelo.",
                  "Permitir que " +
                    email.trim() +
                    " veja todo o histórico financeiro deste grupo ao aceitar?",
                );
              }}
            >
              <p>
                O convite fica disponível por sete dias na aba Casal do Finelo.
                Peça à pessoa que entre com o e-mail confirmado abaixo. Não
                enviamos e-mail automático.
              </p>
              <label>
                E-mail da outra pessoa
                <input
                  required
                  maxLength={254}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nome@exemplo.com"
                />
              </label>
              <button className="primary" disabled={busy}>
                <Mail />
                Criar convite
              </button>
            </form>
          )}
        </section>
      )}
      <section className="panel">
        <h2>Convites recebidos</h2>
        {!received.length && (
          <p>{busy ? "Consultando…" : "Nenhum convite pendente."}</p>
        )}
        {received.map((i) => (
          <div key={i.invite_id}>
            <p>
              <strong>{i.creator}</strong> convidou você para o grupo{" "}
              <strong>{i.group_name}</strong>. Válido até{" "}
              {new Date(i.expires_at).toLocaleString("pt-BR")}.
            </p>
            <p>
              Ao aceitar, você entra nesse grupo sem transferir os dados do seu
              grupo atual.
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                act(
                  "respond_couple_invite",
                  { invitation: i.invite_id, accept: true },
                  "",
                )
              }
            >
              {" "}
              <CheckCircle2 />
              Aceitar convite
            </button>
            <button
              disabled={busy}
              onClick={() =>
                act(
                  "respond_couple_invite",
                  { invitation: i.invite_id, accept: false },
                  "Convite recusado.",
                )
              }
            >
              Recusar
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
