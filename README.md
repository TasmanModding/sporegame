# Tidal Cells

A microbe party game for one shared screen and up to eight phone controllers on the same Wi-Fi. Everyone designs their own microbe on their phone, then fights to grow in one big pond shown on the laptop or TV.

It is an original game with its own names, parts, art and sounds. It is **not a decompilation or port of Spore** and contains no Spore code or assets.

## Start the game

**Mac:** double-click `start-game.command` (the first time, right-click it and pick *Open*). **Windows:** double-click `start-game.cmd`. Or run `node server.mjs` in this folder. Node.js 20 or newer is needed. There are no npm packages to install.

1. Keep the terminal window open. Open **http://localhost:3000** on the computer. That is the big screen. *Full screen* is top right, and click once anywhere to turn on sound.
2. Phones join the same Wi-Fi and open the address shown on the big screen, for example `http://192.168.1.42:3000/play`. **Phones must not use localhost.**
3. Each player names their microbe, picks a color and body shape, attaches parts, and taps **Dive in**.

To test without a phone, click *Play on this computer*. That opens a controller tab you can drive with WASD or the arrow keys, Space to boost, and 1 to 3 for abilities.

If the computer asks whether Node.js may accept network connections, allow it on your private home network. If a phone cannot connect, make sure it uses the address shown, is on the same (non-guest) network, and that the router does not isolate wireless devices.

## How to play

### Species war

With one player the pond is a free swim. As soon as two or more players have dived in, a **species war** starts after a 10 second countdown:

- Everyone starts the round as a small Speck spread around the middle of the pond, with fresh DNA and upgrades.
- **There are no respawns.** When your leader cell dies, your biggest brood follower takes over. So hatching a brood is how you buy extra lives.
- When your last cell dies, your species is **extinct** and you watch the rest of the round on the big screen.
- **The last species alive wins the round.** Wins are counted next to each name.
- After four minutes a **toxic tide** starts closing in from the edges. It hurts more and more the longer the round goes, and you can't heal or hatch inside it, so every round ends.
- People who join during a round wait and jump in at the next one.

### Look editor

The phone editor has three tabs:

- **Look:** drag the dots around the body to sculpt it, or start from a preset (Round, Long, Wide, Arrow, Bean, Star). Pick a main color (or fine-tune it with the rainbow slider), a pattern (Spots, Stripes, Rings, Speckles, Two-tone) and its second color, and 1 to 3 eyes in three sizes.
- **Parts:** pick a diet, then tap a part and tap the body to attach it. Drag a part to move it around the body, or tap it to remove it.
- **Upgrades:** spend DNA on stackable upgrades.

Your brood copies your look, so a whole species shares one style on the big screen.

### Growing and fighting

- **Swim** with the joystick on the left half of your phone. **Boost** with the big button: you go much faster, but you shed mass behind you as food that others can eat.
- **Eat** to grow. A *Sieve Mouth* eats green algae. A *Fang Mouth* eats red meat and can **swallow any cell that is clearly smaller than you** (about 20% smaller). Having both makes you an omnivore that gets a bit less from each bite.
- **Fight.** Thorns hurt whatever they ram. Fangs bite whatever is in front of them. When a cell bursts it scatters meat everywhere.
- **Grow through six stages:** Speck, Wisp, Drifter, Lurker, Behemoth and Colossus. Each stage gives you one more part slot and unlocks new parts. Big cells slowly burn mass and swim slower, so the top spot is always up for grabs.
- **Evolve.** Eating earns DNA. Tap **EVOLVE** any time to open the editor and spend it. Your cell keeps drifting in the pond while you edit, so pick a quiet moment. Removing a part refunds half its cost.
- **Respawn.** If you are eaten you come back after three seconds as a Speck. Parts from bigger stages come off, and you get half their DNA back.
- **Upgrade.** In the editor's **Upgrades** tab, spend DNA on five stackable upgrades: Swim Speed, Bite Power, Toughness, Digestion and Brood Power. Each goes up to level 5, and each level costs more. You keep upgrades when you die, but a level only counts once you are big enough (a Speck uses level 1, a Wisp level 2, and so on).
- **Pick a diet** at the top of the editor: Grazer (algae), Hunter (meat and smaller cells) or Omnivore (both, but a bit less from each bite).
- **Raise a brood.** From the Wisp stage on, tap **Hatch** to spend DNA on a follower that copies your mouths and weapons and fights for you. You get one per stage after Speck, plus one per Brood Chamber. Switch them between **Guard** (stay close and defend you), **Hunt** (attack anything nearby they can handle) and **Forage** (gather food, which earns you DNA). If you die, your brood go feral.
- **Mutate.** Each time you reach a new stage you choose one of two mutations, such as Thick Membrane, Venom or Pack Leader. They last until you die.
- **Pond events** happen every minute or two: an algae bloom, meat rain, a swarm of tiny mites, or the **Abyssal Gulper**, a huge beast that everyone can gang up on. Everyone who hurt it shares a DNA prize based on how much damage they did.
- Wild microbes fill the pond. The fewer players there are, the more wild ones appear.

### Parts

| Part | Stage | What it does |
| --- | --- | --- |
| Sieve Mouth | Speck | Eat algae |
| Fang Mouth | Speck | Eat meat, swallow smaller cells, bite what is in front |
| Whiptail | Speck | Faster swimming |
| Cilia Fringe | Speck | Sharper turns and faster acceleration |
| Thorn | Speck | Hurts cells it rams; point it where you want to hit |
| Husk Plate | Wisp | Take 25% less damage, a little slower |
| Feeler | Wisp | Pulls nearby food toward you |
| Vacuole | Wisp | More health and faster healing |
| Pulse Jet ⚡ | Wisp | Button: sudden burst forward |
| Murk Gland ⚡ | Drifter | Button: cloud that slows everyone else |
| Zap Node ⚡ | Drifter | Button: electric pulse that hurts nearby cells |
| Bile Duct | Lurker | Boosting leaves a toxic trail |
| Budding Sac ⚡ | Lurker | Button: shed a decoy bud to escape hunters |
| Brood Chamber | Wisp | One more brood follower, and they hatch bigger |
| Barb Launcher ⚡ | Drifter | Button: fire a stinging barb straight ahead |
| Frenzy Gland ⚡ | Lurker | Button: your brood go wild for 6 seconds |

Where you attach a part matters. Mouths, fangs and thorns work in the direction they point, and the eyes mark the front.

## Development

```sh
npm start
npm test
```

- `game.mjs` is the whole simulation (no networking), so it is easy to test and tweak. Balance numbers live at the top of the file and in `public/parts.js`.
- `server.mjs` serves the pages and runs a 30 Hz authoritative simulation. Phones and the big screen talk to it over a small built-in WebSocket. Phones send joystick input about 30 times a second.
- `public/host.js` draws the big screen. The camera keeps every player in view. `public/controller.js` is the phone controller and part editor. `public/render.js` draws cells for both.
- Player tokens stay in each controller tab and never appear in what the big screen receives. Connections from other websites are refused.

`PORT` changes the listening port (default 3000). This version is meant for a trusted home network. Hosting it on the internet would need rooms, accounts and abuse controls.
