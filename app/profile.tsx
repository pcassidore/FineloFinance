import { useEffect, useRef, useState } from "react";
import {
  Sun,
  Moon,
  Monitor,
  Camera,
  Check,
  LockKeyhole,
  UserRound,
} from "lucide-react";
import type { Data, Personal } from "./finance";

const modes = [
  { id: "system", label: "Sistema", Icon: Monitor },
  { id: "light", label: "Claro", Icon: Sun },
  { id: "dark", label: "Escuro", Icon: Moon },
];
const storageKey = "finelo:theme";
export function useAppearance() {
  const [mode, update] = useState("system");
  useEffect(() => {
    function read() {
      try {
        const value = localStorage.getItem(storageKey);
        update(modes.find((m) => m.id === value)?.id || "system");
      } catch {}
    }
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, []);
  function choose(value: string) {
    update(value);
    try {
      localStorage.setItem(storageKey, value);
    } catch {}
  }
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    function sync() {
      document.documentElement.dataset.theme =
        mode === "system" ? (mq.matches ? "dark" : "light") : mode;
    }
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [mode]);
  return { mode, choose };
}
type Appearance = ReturnType<typeof useAppearance>;
export function ThemeButton({ mode, choose }: Appearance) {
  const index = modes.findIndex((m) => m.id === mode);
  const { Icon, label } = modes[index];
  const next = modes[(index + 1) % 3];
  const title = "Tema " + label + " · mudar para " + next.label;
  return (
    <button
      type="button"
      className="themeButton"
      title={title}
      aria-label={title}
      onClick={() => choose(next.id)}
    >
      <Icon />
    </button>
  );
}
export function Avatar({ name, photo }: { name: string; photo?: string }) {
  return (
    <span className="avatar">
      {photo ? (
        <img alt="" src={photo} />
      ) : (
        name.trim().slice(0, 1).toUpperCase() || <UserRound />
      )}
    </span>
  );
}
async function thumbnail(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error();
  const picture = await createImageBitmap(file);
  try {
    const side = Math.min(picture.width, picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ddf8ee";
    ctx.fillRect(0, 0, 256, 256);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      picture,
      (picture.width - side) / 2,
      (picture.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    const jpeg = canvas.toDataURL("image/jpeg", 0.86);
    if (jpeg.length > 160000) throw Error();
    return jpeg;
  } finally {
    picture.close();
  }
}
export function Profile({
  data,
  appearance,
  onSave,
}: {
  data: Data;
  appearance: Appearance;
  onSave: (name: string, personal: Personal) => Promise<void>;
}) {
  const [name, setName] = useState(data.name);
  const [personal, setPersonal] = useState<Personal>(data.personal || {});
  const [message, notify] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  function change(part: Personal) {
    setPersonal((p) => ({ ...p, ...part }));
    notify("");
  }
  const dirty =
    name !== data.name ||
    (["fullName", "avatar", "pronouns"] as const).some(
      (k) => (personal[k] || "") !== (data.personal?.[k] || ""),
    );
  async function upload(file: File) {
    setBusy(true);
    try {
      change({ avatar: await thumbnail(file) });
    } catch {
      notify("Escolha uma imagem JPG, PNG ou WebP válida de até 5 MB.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="profileGrid">
      <form
        className="panel profileForm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) {
            notify("Preencha seu nome de exibição.");
            return;
          }
          setBusy(true);
          const clean = {
            ...personal,
            fullName: personal.fullName?.trim(),
            pronouns: personal.pronouns?.trim(),
          };
          try {
            await onSave(name.trim(), clean);
            setPersonal(clean);
            setName(name.trim());
            notify("Perfil atualizado.");
          } catch {
            notify(
              "Não foi possível salvar. Confira a conexão e tente novamente.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>Dados pessoais</h2>
        <div className="upload">
          <Avatar name={name} photo={personal.avatar} />
          <div>
            <input
              hidden
              type="file"
              ref={input}
              accept="image/jpeg,image/png,image/webp"
              aria-label="Arquivo da foto"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
            <button
              className="link"
              disabled={busy}
              type="button"
              onClick={() => input.current?.click()}
            >
              <Camera />
              {personal.avatar ? "Trocar foto" : "Adicionar foto"}
            </button>
            {personal.avatar && (
              <button
                type="button"
                className="removePhoto"
                disabled={busy}
                onClick={() => change({ avatar: undefined })}
              >
                Remover
              </button>
            )}
            <small>JPG, PNG ou WebP de até 5 MB</small>
          </div>
        </div>
        <label>
          Nome de exibição
          <input
            autoComplete="nickname"
            maxLength={48}
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              notify("");
            }}
          />
        </label>
        <label>
          Nome completo
          <input
            autoComplete="name"
            placeholder="Seu nome completo"
            maxLength={100}
            value={personal.fullName || ""}
            onChange={(e) => change({ fullName: e.target.value })}
          />
        </label>
        <label>
          Pronomes
          <input
            list="pronounOptions"
            maxLength={40}
            value={personal.pronouns || ""}
            placeholder="Selecione ou escreva os seus"
            onChange={(e) => change({ pronouns: e.target.value })}
          />
        </label>
        <datalist id="pronounOptions">
          {["Ele/dele", "Ela/dela", "Elu/delu", "Prefiro não informar"].map(
            (v) => (
              <option key={v} value={v} />
            ),
          )}
        </datalist>
        {data.email && (
          <label>
            E-mail de acesso
            <input value={data.email} readOnly />
          </label>
        )}
        <small className="privacy">
          <LockKeyhole />
          {data.user === "demo"
            ? "Na demonstração, as alterações ficam apenas neste navegador."
            : "O grupo vê seu nome de exibição. Foto, nome completo e pronomes são privados."}
        </small>
        <footer>
          <button className="primary" disabled={busy || !dirty}>
            {busy ? "Aguarde…" : "Salvar alterações"}
          </button>
          {message && (
            <span
              role="status"
              className={message === "Perfil atualizado." ? "saved" : ""}
            >
              {message}
            </span>
          )}
        </footer>
      </form>
      <section className="panel appearance">
        <h2>Aparência</h2>
        <p>Escolha o tema para este navegador.</p>
        <div className="choices">
          {modes.map(({ id, Icon, label }) => (
            <button
              key={id}
              aria-pressed={appearance.mode === id}
              onClick={() => appearance.choose(id)}
            >
              <Icon />
              {label}
              {id === appearance.mode && <Check />}
            </button>
          ))}
        </div>
        <small>
          O modo Sistema acompanha as mudanças de tema do dispositivo.
        </small>
      </section>
    </div>
  );
}
