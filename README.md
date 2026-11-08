# SkillQuest

![CI](https://github.com/CMSC-495-GroupProject/skillquest/actions/workflows/ci.yml/badge.svg)

SkillQuest builds a personalized learning roadmap for an employee. It compares their current skills with the requirements of a target role, ranks training that closes the gaps, and tracks progress with milestones and badges.

CMSC 495 Computer Science Capstone, University of Maryland Global Campus, Fall 2026.

## Backend quick start

Requires Python 3.11 or newer.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -e "backend[dev]"
cp .env.example .env            # then fill in the values
cd backend
flask --app skillquest seed     # creates the database with synthetic data
flask --app skillquest run      # http://127.0.0.1:5000/api/health
```

Run the tests from `backend/` with `pytest`, and lint with `ruff check .`.
