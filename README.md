# claude-statusinline

Claude Code usage tracker — แสดง usage, reset time, และ cat animation ใน statusline และ terminal

```
● Opus 5.5 │ ≣ high │ ▤ 79k/1.0m │ ◔ 8% │ ✻ Claude  52/14%  │ ◷ 4h13m/23h43m │ ✦ Antigravity  ◆ Gem  0/8%  · ‹› C+GPT  0/0%  │ ▣ Codex  3/—%
```

รวม quota ของ Claude Code, Antigravity และ Codex ไว้ในที่เดียว — บรรทัดเดียว เลือก style ได้

---

## 🎨 Styles & Branches

แต่ละ style อยู่คนละ branch — เลือก branch ที่ต้องการ แล้วรัน `node install.mjs`

> 📍 **branch นี้: `feat/statusline-styles`**

| Style | Branch | จุดเด่น |
|---|---|---|
| **Status meter** | [`style/status-meter`](https://github.com/chairat25/claude-statusline/tree/style/status-meter) · `main` | บรรทัดเดียว ctx / 5h / 7d · สีหลอดไล่จากเขียวไปแดงตาม % · ไอคอน `✓ ▲ ✗` + ป้าย `warn/high/crit` |
| **Multi-provider styles** 📍 | [`feat/statusline-styles`](https://github.com/chairat25/claude-statusline/tree/feat/statusline-styles) | รวม quota Claude + Antigravity + Codex · เลือก style ได้ · มาสคอตไดโนเสาร์ |

**Status meter** — `style/status-meter`
```
✦ Opus 5.5 | ctx ▆▆▆▆▆▆ 14% ✓ 137k/1.0m | 5h ▆▆▆▆▆▆ 93% ✗ crit ↻ 1h07m | 7d ▆▆▆▆▆▆ 25% ✓ ↻ 6d0h
```

**สลับ style:** statusline รันจากโฟลเดอร์โปรเจกต์โดยตรง แค่สลับ branch ก็เปลี่ยนทันที
```bash
git checkout feat/statusline-styles    # หรือ style/status-meter
```

---

## ความต้องการ

- **Node.js 18+** — [nodejs.org](https://nodejs.org)
- **Claude Code** — ติดตั้งและ login แล้ว

---

## ติดตั้ง

### macOS / Linux

```bash
# 1. Clone โปรเจกต์
git clone https://github.com/yourname/claude-statusinline.git
cd claude-statusinline

# 2. รัน installer (จัดการทุกอย่างอัตโนมัติ)
node install.mjs
```

Installer จะ:
- อัปเดต `~/.claude/settings.json` (statusline + hooks)
- สร้าง symlink ที่ `/usr/local/bin/claude-usage` หรือ `~/bin/claude-usage`
- อ่าน OAuth token จาก macOS Keychain อัตโนมัติ

### Windows

```powershell
# 1. Clone โปรเจกต์
git clone https://github.com/yourname/claude-statusinline.git
cd claude-statusinline

# 2. รัน installer
node install.mjs
```

Installer จะ:
- อัปเดต `%USERPROFILE%\.claude\settings.json`
- สร้าง `claude-usage.cmd` และ `claude-usage.ps1` ในโฟลเดอร์โปรเจกต์

**เพิ่มเข้า PATH** (รันครั้งเดียว — ต้องการ Admin):
```powershell
[Environment]::SetEnvironmentVariable(
  "PATH",
  "$env:PATH;E:\path\to\claude-statusinline",
  "Machine"
)
```

หรือรันจาก project folder โดยตรง:
```powershell
.\claude-usage.ps1
.\claude-usage.cmd
```

### ถอนการติดตั้ง

```bash
node install.mjs --remove
```

---

## การใช้งาน CLI

```bash
claude-usage                      # full dashboard (แสดง usage + reset time)
claude-usage --compact            # one-liner: 5h:28% ↻3h57m  7d:9% ↻71h47m
claude-usage --watch              # live dashboard — refresh อัตโนมัติทุก 30 วิ
claude-usage --watch --interval 10  # กำหนด interval เองเป็นวินาที
claude-usage --theme catppuccin   # เปลี่ยน theme
claude-usage themes               # ดู themes ทั้งหมด
claude-usage --json               # raw JSON output
claude-usage --no-color           # ไม่มีสี (สำหรับ terminal ที่ไม่รองรับ ANSI)
```

### ตัวอย่าง full dashboard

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
║                                                     ║
╚══════════════════════════════════════════════════════╝
```

### ตัวอย่าง --compact

```
5h:36% ↻4h6m  7d:9% ↻71h56m
```

### --watch mode (Live Dashboard)

เปิด terminal แยกแล้วรัน:

```bash
claude-usage --watch              # refresh ทุก 30 วินาที
claude-usage --watch --interval 60  # refresh ทุก 60 วินาที
```

```
╔═════════════════════════════════════════════════════╗
║ Claude Code  Usage Tracker                         ║
╠═════════════════════════════════════════════════════╣
║ RATE LIMITS                                        ║
║                                                    ║
║ ⏱ Current ███░░░░░░░  28%  Resets in 3 hr 57 min   ║
║           at 4:10 AM                               ║
║                                                    ║
║ 📅 Weekly  ██░░░░░░░░  17%  Resets in 64 hr 25 min ║
║            at Jun 17, 12:00 AM                     ║
║                                                    ║
╚═════════════════════════════════════════════════════╝
  Updated: 7:34:38 AM  •  Every 30s  •  Ctrl+C to stop
```

กด `Ctrl+C` เพื่อออกจาก watch mode

---

## Background Daemon

Daemon รันอยู่เงียบๆ ใน background — poll API ทุก 30 วิ เพื่อให้ statusline ใน Claude Code ได้ข้อมูลสดเสมอ แม้ไม่มี terminal เปิดอยู่

```bash
claude-usage daemon start    # เริ่ม background daemon
claude-usage daemon status   # เช็คสถานะ
claude-usage daemon stop     # หยุด daemon
```

**แนะนำให้ start daemon ทุกครั้งที่เปิดเครื่อง** เพื่อให้ statusline ใน Claude Code อัพเดตสม่ำเสมอ

**ใช้ให้ครบทุก use case:**
1. `claude-usage daemon start` — start ครั้งแรก (ทำครั้งเดียวต่อ session)
2. เปิด terminal แยก → `claude-usage --watch` — ดู live counter ขณะใช้งาน
3. Statusline ใน Claude Code ก็ได้ข้อมูลสดจาก daemon cache อัตโนมัติ

---

## Claude Code Statusline

หลังติดตั้ง `install.mjs` แล้ว statusline จะแสดงอัตโนมัติใน Claude Code เป็นบรรทัดเดียว (style `main`):

```
● Opus 5.5 │ ≣ high │ ▤ 79k/1.0m │ ◔ 8% │ ✻ Claude  52/14%  │ ◷ 4h13m/23h43m │ ✦ Antigravity  ◆ Gem  0/8%  · ‹› C+GPT  0/0%  │ ▣ Codex  3/—%
```

| ส่วน | ความหมาย |
|------|----------|
| `● Opus 5.5` | model ที่ใช้ (จุดเขียว → spinner ตอน Claude กำลังตอบ) |
| `≣ high` | reasoning effort |
| `▤ 79k/1.0m` | context token ที่ใช้ / ทั้งหมด |
| `◔ 8%` | context ที่ใช้ไปเป็น % |
| `✻ Claude 52/14%` | usage session (5h) / weekly |
| `◷ 4h13m/23h43m` | อีกนานแค่ไหน session / weekly จะ reset |
| `◆ Gem 0/8%` `‹› C+GPT 0/0%` | Antigravity pool แต่ละกลุ่ม 5h / weekly |
| `▣ Codex 3/—%` | Codex 5h / weekly (`~` = snapshot เก่าที่ reset ไปแล้ว, `—` = ไม่มีข้อมูล) |

ตัวเลข % เปลี่ยนสีตาม threshold ของ theme (warn 80, crit 95) — icon ทุกตัวเป็น Unicode ช่องเดียว ไม่ต้องลง Nerd Font

### Style

เลือก layout ได้ด้วย `CLAUDE_STATUSINLINE_STYLE` (ค่าเริ่มต้น `main`, ชื่อผิดจะกลับไปใช้ `main`):

| Style | ลักษณะ |
|-------|--------|
| `main` | แนะนำ — icon, เส้นคั่น `│`, pill พื้นหลังหลังตัวเลขทุกชุด |
| `minimal` | สะอาดสุด — icon กับช่องว่าง ไม่มีเส้นคั่น ไม่มี pill |
| `compact` | ข้อมูลเท่าเดิมในที่น้อยลง — icon ทำหน้าที่คั่นเอง, ตัดหัว "Antigravity", pill เฉพาะ Claude |
| `accent` | ไฮไลต์ Claude บนแถบสีม่วง + ขีดเขียว `▌` ซ้ายสุด |
| `tiny` | text ล้วน ไม่มี icon คั่นด้วย `|` — แคบที่สุด |
| `table` | layout เก่า: บรรทัด model + ตาราง bar แยกแถว 5h / wk |

ดูตัวอย่างทุก style พร้อมกัน:

```bash
npm run styles
```

ตั้งค่าใน `~/.claude/settings.json`:

```json
"env": { "CLAUDE_STATUSINLINE_STYLE": "accent" }
```

หรือใส่หน้า command ของ statusline ตรงๆ: `"command": "CLAUDE_STATUSINLINE_STYLE=tiny node \"/path/to/src/statusline.mjs\""`

ถ้ารู้ความกว้าง terminal (`COLUMNS`) แล้วบรรทัดยาวเกิน จะสลับไปใช้ `tiny` ให้อัตโนมัติ

> `CLAUDE_STATUSINLINE_DENSITY=full` แบบเดิมยังใช้ได้ — เท่ากับเลือก style `table`

### Table style

```
✦ Claude Sonnet 4.6 | ━━━━━─────  28% | 50k/200k
   CLAUDE                                  │ ANTIGRAVITY                                                                    │ CODEX
5h ━━━───────  28% | Resets in 3 hr 57 min │ Gemini ━─────────  12% | Resets in 4 hr 59 min · Claude+GPT ━━━━━━━━─  87% ... │ ─────────   4% | Resets in 4 hr 12 min
wk ━─────────   9% | Resets in 2 d 23 hr   │ Gemini ━━━───────  28% | Resets in 2 d 7 hr    · Claude+GPT ─────────   4% ... │ ━─────────  11% | Resets in 3 d 8 hr
```

หนึ่ง column = หนึ่ง provider, หนึ่งแถว = หนึ่งช่วงเวลา (5h / weekly) column ไหนไม่มีข้อมูลจะถูกตัดออกทั้ง column ส่วนช่วงเวลาที่ provider นั้นไม่ได้รายงานจะขึ้น `—`

ถ้า terminal แคบเกิน จะค่อยๆ ลดรายละเอียดทีละขั้น: ตัดเวลา reset ของ Codex → ของ Claude → เหลือ Antigravity group ที่ใกล้เต็มสุด group เดียว (ทำงานเมื่อตั้ง `COLUMNS` ไว้เท่านั้น)

### Mascot

ค่าเริ่มต้นเป็น 🦖 วิ่งไปกลับบนราง 6 ช่อง ครบรอบใน 2 วินาที (เร็วขึ้นจากเดิม 3 เท่า) และเร็วขึ้นอีก 2.5 เท่าตอน Claude ทำงาน:

```
🦖               ← วิ่งไปทางขวา
  🦖
    🦖
     🦖          ← ถึงปลายราง วิ่งกลับ
    🦖
  🦖
🦖
```

ความกว้างที่ render คงที่ตลอด ตัวอื่นในบรรทัดจึงไม่ขยับตาม

| ค่า | ผล |
|-----|-----|
| `dino-emoji` (ค่าเริ่มต้น) | 🦖 วิ่งไปมา |
| `dino` | ไดโนเสาร์ ASCII — กลับหัวได้จริงตอนวิ่งกลับ (`~\_(o>` ↔ `<o)_/~`) |
| `cat` | แมวตัวเดิม `(=^.^=)` |
| `off` | ไม่แสดง |

```bash
export CLAUDE_STATUSINLINE_PET=dino
```

> emoji กลับหัวไม่ได้ใน terminal เลยได้แค่เคลื่อนที่ ถ้าอยากเห็นตัวหันกลับตอนวิ่งย้อนต้องใช้ `dino` (ASCII)

---

## Themes

เปลี่ยน theme ได้ 2 วิธี:

**วิธี 1 — CLI flag:**
```bash
claude-usage --theme tokyonight
```

**วิธี 2 — Environment variable** (ติดถาวรใน statusline):

macOS / Linux — เพิ่มใน `~/.zshrc` หรือ `~/.bashrc`:
```bash
export CLAUDE_STATUSINLINE_THEME=catppuccin
```

Windows — PowerShell:
```powershell
[Environment]::SetEnvironmentVariable("CLAUDE_STATUSINLINE_THEME", "catppuccin", "User")
```

### Themes ที่มี

| Theme | ลักษณะ | Bar chars |
|-------|--------|-----------|
| `default` | warm orange, เส้นบาง | `━━──` |
| `minimal` | simple green, ไม่มี border | `█░░░` |
| `catppuccin` | Catppuccin Mocha palette | `█░░░` |
| `tokyonight` | Tokyo Night dark palette | `█░░░` |
| `plain` | ไม่มีสี (ASCII only) | `###---` |

### Custom Theme

สร้างไฟล์ `~/.claude/statusinline-theme.json`:

```json
{
  "name": "my-theme",
  "bar": { "width": 12, "fill": "█", "empty": "░" },
  "colors": {
    "barOk":    [100, 200, 100],
    "barWarn":  [240, 180, 60],
    "barCrit":  [220, 60, 60],
    "text":     [220, 220, 220],
    "pet":      [255, 180, 255]
  },
  "labels": { "session": "Now", "weekly": "Week" },
  "icons":  { "model": "⚡", "session": "⏱", "weekly": "📆" },
  "warnThreshold": 75,
  "critThreshold": 90
}
```

---

## Animation

Cat animation ทำงานผ่าน Claude Code hooks:

| Hook | เหตุการณ์ | ผล |
|------|----------|-----|
| `PreToolUse` | Claude เรียก tool | set busy → cat วิ่ง + spinner หมุน |
| `Stop` | Claude ตอบเสร็จ | set idle → cat นั่ง + icon นิ่ง |

- **Idle**: `✦` icon + cat นั่ง `(=^.^=)ﾉ` — frame เปลี่ยนช้า (1.2 วิ/frame)
- **Busy**: `⠙` spinner + cat วิ่ง `ฅ(=^o^=)` — frame เปลี่ยนเร็ว (0.28 วิ/frame)

---

## โครงสร้างไฟล์

```
claude-statusinline/
├── install.mjs          ← installer (รันครั้งแรก)
├── claude-usage.sh      ← launcher สำหรับ macOS/Linux
├── claude-usage.ps1     ← launcher สำหรับ PowerShell
├── claude-usage.cmd     ← launcher สำหรับ CMD
├── src/
│   ├── statusline.mjs   ← Claude Code statusline (stdin → output)
│   ├── line.mjs         ← single-line renderer (pure, ทดสอบได้)
│   ├── styles.mjs       ← style presets (main, minimal, compact, accent, tiny, table)
│   ├── styles-preview.mjs ← `npm run styles`
│   ├── cli.mjs          ← terminal dashboard + watch mode + daemon commands
│   ├── daemon.mjs       ← background polling daemon (poll ทุก 30 วิ)
│   ├── auth.mjs         ← อ่าน OAuth token (Keychain / file)
│   ├── api.mjs          ← เรียก Anthropic usage API + cache 60s
│   ├── antigravity.mjs  ← ดึง quota จาก Antigravity language server + normalize
│   ├── antigravity-discovery.mjs ← หา port/csrf ของ language server ที่รันอยู่
│   ├── codex.mjs        ← อ่าน rate limit จาก session transcript ล่าสุดของ Codex
│   ├── cache.mjs        ← file cache ใน /tmp (มี resets_at expiry check)
│   ├── format.mjs       ← ANSI bars, time formatting
│   ├── themes.mjs       ← theme system
│   ├── state.mjs        ← busy/idle state สำหรับ animation
│   ├── runner.mjs       ← sprite วิ่งไปกลับบนราง (ไดโนเสาร์)
│   └── test.mjs         ← unit tests (`npm test`)
└── hooks/
    ├── pre-tool.mjs     ← set busy=true (PreToolUse hook)
    └── stop.mjs         ← set busy=false (Stop hook)
```

---

## ข้อมูล Usage

ดึงจาก `https://api.anthropic.com/api/oauth/usage` โดยใช้ OAuth token ของ Claude Code:

```json
{
  "five_hour":  { "utilization": 28, "resets_at": "2026-06-14T04:10:00Z" },
  "seven_day":  { "utilization":  9, "resets_at": "2026-06-17T00:00:00Z" }
}
```

- **five_hour** — current session window (rolling 5 ชั่วโมง)
- **seven_day** — weekly limit (reset ทุก 7 วัน)
- Cache 60 วินาที — ไม่ spam API

---

## Antigravity Quota

statusline จะแสดง quota ของ Antigravity ต่อท้ายด้านขวาโดยอัตโนมัติ ถ้าตรวจพบว่า Antigravity เปิดอยู่

Antigravity จัด model ทั้งหมดเป็น **2 กลุ่ม** แต่ละกลุ่มมี 2 หน้าต่างเวลา:

| Group | Models | Windows |
|-------|--------|---------|
| `Gemini` | Gemini Flash, Gemini Pro | 5h + weekly |
| `Claude+GPT` | Claude Opus, Claude Sonnet, GPT-OSS | 5h + weekly |

แต่ละบรรทัดแสดงทั้ง 2 กลุ่มของหน้าต่างนั้น เรียงลำดับเหมือนกันทุกบรรทัดเพื่อให้คอลัมน์ตรงกัน

> **หมายเหตุ:** language server มี endpoint `GetAvailableModels` ที่ให้ quota ราย model (28 ตัว) แต่ใช้ไม่ได้จริง — ค่าเป็น 0% เกือบตลอดเพราะเป็นคนละ limit กับ group bucket, reset พร้อมกันหมด, และมีทั้ง placeholder (`MODEL_PLACEHOLDER_*`) และรายการซ้ำปนมา จึงไม่ได้เอามาใช้

### ข้อมูลมาจากไหน

ไม่มี public API และไม่มีไฟล์ให้อ่าน — ข้อมูลมาจาก language server ที่ Antigravity รันไว้ในเครื่อง:

```
POST https://127.0.0.1:<port>/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary
     x-codeium-csrf-token: <token>
```

`port` และ `csrf token` เปลี่ยนทุกครั้งที่เปิดแอป จึงต้อง discover ใหม่จาก process list (`ps` + `lsof`) ผลลัพธ์ถูก cache ไว้ 15 นาที ส่วนตัว quota cache 60 วินาที ทำให้ render ปกติแทบไม่มี overhead

### ข้อจำกัด

- **Antigravity ต้องเปิดอยู่** ถ้าปิด บรรทัดฝั่งขวาจะหายไปเฉยๆ ไม่มี error
- เป็น internal RPC ไม่ใช่ API ที่ Google รองรับ — Antigravity อัปเดตแล้วอาจพังได้ กรณีนั้น statusline จะกลับไปแสดงเฉพาะฝั่ง Claude
- ถ้าตั้ง `COLUMNS` ไว้ statusline จะตัดเวลา reset ทิ้งก่อน แล้วค่อยตัดทั้ง segment เมื่อพื้นที่ไม่พอ

### ปิดการแสดงผล

```bash
export CLAUDE_STATUSINLINE_ANTIGRAVITY=off
```

---

## Codex Quota

Codex ไม่มี API ให้เรียก แต่มันบันทึก rate limit ที่ server ตอบกลับมาลงใน session transcript — statusline อ่านจากไฟล์ล่าสุดใน `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`

```json
"rate_limits": {
  "primary":   { "used_percent": 4.0, "window_minutes": 300,   "resets_at": 1764106846 },
  "secondary": { "used_percent": 7.0, "window_minutes": 10080, "resets_at": 1764557991 }
}
```

`primary` = 5h, `secondary` = weekly รองรับทั้ง `resets_at` (unix timestamp) และ `resets_in_seconds` (นับถอยหลังจาก timestamp ของเรคคอร์ด) เพราะ Codex เปลี่ยนรูปแบบระหว่างเวอร์ชัน

### ข้อจำกัด

- **เป็น snapshot ไม่ใช่ข้อมูลสด** — อัปเดตเฉพาะตอนรัน Codex ถ้าไม่ได้ใช้มานาน ตัวเลขจะเก่า
- เมื่อเลย reset time ไปแล้ว window นั้นหมุนไปรอบใหม่แล้ว statusline จะแสดง `0%` พร้อม stale marker `~` แทนที่จะนับถอยหลังต่อ
- บาง record บันทึกแค่ `primary` — window ที่ไม่มีข้อมูลจะขึ้น `—` (ตัวอ่านจะไล่ย้อนหลังหาค่าล่าสุดของแต่ละ window แยกกัน)

### ปิดการแสดงผล

```bash
export CLAUDE_STATUSINLINE_CODEX=off
```

---

## Troubleshooting

**Statusline ไม่แสดง / ว่างเปล่า**
```bash
# ตรวจสอบ settings.json
cat ~/.claude/settings.json | grep statusLine

# ทดสอบ script โดยตรง
echo '{}' | node /path/to/src/statusline.mjs
```

**Usage แสดง 0% ตลอด**
```bash
# ตรวจสอบ token
node -e "import('./src/auth.mjs').then(m => console.log(m.getOAuthToken() ? 'OK' : 'NOT FOUND'))"

# ดู raw API response
claude-usage --json
```

**Animation ไม่ทำงาน**
```bash
# ตรวจสอบ state file
cat ~/.claude/statusinline-state.json

# ตรวจสอบ hooks ใน settings
cat ~/.claude/settings.json | grep -A5 hooks
```

**macOS: token ไม่เจอ**
```bash
# ตรวจสอบ Keychain
security find-generic-password -s "Claude Code-credentials" -w | python3 -m json.tool | grep accessToken
```

**Statusline ยังแสดง 100% หลัง session reset**

ปัญหานี้ถูกแก้แล้ว — ระบบมี 2 ชั้นป้องกัน:
1. Cache จะ expire อัตโนมัติเมื่อ `resets_at` ผ่านไปแล้ว → fetch ข้อมูลใหม่ทันที
2. Render layer ตรวจสอบ `resets_at` โดยตรง — ถ้าผ่านไปแล้ว แสดง `0%  ↻ Reset` เสมอ ไม่ว่า cache จะมีค่าใดก็ตาม

หลัง session reset พอส่ง prompt แรก statusline จะแสดง:
```
⏱ Current ░░░░░░░░░░   0%  ↻ Reset
```

ถ้ายังพบปัญหา ลบ cache ด้วยมือ:
```bash
# Windows
del %TEMP%\claude-statusinline\usage.json

# macOS / Linux
rm /tmp/claude-statusinline/usage.json
```

**Daemon หยุดทำงานหลัง reboot**

Daemon ไม่ได้ auto-start หลังเปิดเครื่อง — ต้อง start ใหม่เอง:
```bash
claude-usage daemon start
```
