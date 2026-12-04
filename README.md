# Tidal Cells

A playable browser cell-stage game for a shared PC/TV screen and up to eight phone controllers on the same local network.

This is an original implementation inspired by cell-stage gameplay, **not a decompilation or port of Spore's executable**. It contains no Spore code or assets, and does not require Spore to be installed. It is an initial playable version, not a recreation of all of Spore's cell simulation or editor.

## Play on Windows

1. Double-click `start-game.cmd`. Node.js 20 or newer is required; Node 24 is already available on the development PC. No npm packages or downloads are needed.
2. Keep that terminal open and open **http://localhost:3000** in your PC's browser. This is the shared game screen. Full screen is available in the upper right.
3. Connect phones to the same Wi-Fi as the PC. Each phone opens one of the addresses shown on the main screen (for example, `http://192.168.1.42:3000/play`). **Do not use localhost on the phones.**
4. Give each cell a name, color, body shape and diet, then tap **Dive into the pond**.
5. Drag the joystick to swim. Hold **Burst** to dash when the three-second cooldown ends. Eat food to gain DNA and buy flagella, membrane and jaw upgrades.

For keyboard testing, use **Play on this computer** to open a controller in another tab. Use WASD or arrow keys and Space. Each new controller tab gets a separate cell; reloading that tab reconnects to its existing cell. Keep the main-screen tab visible on the TV or another window.

If Windows asks about Node.js network access, allow it on your **private home network** so phones can connect. If phones cannot connect, check that they use the displayed LAN address, that the devices are on the same non-guest network, and that the router does not isolate wireless clients. Multiple displayed addresses may include VPN or virtual adapters; use the address for your home network. No router port forwarding is needed.

## Gameplay

- Omnivores eat green plants, pink nutrients and smaller wild organisms.
- Herbivores eat plants and should avoid wild organisms.
- Carnivores eat nutrients and smaller wild organisms.
- Growth increases body size every 12 food points. Jaws let meat eaters consume larger organisms; a burst also helps them attack.
- Wild organisms can damage cells. Vitality recovers slowly, and food helps restore it. On death, the cell respawns and loses half its unspent DNA, retaining score and upgrades.
- Player cells coexist without attacking one another. The pond runs continuously without a win condition.
- Each upgrade has three levels costing 5, 10 and 15 DNA. Customization remains available while playing.
- Inputs stop automatically if the controller stops sending them. Disconnected cells are removed after two minutes. The game has no persistent save; stopping the server clears the pond.

## Development

```sh
npm start
npm test
```

Alternatively run `node server.mjs` and `node --test tests/game.test.mjs tests/server.test.mjs` directly. `PORT` changes the listening port (default 3000).

The server binds to `0.0.0.0` for LAN access. It runs a 20 Hz authoritative simulation, delivers snapshots through Server-Sent Events, and accepts authenticated player inputs through JSON HTTP requests. Browser Canvas renders the world and cell previews. Player bearer tokens are scoped to controller tabs and are never included in shared snapshots. All graphics, fonts and code work without external services or internet access once Node is installed.

## Scope and hosting

This version hosts on your PC and is intended for a trusted local network. The browser alone does not host the server: the terminal must stay open. No AirConsole account is needed. A publicly accessible click-to-host service would require deployment of a multiplayer backend, room isolation and additional abuse controls; this version has not been deployed online.

The original Spore installation is not modified. Nothing is automatically uploaded to GitHub.
