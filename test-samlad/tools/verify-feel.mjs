#!/usr/bin/env node
/* Presentation-layer verification for the audio / haptics / juice upgrade.
   This staging snapshot has no original npm test/lint/build pipeline; this script
   is the local stand-in: syntax, sim-core freeze, world themes, SFX cues, mute
   and reduced-motion contracts. */
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = join(root, "..");
const fails = [];
const ok = (cond, msg) => { if (!cond) fails.push(msg); else console.log("ok  " + msg); };

const SIM_HASH = "fab8c2507273a8028b7da7d3f183ff7b06ffbd2bfbfa10f55193df5be69fda80";
const simPath = join(root, "src/sim-core.js");
const simHash = createHash("sha256").update(readFileSync(simPath)).digest("hex");
ok(simHash === SIM_HASH, "test-samlad/src/sim-core.js unchanged (" + simHash.slice(0, 12) + ")");

const files = [
  "src/audio-glide.js", "src/gaps-haptics.js", "src/feel-juice.js",
  "src/boss.js", "src/game.js", "src/sim-core.js", "src/fartringar.js"
];
for (const f of files) {
  const r = spawnSync(process.execPath, ["--check", join(root, f)], { encoding: "utf8" });
  ok(r.status === 0, "syntax " + f + (r.status ? " :: " + r.stderr : ""));
}

const html = readFileSync(join(root, "index.html"), "utf8");
ok(html.includes('src/feel-juice.js'), "index.html loads feel-juice.js");
ok(html.includes('src/fartringar.js'), "index.html loads fartringar.js");
ok(html.includes("prefers-reduced-motion"), "index.html keeps prefers-reduced-motion rules");

const juice = readFileSync(join(root, "src/feel-juice.js"), "utf8");
ok(juice.includes("prefers-reduced-motion") || juice.includes("DW_reducedMotion"), "juice honours reduced motion");
ok(!juice.includes("SIMC.") && !juice.includes("Sim.boss") && !/\bPHYS\b/.test(juice), "juice never touches sim-core");

const haptics = readFileSync(join(root, "src/gaps-haptics.js"), "utf8");
ok(haptics.includes("hapticsOn"), "haptics respect the haptics setting");
ok(haptics.includes("muted"), "haptics respect mute");
ok(haptics.includes("navigator.vibrate"), "haptics use navigator.vibrate");
ok(haptics.includes("speedRing") && haptics.includes("bossHit") && haptics.includes("crash"), "haptics have differentiated patterns");

const game = readFileSync(join(root, "src/game.js"), "utf8");
ok(game.includes("visibilitychange") && game.includes("pagehide"), "audio lifecycle listens to visibilitychange/pagehide");
ok(game.includes("speedRing") && game.includes("bossEnter") && game.includes("goldCoin"), "game registers new SFX cues");
ok(game.includes("_why.game ? 0.28"), "pause ducks music");

const boss = readFileSync(join(root, "src/boss.js"), "utf8");
ok(boss.includes('AudioFX.setBossMode(true)'), "boss start enables boss music");
ok(boss.includes('AudioFX.play("bossEnter")'), "boss start plays entrance cue");

const rings = readFileSync(join(root, "src/fartringar.js"), "utf8");
ok(rings.includes('AudioFX.play("speedRing")'), "fartringar pickup plays the speed-ring cue");
ok(rings.includes('GapsHaptics.play("speedRing")'), "fartringar pickup uses the speed-ring haptic");
ok(rings.includes("FeelJuice.speedRing"), "fartringar pickup triggers speed-ring juice");
ok(!rings.includes("SIMC.") && !rings.includes("sim-core.js"), "fartringar never writes sim-core");

/* Load GlideAudio in a VM with a minimal window. */
const sandbox = { window: {}, console, Math, Float32Array, Map, WeakMap, URLSearchParams };
sandbox.window = sandbox;
sandbox.location = { search: "" };
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(root, "src/audio-glide.js"), "utf8"), sandbox);
const G = sandbox.GlideAudio;
ok(!!G, "GlideAudio exports");

const worlds = {
  meadow: ["meadow-classic", "forest-deep", "valley-highlands"],
  tropic: ["tropic-classic", "lagoon-paradise"],
  sunset: ["sunset-classic", "city-neon"],
  winter: ["winter-classic", "glacier-aurora", "rimewake"],
  magic: ["magic-classic", "space-deep", "arcane-nebula"]
};
const roots = new Set();
const motifs = new Set();
for (const [world, ids] of Object.entries(worlds)) {
  const sig = G.THEMES[G.WORLD_THEME[world]];
  ok(!!sig, world + " has a signature theme");
  ok(sig.rootHz > 400 && sig.motifNotes && sig.motifNotes.length === 4, world + " signature has root + 4-note motif");
  roots.add(sig.rootHz);
  motifs.add(sig.motifNotes.join(","));
  for (const id of ids) {
    const th = G.THEMES[id];
    ok(!!th, "theme " + id + " exists");
    ok(th.rootHz === sig.rootHz, id + " stays in the " + world + " root");
  }
}
ok(roots.size === 5, "five worlds use five distinct roots");
ok(motifs.size === 5, "five worlds use five distinct motifs");

const needCues = ["flap", "coin", "speedRing", "goldCoin", "silverCoin", "unlock", "fanfare",
  "bossEnter", "bossAttack", "bossHit", "bossDefeat", "hit", "fall", "gameOver", "click"];
for (const c of needCues) ok(typeof G.CUES[c] === "function", "SFX cue " + c);

ok(G.themeForWorld("meadow") === "meadow-classic", "themeForWorld meadow");
ok(G.themeForWorld("magic") === "magic-classic", "themeForWorld magic");
ok(G.WORLD_THEMES && G.WORLD_THEMES.winter === "winter-classic", "WORLD_THEMES alias is exported");
ok(G.CUES.bossEnter.length >= 0, "bossEnter is callable");

if (fails.length) {
  console.error("\nFAILED " + fails.length);
  for (const f of fails) console.error(" - " + f);
  process.exit(1);
}
console.log("\nAll feel checks passed.");
