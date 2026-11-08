# SkillQuest user manual

SkillQuest helps you plan the training you need for the role you want next. It compares your skills with the role's requirements, recommends courses in the order that closes your gaps fastest, and tracks your progress with milestones and badges.

Recommendations support your career decisions. They never change your profile, your manager's view of you, or any promotion decision.

- [Getting around](#getting-around)
- [Employees](#employees)
- [Managers and HR reviewers](#managers-and-hr-reviewers)
- [Administrators](#administrators)
- [What the messages mean](#what-the-messages-mean)
- [Troubleshooting](#troubleshooting)

## Logging in

Open SkillQuest in Chrome or Edge and log in with your work email and password. After five wrong passwords in 15 minutes, you have to wait before trying again. If you cannot log in, contact your administrator. If your session expires while you work, you return to the login page; after logging in you come back to where you were, and anything you had typed is still there.

![Login](images/01-login.jpg)

## Getting around

The bar at the top holds the main sections: **Home**, **Roadmap**, **Catalog** and **Profile** for employees. On a phone they move to a tab bar at the bottom of the screen. The search box in the bar searches the course catalog. Select your initials in the top right corner to switch between the light and dark theme (or match your device), and to log out. The theme choice is remembered on that browser.

## Employees

### Home

After you log in, **Home** shows the hours left and your badge count beside the greeting, then one card: the course to take next, what it teaches and the skill level it takes you to (with **Start course** or **Mark complete**), beside your roadmap progress and the milestones up to your target role. Below it are your courses (switch between **To do** and **Done**; select one to preview it), your largest skill gaps with the course that closes each one, and your badges with progress toward the next.

![Home](images/09-home.jpg)

### 1. Rate your skills

The first time you log in, SkillQuest walks you through your skills one area at a time (Business, Data, Engineering and so on). Rate each skill you have from 1 (beginner) to 5 (expert) and leave the rest as **None**. The guide at the top says what each level means. Use **Next** and **Back**, or jump to an area with the buttons above the list. The last step shows all your answers before you select **Save my assessment**. This becomes your starting profile.

![Skills self-assessment](images/02-assessment.jpg)

### 2. Choose a target role

From **Roadmap** (or the empty Home screen), select **Change target role** or **Choose a target role**. Pick a career path, then a level on its ladder (your goal and your current roadmap are marked). Under the ladder you see how many of that role's skills you already meet. Then select **Get recommendations**. Ranking takes a few seconds. The ranked courses become your roadmap. If you already have a roadmap for a different role, SkillQuest shows how many courses it has and asks before replacing it; progress on courses that stay on the list is kept.

You see:

- **Your skill gaps**: a bar for each skill the role needs. The filled part is your level and the tick mark is the level the role needs. "No: needs a reviewer" means no course covers that skill.
- **Ranked courses**: the best next step first, with a sentence explaining which gap it closes, plus the course length, level and provider.
- **Thumbs up / thumbs down** buttons. Your ratings help improve future recommendations; they never affect you personally.

![Recommendations](images/03-recommendations.jpg)

### 3. Ask for a human review

If the suggestions do not fit, or SkillQuest finds a gap no course covers, select **Ask HR to review** below the courses (the form opens by itself when SkillQuest suggests a review). You can add a note for the reviewer (up to 500 characters). Your manager sees the request, and your roadmap updates when they respond. Only one review can be open for a set of recommendations.

![Asking for a review](images/06-ask-for-review.jpg)

### 4. Follow your roadmap

**Roadmap** starts with one bar showing how far you are through the Foundations, Intermediate and Advanced milestones, with your overall progress in the ring at the top. Below it, each milestone lists its courses along a line: finished ones are checked, the course to take next is raised as a card, and later milestones are dashed. Each course shows its length, provider and the skills it raises (select **Why this course** for the reason). Select **Start** when you begin a course and **Mark complete** when you finish. Finished milestones fold away; use the arrow to open them again. Completing a course raises the matching skills in your profile, so your next recommendations take your progress into account. A completed course cannot be set back to in progress. A short confirmation appears in the corner after each change, and earning a badge shows a celebration card.

![Roadmap](images/04-roadmap.jpg)

### 5. Browse the catalog

**Catalog** opens with your goal ("Grow toward Data Analyst"), a search box and a **Start here** course picked for that role. Filter by subject area with the pills under it, or by level. Every course is grouped by subject area, and courses on your roadmap are marked. Above the full list, **Recommended for** your role shows courses that close your skill gaps for the role you chose, and **Featured** shows courses that are often on other people's roadmaps. Select any course to preview it: what it teaches compared with your current level, similar courses, and a link to your roadmap or to build a learning path.

![Catalog](images/11-catalog.jpg)

![Course preview](images/12-catalog-preview.jpg)

### 6. Your profile: skills and badges

**Profile** starts with a summary: skills rated, how many of your target role's needs you meet, roadmap courses done and badges earned.

**Skills** lists your skills by area. Each meter shows your level, with the level your target role needs in a lighter shade, and says where the level came from: your assessment, an import from the HR system, or a course you completed. Skills the role needs that you have not rated are listed too. Select **Edit skills** to change levels, then **Save skills**. Get new recommendations afterwards to update your roadmap.

**Achievements** shows every badge. Earned badges show the date; locked ones show how close you are, such as "Foundations: 1 of 2".

| Badge | How to earn it |
|---|---|
| First Course Complete | Complete any course on your roadmap |
| Milestone Reached | Complete every course in one milestone |
| Five Courses | Complete five courses |
| Roadmap Complete | Complete your whole roadmap |

![Profile](images/10-profile.jpg)

## Managers and HR reviewers

**Review queue** lists review requests from your direct reports, oldest first, with **Open** and **Resolved** tabs and a note of how long the oldest request has waited. Administrators see every request.

Open a request to see the employee's note, their skill gaps and the suggested courses, with your decision panel on the right. Then either:

- **Approve suggestions** to keep the list as it is, or
- search the catalog by course or skill, **Add** up to 10 courses (courses that teach the employee's gaps are listed first, and **Uncovered gap** marks ones that teach a skill the suggestions miss), put them in order with the up and down arrows, add an optional note, and select **Replace with N selected**.

When the request says no course matched, **Replace** is the main button, because approving would leave that gap open. Both choices ask you to confirm before anything changes. Your list becomes the employee's roadmap, and your note appears as the reason on the first course.

Each request can be resolved once. If two reviewers act at the same time, the first one wins and the second sees a message that it is already resolved. Managers can view a report's skills, roadmap and badges but cannot change them.

![Manager review](images/07-manager-review.jpg)

## Administrators

**Admin** opens with three numbers: recommendations made, the share ranked by AI, and the active prompt version. Below them:

- **Import from the HR system**: choose **Employee skills** (columns `employee_id, skill_id, proficiency`) or **Role requirements** (columns `role_id, skill_id, min_proficiency`), then drag a UTF-8 CSV file of 1 MB or less onto the box, or select **Choose a CSV file**. **Download template** gives you a file with the right columns and an example row. Other file types and larger files are refused before upload. If a required column is missing, nothing is imported. Otherwise, valid rows are saved and each rejected row is listed with its line number and the problem.
- **AI prompt versions**: the versions of the ranking instructions, their measured accuracy and fairness results, and which one is active. New versions are created and tested from the command line (see the README). A version can only go live with at least 80% top-3 accuracy and a passing fairness check.
- **Recommendation audit**: a bar per role showing how many recommendations were ranked by AI and how many by rules or a reviewer. **Show as a table** adds average gaps and confidence. It contains no employee names or IDs.

![Admin](images/08-admin.jpg)

## What the messages mean

| Message | Meaning |
|---|---|
| "AI ranking was unavailable, so these courses are in rule-based order" | The AI service did not answer in time or is switched off. The list is ordered by the biggest, most important gaps first. Everything else works normally |
| "No: needs a reviewer" under a skill gap | No course in the catalog teaches this skill to the level needed. Ask HR to review |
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
| A page says "We could not load this" | Select **Try again**. If it keeps happening, give the reference number to the administrator |
| My skills changed after completing a course | Expected: completing a course raises the skills it teaches |
