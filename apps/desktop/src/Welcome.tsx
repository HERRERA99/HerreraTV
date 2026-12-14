// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Link2,
  LockKeyhole,
  Server,
  Puzzle,
} from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import logo from '../../../assets/logo.svg';
import {
  addonCapabilities,
  api,
  message,
  sources,
  type Account,
  type AddonInfo,
  type SourceKind,
} from './api';

export function Brand() {
  return (
    <h1 aria-label="HerreraTV">
      <img alt="" src={logo} />
      Herrera<span>TV</span>
    </h1>
  );
}
const choices = [
  { kind: 'xtream', Icon: Server, caption: 'Servidor, usuario y contraseña' },
  { kind: 'url', Icon: Link2, caption: 'Enlace a una lista de canales' },
  { kind: 'stremio', Icon: Puzzle, caption: 'Catálogos, fichas, reproducción y subtítulos' },
  { kind: 'file', Icon: FileText, caption: 'Desde este equipo · M3U o M3U8' },
] as const;
export function Welcome({
  saved,
  cancel,
  editing,
}: {
  saved: (a: Account) => void;
  cancel?: () => void;
  editing?: Account;
}) {
  const [kind, select] = useState<SourceKind | null>(editing?.kind ?? null);
  const [name, setName] = useState(editing?.name ?? '');
  const [url, setUrl] = useState('');
  const [username, setUser] = useState('');
  const [password, setPass] = useState('');
  const [addon, preview] = useState<AddonInfo | null>(null);
  const [visible, show] = useState(false);
  const [busy, wait] = useState(false);
  const [error, setError] = useState('');
  function back() {
    if (!kind || editing) {
      cancel?.();
      return;
    }
    select(null);
    preview(null);
    setUrl('');
    setUser('');
    setPass('');
    show(false);
    setError('');
  }
  async function pick() {
    try {
      const file = await api.pick();
      if (file) {
        setUrl(file);
        setError('');
      }
    } catch {
      setError(message('file'));
    }
  }
  async function connect() {
    if (!kind || busy) return;
    if (!isTauri()) {
      setError('Abre HerreraTV en Windows para conectar una fuente.');
      return;
    }
    if (
      (!(kind === 'stremio' && !addon) && !name.trim()) ||
      !url.trim() ||
      (kind === 'xtream' && (!username.trim() || !password))
    ) {
      setError('Completa todos los campos.');
      return;
    }
    wait(true);
    setError('');
    try {
      if (kind === 'stremio' && !addon) {
        const info = await api.inspectAddon(url.trim());
        preview(info);
        if (!name.trim()) setName(info.name.slice(0, 80));
        wait(false);
        return;
      }
      saved(
        await api.connect(
          name.trim(),
          { kind, url: url.trim(), username: username.trim(), password },
          editing?.id,
        ),
      );
    } catch (e) {
      setError(message(e));
      wait(false);
    }
  }
  return (
    <main className="welcome">
      <Brand />
      <div className="intro">
        {(kind ?? cancel) && (
          <button className="back" onClick={back} disabled={busy}>
            <ArrowLeft size={17} />
            Volver
          </button>
        )}
        {!kind ? (
          <>
            <div className="eyebrow">TU BIBLIOTECA</div>
            <h2>{cancel ? 'Añade una fuente' : 'Bienvenido a HerreraTV'}</h2>
            <p>Conecta tu proveedor para ver tus canales, películas y series.</p>
            <div className="choices">
              {choices.map(({ kind: k, Icon, caption }) => (
                <button
                  key={k}
                  onClick={() => {
                    select(k);
                  }}
                >
                  <span className="badge">
                    <Icon />
                  </span>
                  <span>
                    {sources[k]}
                    <small>{caption}</small>
                  </span>
                  <ChevronRight size={20} />
                </button>
              ))}
            </div>
          </>
        ) : (
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              void connect();
            }}
          >
            <h2>{sources[kind]}</h2>
            {editing && (
              <p>
                Vuelve a introducir los datos. Solo sustituiremos la fuente si la conexión funciona.
              </p>
            )}
            <fieldset disabled={busy}>
              <label>
                Nombre de la fuente
                <input
                  autoFocus
                  required={kind !== 'stremio' || !!addon}
                  maxLength={80}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                  }}
                  placeholder="Mi televisión"
                />
              </label>
              {kind === 'file' ? (
                <button className="picker" type="button" onClick={() => void pick()}>
                  <FolderOpen />
                  <span>{url ? url.split(/[\\/]/).at(-1) : 'Seleccionar archivo'}</span>
                </button>
              ) : (
                <label>
                  {kind === 'stremio'
                    ? 'URL del manifiesto'
                    : kind === 'url'
                      ? 'URL de la lista'
                      : 'Dirección del servidor'}
                  <div className="secret">
                    <input
                      required
                      type={kind !== 'xtream' && !visible ? 'password' : 'text'}
                      spellCheck={false}
                      autoCapitalize="off"
                      value={url}
                      onChange={(e) => {
                        preview(null);
                        setUrl(e.target.value);
                      }}
                      placeholder={
                        kind === 'stremio'
                          ? 'https://ejemplo.com/manifest.json'
                          : kind === 'url'
                            ? 'https://ejemplo.com/lista.m3u'
                            : 'https://servidor.com:8443'
                      }
                    />
                    {kind !== 'xtream' && reveal()}
                  </div>
                </label>
              )}
              {kind === 'xtream' && (
                <>
                  <label>
                    Usuario
                    <input
                      required
                      spellCheck={false}
                      value={username}
                      onChange={(e) => {
                        setUser(e.target.value);
                      }}
                      placeholder="Usuario del proveedor"
                    />
                  </label>
                  <label>
                    Contraseña
                    <div className="secret">
                      <input
                        type={visible ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => {
                          setPass(e.target.value);
                        }}
                        placeholder="Contraseña del proveedor"
                      />
                      {reveal()}
                    </div>
                  </label>
                </>
              )}
              {kind !== 'file' && /^http:\/\//i.test(url.trim()) && (
                <small className="warning">
                  HTTP transmite los datos sin cifrar. Usa HTTPS si tu proveedor lo admite.
                </small>
              )}
              {addon && (
                <p role="status">
                  <strong>{addon.name}</strong>
                  <br />
                  {addonCapabilities(addon.resources)}
                </p>
              )}
              {error && <div role="alert">{error}</div>}
              <button type="submit" className="primary">
                {busy ? (
                  <>
                    <i className="spin" />
                    {kind === 'stremio' && !addon
                      ? 'Consultando manifiesto…'
                      : 'Importando catálogo…'}
                  </>
                ) : (
                  <>
                    {kind === 'stremio'
                      ? addon
                        ? 'Instalar addon'
                        : 'Revisar addon'
                      : 'Conectar y guardar'}
                    <ArrowRight size={19} />
                  </>
                )}
              </button>
            </fieldset>
          </form>
        )}
        <small className="privacy">
          <LockKeyhole size={15} />
          Credenciales protegidas en este equipo con Windows.
        </small>
      </div>
    </main>
  );
  function reveal() {
    return (
      <button
        type="button"
        aria-label={visible ? 'Ocultar' : 'Mostrar'}
        onClick={() => {
          show(!visible);
        }}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    );
  }
}
