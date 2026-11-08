# Installation guide

SkillQuest runs locally on Windows, macOS or Linux. Plan on about 10 minutes.

## 1. Prerequisites

| Tool | Version | Check |
|---|---|---|
| Git | any recent | `git --version` |
| Python | 3.11 or newer | `python --version` (macOS/Linux may need `python3`) |
| Node.js | 20 or newer | `node --version` |

Install Git from <https://git-scm.com/downloads>, Python from <https://www.python.org/downloads/> (on Windows, tick "Add python.exe to PATH"), and Node.js LTS from <https://nodejs.org/>.

## 2. Get the code

```bash
git clone https://github.com/CMSC-495-GroupProject/skillquest.git
cd skillquest
```

## 3. Backend

```bash
python -m venv .venv
```

Activate it:

- Windows (PowerShell): `.venv\Scripts\Activate.ps1`
- Windows (Command Prompt): `.venv\Scripts\activate.bat`
- macOS / Linux: `source .venv/bin/activate`

Then:

```bash
pip install -e "backend[dev]"
```

## 4. Configuration

Copy the example settings and edit them:

```bash
cp .env.example .env        # Windows Command Prompt: copy .env.example .env
```

| Setting | What to put |
|---|---|
| `SKILLQUEST_SECRET_KEY` | Any long random string. Generate one with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `ANTHROPIC_API_KEY` | Your Anthropic API key, or leave empty to use rule-based ranking only |
| `SKILLQUEST_LLM` | `anthropic` (default), `off` (rule-based only) or `fake` (deterministic, for testing) |

Never commit `.env`. It is already listed in `.gitignore`.

## 5. Database

```bash
cd backend
flask --app skillquest seed
```

This creates `backend/instance/skillquest.db` with synthetic data (500 employees, 50 roles, 30 skills, 40 courses) and three local demo accounts. Running it again resets everything.

## 6. Frontend

```bash
cd ../frontend
npm ci
npm run build
```

## 7. Run

```bash
cd ../backend
flask --app skillquest run
```

Open <http://127.0.0.1:5000> and log in with a demo account:

| Role | Email | Password |
|---|---|---|
| Employee | `ana@skillquest.test` | `SkillQuest495!` |
| Manager | `manager@skillquest.test` | `SkillQuest495!` |
| Admin | `admin@skillquest.test` | `SkillQuest495!` |

These accounts exist only in the local synthetic database.

### Development mode (hot reload)

Run the API (`flask --app skillquest run --debug` in `backend/`) and, in a second terminal, the Vite dev server (`npm run dev` in `frontend/`). Open <http://localhost:5173>; API calls are proxied to port 5000.

## 8. Verify

```bash
cd backend && pytest            # backend tests
cd ../frontend && npm test      # frontend tests
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `flask: command not found` | Activate the virtual environment (step 3) |
| Page says "Frontend not built" | Run `npm run build` in `frontend/` |
| Recommendations say "rule-based order" | No API key, `SKILLQUEST_LLM=off`, or the model timed out. The app still works |
| Logged out after restarting the server | Set `SKILLQUEST_SECRET_KEY` in `.env` |
| `SERVICE_UNAVAILABLE` errors | Another process is holding the database; stop it or wait a few seconds |
| PowerShell will not activate the venv | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once |
