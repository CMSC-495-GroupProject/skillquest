# SkillQuest user manual

SkillQuest helps you plan the training you need for the role you want next. It compares your skills with the role's requirements, recommends courses in the order that closes your gaps fastest, and tracks your progress with milestones and badges.

Recommendations support your career decisions. They never change your profile, your manager's view of you, or any promotion decision.

- [Employees](#employees)
- [Managers and HR reviewers](#managers-and-hr-reviewers)
- [Administrators](#administrators)
- [What the messages mean](#what-the-messages-mean)
- [Troubleshooting](#troubleshooting)

## Logging in

Open SkillQuest in Chrome or Edge and log in with your work email and password. After five wrong passwords in 15 minutes, you have to wait before trying again. If your session expires while you work, you return to the login page; after logging in you come back to where you were, and anything you had typed is still there.

![Login](images/01-login.jpg)

## Employees

### 1. Rate your skills

The first time you log in, you rate the skills you have, from 1 (beginner) to 5 (expert). Leave skills you do not have as **None**. This becomes your starting profile. You can change it later under **My skills**.

![Skills self-assessment](images/02-assessment.jpg)

### 2. Find courses for a target role

Open **Find courses**, choose the role you want, and select **Get recommendations**. Ranking takes a few seconds.

You see:

- **Your skill gaps**: each skill the role needs, your level, the level needed, and whether a course exists for it.
- **Ranked courses**: the best next step first, with a sentence explaining which gap it closes.
- **Helpful / Not helpful** buttons. Your ratings help improve future recommendations; they never affect you personally.

![Recommendations](images/03-recommendations.jpg)

### 3. Ask for a human review

If the suggestions do not fit, or SkillQuest finds a gap no course covers, select **Ask HR to review**. You can add a note for the reviewer (up to 500 characters). Your manager sees the request, and your roadmap updates when they respond. Only one review can be open for a set of recommendations.

![Asking for a review](images/06-ask-for-review.jpg)

### 4. Follow your roadmap

**Roadmap** shows your recommended courses grouped into Foundations, Intermediate and Advanced milestones, with your overall progress. Select **Start** when you begin a course and **Mark complete** when you finish. Completing a course raises the matching skills in your profile, so your next recommendations take your progress into account. A completed course cannot be set back to in progress.

![Roadmap](images/04-roadmap.jpg)

### 5. Earn badges

| Badge | How to earn it |
|---|---|
| First Course Complete | Complete any course on your roadmap |
| Milestone Reached | Complete every course in one milestone |
| Five Courses | Complete five courses |
| Roadmap Complete | Complete your whole roadmap |

![Badges](images/05-badges.png)

## Managers and HR reviewers

**Review queue** lists review requests from your direct reports, oldest first. Administrators see every request.

Open a request to see the employee's note, their skill gaps, and the suggested courses side by side. Then either:

- **Approve suggestions** to keep the list as it is, or
- select up to 10 courses in the order you want them taken, add an optional note, and **Replace**. Your list becomes the employee's roadmap, and your note appears as the reason on the first course.

Each request can be resolved once. If two reviewers act at the same time, the first one wins and the second sees a message that it is already resolved. Managers can view a report's skills, roadmap and badges but cannot change them.

![Manager review](images/07-manager-review.jpg)

## Administrators

**Admin** has three sections:

- **Import from the HR system (CSV)**: choose **Employee skills** (columns `employee_id, skill_id, proficiency`) or **Role requirements** (columns `role_id, skill_id, min_proficiency`), then pick a UTF-8 CSV file of 1 MB or less. If a required column is missing, nothing is imported. Otherwise, valid rows are saved and each rejected row is listed with its line number and the problem.
- **AI prompt versions**: the versions of the ranking instructions, their measured accuracy and fairness results, and which one is active. New versions are created and tested from the command line (see the README). A version can only go live with at least 80% top-3 accuracy and a passing fairness check.
- **Recommendation audit**: counts by role and source with average gaps and confidence. It contains no employee names or IDs.

![Admin](images/08-admin.jpg)

## What the messages mean

| Message | Meaning |
|---|---|
| "AI ranking was unavailable, so these courses are in rule-based order" | The AI service did not answer in time or is switched off. The list is ordered by the biggest, most important gaps first. Everything else works normally |
| "No: needs a reviewer" in the gap table | No course in the catalog teaches this skill to the level needed. Ask HR to review |
| "These suggestions may not fully cover your gaps" | The courses close less than 40% of your gaps, or one gap has no course |
| "No skill gaps for this role." | You already meet every requirement for the role |
| "Complete the self-assessment first." | Rate your skills before asking for recommendations |
| "Your reviewer updated this roadmap." | Your manager replaced the suggested courses |
| "Too many requests. Slow down." | More than 60 actions in a minute. Wait a moment |

## Troubleshooting

| Problem | What to do |
|---|---|
| I was sent back to the login page | Your session lasts one hour. Log in again; your typed input is kept |
| A button does nothing and an error shows a request ID | Try again. If it keeps happening, give the request ID to the administrator |
| My roadmap is empty | Get recommendations for a target role first |
| My skills changed after completing a course | Expected: completing a course raises the skills it teaches |
