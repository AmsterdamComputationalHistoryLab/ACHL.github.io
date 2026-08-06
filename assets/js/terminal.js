// Front-page terminal (see _includes/terminal.liquid).
//
// Updates are rendered inline from data Jekyll embeds in #terminal-data.
// Publications and people navigate to their normal pages.

(function () {
  const root = document.getElementById("terminal");
  const out = document.getElementById("terminal-out");
  const input = document.getElementById("terminal-input");
  const form = document.getElementById("terminal-form");
  const cursor = document.getElementById("terminal-cursor");
  const status = document.getElementById("terminal-status");
  const fallback = document.getElementById("terminal-fallback");
  const dataEl = document.getElementById("terminal-data");
  if (!root || !out || !input || !dataEl) return;

  let data;
  try {
    data = JSON.parse(dataEl.textContent);
  } catch (e) {
    return; // leave the fallback content in place
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The about copy lives in the page markdown; read it before hiding it.
  const aboutParas = Array.from(document.querySelectorAll("#terminal-about p"))
    .map((p) => p.textContent.trim())
    .filter(Boolean);

  fallback.hidden = true;
  root.classList.add("is-live");

  const STATUSES = [
    "Percolating",
    "Finagling",
    "Collating marginalia",
    "Disambiguating authors",
    "Tokenizing the archive",
    "Chasing a footnote",
    "Reconciling dates",
    "Deduplicating scans",
    "Cross-referencing ledgers",
    "Interrogating metadata",
    "Second-guessing the OCR",
  ];
  const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---- printing -------------------------------------------------------------

  function line(text, cls) {
    const el = document.createElement("div");
    el.className = "term-line" + (cls ? " " + cls : "");
    el.textContent = text == null ? "" : text;
    out.appendChild(el);
    return el;
  }

  function blank() {
    line("");
  }

  // parts: [text, className] pairs, so a single line can mix emphasis
  function richLine(parts) {
    const el = document.createElement("div");
    el.className = "term-line";
    parts.forEach(([text, cls]) => {
      const s = document.createElement("span");
      if (cls) s.className = cls;
      s.textContent = text;
      el.appendChild(s);
    });
    out.appendChild(el);
    return el;
  }

  function linkLine(text, href, cls) {
    const el = document.createElement("div");
    el.className = "term-line" + (cls ? " " + cls : "");
    const a = document.createElement("a");
    a.href = href;
    a.textContent = text;
    el.appendChild(a);
    out.appendChild(el);
    return el;
  }

  function echo(cmd) {
    const el = document.createElement("div");
    el.className = "term-line term-echo";
    const p = document.createElement("span");
    p.className = "term-user";
    p.textContent = "visitor@achl:~$";
    el.append(p, " " + cmd);
    out.appendChild(el);
  }

  function scrollDown() {
    const scroller = document.getElementById("terminal-scroll");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  // Wrap prose to a column so it reads like terminal output rather than a
  // single long line.
  function wrap(text, width) {
    const words = text.split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > width) {
        if (cur) lines.push(cur);
        cur = w;
      } else {
        cur = (cur ? cur + " " : "") + w;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  const COLS = () => (window.innerWidth < 700 ? 46 : 66);

  // ---- the status line ------------------------------------------------------
  //
  // Always running, whether or not a command is in flight: idle is when it is
  // most worth reading. Commands borrow it briefly, then it goes back to idle.

  let statusLabel = pick(STATUSES);
  let frame = 0;
  let idleTimer = null;

  function paintStatus() {
    if (!status) return;
    status.textContent = (reduceMotion ? "" : FRAMES[frame] + " ") + statusLabel + "…";
  }

  function newLabel() {
    let next = statusLabel;
    while (next === statusLabel && STATUSES.length > 1) next = pick(STATUSES);
    statusLabel = next;
    paintStatus();
  }

  function startStatus() {
    paintStatus();
    if (!reduceMotion) {
      setInterval(() => {
        frame = (frame + 1) % FRAMES.length;
        paintStatus();
      }, 90);
    }
    idleTimer = setInterval(newLabel, 3400);
  }

  // Hold a label for the duration of a command so the line reads as if it is
  // doing the work, then hand it back to the idle rotation.
  function working(done) {
    if (reduceMotion) {
      done();
      return;
    }
    clearInterval(idleTimer);
    newLabel();
    setTimeout(() => {
      done();
      scrollDown();
      idleTimer = setInterval(newLabel, 3400);
    }, 420 + Math.random() * 320);
  }

  // ---- commands -------------------------------------------------------------

  const COMMANDS = {
    help() {
      line("Available commands", "term-dim");
      blank();
      line("  about           what the lab does");
      line("  updates         list recent posts  (" + data.counts.updates + ")");
      line("  open <n>        read update number n");
      line("  publications    peer-reviewed work");
      line("  people          researchers and visitors  (" + data.counts.people + ")");
      line("  clear           clear the screen");
      blank();
      line("Tab completes, ↑/↓ recalls history.", "term-dim");
    },

    about() {
      aboutParas.forEach((p, i) => {
        if (i) blank();
        wrap(p, COLS()).forEach((l) => line(l));
      });
    },

    updates() {
      if (!data.news.length) {
        line("No updates yet.", "term-dim");
        return;
      }
      data.news.forEach((n, i) => {
        richLine([
          ["  [" + (i + 1) + "]  ", "term-dim"],
          [n.date + "  ", "term-dim"],
          [n.title, "term-strong"],
        ]);
      });
      blank();
      line("open <n> to read one.", "term-dim");
    },

    open(arg) {
      const n = parseInt(arg, 10);
      if (!n || n < 1 || n > data.news.length) {
        line("usage: open <n>   (1–" + data.news.length + ")", "term-err");
        return;
      }
      const item = data.news[n - 1];
      line(item.title, "term-strong");
      line(item.date, "term-dim");
      blank();
      const lines = wrap(item.body, COLS());
      const shown = lines.slice(0, 14);
      shown.forEach((l) => line(l));
      if (lines.length > shown.length) line("…", "term-dim");
      blank();
      linkLine("read the full post →", item.url);
    },

    publications() {
      line("Opening publications…", "term-dim");
      window.location.href = data.urls.publications;
    },

    people() {
      line("Opening people…", "term-dim");
      window.location.href = data.urls.people;
    },

    clear() {
      out.textContent = "";
    },
  };

  const NAMES = Object.keys(COMMANDS);

  function run(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;

    echo(trimmed);

    const [name, ...rest] = trimmed.split(/\s+/);
    const fn = COMMANDS[name.toLowerCase()];

    if (!fn) {
      line("command not found: " + name, "term-err");
      line("try: help", "term-dim");
      blank();
      scrollDown();
      return;
    }

    if (name.toLowerCase() === "clear") {
      fn();
      return;
    }

    working(() => {
      fn(rest.join(" "));
      blank();
      scrollDown();
    });
  }

  // ---- history + completion -------------------------------------------------

  const history = [];
  let histPos = -1;

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!history.length) return;
      histPos = histPos < 0 ? history.length - 1 : Math.max(0, histPos - 1);
      input.value = history[histPos];
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (histPos < 0) return;
      histPos++;
      if (histPos >= history.length) {
        histPos = -1;
        input.value = "";
      } else {
        input.value = history[histPos];
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      const partial = input.value.trim().toLowerCase();
      if (!partial) return;
      const hits = NAMES.filter((n) => n.indexOf(partial) === 0);
      if (hits.length === 1) {
        input.value = hits[0] + " ";
      } else if (hits.length > 1) {
        echo(input.value.trim());
        line(hits.join("   "), "term-dim");
        blank();
        scrollDown();
      }
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value;
    if (value.trim()) {
      history.push(value.trim());
      histPos = -1;
    }
    input.value = "";
    run(value);
  });

  // ---- focus ----------------------------------------------------------------

  function syncCursor() {
    if (cursor) cursor.classList.toggle("is-hidden", document.activeElement === input);
  }
  input.addEventListener("focus", syncCursor);
  input.addEventListener("blur", syncCursor);
  syncCursor();

  // Clicking anywhere in the terminal focuses the prompt, unless the visitor
  // is selecting text or following a link.
  root.addEventListener("mousedown", (e) => {
    if (e.target.tagName === "A") return;
    if (window.getSelection().toString()) return;
    if (e.target !== input) {
      e.preventDefault();
      input.focus();
    }
  });

  // ---- boot -----------------------------------------------------------------

  function boot() {
    startStatus();
    if (reduceMotion) {
      COMMANDS.help();
      blank();
      return;
    }
    setTimeout(() => {
      COMMANDS.help();
      blank();
      scrollDown();
    }, 700);
  }

  boot();
  if (window.matchMedia("(min-width: 700px)").matches) input.focus();
})();
