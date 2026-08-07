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

  // A phone: the on-screen keyboard covers half the viewport and there is no
  // Tab key, so the terminal is driven by tapping rather than typing.
  const tapFirst = window.matchMedia("(max-width: 576px), (pointer: coarse)").matches;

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

  // parts: [text, className, href?] — a line can mix emphasis, and any part
  // can be a link
  function richLine(parts) {
    const el = document.createElement("div");
    el.className = "term-line";
    parts.forEach(([text, cls, href]) => {
      const s = document.createElement(href ? "a" : "span");
      if (href) {
        s.href = href;
        if (/^https?:/i.test(href)) {
          s.rel = "external noopener";
          s.target = "_blank";
        }
      }
      if (cls) s.className = cls;
      s.textContent = text;
      el.appendChild(s);
    });
    out.appendChild(el);
    return el;
  }

  // A printed line that runs a command when tapped. Needed wherever output
  // offers a choice: with the prompt hidden on a phone, a list you can only
  // respond to by typing is a dead end.
  function choiceLine(label, cmd, note) {
    const el = document.createElement("div");
    el.className = "term-line";
    el.appendChild(document.createTextNode("  "));

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "term-choice";
    btn.textContent = label;
    btn.addEventListener("click", () => {
      history.push(cmd);
      histPos = -1;
      run(cmd);
    });
    el.appendChild(btn);

    if (note) {
      const s = document.createElement("span");
      s.className = "term-faint";
      s.textContent = "  " + note;
      el.appendChild(s);
    }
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

  // Measure the real character width rather than guessing: a wrap width that
  // overshoots makes the browser re-wrap, which breaks the hanging indents.
  let colsCache = null;
  function COLS() {
    if (colsCache) return colsCache;
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    probe.textContent = "0".repeat(50);
    out.appendChild(probe);
    const charWidth = probe.getBoundingClientRect().width / 50;
    probe.remove();
    const avail = out.getBoundingClientRect().width;
    colsCache = charWidth > 0 ? Math.max(24, Math.floor(avail / charWidth) - 1) : 60;
    return colsCache;
  }

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      colsCache = null;
    }, 150);
  });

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

  // ---- themes ---------------------------------------------------------------
  // The palettes live in CSS custom properties; this only flips the attribute
  // they hang off, and remembers the choice.

  // name -> the data-term-theme value. The default carries null (no attribute),
  // so membership is tested with `in` — a falsy value is still a real theme.
  const THEMES = { achl: null, dracula: "dracula", phosphor: "phosphor" };
  const THEME_KEY = "achl-terminal-theme";

  function currentTheme() {
    const attr = document.body.getAttribute("data-term-theme");
    for (const name in THEMES) if (THEMES[name] === attr) return name;
    return "achl";
  }

  function setTheme(name) {
    const value = THEMES[name];
    if (value == null) document.body.removeAttribute("data-term-theme");
    else document.body.setAttribute("data-term-theme", value);
    try {
      localStorage.setItem(THEME_KEY, name);
    } catch (e) {
      /* private browsing: the choice just will not persist */
    }
  }

  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved && saved in THEMES) setTheme(saved);
  } catch (e) {
    /* no storage available */
  }

  // One list, used for both the typed `help` output and the tap menu, so the
  // two cannot drift apart.
  const HELP_ROWS = () => [
    ["about", "what the lab does", null],
    ["updates [n]", "list every post, or just the last n", data.counts.updates],
    ["open <n>", "read post number n", null],
    ["publications", "a selection of the lab's work", null],
    ["people", "researchers and visitors", data.counts.people],
    ["theme [name]", "switch colour scheme", null],
    ["clear", "clear the screen", null],
  ];

  const COMMANDS = {
    help() {
      line("Available commands", "term-dim");
      blank();
      const rows = HELP_ROWS();
      const width = Math.max(...rows.map((r) => r[0].length)) + 4;
      const longest = Math.max(...rows.map((r) => r[1].length));
      // Two columns only if they genuinely fit; otherwise the browser re-wraps
      // and the alignment the padding buys is lost anyway.
      const twoColumn = COLS() >= width + longest + 8;

      rows.forEach(([name, desc, count]) => {
        const tail = count != null ? "  (" + count + ")" : "";
        if (twoColumn) {
          const parts = [
            ["  ", null],
            [name.padEnd(width), "term-cmd"],
            [desc, "term-dim"],
          ];
          if (tail) parts.push([tail, "term-faint"]);
          richLine(parts);
        } else {
          richLine([["  ", null], [name, "term-cmd"]]);
          const lines = wrap(desc + tail, COLS() - 6);
          lines.forEach((l) => richLine([["      ", null], [l, "term-dim"]]));
        }
      });
      blank();
      line("Tab completes, ↑/↓ recalls history.", "term-dim");
    },

    about() {
      aboutParas.forEach((p, i) => {
        if (i) blank();
        wrap(p, COLS()).forEach((l) => line(l));
      });
    },

    updates(arg) {
      if (!data.news.length) {
        line("No updates yet.", "term-dim");
        return;
      }

      // `updates` lists everything; `updates 10` lists the ten most recent.
      // Numbering still matches `open <n>`, since the newest post is always 1.
      let list = data.news;
      if (arg && arg.trim()) {
        const want = parseInt(arg, 10);
        if (!want || want < 1) {
          line("usage: updates [n]   (n = how many of the most recent)", "term-err");
          return;
        }
        list = data.news.slice(0, want);
      }

      const cols = COLS();
      list.forEach((n, i) => {
        const tag = "  [" + (i + 1) + "]  ";

        // On a narrow screen the date and title will not share a line, so the
        // title moves under it rather than being re-wrapped by the browser.
        if (cols < 58) {
          richLine([[tag, "term-dim"], [n.date, "term-dim"]]);
          wrap(n.title, cols - 6).forEach((l) =>
            richLine([["      ", null], [l, "term-strong"]]),
          );
          return;
        }

        const prefix = tag + n.date + "  ";
        const titleLines = wrap(n.title, cols - prefix.length);
        richLine([[prefix, "term-dim"], [titleLines[0], "term-strong"]]);
        titleLines.slice(1).forEach((l) =>
          richLine([[" ".repeat(prefix.length), null], [l, "term-strong"]]),
        );
      });
      blank();
      if (list.length < data.news.length) {
        richLine([
          ["showing " + list.length + " of " + data.news.length + " — ", "term-dim"],
          ["updates", "term-cmd"],
          [" for all", "term-dim"],
        ]);
      }
      richLine([["open <n>", "term-cmd"], [" to read one.", "term-dim"]]);
    },

    open(arg) {
      const n = parseInt(arg, 10);
      if (!n || n < 1 || n > data.news.length) {
        line("usage: open <n>   (1–" + data.news.length + ")", "term-err");
        return;
      }
      const item = data.news[n - 1];
      wrap(item.title, COLS()).forEach((l) => line(l, "term-strong"));
      line(item.date, "term-dim");

      // Byline directly under the title. Names flow across the line and wrap
      // onto the next, rather than each taking a line of its own.
      if (item.authors && item.authors.length) {
        const cols = COLS();
        const SEP = " · ";
        let parts = [];
        let width = 0;

        const flush = () => {
          if (parts.length) richLine(parts);
          parts = [];
          width = 0;
        };

        item.authors.forEach((a, i) => {
          const label = a.name + (a.affiliation ? " (" + a.affiliation + ")" : "");
          const needed = (i ? SEP.length : 0) + label.length;
          if (width && width + needed > cols) flush();
          if (parts.length) {
            parts.push([SEP, "term-faint"]);
            width += SEP.length;
          }
          parts.push([label, "term-cmd"]);
          width += label.length;
        });
        flush();
      }

      blank();

      // The post is rendered by Jekyll, images and all, so it is shown whole
      // rather than truncated with a link off to the old page.
      const post = document.createElement("div");
      post.className = "term-post";
      post.innerHTML = item.html;
      out.appendChild(post);
    },

    publications() {
      if (!data.publicationsHtml) {
        line("No publications listed yet.", "term-dim");
        return;
      }
      const box = document.createElement("div");
      box.className = "term-pubs";
      box.innerHTML = data.publicationsHtml;
      out.appendChild(box);
    },

    people() {
      if (!data.people || !data.people.length) {
        line("No one listed yet.", "term-dim");
        return;
      }
      const cols = COLS();
      const named = data.people.map((g) => g.members.filter((m) => m.name));
      const widest = Math.max(...named.flat().map((m) => m.name.length));
      const nameCol = widest + 4;

      // Two columns only where the description still has room to breathe;
      // otherwise the description sits under the name.
      const inline = cols - nameCol - 2 >= 24;

      // "2023" for a single year, "2019–2025" for a span, "since 2024" if only
      // a start is known. Someone with an `until` has moved on, so nobody has
      // to be re-filed into a "former members" group by hand.
      const span = (m) => {
        const f = String(m.from || "").trim();
        const u = String(m.until || "").trim();
        if (f && u) return f === u ? f : f + "–" + u;
        if (u) return "until " + u;
        if (f) return "since " + f;
        return "";
      };

      data.people.forEach((group, gi) => {
        if (gi) blank();
        line(group.role, "term-dim");

        // current members first, past members after, each keeping their order
        const ordered = [
          ...group.members.filter((m) => !m.until),
          ...group.members.filter((m) => m.until),
        ];

        ordered.forEach((m) => {
          if (!m.name) return;
          // Orange means "you can act on this", so only linked names get it.
          const nameClass = m.url ? "term-cmd" : "term-strong";
          const years = span(m);
          const tail = m.description
            ? m.description + (years ? " (" + years + ")" : "")
            : years;

          if (!tail) {
            richLine([["  ", null], [m.name, nameClass, m.url || null]]);
            return;
          }

          if (inline) {
            const descLines = wrap(tail, cols - nameCol - 2);
            richLine([
              ["  ", null],
              [m.name, nameClass, m.url || null],
              [" ".repeat(nameCol - 2 - m.name.length), null],
              [descLines[0], "term-dim"],
            ]);
            descLines.slice(1).forEach((l) =>
              richLine([[" ".repeat(nameCol), null], [l, "term-dim"]]),
            );
          } else {
            richLine([["  ", null], [m.name, nameClass, m.url || null]]);
            wrap(tail, cols - 6).forEach((l) =>
              richLine([["      ", null], [l, "term-dim"]]),
            );
          }
        });
      });
    },

    theme(arg) {
      const want = (arg || "").trim().toLowerCase();
      const names = Object.keys(THEMES);

      if (!want) {
        line("Available themes", "term-dim");
        blank();
        const active = currentTheme();
        names.forEach((n) => choiceLine(n, "theme " + n, n === active ? "(current)" : ""));
        blank();
        line("tap one, or type theme <name>.", "term-dim");
        return;
      }

      if (!(want in THEMES)) {
        line("no such theme: " + want, "term-err");
        line("try: " + names.join(", "), "term-dim");
        return;
      }

      setTheme(want);
      richLine([["switched to ", "term-dim"], [want, "term-cmd"], [".", "term-dim"]]);
    },

    // Not listed in help — findable by anyone who tries it.
    dig() {
      gameStart();
    },

    whoami() {
      line("visitor", "term-strong");
      blank();
      line("uid=1000(visitor) gid=1000(curious) groups=1000(curious),27(historians)", "term-dim");
      blank();
      line("No further records survive. You are, for now, a gap in the archive —");
      line("which is the interesting part.");
    },

    clear() {
      out.textContent = "";
      // A bare screen hides every command, so reset to the boot state instead.
      COMMANDS.help();
      blank();
    },
  };

  const NAMES = Object.keys(COMMANDS);

  // ---- easter egg -----------------------------------------------------------
  // Asking the field to define itself does not go well.

  const DH_QUESTION = /^\s*(what\s+is\s+)?(dh|digital\s+humanities)\s*\??\s*$/i;

  // ---- dig ------------------------------------------------------------------
  //
  // A small text adventure in a digitised archive. The 1943 ledger everyone
  // calls lost was never lost: the OCR read it as "i943", so no search for the
  // right year has ever matched it.

  const ROOMS = {
    desk: {
      name: "Reading room",
      text:
        "Long tables, low lamps, pencils only. A request slip sits half-filled " +
        "in front of you: the 1943 harbour ledger, marked NOT TRACED since 1998.",
      exits: {
        stacks: "stacks",
        catalogue: "catalogue",
        scanner: "scanner",
        terminal: "catalogue",
      },
      things: {
        slip:
          "Request no. 4471. Item: harbour ledger, 1943. Status: NOT TRACED. " +
          "Someone has written 'try again' underneath, twice, in different hands.",
      },
    },
    catalogue: {
      name: "Catalogue terminal",
      text:
        "A search box over four million scanned index cards. The cards were " +
        "typed, then photographed, then read by a machine that did its best. " +
        "You can search <term>.",
      exits: { desk: "desk", back: "desk", stacks: "stacks", scanner: "scanner" },
      things: {
        screen:
          "A note taped to the bezel: 'IF NOT FOUND, IT MAY STILL BE HERE. " +
          "CHECK THE READING, NOT THE RECORD.'",
        cards:
          "Index cards, typed then photographed then machine-read. The machine " +
          "was reading a font it had never been shown, in a language it half knew.",
      },
    },
    stacks: {
      name: "The stacks",
      text:
        "Rolling shelves, shut tight. Box labels run in a long numbered line. " +
        "Without a box number you could be here for a year.",
      exits: { desk: "desk", catalogue: "catalogue", scanner: "scanner", back: "desk" },
      things: {
        shelves: "Boxes 1 to 3,900, give or take. None of them says 1943.",
        labels:
          "Typed, decades apart, on at least four machines. On the older ones " +
          "the digit 1 has no serif at all. It is a bare vertical stroke.",
      },
    },
    scanner: {
      name: "Digitisation bay",
      text:
        "A copy stand, a cradle for fragile bindings, and a monitor showing " +
        "what the machine believes it has just read. Beside it, a tray marked " +
        "REJECTED — pages the software scored too low to trust.",
      exits: { desk: "desk", stacks: "stacks", catalogue: "catalogue", back: "desk" },
      things: {
        tray:
          "Forty or so cards pulled for low confidence. Halfway down, a card " +
          "for a harbour ledger. Where the year should read 1943, the " +
          "transcription underneath says i943. Someone has initialled it and " +
          "put it back.",
        monitor:
          "Live output. It is reading a handwritten 7 as a 1, and seems pleased " +
          "with itself.",
        cradle: "Foam wedges, shaped for a spine that has given up.",
      },
    },
  };

  const game = { on: false, room: "desk", found: false, opened: false };

  function gp(text) {
    wrap(text, COLS()).forEach((l) => line(l));
  }

  function roomExits(r) {
    return Object.keys(r.exits).filter((e) => e !== "back" && e !== "terminal");
  }

  function gameLook() {
    const r = ROOMS[game.room];
    line(r.name, "term-strong");
    gp(r.text);
    blank();
    // Name what can be examined; guessing nouns is the least fun part of a
    // parser game.
    if (r.things) {
      richLine([["you can read: ", "term-faint"], [Object.keys(r.things).join(", "), "term-cmd"]]);
    }
    richLine([["exits: ", "term-faint"], [roomExits(r).join(", "), "term-cmd"]]);
  }

  // A nudge pitched at wherever the player actually is.
  function gameHint() {
    if (game.opened) {
      richLine([["you have the ledger. ", "term-dim"], ["read ledger", "term-cmd"]]);
      return;
    }
    if (game.found) {
      if (game.room !== "stacks") {
        richLine([["box 47 is on shelf D. ", "term-dim"], ["go stacks", "term-cmd"]]);
      } else {
        richLine([["you have the box number. ", "term-dim"], ["open box 47", "term-cmd"]]);
      }
      return;
    }
    if (game.room === "catalogue") {
      gp("The search did not fail. It matched exactly what was typed in.");
      richLine([["look again at what the screen offered you, and ", "term-dim"], ["search", "term-cmd"], [" that.", "term-dim"]]);
      return;
    }
    if (game.seenTray) {
      richLine([["you know how the year was transcribed. try the ", "term-dim"], ["catalogue", "term-cmd"], [".", "term-dim"]]);
      return;
    }
    gp("Two places know things: the catalogue, and the bay where the scanning is done.");
    richLine([["try ", "term-dim"], ["go scanner", "term-cmd"], [" and ", "term-dim"], ["read tray", "term-cmd"], [".", "term-dim"]]);
  }

  function gameStart() {
    game.on = true;
    game.room = "desk";
    game.found = false;
    game.opened = false;
    game.seenTray = false;
    // The game owns the input, so the site's own controls step aside: on a
    // phone the prompt is put away, and the tap menu would otherwise send
    // site commands into the archive parser.
    root.classList.add("in-game");
    if (tapFirst) {
      root.classList.add("show-input");
      const t = document.querySelector(".term-tap-toggle");
      if (t) t.remove();
    }
    line("dig — an archive in four million pieces", "term-strong");
    blank();
    gp(
      "You have a reader's ticket, a pencil, and a record that three " +
        "archivists have failed to find.",
    );
    blank();
    richLine([
      ["look", "term-cmd"],
      [" around, ", "term-dim"],
      ["read", "term-cmd"],
      [" what you find, ", "term-dim"],
      ["go", "term-cmd"],
      [" elsewhere. ", "term-dim"],
      ["help", "term-cmd"],
      [" for all commands, ", "term-dim"],
      ["hint", "term-cmd"],
      [" if you stall.", "term-dim"],
    ]);
    blank();
    gameLook();
  }

  function gameEnd(quiet) {
    game.on = false;
    root.classList.remove("in-game");
    if (tapFirst) root.classList.remove("show-input");
    if (!quiet) {
      blank();
      richLine([["back at ", "term-dim"], ["achl.nl", "term-cmd"], [".", "term-dim"]]);
    }
  }

  function gameHandle(input) {
    const [verbRaw, ...restArr] = input.trim().split(/\s+/);
    const verb = verbRaw.toLowerCase();
    const rest = restArr.join(" ").toLowerCase();
    const room = ROOMS[game.room];

    if (verb === "quit" || verb === "exit") {
      gp("You sign out. The slip stays on the desk.");
      gameEnd();
      return;
    }
    if (verb === "help" || verb === "?" || verb === "commands") {
      line("Commands", "term-dim");
      blank();
      [
        ["look", "describe where you are"],
        ["go <place>", "move (or just type the place)"],
        ["read <thing>", "examine something named in the room"],
        ["search <term>", "at the catalogue only"],
        ["open <thing>", "in the stacks"],
        ["hint", "a nudge, if you want one"],
        ["quit", "sign out"],
      ].forEach(([c, d]) => richLine([["  ", null], [c.padEnd(15), "term-cmd"], [d, "term-dim"]]));
      return;
    }
    if (verb === "hint" || verb === "help me") {
      gameHint();
      return;
    }
    if (verb === "look" || verb === "l") {
      gameLook();
      return;
    }
    // Bare place names move you, so "catalogue" works as well as "go catalogue".
    if (!rest && room.exits[verb]) {
      game.room = room.exits[verb];
      gameLook();
      return;
    }
    if (verb === "go" || verb === "walk" || verb === "enter") {
      const dest = room.exits[rest];
      if (!dest) {
        line("no way through to '" + (rest || "?") + "'.", "term-err");
        richLine([["from here: ", "term-dim"], [roomExits(room).join(", "), "term-cmd"]]);
        return;
      }
      game.room = dest;
      gameLook();
      return;
    }
    if (verb === "read" || verb === "examine" || verb === "x") {
      const thing = room.things && room.things[rest];
      if (thing) {
        gp(thing);
        if (game.room === "scanner" && rest === "tray" && !game.seenTray) {
          game.seenTray = true;
          blank();
          richLine([["that is a lead. try the ", "term-dim"], ["catalogue", "term-cmd"], [".", "term-dim"]]);
        }
        return;
      }
      if (rest === "ledger" && game.opened) {
        blank();
        gp(
          "Harbour traffic, 1943. Every page in a careful hand. It was never " +
            "lost — it was mis-read, once, by a machine, and after that no one " +
            "searching for the right year could ever find it.",
        );
        blank();
        gp(
          "You add a note to the catalogue: see also i943. It takes nine " +
            "seconds. The record has been missing for twenty-seven years.",
        );
        blank();
        richLine([["— you found it. ", "term-cmd"], ["type quit to sign out.", "term-dim"]]);
        return;
      }
      line("nothing here called '" + (rest || "that") + "'.", "term-dim");
      if (room.things) {
        richLine([["you can read: ", "term-dim"], [Object.keys(room.things).join(", "), "term-cmd"]]);
      }
      return;
    }
    if (verb === "search") {
      if (game.room !== "catalogue") {
        gp("You would need the catalogue terminal for that.");
        return;
      }
      if (!rest) {
        line("search what?", "term-dim");
        return;
      }
      if (/^1943$/.test(rest)) {
        line("0 results.", "term-err");
        blank();
        gp(
          "Nothing for 1943. The screen offers, unhelpfully, 'did you mean: " +
            "1948, 1953, i943?'",
        );
        return;
      }
      if (/^i943$/i.test(rest) || rest === "did you mean i943") {
        game.found = true;
        line("1 result.", "term-strong");
        blank();
        gp("Harbour ledger, i943. Box 47. Shelf D. Not traced — but shelved.");
        blank();
        gp("The typist's 1 and the machine's i were never the same character.");
        return;
      }
      line("0 results.", "term-dim");
      gp("Four million cards and none of them want to help.");
      return;
    }
    if (verb === "open" || verb === "take") {
      if (rest.indexOf("47") !== -1 || rest === "box") {
        if (game.room !== "stacks") {
          gp("The boxes are in the stacks.");
          return;
        }
        if (!game.found) {
          gp("Which box? There are three thousand nine hundred of them.");
          return;
        }
        game.opened = true;
        gp("Shelf D. Box 47. Inside, wrapped in tissue, a ledger.");
        blank();
        richLine([["try: ", "term-dim"], ["read ledger", "term-cmd"]]);
        return;
      }
      line("that does not open.", "term-dim");
      return;
    }

    line("the archive does not understand '" + verbRaw + "'.", "term-err");
    richLine([
      ["try ", "term-dim"],
      ["look", "term-cmd"],
      [", ", "term-dim"],
      ["help", "term-cmd"],
      [" for the full list, or ", "term-dim"],
      ["hint", "term-cmd"],
      [" if you are stuck.", "term-dim"],
    ]);
  }

  const GARBAGE = "▓▒░█▄▀╳╱╲┼╬§¤×÷¬±∎⌁⍰";
  function noise(n) {
    let s = "";
    for (let i = 0; i < n; i++) s += GARBAGE[Math.floor(Math.random() * GARBAGE.length)];
    return s;
  }

  function crash() {
    const script = [
      [0, () => line("parsing “digital humanities”…", "term-dim")],
      [260, () => line("W: 47 competing definitions detected", "term-err")],
      [420, () => line("W: definitions mutually incompatible", "term-err")],
      [560, () => line("E: ontology not found", "term-err")],
      [680, () => line("E: cannot reconcile method with critique", "term-err")],
      [820, () => line(noise(46), "term-err")],
      [900, () => line(noise(52), "term-err")],
      [980, () => line("PANIC: epistemology unavailable at 0x" + noise(4), "term-err")],
      [1060, () => line(noise(38), "term-err")],
      [1140, () => line("SEGMENTATION FAULT (core dumped)", "term-err")],
    ];
    script.forEach(([at, fn]) => setTimeout(() => { fn(); scrollDown(); }, at));

    if (!reduceMotion) {
      setTimeout(() => root.classList.add("is-glitching"), 800);
      setTimeout(() => root.classList.remove("is-glitching"), 2100);
    }

    setTimeout(() => {
      blank();
      line("… recovered.", "term-dim");
      blank();
      line("Nobody knows. That is more or less the point.");
      blank();
      richLine([["try: ", "term-dim"], ["about", "term-cmd"]]);
      blank();
      scrollDown();
    }, 2300);
  }

  function run(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;

    echo(trimmed);

    // While `dig` is running it owns the input, so the site's own commands do
    // not fire mid-game.
    if (game.on) {
      gameHandle(trimmed);
      blank();
      scrollDown();
      return;
    }

    if (DH_QUESTION.test(trimmed)) {
      crash();
      return;
    }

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

  // The always-visible recent list. These are real links, so a modified click
  // (new tab) and no-JS both still reach the post's own page; a plain click
  // opens it in the terminal instead.
  document.querySelectorAll(".term-recent-item").forEach((link) => {
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const n = link.dataset.index;
      if (!n) return;
      e.preventDefault();
      const cmd = "open " + n;
      history.push(cmd);
      histPos = -1;
      run(cmd);
      input.focus();
    });
  });

  // Docked command bar. A command taking an argument is placed in the prompt
  // rather than run, so the visitor can supply the number.
  document.querySelectorAll(".term-bar-cmd").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cmd = btn.dataset.cmd;
      if (!cmd) return;
      if (cmd.indexOf("<") !== -1) {
        input.value = cmd.split("<")[0];
        input.focus();
        return;
      }
      history.push(cmd);
      histPos = -1;
      run(cmd);
      input.focus();
    });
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
  // is selecting text or following a link. Not on a phone, where that would
  // throw the keyboard up over half the screen on every stray tap.
  root.addEventListener("mousedown", (e) => {
    if (tapFirst && !root.classList.contains("show-input")) return;
    if (e.target.tagName === "A" || e.target.tagName === "BUTTON") return;
    if (window.getSelection().toString()) return;
    if (e.target !== input) {
      e.preventDefault();
      input.focus();
    }
  });

  // ---- tap-first layout -----------------------------------------------------
  //
  // On a phone the on-screen keyboard covers half the viewport and there is no
  // Tab key, so typing is the worst way to drive this. The prompt is put away
  // and the commands become the primary control, with typing still available.

  function buildTapMenu() {
    const menu = document.getElementById("terminal-tapmenu");
    if (!menu) return;
    menu.innerHTML = "";

    // Commands are the navigation, so they come before the updates on a phone;
    // otherwise the masthead and the update list push them off the first screen.
    const recent = document.querySelector(".term-recent");
    if (recent && recent.parentNode) recent.parentNode.insertBefore(menu, recent);

    HELP_ROWS().forEach(([name, desc, count]) => {
      // `open <n>` needs an argument, so it has no meaning as a bare tap
      if (name.indexOf("<") !== -1) return;
      const cmd = name.split(" ")[0];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "term-tap";
      btn.innerHTML =
        '<span class="term-tap-prompt" aria-hidden="true">$</span>' +
        '<span class="term-tap-name"></span>' +
        '<span class="term-tap-desc"></span>' +
        (count != null ? '<span class="term-tap-count"></span>' : "");
      btn.querySelector(".term-tap-name").textContent = cmd;
      btn.querySelector(".term-tap-desc").textContent = desc;
      if (count != null) btn.querySelector(".term-tap-count").textContent = count;

      btn.addEventListener("click", () => {
        history.push(cmd);
        histPos = -1;
        run(cmd);
      });
      menu.appendChild(btn);
    });

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "term-tap-toggle";
    toggle.textContent = "⌨ type a command instead";
    toggle.addEventListener("click", () => {
      root.classList.add("show-input");
      toggle.remove();
      input.focus();
    });
    menu.appendChild(toggle);

    menu.hidden = false;
  }

  // ---- boot -----------------------------------------------------------------

  function boot() {
    startStatus();

    // On a phone the commands are the landing state: a tappable menu instead of
    // a printed help listing the visitor would have to type back in.
    if (tapFirst) {
      root.classList.add("is-tap");
      buildTapMenu();
      return;
    }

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
  if (!tapFirst && window.matchMedia("(min-width: 700px)").matches) input.focus();
})();
