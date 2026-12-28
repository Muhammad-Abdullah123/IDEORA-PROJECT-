export type Role = 'ADMIN' | 'MEMBER' | 'REVIEWER' | 'PROJECT_LEAD';

export type AccountStatus =
  | 'PENDING_EMAIL_VERIFICATION'
  | 'EMAIL_VERIFIED'
  | 'PENDING_ADMIN_APPROVAL'
  | 'ADDITIONAL_INFO_REQUIRED'
  | 'APPROVED'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'DISABLED';

export type IdeaStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CONVERTED_TO_PROJECT';

export type ProjectStatus =
  | 'PLANNING'
  | 'IN_PROGRESS'
  | 'REVIEW'
  | 'COMPLETED'
  | 'LAUNCHED';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type EvaluationRecommendation =
  | 'RECOMMEND_APPROVAL'
  | 'REQUEST_REVISION'
  | 'RECOMMEND_REJECTION';

export type SecurityAlertType =
  | 'INVALID_CREDENTIALS'
  | 'TOO_MANY_ATTEMPTS'
  | 'ACCOUNT_TEMPORARILY_RESTRICTED'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_PENDING_APPROVAL'
  | 'ACCOUNT_REJECTED'
  | 'ACCOUNT_SUSPENDED'
  | 'PASSWORD_RESET_SUCCESSFUL'
  | 'VERIFICATION_LINK_EXPIRED'
  | 'UNAUTHORIZED_ACCESS'
  | 'SESSION_EXPIRED'
  | 'UNEXPECTED_SERVER_ERROR'
  | 'INFO_SUCCESS';

export interface SecurityAlertPayload {
  type: SecurityAlertType;
  title: string;
  message: string;
  severity: 'error' | 'warning' | 'info' | 'success';
  code?: string;
  retryAfterSeconds?: number;
  manualDismiss?: boolean;
  actionLabel?: string;
  actionPath?: string;
}

export interface UserProfile {
  department?: string;
  skills?: string[];
  areasOfInterest?: string[];
  expertise?: string;
  technicalSkills?: string[];
  evaluationCategories?: string[];
  projectExperience?: string;
  organization?: string;
  avatarUrl?: string;
  bio?: string;
  encryptedPhone?: string;
}

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  requestedRole: Role;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  profile: Omit<UserProfile, 'encryptedPhone'>;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface SessionSummary {
  id: string;
  userAgent: string;
  ipAddress: string;
  rememberMe: boolean;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AccountApprovalRecord {
  id: string;
  userId: string;
  applicantName: string;
  applicantEmail: string;
  requestedRole: Role;
  assignedRole?: Role;
  emailVerified: boolean;
  accountStatus: AccountStatus;
  invitationUsed: boolean;
  invitationCodeMasked?: string;
  department?: string;
  skills?: string[];
  expertise?: string;
  projectExperience?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  decision?: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';
  reason?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface InvitationSummary {
  id: string;
  codeMasked: string;
  role: Role;
  invitedEmail?: string;
  note?: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  revokedAt?: string;
  createdByName: string;
  createdAt: string;
}

export interface UploadedFileSummary {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  scanStatus: 'CLEAN' | 'QUARANTINED' | 'REJECTED';
  scanEngine: string;
  scanDetails: string;
  uploaderId: string;
  uploaderName?: string;
  createdAt: string;
  downloadUrl?: string;
}

export interface IdeaSummary {
  id: string;
  title: string;
  problem: string;
  proposedSolution: string;
  targetUsers: string;
  expectedValue: string;
  category: string;
  authorId: string;
  authorName: string;
  authorDepartment?: string;
  status: IdeaStatus;
  assignedReviewerIds: string[];
  assignedReviewers?: { id: string; fullName: string }[];
  voteCount: number;
  userHasVoted: boolean;
  commentCount: number;
  evaluationCount: number;
  decisionReason?: string;
  decidedByName?: string;
  decidedAt?: string;
  linkedProjectId?: string;
  attachments: UploadedFileSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface CommentRecord {
  id: string;
  ideaId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  parentCommentId: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationRecord {
  id: string;
  ideaId: string;
  ideaTitle?: string;
  reviewerId: string;
  reviewerName: string;
  feasibility: number;
  expectedImpact: number;
  usefulness: number;
  complexity: number;
  requiredResources: string;
  notes: string;
  recommendation: EvaluationRecommendation;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecord {
  id: string;
  projectId: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName?: string;
  priority: TaskPriority;
  deadline: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MilestoneRecord {
  id: string;
  projectId: string;
  title: string;
  targetDate: string;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  sourceIdeaId: string;
  sourceIdeaTitle?: string;
  title: string;
  description: string;
  category: string;
  projectLeadId: string;
  projectLeadName: string;
  teamMemberIds: string[];
  teamMembers?: { id: string; fullName: string; role: Role }[];
  status: ProjectStatus;
  startDate: string;
  targetDate: string;
  imageUrl?: string;
  completionPercent: number;
  taskCount: number;
  completedTaskCount: number;
  milestoneCount: number;
  completedMilestoneCount: number;
  deliveryUpdate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  eventType: string;
  title: string;
  message: string;
  read: boolean;
  actionPath?: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  requestId: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
  ipAddress: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface SecurityEventRecord {
  id: string;
  eventType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  identifier?: string;
  ipAddress: string;
  summary: string;
  createdAt: string;
}

export interface InfrastructureStatus {
  databaseEngine: 'mongodb' | 'local-document-store';
  smtpConfigured: boolean;
  redisConfigured: boolean;
  clamavConfigured: boolean;
  fieldEncryptionConfigured: boolean;
  adminProvisioned: boolean;
  adminProvisioningTokenRequired: boolean;
  passwordHashingAlgorithm: string;
  sessionPolicy: string;
  rateLimitPolicy: string;
}

export const ROLE_META: Record<
  Role,
  {
    label: string;
    shortLabel: string;
    accent: string;
    dashboardPath: string;
    signInPath: string;
    signUpPath?: string;
    description: string;
  }
> = {
  ADMIN: {
    label: 'Administrator',
    shortLabel: 'Admin',
    accent: '#FF762E',
    dashboardPath: '/admin/dashboard',
    signInPath: '/auth/admin/signin',
    description: 'Platform governance, account approvals, role assignment, and security oversight.',
  },
  MEMBER: {
    label: 'Member',
    shortLabel: 'Member',
    accent: '#438BFF',
    dashboardPath: '/member/dashboard',
    signInPath: '/auth/member/signin',
    signUpPath: '/auth/member/signup',
    description: 'Submit engineering proposals, collaborate in discussions, vote, and join projects.',
  },
  REVIEWER: {
    label: 'Reviewer',
    shortLabel: 'Reviewer',
    accent: '#9B7BFF',
    dashboardPath: '/reviewer/dashboard',
    signInPath: '/auth/reviewer/signin',
    signUpPath: '/auth/reviewer/signup',
    description: 'Evaluate assigned ideas on feasibility, impact, usefulness, and delivery complexity.',
  },
  PROJECT_LEAD: {
    label: 'Project Lead',
    shortLabel: 'Project Lead',
    accent: '#39D5D6',
    dashboardPath: '/lead/dashboard',
    signInPath: '/auth/project-lead/signin',
    signUpPath: '/auth/project-lead/signup',
    description: 'Lead approved initiatives, assign engineering tasks, and manage launch milestones.',
  },
};

export const IDEA_CATEGORIES = [
  'Platform Architecture',
  'Cloud Infrastructure',
  'Security & Identity',
  'Developer Experience',
  'Data Engineering',
  'Product Automation',
  'Enterprise UX',
] as const;

export const DEPARTMENTS = [
  'Platform Engineering',
  'Cloud Infrastructure',
  'Security Engineering',
  'Product Design',
  'Data Systems',
  'Quality Engineering',
  'Enterprise Architecture',
] as const;
