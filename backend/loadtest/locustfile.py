"""25-user load test (Unit 2 NFR: 95% of responses under 2 seconds on seed data).

Seed with load-test accounts first:  flask --app skillquest seed --load-users 25
Start the app with SKILLQUEST_LLM=fake (or off) so the numbers measure SkillQuest, not the model's latency;
docs/evidence/llm-latency.txt measures the model separately.
Run headless and save CSV results:
  locust -f loadtest/locustfile.py --headless -u 25 -r 5 -t 2m --host http://127.0.0.1:5000 --csv ../docs/evidence/load
"""
import itertools

from locust import HttpUser, between, task

PASSWORD = "SkillQuest495!"
_numbers = itertools.count(1)
ROLES = [2, 6, 14, 22, 30]


class Employee(HttpUser):
    wait_time = between(1, 3)  # about 30 requests a minute, under the 60 a minute per-user limit

    def on_start(self):
        n = next(_numbers)
        resp = self.client.post("/api/auth/login", json={"email": f"loadtest{n:02d}@skillquest.test",
                                                         "password": PASSWORD}, name="/api/auth/login")
        body = resp.json()
        self.employee_id = body["employee_id"]
        self.client.headers["Authorization"] = f"Bearer {body['token']}"
        self.role = ROLES[n % len(ROLES)]
        skills = self.client.get(f"/api/employees/{self.employee_id}/profile",
                                 name="/api/employees/[id]/profile").json()["skills"]
        self.skill_id = next(s["skill_id"] for s in skills if s["proficiency"])

    @task(4)
    def profile(self):
        self.client.get(f"/api/employees/{self.employee_id}/profile", name="/api/employees/[id]/profile")

    @task(4)
    def roadmap(self):
        self.client.get(f"/api/employees/{self.employee_id}/roadmap", name="/api/employees/[id]/roadmap")

    @task(2)
    def requirements(self):
        self.client.get(f"/api/roles/{self.role}/requirements", name="/api/roles/[id]/requirements")

    @task(2)
    def badges(self):
        self.client.get(f"/api/employees/{self.employee_id}/badges", name="/api/employees/[id]/badges")

    @task(1)
    def roles(self):
        self.client.get("/api/roles")

    @task(2)
    def recommend(self):
        self.client.post("/api/recommendations", json={"employee_id": self.employee_id, "target_role_id": self.role},
                         name="/api/recommendations")

    @task(2)
    def role_matches(self):
        self.client.get(f"/api/employees/{self.employee_id}/role-matches", name="/api/employees/[id]/role-matches")

    @task(1)
    def checkins(self):
        self.client.get(f"/api/employees/{self.employee_id}/checkins", name="/api/employees/[id]/checkins")

    @task(1)
    def quick_check(self):
        self.client.get(f"/api/employees/{self.employee_id}/quick-checks/{self.skill_id}",
                        name="/api/employees/[id]/quick-checks/[skill]")
