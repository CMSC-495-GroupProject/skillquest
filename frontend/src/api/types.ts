export type Role = "employee" | "manager" | "admin";
export type Source = "model" | "rule_based" | "reviewer";
export type Status = "not_started" | "in_progress" | "completed";

export interface LoginResponse {
  token: string;
  expires_in: number;
  role: Role;
  employee_id: number;
}

export interface Me {
  employee_id: number;
  name: string;
  role: Role;
  career_goal_role_id: number | null;
  assessed_at: string | null;
}

export interface Skill {
  id: number;
  name: string;
  category: string;
  /** Can-do statements for levels 1 to 5. */
  levels: string[];
  /** True when the skill has an optional quick check. */
  quick_check?: boolean;
}

export interface RoleSummary {
  id: number;
  title: string;
  family: string;
  level: number;
}

export type SkillSource = "self" | "assessment" | "import" | "training";
export type Confidence = "guess" | "fair" | "sure";

export interface ProfileSkill {
  skill_id: number;
  name: string;
  category: string;
  proficiency: number;
  source: SkillSource;
  confidence: Confidence | null;
  /** Name of the manager who confirmed this level. */
  confirmed_by: string | null;
  confirmed_at: string | null;
  /** When a quick check passed at this level. */
  checked_at: string | null;
}

export interface Profile {
  id: number;
  name: string;
  career_goal_role_id: number | null;
  assessed_at: string | null;
  pace_hours: number;
  skills: ProfileSkill[];
}

export interface SkillGap {
  skill_id: number;
  name: string;
  current: number;
  required: number;
  gap: number;
  matched: boolean;
}

export interface RecommendationItem {
  training_id: number;
  title: string;
  priority: number;
  reason: string;
}

export interface RecommendationSet {
  recommendation_id: string;
  /** Null while the set is only a preview. */
  started_at: string | null;
  skipped_training_ids: number[];
  source: Source;
  model_version: string | null;
  confidence: number | null;
  escalation_suggested: boolean;
  message: string | null;
  gaps: SkillGap[];
  recommendations: RecommendationItem[];
}

export interface RoadmapItem {
  training_id: number;
  title: string;
  priority: number;
  status: Status;
  milestone: string;
  reason: string;
  updated_at: string | null;
  completed_at: string | null;
}

export interface Roadmap {
  target_role_id: number | null;
  progress_pct: number;
  source: Source | null;
  recommendation_id: string | null;
  started_at: string | null;
  updated_by_reviewer: boolean;
  items: RoadmapItem[];
}

export interface ProgressResult {
  progress_pct: number;
  badges_earned: string[];
}

export interface Badge {
  badge_id: number;
  name: string;
  description: string;
  earned_on: string;
}

export interface BadgeInfo {
  badge_id: number;
  code: "first_course" | "milestone" | "five_courses" | "roadmap_complete";
  name: string;
  description: string;
}

export type EscalationReason = "low_confidence" | "no_matching_training" | "employee_request";

export interface Escalation {
  escalation_id: number;
  recommendation_id: string;
  employee_id: number;
  employee_name?: string;
  reason: EscalationReason;
  comment: string | null;
  status: "open" | "resolved";
  decision: "approve" | "replace" | null;
  training_ids: number[];
  note: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface EscalationDetail extends Escalation {
  recommendation: RecommendationSet;
}

export interface EscalationPage {
  page: number;
  page_size: number;
  total: number;
  items: Escalation[];
}

export interface TrainingSummary {
  training_id: number;
  title: string;
  level: number;
  hours: number;
  provider: string;
  description: string;
  learners?: number;
  skills: { skill_id: number; name: string; raises_to: number }[];
}

export interface ImportResult {
  rows_imported: number;
  rows_rejected: number;
  errors: { row: number; message: string }[];
}

export interface PromptVersion {
  version: string;
  top3_accuracy: number | null;
  fairness_passed: boolean | null;
  approved: boolean;
  active: boolean;
  created_at: string;
}

export interface AuditRow {
  role: string;
  source: string;
  requests: number;
  avg_gaps: number;
  avg_confidence: number | null;
}

export interface RoleRequirements {
  role_id: number;
  title: string;
  required_skills: { skill_id: number; name: string; min_proficiency: number; importance: number }[];
}

export interface RoleMatch {
  role_id: number;
  title: string;
  family: string;
  level: number;
  required: number;
  met: number;
  met_skills: string[];
  gaps: { skill_id: number; name: string; current: number; required: number }[];
  hours: number;
  course_ids: number[];
}

export interface RoleMatchList {
  goal_role_id: number | null;
  roles: RoleMatch[];
}

export interface Checkin {
  training_id: number;
  title: string;
  skills: { skill_id: number; name: string; current: number; level: number; statement: string | null }[];
}

export interface Confirmation {
  confirmation_id: number;
  employee_id: number;
  employee_name: string;
  skill_id: number;
  skill_name: string;
  level: number;
  statement: string | null;
  status: "open" | "confirmed" | "suggested" | "accepted" | "declined";
  suggested_level: number | null;
  note: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface QuickCheck {
  skill_id: number;
  name: string;
  claimed_level: number;
  questions: { question_id: number; level: number; prompt: string; snippet: string | null; options: string[]; code: boolean }[];
}

export interface QuickCheckResult {
  skill_id: number;
  claimed_level: number;
  result: "matched" | "higher" | "lower";
  correct: number;
  total: number;
  course: { training_id: number; title: string; hours: number } | null;
}
