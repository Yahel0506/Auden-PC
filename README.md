<div align="center">

<br/>

<img src="desktop/build/auden-logo.png" alt="Auden app icon" width="200" />

# Auden Desktop

### Auden for Windows, macOS and Linux

<br/>

[![Latest release](https://img.shields.io/github/v/release/Yahel0506/Auden-PC?style=for-the-badge&labelColor=0d1117)](https://github.com/Yahel0506/Auden-PC/releases)
[![License](https://img.shields.io/github/license/Yahel0506/Auden-PC?style=for-the-badge&labelColor=0d1117)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/Yahel0506/Auden-PC/total?style=for-the-badge&labelColor=0d1117)](https://github.com/Yahel0506/Auden-PC/releases)

[**Features**](#features) · [**Download**](#download) · [**Build**](#build) · [**Credits**](#credits) · [**Disclaimer**](#disclaimer)

Looking for the phone app? It lives in **[Yahel0506/Auden](https://github.com/Yahel0506/Auden)**.

</div>

> [!IMPORTANT]
> Auden is not affiliated with, endorsed by, or connected to YouTube or Google in any way. Use it at your own discretion.

> [!NOTE]
> Auden Desktop is in **beta**. Expect rough edges.

---

<h2><a id="features"></a>Features</h2>

### Your library
- **Local files and own playlists,** no account needed. Likes, recents and lists are Auden's own; what your YouTube Music account has is brought in by hand.
- **Spotify transfer** of likes, playlists, albums and artists, with match review.
- **Offline downloads** with embedded tags and artwork.
- **Backups** that restore on the phone app, and the phone's restore here.

### Playback
- Search and play anything on YouTube Music.
- **Crossfade and Automix,** transitions on the beat.
- **Word-synced lyrics,** karaoke vocal slider and sleep timer.
- **Bit-Perfect output** on Windows.
- **Auden DJ, Auden Stats and Auden Rewind.**

### With your phone
- **Link Auden on Android** with a QR or a code, with no account: playlists, likes, followed artists, notes, pins and listening sync, end-to-end encrypted.
- **Auden Connect** to play on your other devices, and **Listen Together** with friends.

---

<h2><a id="download"></a>Download</h2>

Get the installer for your system from the [Releases](https://github.com/Yahel0506/Auden-PC/releases) page: `.exe` for Windows, `.dmg` for macOS, and AppImage, `.deb` or `.rpm` for Linux.

The builds are not code-signed yet, so Windows and macOS ask you to confirm the first launch.

---

<h2><a id="build"></a>Build</h2>

You need Node 22+ and pnpm. See [`desktop/README.md`](desktop/README.md) for how the app is put together.

```bash
corepack pnpm install
VITE_PARTY_SERVER_URL=https://… corepack pnpm --dir desktop dist
```

---

<h2><a id="credits"></a>Credits</h2>

Auden Desktop is a fork of [BitChord-PC](https://github.com/TeamBitChord/BitChord-PC), from [BitChord](https://github.com/kushagrasinghx/BitChord) by kushagrasinghx and its contributors.

---

<h2><a id="disclaimer"></a>Disclaimer & Legal Notice</h2>

Auden is an independent third-party audio player and client. It is **not** associated with Google LLC, YouTube Music, Spotify, Discord, Apple or any of their parent companies.

* **No media hosting:** Auden does not host, upload, or store copyrighted music. It plays your own files and streams from public or user-authenticated APIs.
* **Fair use:** This software is for personal research, educational and fair-use purposes. You are responsible for making sure your usage complies with your local copyright laws and the terms of the services you connect to.
* **Copyleft:** Auden is free software under the GPLv3. Any distribution must come with the Corresponding Source under the same license.

## License

Licensed under the **GNU General Public License v3.0 (GPLv3)**. See [LICENSE](LICENSE).
