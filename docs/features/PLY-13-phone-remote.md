# PLY-13 — Phone remote

| | |
|---|---|
| **Phase** | Planned desktop work |
| **Status** | In progress, physical phone check pending |
| **Cost** | — while off, L while on |
| **Crates / areas** | Windows shell, player UI, Settings |
| **Depends on** | PLY-03, PLY-05 |
| **Related ADRs** | [0010](../adr/0010-phone-remote.md) |

## 1. Goal

Control playback from the sofa with the browser of a phone, without installing anything on it.

## 2. Behaviour

Settings › **Mando desde el móvil** has a switch, off on every launch. Turning it on opens a
port on one private IPv4 address of the computer and shows a QR code, the address and a
six-digit code. A list lets the viewer pick another network when there are several.

The code works once, for two minutes, and stops after five wrong attempts. Scanning the QR
code pairs the phone directly. The fragment of the address carries the code, so it never
reaches a server log, and the page removes it from the address bar.

The phone shows the title and the state. It can play, pause, mute, change the volume and move
to another channel or episode. Movies and episodes add ten-second jumps and a position bar.
Commands go through the same functions as the keyboard, so the desktop shows them on screen.

Settings lists the paired phones and can remove each one. Turning the switch off, closing the
application or choosing another network forgets them all. Nothing is saved on the computer.
The phone keeps its key in the browser until it is rejected.

## 3. API surface

| Kind | Name | Input | Output / payload |
|---|---|---|---|
| command | `remote_status` | | Address, networks, current code with its QR path, phones |
| command | `remote_start` | Address, optional | The same status |
| command | `remote_stop`, `remote_code` | | The same status |
| command | `remote_revoke` | Phone ID | The same status |
| command | `remote_playing` | What is playing, or null | |
| event | `remote` | | `changed`, or `command` with `action` and `value` |

Paired phones use `POST /browse` to search the current catalog and select titles from pages of 30 results. The desktop returns display labels and temporary tokens. Add-on selection stays on the desktop.

The phone uses `POST /pair`, `GET /state` and `POST /command`. The actions are `play`, `pause`,
`mute`, `volume`, `seek`, `jump`, `next` and `previous`.

## 4. Error states

| Situation | What the user sees | What the system does |
|---|---|---|
| No private network | A message in Settings | Opens nothing |
| Port 8790 in use | Another port in the QR code and the address | Asks Windows for a free one |
| Firewall blocks the phone | A hint below the code | Nothing. The viewer decides in Windows |
| Wrong or expired code | The reason, on the phone | Rejects it and, after five, drops the code |
| Access removed | The pairing form with the reason, on the phone | Answers 401 to every request |
| Command that does not apply, such as seeking a channel | The control is hidden or disabled | Answers 409 |
| Desktop closed or out of reach | "Sin conexión" on the phone, which keeps trying | |

## 5. Acceptance criteria

- [x] AC-1: The port is closed until the switch is on and after it is off. Rust test and real window.
- [x] AC-2: A code pairs one phone, expires and stops after five attempts. Rust test.
- [x] AC-3: Pause, jumps, position, volume, mute and channel changes work by touch. Edge with an
  emulated phone against the Windows build, through the loopback address.
- [x] AC-4: A removed phone gets 401 and returns to the pairing form. Rust test and real window.
- [x] AC-5: Closing the phone page leaves playback running, and opening it again reconnects.
- [x] AC-6: Requests from another site or host name are rejected. Rust test.
- [x] AC-7: The QR code contains the address and the code. Decoded from the drawing on screen.
- [ ] AC-8: Repeat AC-3 to AC-5 with a physical iPhone and Android phone over Wi-Fi.

## 6. Resource impact

Nothing runs while it is off. While on, one listener waits and each visible phone page asks for
the state once per second. A hidden page stops asking.

## 7. Out of scope

Sending credentials, control from outside the
local network and remembering phones between launches.

## 8. Open questions

- Whether viewers expect the remote to stay on between launches. That needs stored keys and a
  port that opens by itself.
