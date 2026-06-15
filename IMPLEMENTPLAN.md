# claude-statusinline — Implementation Plan

> อัปเดตล่าสุด: 2026-06-14  
> สถานะ: Session 2 เสร็จแล้ว — Bug fixes + Watch mode + Background Daemon

---

## Key Discovery (เปลี่ยน approach ทั้งหมด)

ระหว่าง Phase 0 พบว่า Anthropic มี **internal OAuth API** ที่ให้ usage จริงโดยตรง:

```
GET https://api.anthropic.com/api/oauth/usage
Authorization: Bearer <token จาก ~/.claude/.credentials.json>
```

Response:
```json
{
  "five_hour": { "utilization": 35, "resets_at": "2026-06-14T04:10:00Z" },
  "seven_day": { "utilization":  9, "resets_at": "2026-06-17T00:00:00Z" }
}
```

**ผลกระทบ**: ไม่ต้องนับ tokens จาก Stop hook แล้ว — API บอก `utilization %` และ `resets_at` ตรงๆ  
แม่นยำ 100% เทียบกับ claude.ai โดยไม่ต้องเดา billing anchor date

---

## Tech Stack จริง (เปลี่ยนจาก plan เดิม)

| | Plan เดิม | จริง |
|--|-----------|------|
| Language | TypeScript | **ESM JavaScript** (zero build step) |
| Dependencies | chalk, cli-progress, commander | **ไม่มีเลย** (built-in Node.js APIs ทั้งหมด) |
| Usage data source | Stop hook token counting | **OAuth API** (`api.anthropic.com/api/oauth/usage`) |
| Reset time | คำนวณจาก billing anchor | **ได้จาก API** (`resets_at` field) |
| Storage | `~/.claude/usage-tracker.json` | **ไม่ต้องการ** (API ให้ real-time data) + cache 60s |

---

## โครงสร้างไฟล์ปัจจุบัน

```
claude-statusinline/
├── install.mjs            ✅ cross-platform installer (macOS + Windows + Linux)
├── claude-usage.sh        ✅ macOS/Linux launcher
├── claude-usage.ps1       ✅ PowerShell launcher
├── claude-usage.cmd       ✅ CMD launcher
├── README.md              ✅ วิธีติดตั้งและใช้งาน
├── IMPLEMENTPLAN.md       ✅ this file
├── package.json           ✅
├── src/
│   ├── auth.mjs           ✅ อ่าน OAuth token (macOS Keychain + file fallback)
│   ├── api.mjs            ✅ fetch usage API + 60s file cache
│   ├── cache.mjs          ✅ /tmp/claude-statusinline/usage.json
│   ├── format.mjs         ✅ ANSI bar, formatTimeUntil(verbose), formatResetTime
│   ├── themes.mjs         ✅ 5 built-in themes + custom JSON theme
│   ├── state.mjs          ✅ busy/idle state file + getFrame() animation
│   ├── statusline.mjs     ✅ Claude Code statusline (stdin JSON → multiline output)
│   ├── cli.mjs            ✅ terminal dashboard (full + compact + watch + daemon + themes)
│   └── daemon.mjs         ✅ background polling daemon (poll ทุก 30 วิ, PID file)
└── hooks/
    ├── pre-tool.mjs       ✅ PreToolUse hook → set busy=true (cat วิ่ง)
    └── stop.mjs           ✅ Stop hook → set busy=false (cat นั่ง)
```

---

## สิ่งที่เสร็จแล้ว (Session 2 — 2026-06-14)

### ✅ Bug Fix: Stale Cache หลัง Sleep/Wake (`src/cache.mjs`, `src/api.mjs`)

**ปัญหา**: statusline แสดง usage 100% เก่าหลัง sleep แม้ session จะ reset ไปแล้ว  
**สาเหตุ**: `readStaleCache()` คืน data เก่าโดยไม่เช็คว่า `resets_at` ผ่านไปแล้วหรือยัง

**สิ่งที่แก้ (2 ชั้น)**:
- `cache.mjs` — เพิ่ม `isExpiredData()`: ถ้า `resets_at` ผ่านไปแล้ว → ลบ cache + return null ทันที (ทั้งใน `readCache()` และ `readStaleCache()`)
- `cache.mjs` — `readStaleCache()` มี max age 5 นาที (ไม่คืน data เก่ากว่านั้นเป็น fallback)
- `api.mjs` — ลด `FETCH_TIMEOUT` 5000 → 3000ms (fail fast หลัง wake จาก sleep)
- `statusline.mjs` + `cli.mjs` — เพิ่ม `didReset` check ที่ render layer: ถ้า `resets_at` ผ่านแล้ว → override แสดง 0% + "↻ Reset" ทันที ไม่ว่า cache จะมีค่าอะไรก็ตาม

### ✅ Watch Mode (`src/cli.mjs`)

Live dashboard ที่ refresh อัตโนมัติโดยไม่ต้องกดอะไร:

```bash
claude-usage --watch                # refresh ทุก 30 วิ
claude-usage --watch --interval 10  # กำหนด interval เอง (วินาที)
```

- Clear screen + re-render ทุก N วินาที
- แสดง timestamp อัพเดตล่าสุดที่ด้านล่าง
- กด Ctrl+C เพื่อออก

### ✅ Background Daemon (`src/daemon.mjs`, `src/cli.mjs`)

Background process ที่ poll API ทุก 30 วิ เพื่อให้ cache สดเสมอ:

```bash
claude-usage daemon start    # เริ่ม background process
claude-usage daemon status   # เช็คว่า running อยู่มั้ย (พร้อม PID)
claude-usage daemon stop     # หยุด
```

- เก็บ PID ที่ `~/.claude/statusinline-daemon.pid`
- ช่วยให้ statusline ใน Claude Code แสดงข้อมูลสดแม้ไม่มี terminal เปิดอยู่
- รองรับ Windows (`windowsHide: true`) + macOS/Linux

---

## สิ่งที่เสร็จแล้ว (Session 1 — 2026-06-13/14)

### ✅ Core (ทำงานได้จริง)

- **OAuth API integration** — ดึง usage จริงจาก Anthropic, cache 60 วินาที
- **macOS Keychain support** — `auth.mjs` อ่านจาก Keychain ก่อน, fallback ไป `~/.claude/.credentials.json`
- **Cross-platform** — ทำงานบน Windows, macOS, Linux

### ✅ CLI Dashboard (`src/cli.mjs`)

```
╔══════════════════════════════════════════════════════╗
║ Claude Code  Usage Tracker                          ║
╠══════════════════════════════════════════════════════╣
║ RATE LIMITS                                         ║
║                                                     ║
║ ⏱ Current ████░░░░░░  36%  Resets in 4 hr 6 min    ║
║            at 4:10 AM                               ║
║                                                     ║
║ 📅 Weekly  █░░░░░░░░░   9%  Resets in 71 hr 56 min ║
║            at Jun 17, 12:00 AM                      ║
╚══════════════════════════════════════════════════════╝
  Updated: 7:34:38 AM  •  Every 30s  •  Ctrl+C to stop
```

Commands:
```bash
claude-usage                         # full dashboard
claude-usage --compact               # 5h:36% ↻4h6m  7d:9% ↻71h56m
claude-usage --watch                 # live dashboard — auto-refresh ทุก 30 วิ
claude-usage --watch --interval 10   # กำหนด interval เอง (วินาที)
claude-usage --theme catppuccin
claude-usage themes                  # list 5 built-in themes
claude-usage --json                  # raw JSON
claude-usage --no-color              # ไม่มีสี
claude-usage daemon start|stop|status
```

### ✅ Background Daemon (`src/daemon.mjs`)

- รันเงียบๆ ใน background — poll API ทุก 30 วิ เขียน cache ไว้
- ช่วยให้ statusline ใน Claude Code ได้ข้อมูลสดเสมอ แม้ไม่มี terminal เปิดอยู่
- จัดการผ่าน `claude-usage daemon start|stop|status`
- เก็บ PID ที่ `~/.claude/statusinline-daemon.pid`

### ✅ Claude Code Statusline (`src/statusline.mjs`)

**Idle state** — cat นั่ง:
```
✦ Claude Sonnet 4.6 | ▆▆▆░░░░░░░  25% | 50k/200k  (=^.^=)ﾉ

⏱ Current | ▆▆▆░░░░░░░  35% | Resets in 3 hr 57 min
📅 Weekly  | ▆░░░░░░░░░   9% | Resets in 71 hr 47 min
```

**Busy state** (Claude กำลังตอบ) — spinner หมุน + cat วิ่ง:
```
⠙ Claude Sonnet 4.6 | ▆▆▆░░░░░░░  25% | 50k/200k  ฅ(=^o^=)

⏱ Current | ▆▆▆░░░░░░░  35% | Resets in 3 hr 57 min
📅 Weekly  | ▆░░░░░░░░░   9% | Resets in 71 hr 47 min
```

### ✅ Theme System (`src/themes.mjs`)

| Theme | Bar | Colors |
|-------|-----|--------|
| `default` | `▆▆▆▆` | warm orange |
| `minimal` | `█░░░` | simple green |
| `catppuccin` | `█░░░` | Catppuccin Mocha |
| `tokyonight` | `█░░░` | Tokyo Night (ω frames ต่างกัน) |
| `plain` | `###---` | ไม่มีสี |

Custom theme: `~/.claude/statusinline-theme.json`

### ✅ Animation System

- **State file**: `~/.claude/statusinline-state.json` — `{ busy: boolean, since: ms }`
- **PreToolUse hook** → set busy=true → cat วิ่ง 6 frames (280ms/frame)
- **Stop hook** → set busy=false → cat นั่ง 6 frames (1200ms/frame)
- **Auto-expire**: busy state หมดอายุใน 30 วินาที ถ้า Stop hook ไม่ยิง
- **BOM-safe**: strip UTF-8 BOM ก่อน JSON.parse (แก้ปัญหา PowerShell Out-File)

### ✅ Installer (`install.mjs`)

```bash
node install.mjs          # ติดตั้ง
node install.mjs --remove # ถอนการติดตั้ง
```

ทำอะไรบ้าง:
- ตรวจ Node.js 18+
- อัปเดต `~/.claude/settings.json` (statusLine + PreToolUse + Stop hooks)
- macOS: สร้าง symlink ที่ `/usr/local/bin/claude-usage` หรือ `~/bin/claude-usage`
- Windows: แจ้ง PATH instructions

---

## สิ่งที่ยังไม่ได้ทำ (Next Sessions)

### 🔲 Phase A — OS Notifications (ลำดับความสำคัญ: สูง)

แจ้งเตือนเมื่อ usage ใกล้หมด — ทำผ่าน Stop hook:

```javascript
// hooks/stop.mjs เพิ่ม logic นี้
const usage = await fetchUsage(token);
const pct = usage?.five_hour?.utilization ?? 0;

if (pct >= 95) {
  // macOS
  execSync(`osascript -e 'display notification "Session ${pct}% used — resets in Xh" with title "Claude Usage Critical"'`);
  // Windows  
  // PowerShell [Windows.UI.Notifications.ToastNotificationManager]...
  // Linux
  execSync(`notify-send "Claude Usage" "${pct}% used"`);
}
```

Tasks:
- [ ] เพิ่ม notification logic ใน `hooks/stop.mjs`
- [ ] Cross-platform: macOS `osascript`, Windows PowerShell toast, Linux `notify-send`
- [ ] Debounce: ไม่แจ้งซ้ำใน 1 ชั่วโมง (เก็บ `last_notified` ใน state file)
- [ ] Config: `warnThreshold` และ `critThreshold` ปรับได้

### 🔲 Phase B — Shell Integrations (ลำดับความสำคัญ: กลาง)

**Starship** (`~/.config/starship.toml`):
```toml
[custom.claude_usage]
command = "claude-usage --compact --no-color"
when = "true"
format = "[$output](bold blue) "
shell = ["bash", "--noprofile", "--norc"]
```

**tmux** (`~/.tmux.conf`):
```bash
set -g status-right '#(claude-usage --compact --no-color) | %H:%M'
set -g status-interval 60
```

**Zsh PROMPT_COMMAND**:
```bash
# ~/.zshrc
precmd() { CLAUDE_STATUS=$(claude-usage --compact --no-color 2>/dev/null); }
RPROMPT='${CLAUDE_STATUS}'
```

Tasks:
- [ ] ทดสอบ Starship integration (macOS)
- [ ] ทดสอบ tmux integration
- [ ] สร้าง `snippets/` folder รวม config snippets สำหรับแต่ละ tool

### 🔲 Phase C — `claude-usage config` command (ลำดับความสำคัญ: กลาง)

```bash
claude-usage config                    # แสดง config ปัจจุบัน
claude-usage config set theme catppuccin
claude-usage config set warn_threshold 75
claude-usage config set crit_threshold 90
```

เก็บ config ที่: `~/.claude/statusinline-config.json`

Tasks:
- [ ] `src/config.mjs` — read/write config file
- [ ] เพิ่ม `config` command ใน `src/cli.mjs`
- [ ] Theme override: config file > env var > CLI flag

### 🔲 Phase D — `claude-usage export` (ลำดับความสำคัญ: ต่ำ)

```bash
claude-usage export          # print JSON ของ API response ล่าสุด
claude-usage export --csv    # CSV format (สำหรับ Excel / Google Sheets)
```

### 🔲 Phase E — npm Publish (ลำดับความสำคัญ: ต่ำ)

```bash
npm publish --access public
# หรือ
npm install -g claude-statusinline
```

Prerequisites:
- [ ] GitHub repo
- [ ] `postinstall` script รัน installer อัตโนมัติหลัง `npm install -g`
- [ ] GitHub Actions: lint + test ทุก PR, publish เมื่อ tag `v*`
- [ ] Test suite (`node --test`)

### 🔲 Phase F — `claude-usage theme preview` (ลำดับความสำคัญ: ต่ำ)

```bash
claude-usage theme preview catppuccin   # แสดง dashboard ด้วย theme นั้นชั่วคราว
claude-usage theme set catppuccin       # บันทึกลง config
```

---

## Known Issues / Technical Debt

| Issue | รายละเอียด | Priority |
|-------|-----------|----------|
| `▆▆▆▆` no-color | ใน `--no-color` ตัว bar ทุกตัวเป็น `▆` เหมือนกัน → ใช้ `█░` แทน | แก้แล้ว |
| BOM parsing | PowerShell `Out-File` เพิ่ม UTF-8 BOM → แก้ด้วย `.replace(/^﻿/, '')` | แก้แล้ว |
| `process.exit()` assertion | Windows assertion error เมื่อ exit เร็วเกิน → ใช้ `await main()` + return | แก้แล้ว |
| Stale cache หลัง sleep/wake | `readStaleCache()` คืน data เก่าที่ `resets_at` ผ่านไปแล้ว → เพิ่ม `isExpiredData()` check | แก้แล้ว |
| Animation speed | Statusline refresh ขึ้นกับ Claude tool calls — ไม่ smooth ถ้า response ไม่มี tool | by design |
| Daemon ไม่ auto-start หลัง reboot | ต้อง start เอง — ยังไม่มี Task Scheduler / launchd integration | Phase A |
| No test suite | ยังไม่มี automated tests | Phase E |

---

## Settings ที่ถูก Register ใน `~/.claude/settings.json`

```json
{
  "statusLine": {
    "type": "command",
    "command": "node \"/path/to/src/statusline.mjs\""
  },
  "hooks": {
    "PreToolUse": [
      { "matcher": "", "hooks": [{ "type": "command", "command": "node \"/path/to/hooks/pre-tool.mjs\"" }] }
    ],
    "Stop": [
      { "matcher": "", "hooks": [{ "type": "command", "command": "node \"/path/to/hooks/stop.mjs\"" }] }
    ]
  }
}
```

---

## Quick Start สำหรับ Session ถัดไป

```bash
cd E:\dev2025\claude-statusinline   # Windows
cd ~/claude-statusinline             # macOS

# ทดสอบว่าทุกอย่างยังทำงาน
node src/cli.mjs --no-color
node src/cli.mjs --compact

# Live dashboard (watch mode)
node src/cli.mjs --watch
node src/cli.mjs --watch --interval 10

# Background daemon
node src/cli.mjs daemon start
node src/cli.mjs daemon status
node src/cli.mjs daemon stop

# ดู output ของ statusline
echo '{"model":{"display_name":"Claude Sonnet 4.6"},"context_window":{"context_window_size":200000,"current_usage":{"input_tokens":50000}}}' | node src/statusline.mjs

# เริ่มทำ Phase ถัดไปที่แนะนำ: OS Notifications
# แก้ hooks/stop.mjs เพิ่ม notification logic
```

---

## Context สำคัญสำหรับ Session ถัดไป

1. **API endpoint**: `https://api.anthropic.com/api/oauth/usage` — ใช้ Bearer token จาก `~/.claude/.credentials.json` หรือ macOS Keychain
2. **ไม่มี external dependencies** — ทุกอย่างเป็น built-in Node.js module
3. **ESM modules** — ใช้ `import/export` ทั้งหมด, `package.json` มี `"type": "module"`
4. **State file**: `~/.claude/statusinline-state.json` — busy/idle สำหรับ animation
5. **Cache file**: `/tmp/claude-statusinline/usage.json` — TTL 60 วินาที, มี `resets_at` expiry check
6. **Daemon PID file**: `~/.claude/statusinline-daemon.pid` — จัดการ background daemon
7. **Theme file (custom)**: `~/.claude/statusinline-theme.json`
8. **Installer**: `node install.mjs` จัดการทุกอย่าง รวมถึง settings.json update
