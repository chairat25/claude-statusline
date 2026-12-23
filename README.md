# claude-statusinline

Claude Code usage tracker — แสดง usage และ reset time ใน statusline และ terminal

```
✦ Opus 5.5 | ctx ▆▆▆▆▆▆ 14% ✓ 137k/1.0m | 5h ▆▆▆▆▆▆ 0% ✓ | 7d ▆▆▆▆▆▆ 25% ✓ ↻ 6d0h
```

ข้อมูลดึงจาก Anthropic API จริง (`api.anthropic.com/api/oauth/usage`) — ตรงกับที่เห็นบน claude.ai

---

## 🎨 Styles & Branches

แต่ละ style อยู่คนละ branch — เลือก branch ที่ต้องการ แล้วรัน `node install.mjs`

> 📍 **branch นี้: `style/status-meter`** (เหมือนกับ `main`)

| Style | Branch | จุดเด่น |
|---|---|---|
| **Status meter** 📍 | [`style/status-meter`](https://github.com/chairat25/claude-statusline/tree/style/status-meter) · `main` | บรรทัดเดียว ctx / 5h / 7d · สีหลอดไล่จากเขียวไปแดงตาม % · ไอคอน `✓ ▲ ✗` + ป้าย `warn/high/crit` |
| **Multi-provider styles** | [`feat/statusline-styles`](https://github.com/chairat25/claude-statusline/tree/feat/statusline-styles) | รวม quota Claude + Antigravity + Codex · เลือก style ได้ · มาสคอตไดโนเสาร์ |

**Status meter** — `style/status-meter`
```
✦ Opus 5.5 | ctx ▆▆▆▆▆▆ 14% ✓ 137k/1.0m | 5h ▆▆▆▆▆▆ 93% ✗ crit ↻ 1h07m | 7d ▆▆▆▆▆▆ 25% ✓ ↻ 6d0h
```

**Multi-provider styles** — `feat/statusline-styles`
```
● Opus 5.5 │ ≣ high │ ▤ 79k/1.0m │ ◔ 8% │ ✻ Claude  52/14%  │ ◷ 4h13m/23h43m │ ✦ Antigravity  ◆ Gem  0/8%  · ‹› C+GPT  0/0%  │ ▣ Codex  3/—%
```

**สลับ style:** statusline รันจากโฟลเดอร์โปรเจกต์โดยตรง แค่สลับ branch ก็เปลี่ยนทันที
```bash
git checkout style/status-meter        # หรือ feat/statusline-styles
```
ถ้าต้องการ 3 บรรทัดแบบเดิม (เฉพาะ status meter): ตั้ง env `CLAUDE_STATUSINLINE_LAYOUT=multi`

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

หลังติดตั้ง `install.mjs` แล้ว statusline จะแสดงอัตโนมัติใน Claude Code:

```
✦ Claude Sonnet 4.6 | ▆▆▆░░░░░░░  28% | 50k/200k  (=^.^=)ﾉ

⏱ Current | ▆▆▆░░░░░░░  28% | Resets in 3 hr 57 min
📅 Weekly  | ▆░░░░░░░░░   9% | Resets in 71 hr 47 min
```

**ขณะ Claude กำลังตอบ** (busy) — spinner หมุน + cat วิ่ง:
```
⠙ Claude Sonnet 4.6 | ▆▆▆░░░░░░░  28% | 50k/200k  ฅ(=^o^=)

⏱ Current | ▆▆▆░░░░░░░  28% | Resets in 3 hr 57 min
📅 Weekly  | ▆░░░░░░░░░   9% | Resets in 71 hr 47 min
```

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
| `default` | warm orange, classic | `▆▆▆▆` |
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
│   ├── cli.mjs          ← terminal dashboard + watch mode + daemon commands
│   ├── daemon.mjs       ← background polling daemon (poll ทุก 30 วิ)
│   ├── auth.mjs         ← อ่าน OAuth token (Keychain / file)
│   ├── api.mjs          ← เรียก Anthropic usage API + cache 60s
│   ├── cache.mjs        ← file cache ใน /tmp (มี resets_at expiry check)
│   ├── format.mjs       ← ANSI bars, time formatting
│   ├── themes.mjs       ← theme system
│   └── state.mjs        ← busy/idle state สำหรับ animation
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
