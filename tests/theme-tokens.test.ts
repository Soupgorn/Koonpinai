import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const styles = ["globals.css", "redesign.css"].map((file) => readFileSync(new URL(`../src/app/${file}`, import.meta.url), "utf8")).join("\n");
function tokens(selector: string) {
  const result: Record<string, string> = {};
  for (const block of styles.matchAll(new RegExp(`${selector.replace(".", "\\.")} \\{([^}]+)\\}`, "g")))
    for (const match of block[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) result[match[1]] = match[2].trim();
  for (const key of Object.keys(result)) {
    const alias = result[key].match(/^var\(--([\w-]+)\)$/)?.[1];
    if (alias) result[key] = result[alias];
  }
  return result;
}
function luminance(hex: string) {
  const c = hex
    .slice(1)
    .match(/../g)!
    .map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
for (const selector of [":root", ".dark"])
  test(`${selector} product status text and all six course identities meet AA contrast`, () => {
    const t = tokens(selector);
    const pairs = [
      ["link", "app-canvas"],
      ["muted-foreground", "app-canvas"],
      ["muted-foreground", "surface"],
      ["free", "free-bg"],
      ["class", "class-bg"],
      ["danger", "danger-bg"],
      ["danger-hover", "danger-bg"],
      ["status-neutral-foreground", "status-neutral"],
      ["primary-foreground", "primary"],
      ["primary-foreground", "primary-hover"],
      ...Array.from({ length: 6 }, (_, i) => [
        `course-${i}-text`,
        `course-${i}-bg`,
      ]),
    ];
    for (const [fg, bg] of pairs)
      assert.ok(
        contrast(t[fg], t[bg]) >= 4.5,
        `${fg}/${bg}: ${contrast(t[fg], t[bg]).toFixed(2)}`,
      );
    assert.ok(
      contrast(t["input-border"], t["app-canvas"]) >= 3,
      "Input outlines remain discernible",
    );
    assert.ok(
      contrast(t["input-border"], t.card) >= 3,
      "Input outlines remain discernible against cards",
    );
    assert.ok(
      contrast(t.focus, t["app-canvas"]) >= 3,
      "Keyboard focus remains discernible",
    );
  });

test("hybrid identity uses the approved canonical palettes", () => {
  const expected = {
    ":root": {
      background: "#f4f8ff", foreground: "#192d49", card: "#ffffff",
      primary: "#2865b7", "primary-foreground": "#ffffff", border: "#cfdeee",
      "course-0-bg": "#dde9f7", "course-1-bg": "#ddefeb", "course-2-bg": "#ebe7f6",
      "course-3-bg": "#f8edde", "course-4-bg": "#f6e6ec", "course-5-bg": "#e1eef2",
    },
    ".dark": {
      background: "#11151d", foreground: "#f0f4fa", card: "#1d2430",
      primary: "#a7bdf9", "primary-foreground": "#1a294b", border: "#414d60",
      "course-0-bg": "#2e3d59", "course-1-bg": "#28424a", "course-2-bg": "#3e3e58",
      "course-3-bg": "#474137", "course-4-bg": "#483949", "course-5-bg": "#314252",
    },
  };
  for (const [selector, palette] of Object.entries(expected)) {
    const actual = tokens(selector);
    for (const [key, value] of Object.entries(palette))
      assert.equal(actual[key]?.toLowerCase(), value, `${selector} --${key}`);
  }
});

test("all course identities retain their specified text and accent in both modes", () => {
  const triples: Record<string, string[][]> = {
    ":root": [["#dde9f7", "#23466e", "#386fad"], ["#ddefeb", "#21574a", "#348975"], ["#ebe7f6", "#4c3e6b", "#7862a9"], ["#f8edde", "#6f5024", "#af7e39"], ["#f6e6ec", "#6a3b4d", "#a75d79"], ["#e1eef2", "#2f535f", "#4a8296"]],
    ".dark": [["#2e3d59", "#b7c9eb", "#7d9ddb"], ["#28424a", "#acd3d0", "#68afa9"], ["#3e3e58", "#d5cbea", "#b2a0d9"], ["#474137", "#e5d0ae", "#d0aa6b"], ["#483949", "#e7c2cf", "#d48fa7"], ["#314252", "#bed3df", "#88afc4"]],
  };
  for (const [selector, courses] of Object.entries(triples)) {
    const t = tokens(selector);
    courses.forEach((values, index) => ["bg", "text", "accent"].forEach((part, i) =>
      assert.equal(t[`course-${index}-${part}`]?.toLowerCase(), values[i], `${selector} course ${index} ${part}`),
    ));
  }
});

test("design documentation and color metadata match canonical theme tokens", () => {
  const documentation = readFileSync(new URL("../docs/DESIGN.md", import.meta.url), "utf8");
  const colorSection = documentation.split("colors:\n")[1].split("\ntypography:")[0];
  const documented = Object.fromEntries(
    Array.from(colorSection.matchAll(/^  ([\w-]+): '(#[0-9a-f]{6})'$/gm), ([, name, value]) => [name, value]),
  );
  const metadata = JSON.parse(readFileSync(new URL("../.impeccable/design.json", import.meta.url), "utf8")) as {
    extensions: { colorMeta: Record<string, { canonical: string; tonalRamp: string[] }> };
  };
  assert.ok(Object.keys(documented).length >= 76, "documented palette is incomplete");
  assert.deepEqual(Object.keys(metadata.extensions.colorMeta).sort(), Object.keys(documented).sort());
  const light = tokens(":root");
  const dark = tokens(".dark");
  for (const [name, value] of Object.entries(documented)) {
    const isDark = name.startsWith("dark-");
    const tokenName = isDark ? name.slice(5) : name;
    assert.equal((isDark ? dark : light)[tokenName]?.toLowerCase(), value, `${name} CSS`);
    assert.equal(metadata.extensions.colorMeta[name].canonical, value, `${name} metadata`);
    assert.equal(metadata.extensions.colorMeta[name].tonalRamp.length, 8, `${name} tonal ramp`);
  }
});
