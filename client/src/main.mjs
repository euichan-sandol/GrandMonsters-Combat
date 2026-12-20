import Phaser from "phaser";
import { Client, Callbacks } from "@colyseus/sdk";

// Default 640x360 (chosen 2026-12-20); `?size=480` selects the 480x270 comparison mode.
// `?size=640` still works and equals the default. Same 16:9 ratio.
const SIZE = new URLSearchParams(location.search).get("size") === "480"
  ? { width: 480, height: 270 }
  : { width: 640, height: 360 };

const SERVER_URL = `ws://${location.hostname || "127.0.0.1"}:2567`;
const DOT = Math.round(SIZE.width / 40); // dot edge in game pixels (12 @480, 16 @640)

class LobbyScene extends Phaser.Scene {
  constructor() {
    super("lobby");
    this.dots = new Map(); // sessionId -> Rectangle
    this.room = null;
  }

  create() {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(0x141a26);
    this.add.rectangle(width / 2, height / 2, width - 2, height - 2).setStrokeStyle(1, 0x2c3a55);

    const fontSize = `${Math.round(height / 22)}px`;
    this.status = this.add.text(4, 3, "connecting...", { fontFamily: "monospace", fontSize, color: "#9fb3d9" });
    this.count = this.add.text(width - 4, 3, "", { fontFamily: "monospace", fontSize, color: "#9fb3d9" }).setOrigin(1, 0);
    this.add.text(4, height - 3, `${width}x${height}  ■ me  ■ peer`, { fontFamily: "monospace", fontSize, color: "#6b7a99" }).setOrigin(0, 1);

    this.connect().catch((err) => this.setStatus(`error: ${err?.message ?? err}`, "#ff7b7b"));
  }

  setStatus(text, color = "#9fb3d9") {
    this.status.setText(text).setColor(color);
  }

  async connect() {
    const client = new Client(SERVER_URL);
    const room = await client.joinOrCreate("lobby");
    this.room = room;
    this.setStatus(`connected ${room.sessionId.slice(0, 5)}`, "#7bffa8");

    const cb = Callbacks.get(room);
    cb.onAdd("players", (player, sessionId) => {
      const mine = sessionId === room.sessionId;
      // me: bright yellow with white outline; peer: cyan.
      const dot = this.add.rectangle(0, 0, DOT, DOT, mine ? 0xffd84a : 0x4ad8ff);
      if (mine) dot.setStrokeStyle(1, 0xffffff);
      this.dots.set(sessionId, dot);
      const place = () => dot.setPosition(Math.round(player.x * this.scale.width), Math.round(player.y * this.scale.height));
      place();
      cb.onChange(player, place);
      this.updateCount();
    }, true);
    cb.onRemove("players", (_player, sessionId) => {
      this.dots.get(sessionId)?.destroy();
      this.dots.delete(sessionId);
      this.updateCount();
    });

    room.onLeave(() => {
      this.setStatus("disconnected", "#ff7b7b");
      for (const d of this.dots.values()) d.destroy();
      this.dots.clear();
      this.updateCount();
    });
    room.onError((code, message) => this.setStatus(`error ${code}: ${message ?? ""}`, "#ff7b7b"));
  }

  updateCount() {
    this.count.setText(`players ${this.dots.size}`);
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  pixelArt: true,
  backgroundColor: "#0b0e14",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: SIZE.width,
    height: SIZE.height,
  },
  scene: [LobbyScene],
});
